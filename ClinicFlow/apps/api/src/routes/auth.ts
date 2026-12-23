import { randomBytes } from "node:crypto";
import { Router } from "express";
import { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import {
  allowRoles,
  hashToken,
  requireAuth,
  sessionCookieName,
} from "../middleware/auth.js";

const router = Router();
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again later." },
});

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});

const userSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(254),
  password: z.string().min(12).max(200),
  role: z.nativeEnum(Role),
});
const userUpdateSchema = z.object({
  role: z.nativeEnum(Role),
  active: z.boolean(),
});

router.post("/login", loginLimit, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    });
    if (!user || !user.active || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      res.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.session.create({
      data: { tokenHash: hashToken(token), userId: user.id, expiresAt },
    });
    res.cookie(sessionCookieName, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      expires: expiresAt,
      path: "/",
    });
    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    await audit(req, "LOGIN", "User", user.id);
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", requireAuth, async (req, res, next) => {
  try {
    const token = req.cookies?.[sessionCookieName];
    if (token) {
      await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
    await audit(req, "LOGOUT", "User", req.user?.id);
    res.clearCookie(sessionCookieName, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post("/password", requireAuth, async (req, res, next) => {
  try {
    const parsed = z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(12).max(200),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "New passwords must be at least 12 characters." });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
      res.status(400).json({ error: "Current password is incorrect." });
      return;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) },
    });
    const token = req.cookies?.[sessionCookieName];
    await prisma.session.deleteMany({
      where: { userId: user.id, ...(token ? { tokenHash: { not: hashToken(token) } } : {}) },
    });
    await audit(req, "CHANGE_PASSWORD", "User", user.id);
    res.json({ status: "updated" });
  } catch (error) {
    next(error);
  }
});

router.get("/users", requireAuth, allowRoles(Role.ADMIN), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
      orderBy: { name: "asc" },
    });
    res.json(users);
  } catch (error) {
    next(error);
  }
});

router.post("/users", requireAuth, allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const parsed = userSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid user details.", details: parsed.error.flatten() });
      return;
    }
    const { password, ...userDetails } = parsed.data;
    const user = await prisma.user.create({
      data: {
        ...userDetails,
        email: userDetails.email.toLowerCase(),
        passwordHash: await bcrypt.hash(password, 12),
      },
      select: { id: true, name: true, email: true, role: true, active: true },
    });

    router.put("/users/:id", requireAuth, allowRoles(Role.ADMIN), async (req, res, next) => {
      try {
        const parsed = userUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Choose a valid role and account status." });
          return;
        }
        const targetId = String(req.params.id);
        if (targetId === req.user!.id && !parsed.data.active) {
          res.status(400).json({ error: "You cannot deactivate your own account." });
          return;
        }
        if (targetId === req.user!.id && parsed.data.role !== req.user!.role) {
          res.status(400).json({ error: "You cannot change your own role." });
          return;
        }
        const existing = await prisma.user.findUnique({ where: { id: targetId } });
        if (!existing) {
          res.status(404).json({ error: "User not found." });
          return;
        }
        if (
          existing.role === Role.ADMIN &&
          existing.active &&
          (parsed.data.role !== Role.ADMIN || !parsed.data.active)
        ) {
          const activeAdmins = await prisma.user.count({ where: { role: Role.ADMIN, active: true } });
          if (activeAdmins <= 1) {
            res.status(409).json({ error: "The clinic must always have at least one active administrator." });
            return;
          }
        }
        const user = await prisma.user.update({
          where: { id: targetId },
          data: parsed.data,
          select: { id: true, name: true, email: true, role: true, active: true },
        });
        await audit(req, "UPDATE_ROLE", "User", user.id);
        if (!user.active) {
          await prisma.session.deleteMany({ where: { userId: user.id } });
        }
        res.json(user);
      } catch (error) {
        next(error);
      }
    });
    await audit(req, "CREATE", "User", user.id);
    res.status(201).json(user);
  } catch (error) {
    next(error);
  }
});

export default router;

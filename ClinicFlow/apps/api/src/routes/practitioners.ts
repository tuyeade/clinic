import { Router } from "express";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.union([z.string().email().max(254), z.literal("")]).optional(),
  phone: z.string().max(40).optional(),
  specialty: z.string().trim().min(2).max(120),
  role: z.enum(["DOCTOR", "NURSE"]),
  availability: z.string().max(1000).optional(),
  active: z.boolean().optional(),
});

router.use(requireAuth);
router.get("/", allowRoles(Role.ADMIN, Role.RECEPTIONIST, Role.DOCTOR, Role.NURSE), async (_req, res, next) => {
  try {
    res.json(await prisma.practitioner.findMany({ orderBy: { name: "asc" } }));
  } catch (error) {
    next(error);
  }
});
router.post("/", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the practitioner details.", details: parsed.error.flatten() });
      return;
    }
    const account = parsed.data.email
      ? await prisma.user.findFirst({
          where: {
            email: parsed.data.email.toLowerCase(),
            role: parsed.data.role,
            active: true,
          },
          select: { id: true },
        })
      : null;
    const practitioner = await prisma.practitioner.create({
      data: {
        ...parsed.data,
        email: parsed.data.email?.toLowerCase() || null,
        phone: parsed.data.phone || null,
        userId: account?.id ?? null,
      },
    });
    await audit(req, "CREATE", "Practitioner", practitioner.id);
    res.status(201).json(practitioner);
  } catch (error) {
    next(error);
  }
});
router.put("/:id", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the practitioner details.", details: parsed.error.flatten() });
      return;
    }
    const account = parsed.data.email
      ? await prisma.user.findFirst({
          where: {
            email: parsed.data.email.toLowerCase(),
            role: parsed.data.role,
            active: true,
          },
          select: { id: true },
        })
      : null;
    const practitioner = await prisma.practitioner.update({
      where: { id: String(req.params.id) },
      data: {
        ...parsed.data,
        email: parsed.data.email?.toLowerCase() || null,
        phone: parsed.data.phone || null,
        userId: account?.id ?? null,
      },
    });
    await audit(req, "UPDATE", "Practitioner", practitioner.id);
    res.json(practitioner);
  } catch (error) {
    next(error);
  }
});

export default router;

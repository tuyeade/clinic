import { Router } from "express";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const schema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: z.string().max(1000).optional(),
  price: z.number().int().min(0).max(100_000_000),
  active: z.boolean().optional(),
});

router.use(requireAuth);
router.get("/", async (_req, res, next) => {
  try {
    res.json(await prisma.service.findMany({ orderBy: { name: "asc" } }));
  } catch (error) {
    next(error);
  }
});
router.post("/", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the service details.", details: parsed.error.flatten() });
      return;
    }
    const service = await prisma.service.create({ data: parsed.data });
    await audit(req, "CREATE", "Service", service.id);
    res.status(201).json(service);
  } catch (error) {
    next(error);
  }
});
router.put("/:id", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the service details.", details: parsed.error.flatten() });
      return;
    }
    const service = await prisma.service.update({ where: { id: String(req.params.id) }, data: parsed.data });
    await audit(req, "UPDATE", "Service", service.id);
    res.json(service);
  } catch (error) {
    next(error);
  }
});
router.delete("/:id", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const service = await prisma.service.update({ where: { id: String(req.params.id) }, data: { active: false } });
    await audit(req, "ARCHIVE", "Service", service.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;

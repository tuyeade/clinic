import { Router } from "express";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const schema = z.object({
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(500),
  amount: z.number().int().positive().max(100_000_000),
  method: z.string().trim().min(2).max(50),
  spentAt: z.string().datetime(),
});

router.use(requireAuth, allowRoles(Role.ADMIN, Role.ACCOUNTANT));
router.get("/", async (req, res, next) => {
  try {
    const search = String(req.query.q ?? "").trim();
    res.json(
      await prisma.expense.findMany({
        where: {
          archivedAt: null,
          ...(search
            ? {
                OR: [
                  { category: { contains: search } },
                  { description: { contains: search } },
                  { method: { contains: search } },
                ],
              }
            : {}),
        },
        orderBy: { spentAt: "desc" },
      })
    );
  } catch (error) {
    next(error);
  }
});
router.post("/", async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the expense details.", details: parsed.error.flatten() });
      return;
    }
    const expense = await prisma.expense.create({
      data: { ...parsed.data, spentAt: new Date(parsed.data.spentAt) },
    });
    await audit(req, "CREATE", "Expense", expense.id);
    res.status(201).json(expense);
  } catch (error) {
    next(error);
  }
});
router.put("/:id", async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the expense details.", details: parsed.error.flatten() });
      return;
    }
    const expense = await prisma.expense.update({
      where: { id: String(req.params.id) },
      data: { ...parsed.data, spentAt: new Date(parsed.data.spentAt) },
    });
    await audit(req, "UPDATE", "Expense", expense.id);
    res.json(expense);
  } catch (error) {
    next(error);
  }
});
router.delete("/:id", async (req, res, next) => {
  try {
    const expense = await prisma.expense.update({
      where: { id: String(req.params.id) },
      data: { archivedAt: new Date() },
    });
    await audit(req, "ARCHIVE", "Expense", expense.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;

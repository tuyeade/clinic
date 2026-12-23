import { Router } from "express";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();
const financialRoles = [Role.ADMIN, Role.ACCOUNTANT];

function range(req: import("express").Request) {
  const parsed = z.object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  }).safeParse(req.query);
  if (!parsed.success) return null;
  return {
    from: parsed.data.from ? new Date(parsed.data.from) : new Date(0),
    to: parsed.data.to ? new Date(parsed.data.to) : new Date(),
  };
}

router.get("/", requireAuth, async (req, res, next) => {
  try {
    if (req.user!.role === Role.ACCOUNTANT || req.user!.role === Role.ADMIN) {
      const dates = range(req);
      if (!dates || dates.from > dates.to) {
        res.status(400).json({ error: "Provide a valid report date range." });
        return;
      }
      const [payments, expenses, appointments, newPatients, invoices] = await Promise.all([
        prisma.payment.findMany({
          where: { createdAt: { gte: dates.from, lte: dates.to } },
          include: { invoice: { include: { patient: { select: { firstName: true, lastName: true } } } } },
          orderBy: { createdAt: "desc" },
        }),
        prisma.expense.findMany({
          where: { spentAt: { gte: dates.from, lte: dates.to } },
          orderBy: { spentAt: "desc" },
        }),
        prisma.appointment.groupBy({
          by: ["status"],
          where: { startsAt: { gte: dates.from, lte: dates.to } },
          _count: { _all: true },
        }),
        prisma.patient.count({ where: { createdAt: { gte: dates.from, lte: dates.to }, archivedAt: null } }),
        prisma.invoice.findMany({
          where: { status: { in: ["UNPAID", "PARTIAL"] } },
          include: { patient: { select: { firstName: true, lastName: true } }, payments: true },
          orderBy: { createdAt: "desc" },
        }),
      ]);
      const practitionerRows = await prisma.appointment.findMany({
        where: { startsAt: { gte: dates.from, lte: dates.to } },
        select: {
          practitionerId: true,
          status: true,
          practitioner: { select: { name: true } },
        },
      });
      const practitionerActivity = summarizePractitioners(practitionerRows);
      const revenue = payments.reduce((sum, payment) => sum + payment.amount, 0);
      const expenseTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0);
      const outstanding = invoices.reduce(
        (sum, invoice) => sum + invoice.total - invoice.payments.reduce((paid, payment) => paid + payment.amount, 0),
        0
      );
      res.json({
        from: dates.from,
        to: dates.to,
        revenue,
        expenses: expenseTotal,
        profit: revenue - expenseTotal,
        outstanding,
        newPatients,
        appointments: appointments.map(({ status, _count }) => ({ status, count: _count._all })),
        practitionerActivity,
        payments,
        expenseItems: expenses,
        outstandingInvoices: invoices.map((invoice) => ({
          id: invoice.id,
          number: invoice.number,
          patient: invoice.patient,
          total: invoice.total,
          paid: invoice.payments.reduce((sum, payment) => sum + payment.amount, 0),
        })),
      });
      return;
    }

    if (req.user!.role === Role.RECEPTIONIST || req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE) {
      const dates = range(req);
      if (!dates || dates.from > dates.to) {
        res.status(400).json({ error: "Provide a valid report date range." });
        return;
      }
      const scope =
        req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE
          ? {
              practitioner: {
                userId: req.user!.id,
              },
            }
          : {};
      const [appointments, newPatients, practitionerRows] = await Promise.all([
        prisma.appointment.groupBy({
          by: ["status"],
          where: { ...scope, startsAt: { gte: dates.from, lte: dates.to } },
          _count: { _all: true },
        }),
        req.user!.role === Role.RECEPTIONIST
          ? prisma.patient.count({ where: { createdAt: { gte: dates.from, lte: dates.to }, archivedAt: null } })
          : Promise.resolve(null),
        prisma.appointment.findMany({
          where: { ...scope, startsAt: { gte: dates.from, lte: dates.to } },
          select: {
            practitionerId: true,
            status: true,
            practitioner: { select: { name: true } },
          },
        }),
      ]);
      res.json({
        from: dates.from,
        to: dates.to,
        appointments: appointments.map(({ status, _count }) => ({ status, count: _count._all })),
        practitionerActivity: summarizePractitioners(practitionerRows),
        newPatients,
      });
      return;
    }
    res.status(403).json({ error: "You do not have permission to view reports." });
  } catch (error) {
    next(error);
  }
});

router.get("/audit", requireAuth, allowRoles(Role.ADMIN), async (_req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      include: { user: { select: { name: true, email: true, role: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    res.json(logs);
  } catch (error) {
    next(error);
  }
});

export default router;

function summarizePractitioners(
  appointments: {
    practitionerId: string;
    status: string;
    practitioner: { name: string };
  }[]
) {
  const summary = new Map<string, { name: string; total: number; completed: number }>();
  for (const appointment of appointments) {
    const current = summary.get(appointment.practitionerId) ?? {
      name: appointment.practitioner.name,
      total: 0,
      completed: 0,
    };
    current.total += 1;
    if (appointment.status === "COMPLETED") current.completed += 1;
    summary.set(appointment.practitionerId, current);
  }
  return [...summary.entries()].map(([practitionerId, stats]) => ({ practitionerId, ...stats }));
}

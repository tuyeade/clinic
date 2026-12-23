import { randomBytes } from "node:crypto";
import { Router } from "express";
import { InvoiceStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const invoiceSchema = z.object({
  patientId: z.string().min(1),
  appointmentId: z.string().min(1).optional(),
  items: z.array(
    z.object({
      serviceId: z.string().min(1).optional(),
      description: z.string().trim().min(1).max(200),
      quantity: z.number().int().min(1).max(1000),
      unitPrice: z.number().int().min(0).max(100_000_000),
    })
  ).min(1).max(50),
});
const paymentSchema = z.object({
  amount: z.number().int().positive().max(100_000_000),
  method: z.string().trim().min(2).max(50),
  reference: z.string().max(100).optional(),
});
const billingRoles = [Role.ADMIN, Role.RECEPTIONIST, Role.ACCOUNTANT];

function withBalances<T extends { total: number; payments: { amount: number }[] }>(invoice: T) {
  const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
  return { ...invoice, paid, outstanding: invoice.total - paid };
}

router.use(requireAuth, allowRoles(...billingRoles));
router.get("/patient-options", async (_req, res, next) => {
  try {
    res.json(
      await prisma.patient.findMany({
        where: { archivedAt: null },
        select: { id: true, firstName: true, lastName: true, phone: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      })
    );
  } catch (error) {
    next(error);
  }
});
router.get("/", async (req, res, next) => {
  try {
    const search = String(req.query.q ?? "").trim();
    const invoices = await prisma.invoice.findMany({
      where: search
        ? {
            OR: [
              { number: { contains: search } },
              { patient: { firstName: { contains: search } } },
              { patient: { lastName: { contains: search } } },
            ],
          }
        : {},
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        items: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(invoices.map(withBalances));
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = invoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the invoice details.", details: parsed.error.flatten() });
      return;
    }
    const patient = await prisma.patient.findFirst({
      where: { id: parsed.data.patientId, archivedAt: null },
      select: { id: true },
    });
    if (!patient) {
      res.status(400).json({ error: "Choose an active patient." });
      return;
    }
    if (parsed.data.appointmentId) {
      const appointment = await prisma.appointment.findFirst({
        where: {
          id: parsed.data.appointmentId,
          patientId: parsed.data.patientId,
        },
        select: { id: true },
      });
      if (!appointment) {
        res.status(400).json({ error: "The selected appointment does not belong to this patient." });
        return;
      }
    }
    const total = parsed.data.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    if (!Number.isSafeInteger(total)) {
      res.status(400).json({ error: "Invoice total exceeds the supported amount." });
      return;
    }
    const invoice = await prisma.invoice.create({
      data: {
        number: `CF-${Date.now()}-${randomBytes(2).toString("hex").toUpperCase()}`,
        patientId: parsed.data.patientId,
        appointmentId: parsed.data.appointmentId || null,
        total,
        items: { create: parsed.data.items },
      },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        items: true,
        payments: true,
      },
    });
    await audit(req, "CREATE", "Invoice", invoice.id);
    res.status(201).json(withBalances(invoice));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/payments", async (req, res, next) => {
  try {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid payment amount and method.", details: parsed.error.flatten() });
      return;
    }
    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: String(req.params.id) },
        include: { payments: true },
      });
      if (!invoice || invoice.status === InvoiceStatus.VOID) {
        return { error: "Invoice not found or is void." as const };
      }
      const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
      if (parsed.data.amount > invoice.total - paid) {
        return { error: "Payment exceeds the outstanding balance." as const };
      }
      const payment = await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: parsed.data.amount,
          method: parsed.data.method,
          reference: parsed.data.reference || null,
        },
      });
      const nextPaid = paid + payment.amount;
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: nextPaid === invoice.total ? InvoiceStatus.PAID : InvoiceStatus.PARTIAL },
      });
      return { payment };
    });
    if ("error" in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    await audit(req, "PAYMENT", "Invoice", String(req.params.id));
    res.status(201).json(result.payment);
  } catch (error) {
    next(error);
  }
});

router.get("/:id/receipt", async (req, res, next) => {
  try {
    const invoice = await prisma.invoice.findUnique({
      where: { id: String(req.params.id) },
      include: {
        patient: { select: { firstName: true, lastName: true } },
        items: true,
        payments: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!invoice) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    res.json(withBalances(invoice));
  } catch (error) {
    next(error);
  }
});

export default router;

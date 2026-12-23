import { Router } from "express";
import { AppointmentStatus, Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const tomorrow = new Date(todayStart);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const role = req.user!.role;
    const clinicalScope =
      role === Role.DOCTOR || role === Role.NURSE
        ? {
            practitioner: {
              userId: req.user!.id,
            },
          }
        : {};
    const canSeeFinance = new Set<Role>([Role.ADMIN, Role.ACCOUNTANT]).has(role);
    const canSeeAppointments = role !== Role.ACCOUNTANT;

    const [
      patientCount,
      todaysAppointments,
      completedAppointments,
      pendingAppointments,
      cancelledAppointments,
      revenue,
      outstandingInvoices,
      expenses,
      recentAppointments,
      recentPayments,
      activity,
    ] = await Promise.all([
      role === Role.ACCOUNTANT
        ? Promise.resolve(null)
        : prisma.patient.count({ where: { archivedAt: null } }),
      prisma.appointment.count({
        where: {
          ...clinicalScope,
          startsAt: { gte: todayStart, lt: tomorrow },
          status: { not: AppointmentStatus.CANCELLED },
        },
      }),
      prisma.appointment.count({
        where: {
          ...clinicalScope,
          status: AppointmentStatus.COMPLETED,
          startsAt: { gte: todayStart, lt: tomorrow },
        },
      }),
      prisma.appointment.count({
        where: {
          ...clinicalScope,
          startsAt: { gte: todayStart, lt: tomorrow },
          status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
        },
      }),
      prisma.appointment.count({
        where: {
          ...clinicalScope,
          startsAt: { gte: todayStart, lt: tomorrow },
          status: AppointmentStatus.CANCELLED,
        },
      }),
      canSeeFinance
        ? prisma.payment.aggregate({ _sum: { amount: true } })
        : Promise.resolve({ _sum: { amount: null } }),
      canSeeFinance
        ? prisma.invoice.findMany({
            where: { status: { in: ["UNPAID", "PARTIAL"] } },
            select: { total: true, payments: { select: { amount: true } } },
          })
        : Promise.resolve([]),
      canSeeFinance
        ? prisma.expense.aggregate({
            _sum: { amount: true },
          })
        : Promise.resolve({ _sum: { amount: null } }),
      canSeeAppointments ? prisma.appointment.findMany({
        where: {
          ...clinicalScope,
          startsAt: { gte: todayStart, lt: tomorrow },
          status: { not: AppointmentStatus.CANCELLED },
        },
        include: {
          patient: { select: { id: true, firstName: true, lastName: true } },
          practitioner: { select: { name: true } },
          service: { select: { name: true } },
        },
        orderBy: { startsAt: "asc" },
        take: 8,
      }) : Promise.resolve([]),
      canSeeFinance
        ? prisma.payment.findMany({
            include: { invoice: { include: { patient: { select: { firstName: true, lastName: true } } } } },
            orderBy: { createdAt: "desc" },
            take: 6,
          })
        : Promise.resolve([]),
      prisma.appointment.groupBy({
        by: ["status"],
        where: {
          ...clinicalScope,
          startsAt: { gte: new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000), lt: tomorrow },
        },
        _count: { _all: true },
      }),
    ]);

    const outstanding = outstandingInvoices.reduce(
      (sum, invoice) => sum + invoice.total - invoice.payments.reduce((paid, payment) => paid + payment.amount, 0),
      0
    );
    res.json({
      patientCount,
      todaysAppointments,
      completedAppointments,
      pendingAppointments,
      cancelledAppointments,
      revenue: canSeeFinance ? revenue._sum.amount ?? 0 : null,
      outstanding: canSeeFinance ? outstanding : null,
      expenses: canSeeFinance ? expenses._sum.amount ?? 0 : null,
      recentAppointments,
      recentPayments,
      activity: activity.map((item) => ({ status: item.status, count: item._count._all })),
    });
  } catch (error) {
    next(error);
  }
});

export default router;

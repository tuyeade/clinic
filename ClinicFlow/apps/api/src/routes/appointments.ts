import { Router } from "express";
import { AppointmentStatus, Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const schema = z.object({
  patientId: z.string().min(1),
  practitionerId: z.string().min(1),
  serviceId: z.string().min(1),
  startsAt: z.string().datetime(),
  durationMin: z.number().int().min(10).max(480),
  status: z.nativeEnum(AppointmentStatus).optional(),
  notes: z.string().max(2000).optional(),
});
const manageable = new Set<Role>([Role.ADMIN, Role.RECEPTIONIST]);
const activeStatuses: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.CHECKED_IN,
  AppointmentStatus.IN_PROGRESS,
];

async function findConflict(
  practitionerId: string,
  startsAt: Date,
  durationMin: number,
  excludeId?: string
) {
  const end = new Date(startsAt.getTime() + durationMin * 60_000);
  const candidates = await prisma.appointment.findMany({
    where: {
      practitionerId,
      status: { in: activeStatuses },
      ...(excludeId ? { id: { not: excludeId } } : {}),
      startsAt: {
        lt: end,
        gte: new Date(startsAt.getTime() - 8 * 60 * 60 * 1000),
      },
    },
    select: { id: true, startsAt: true, durationMin: true },
  });
  return candidates.some(
    (appointment) =>
      appointment.startsAt.getTime() + appointment.durationMin * 60_000 >
      startsAt.getTime()
  );
}

router.use(requireAuth);
router.get("/", async (req, res, next) => {
  try {
    if (req.user!.role === Role.ACCOUNTANT) {
      res.status(403).json({ error: "Accountants do not have access to appointment records." });
      return;
    }
    const search = String(req.query.q ?? "").trim();
    const status = AppointmentStatus[
      String(req.query.status ?? "").toUpperCase() as keyof typeof AppointmentStatus
    ];
    const from = req.query.from ? new Date(String(req.query.from)) : undefined;
    const to = req.query.to ? new Date(String(req.query.to)) : undefined;
    const practitioner = await prisma.practitioner.findUnique({
      where: { userId: req.user!.id },
      select: { id: true },
    });
    const appointments = await prisma.appointment.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(from || to
          ? {
              startsAt: {
                ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
                ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
              },
            }
          : {}),
        ...(req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE
          ? { practitionerId: practitioner?.id ?? "__unassigned__" }
          : {}),
        ...(search
          ? {
              OR: [
                { patient: { firstName: { contains: search } } },
                { patient: { lastName: { contains: search } } },
                { practitioner: { name: { contains: search } } },
                { service: { name: { contains: search } } },
              ],
            }
          : {}),
      },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        practitioner: { select: { id: true, name: true, specialty: true } },
        service: { select: { id: true, name: true, price: true } },
      },
      orderBy: { startsAt: "asc" },
    });
    res.json(appointments);
  } catch (error) {
    next(error);
  }
});

router.post("/", allowRoles(...manageable), async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the appointment details.", details: parsed.error.flatten() });
      return;
    }
    const startsAt = new Date(parsed.data.startsAt);
    const [patient, practitioner, service] = await Promise.all([
      prisma.patient.findFirst({ where: { id: parsed.data.patientId, archivedAt: null } }),
      prisma.practitioner.findFirst({ where: { id: parsed.data.practitionerId, active: true } }),
      prisma.service.findFirst({ where: { id: parsed.data.serviceId, active: true } }),
    ]);
    if (!patient || !practitioner || !service) {
      res.status(400).json({ error: "Choose an active patient, practitioner, and service." });
      return;
    }
    if (await findConflict(practitioner.id, startsAt, parsed.data.durationMin)) {
      res.status(409).json({ error: "This practitioner already has an appointment at that time." });
      return;
    }
    const appointment = await prisma.appointment.create({
      data: { ...parsed.data, startsAt },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        practitioner: { select: { id: true, name: true } },
        service: { select: { id: true, name: true, price: true } },
      },
    });
    await audit(req, "CREATE", "Appointment", appointment.id);
    res.status(201).json(appointment);
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const appointmentId = String(req.params.id);
    const existing = await prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!existing) {
      res.status(404).json({ error: "Appointment not found." });
      return;
    }
    const canManage = manageable.has(req.user!.role);
    const isAssignedPractitioner =
      req.user!.role === Role.DOCTOR &&
      !!(await prisma.practitioner.findFirst({
        where: { id: existing.practitionerId, userId: req.user!.id },
      }));
    const isAssignedNurse =
      req.user!.role === Role.NURSE &&
      !!(await prisma.practitioner.findFirst({
        where: { id: existing.practitionerId, userId: req.user!.id },
      }));
    if (!canManage && !isAssignedPractitioner && !isAssignedNurse) {
      res.status(403).json({ error: "You cannot update this appointment." });
      return;
    }

    if (canManage) {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Check the appointment details.", details: parsed.error.flatten() });
        return;
      }
      const startsAt = new Date(parsed.data.startsAt);
      if (await findConflict(parsed.data.practitionerId, startsAt, parsed.data.durationMin, existing.id)) {
        res.status(409).json({ error: "This practitioner already has an appointment at that time." });
        return;
      }
      const [patient, practitioner, service] = await Promise.all([
        prisma.patient.findFirst({ where: { id: parsed.data.patientId, archivedAt: null } }),
        prisma.practitioner.findFirst({ where: { id: parsed.data.practitionerId, active: true } }),
        prisma.service.findFirst({ where: { id: parsed.data.serviceId, active: true } }),
      ]);
      if (!patient || !practitioner || !service) {
        res.status(400).json({ error: "Choose an active patient, practitioner, and service." });
        return;
      }
      const appointment = await prisma.appointment.update({
        where: { id: existing.id },
        data: { ...parsed.data, startsAt },
        include: {
          patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
          practitioner: { select: { id: true, name: true } },
          service: { select: { id: true, name: true, price: true } },
        },
      });
      await audit(req, "UPDATE", "Appointment", appointment.id);
      res.json(appointment);
      return;
    }
    const statusOnly = z.object({ status: z.nativeEnum(AppointmentStatus) }).safeParse(req.body);
    if (!statusOnly.success) {
      res.status(400).json({ error: "Only an appointment status change is allowed." });
      return;
    }
    const appointment = await prisma.appointment.update({
      where: { id: existing.id },
      data: statusOnly.data,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        practitioner: { select: { id: true, name: true } },
        service: { select: { id: true, name: true, price: true } },
      },
    });
    await audit(req, "UPDATE_STATUS", "Appointment", appointment.id);
    res.json(appointment);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", allowRoles(...manageable), async (req, res, next) => {
  try {
    const appointment = await prisma.appointment.update({
      where: { id: String(req.params.id) },
      data: { status: AppointmentStatus.CANCELLED },
    });
    await audit(req, "CANCEL", "Appointment", appointment.id);
    res.json(appointment);
  } catch (error) {
    next(error);
  }
});

export default router;

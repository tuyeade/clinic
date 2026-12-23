import { Router } from "express";
import { Prisma } from "@prisma/client";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const patientSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(3).max(40),
  email: z.union([z.string().email().max(254), z.literal("")]).optional(),
  dateOfBirth: z.union([z.string().datetime(), z.literal("")]).optional(),
  gender: z.string().max(40).optional(),
  address: z.string().max(500).optional(),
  emergencyContact: z.string().max(200).optional(),
  medicalHistory: z.string().max(5000).optional(),
  allergies: z.string().max(2000).optional(),
});
const clinicalRoles = new Set<Role>([Role.ADMIN, Role.DOCTOR, Role.NURSE]);

function patientData(body: z.infer<typeof patientSchema>) {
  return {
    ...body,
    email: body.email || null,
    dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
    gender: body.gender || null,
    address: body.address || null,
    emergencyContact: body.emergencyContact || null,
    medicalHistory: body.medicalHistory || null,
    allergies: body.allergies || null,
  };
}

router.use(requireAuth);
router.get("/", async (req, res, next) => {
  try {
    if (req.user!.role === Role.ACCOUNTANT) {
      res.status(403).json({ error: "Accountants do not have access to patient records." });
      return;
    }
    const search = String(req.query.q ?? "").trim();
    const includeClinical = !!req.user && clinicalRoles.has(req.user.role);
    const assignedScope =
      req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE
        ? { appointments: { some: { practitioner: { userId: req.user!.id } } } }
        : {};
    const patients = await prisma.patient.findMany({
      where: {
        archivedAt: null,
        ...assignedScope,
        ...(search
          ? {
              OR: [
                { firstName: { contains: search } },
                { lastName: { contains: search } },
                { phone: { contains: search } },
                { email: { contains: search } },
              ],
            }
          : {}),
      },
      include: { _count: { select: { appointments: true } } },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });
    res.json(
      patients.map(({ _count, medicalHistory, allergies, ...patient }) => ({
        ...patient,
        appointmentsCount: _count.appointments,
        ...(includeClinical ? { medicalHistory, allergies } : {}),
      }))
    );
  } catch (error) {
    next(error);
  }
});

router.post(
  "/",
  allowRoles(Role.ADMIN, Role.RECEPTIONIST),
  async (req, res, next) => {
    try {
      const parsed = patientSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Check the patient details.", details: parsed.error.flatten() });
        return;
      }
      const duplicate = await prisma.patient.findFirst({
        where: {
          archivedAt: null,
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          phone: parsed.data.phone,
        },
        select: { id: true },
      });
      if (duplicate) {
        res.status(409).json({ error: "A patient with this name and phone number already exists." });
        return;
      }
      const patient = await prisma.patient.create({ data: patientData(parsed.data) });
      await audit(req, "CREATE", "Patient", patient.id);
      res.status(201).json(patient);
    } catch (error) {
      next(error);
    }
  }
);

router.get("/:id", async (req, res, next) => {
  try {
    if (req.user!.role === Role.ACCOUNTANT) {
      res.status(403).json({ error: "Accountants do not have access to patient records." });
      return;
    }
    const includeClinical = !!req.user && clinicalRoles.has(req.user.role);
    const assignedScope =
      req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE
        ? { appointments: { some: { practitioner: { userId: req.user!.id } } } }
        : {};
    const patient = await prisma.patient.findFirst({
      where: { id: String(req.params.id), archivedAt: null, ...assignedScope },
      include: {
        appointments: {
          include: { practitioner: { select: { name: true } }, service: { select: { name: true } } },
          orderBy: { startsAt: "desc" },
          take: 30,
        },
      },
    });
    if (!patient) {
      res.status(404).json({ error: "Patient not found." });
      return;
    }
    if (includeClinical) {
      res.json(patient);
    } else {
      const { medicalHistory: _history, allergies: _allergies, ...basic } = patient;
      res.json(basic);
    }
  } catch (error) {
    next(error);
  }
});

router.put("/:id", allowRoles(Role.ADMIN, Role.RECEPTIONIST, Role.DOCTOR, Role.NURSE), async (req, res, next) => {
  try {
    const parsed = patientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the patient details.", details: parsed.error.flatten() });
      return;
    }
    const patientId = String(req.params.id);
    if (req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE) {
      const assigned = await prisma.patient.findFirst({
        where: {
          id: patientId,
          archivedAt: null,
          appointments: { some: { practitioner: { userId: req.user!.id } } },
        },
        select: { id: true },
      });
      if (!assigned) {
        res.status(404).json({ error: "Patient not found." });
        return;
      }
    }
    const data: Prisma.PatientUpdateInput = patientData(parsed.data);
    if (!clinicalRoles.has(req.user!.role)) {
      data.medicalHistory = undefined;
      data.allergies = undefined;
    }
    const patient = await prisma.patient.update({
      where: { id: patientId },
      data,
    });
    await audit(req, "UPDATE", "Patient", patient.id);
    if (clinicalRoles.has(req.user!.role)) {
      res.json(patient);
    } else {
      const { medicalHistory: _history, allergies: _allergies, ...basic } = patient;
      res.json(basic);
    }
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", allowRoles(Role.ADMIN), async (req, res, next) => {
  try {
    const patient = await prisma.patient.update({
      where: { id: String(req.params.id) },
      data: { archivedAt: new Date() },
    });
    await audit(req, "ARCHIVE", "Patient", patient.id);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;

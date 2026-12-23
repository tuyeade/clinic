import { Router } from "express";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { audit } from "../middleware/audit.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const clinicalRoles = [Role.ADMIN, Role.DOCTOR, Role.NURSE];
const consultationSchema = z.object({
  patientId: z.string().min(1),
  practitionerId: z.string().min(1),
  appointmentId: z.string().min(1).optional(),
  clinicalNotes: z.string().max(10000).optional(),
  diagnosis: z.string().max(2000).optional(),
  treatmentPlan: z.string().max(5000).optional(),
  prescription: z.string().max(5000).optional(),
  followUpAt: z.string().datetime().optional(),
});
const vitalSchema = z.object({
  bloodPressure: z.string().max(30).optional(),
  temperature: z.number().min(25).max(45).optional(),
  pulse: z.number().int().min(20).max(250).optional(),
  respiratoryRate: z.number().int().min(1).max(100).optional(),
  oxygenSaturation: z.number().int().min(1).max(100).optional(),
  weight: z.number().positive().max(500).optional(),
  height: z.number().positive().max(300).optional(),
  observations: z.string().max(2000).optional(),
});

router.use(requireAuth, allowRoles(...clinicalRoles));
router.get("/consultations", async (req, res, next) => {
  try {
    const scope =
      req.user!.role === Role.DOCTOR || req.user!.role === Role.NURSE
        ? { practitioner: { userId: req.user!.id } }
        : {};
    res.json(
      await prisma.consultation.findMany({
        where: scope,
        include: {
          patient: { select: { id: true, firstName: true, lastName: true } },
          practitioner: { select: { id: true, name: true } },
          vitals: true,
        },
        orderBy: { createdAt: "desc" },
      })
    );
  } catch (error) {
    next(error);
  }
});
router.post("/consultations", allowRoles(Role.ADMIN, Role.DOCTOR), async (req, res, next) => {
  try {
    const parsed = consultationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the clinical record.", details: parsed.error.flatten() });
      return;
    }
    if (req.user!.role === Role.DOCTOR) {
      const assigned = await prisma.practitioner.findFirst({
        where: { id: parsed.data.practitionerId, userId: req.user!.id },
      });
      if (!assigned) {
        res.status(403).json({ error: "You can only document your own consultations." });
        return;
      }
      const patientAccess = await prisma.patient.findFirst({
        where: {
          id: parsed.data.patientId,
          archivedAt: null,
          ...(parsed.data.appointmentId
            ? {
                appointments: {
                  some: {
                    id: parsed.data.appointmentId,
                    practitionerId: assigned.id,
                  },
                },
              }
            : {
                appointments: {
                  some: { practitionerId: assigned.id },
                },
              }),
        },
        select: { id: true },
      });
      if (!patientAccess) {
        res.status(404).json({ error: "Patient not found in your assigned clinic records." });
        return;
      }
    }
    const consultation = await prisma.consultation.create({
      data: { ...parsed.data, followUpAt: parsed.data.followUpAt ? new Date(parsed.data.followUpAt) : null },
    });
    await audit(req, "CREATE", "Consultation", consultation.id);
    res.status(201).json(consultation);
  } catch (error) {
    next(error);
  }
});
router.post("/consultations/:id/vitals", allowRoles(Role.ADMIN, Role.DOCTOR, Role.NURSE), async (req, res, next) => {
  try {
    const parsed = vitalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the vital signs.", details: parsed.error.flatten() });
      return;
    }
    const consultation = await prisma.consultation.findUnique({
      where: { id: String(req.params.id) },
      include: { practitioner: true },
    });
    if (!consultation) {
      res.status(404).json({ error: "Clinical record not found." });
      return;
    }
    if (
      req.user!.role !== Role.ADMIN &&
      consultation.practitioner.userId !== req.user!.id
    ) {
      res.status(403).json({ error: "You are not assigned to this clinical record." });
      return;
    }
    const vital = await prisma.vitalSign.create({
      data: { ...parsed.data, consultationId: consultation.id },
    });
    await audit(req, "CREATE", "VitalSign", vital.id);
    res.status(201).json(vital);
  } catch (error) {
    next(error);
  }
});

export default router;

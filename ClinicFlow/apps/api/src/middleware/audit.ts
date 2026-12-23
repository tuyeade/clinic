import type { Request } from "express";
import { prisma } from "../config/prisma.js";

export async function audit(
  req: Request,
  action: string,
  entity: string,
  entityId?: string
) {
  await prisma.auditLog.create({
    data: {
      userId: req.user?.id,
      action,
      entity,
      entityId,
      ipAddress: req.ip,
    },
  });
}

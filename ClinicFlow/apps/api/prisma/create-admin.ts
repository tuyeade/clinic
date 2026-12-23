import "dotenv/config";
import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { prisma } from "../src/config/prisma.js";

async function createInitialAdmin() {
  const name = (process.env.ADMIN_NAME ?? process.env.BOOTSTRAP_ADMIN_NAME)?.trim();
  const email = (process.env.ADMIN_EMAIL ?? process.env.BOOTSTRAP_ADMIN_EMAIL)?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!name || !email || !password || password.length < 12) {
    throw new Error(
      "Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD (at least 12 characters) in apps/api/.env before running this command."
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("ADMIN_EMAIL must be a valid email address.");
  }
  const existingAdmin = await prisma.user.findFirst({ where: { role: Role.ADMIN } });
  if (existingAdmin) {
    throw new Error("An administrator already exists. Use the application to add authorized accounts.");
  }

  const user = await prisma.user.create({
    data: {
      name,
      email,
      role: Role.ADMIN,
      passwordHash: await bcrypt.hash(password, 12),
    },
    select: { id: true, name: true, email: true, role: true },
  });
  console.log(`Created initial administrator ${user.email}.`);
}

createInitialAdmin()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

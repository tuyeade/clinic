import "dotenv/config";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { Prisma } from "@prisma/client";
import { prisma } from "./config/prisma.js";
import appointmentsRouter from "./routes/appointments.js";
import authRouter from "./routes/auth.js";
import billingRouter from "./routes/billing.js";
import clinicalRouter from "./routes/clinical.js";
import dashboardRouter from "./routes/dashboard.js";
import expensesRouter from "./routes/expenses.js";
import patientsRouter from "./routes/patients.js";
import practitionersRouter from "./routes/practitioners.js";
import reportsRouter from "./routes/reports.js";
import servicesRouter from "./routes/services.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const configuredOrigins = (
  process.env.WEB_ORIGINS ??
  process.env.WEB_ORIGIN ??
  process.env.CORS_ORIGIN ??
  "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = new Set(configuredOrigins);
if (process.env.NODE_ENV !== "production") {
  for (const origin of configuredOrigins) {
    const url = new URL(origin);
    if (url.origin !== origin) continue;
    if (url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
      allowedOrigins.add(url.origin);
    } else if (url.hostname === "127.0.0.1") {
      url.hostname = "localhost";
      allowedOrigins.add(url.origin);
    }
  }
}
const allowedOriginList = [...allowedOrigins];

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: allowedOriginList,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  })
);
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && !allowedOrigins.has(origin)) {
    res.status(403).json({ error: "Origin is not allowed." });
    return;
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", application: "ClinicFlow API" });
});
app.use("/api/auth", authRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/patients", patientsRouter);
app.use("/api/appointments", appointmentsRouter);
app.use("/api/practitioners", practitionersRouter);
app.use("/api/services", servicesRouter);
app.use("/api/billing", billingRouter);
app.use("/api/expenses", expensesRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/clinical", clinicalRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({ error: "A record with those details already exists." });
      return;
    }
    if (error.code === "P2025") {
      res.status(404).json({ error: "Record not found." });
      return;
    }
    if (error.code === "P2003") {
      res.status(409).json({ error: "This record is linked to other records and cannot be removed." });
      return;
    }
  }
  console.error(
    "API request failed:",
    error instanceof Error ? error.name : "Unknown error"
  );
  res.status(500).json({ error: "An unexpected server error occurred." });
};
app.use(errorHandler);

const server = app.listen(port, () => {
  console.log(`ClinicFlow API listening on http://localhost:${port}`);
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

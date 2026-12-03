import express from "express";
import cors from "cors";
import complaintsRouter from "./routes/complaints.js";
import schedulesRouter from "./routes/schedules.js";
import allSchedulesRouter from "./routes/allSchedules.js";
import pangkatRouter from "./routes/pangkat.js";
import attendanceRouter from "./routes/attendance.js";
import documentsRouter from "./routes/documents.js";
import notificationsRouter from "./routes/notifications.js";
import auditLogsRouter from "./routes/auditLogs.js";
import reportsRouter from "./routes/reports.js";
import usersRouter from "./routes/users.js";
import luponProfilesRouter from "./routes/luponProfiles.js";
import settingsRouter from "./routes/settings.js";
import referenceDataRouter from "./routes/referenceData.js";

function configuredOrigins() {
  const development = process.env.NODE_ENV === "development";
  const configured = process.env.WEB_ORIGIN ?? "";
  const values = development ? configured.split(",") : [configured];

  return new Set(values.map((value) => value.trim()).filter((value) => {
    if (!URL.canParse(value)) return false;
    const { origin, protocol, hostname } = new URL(value);
    if (origin !== value || !["http:", "https:"].includes(protocol)) return false;

    const loopback = /(^|\.)localhost\.?$/.test(hostname)
      || /^127\./.test(hostname)
      || hostname === "[::1]"
      || /^\[::ffff:7f[\da-f]{2}:[\da-f]+\]$/.test(hostname);
    return development || !loopback;
  }));
}

export function createApp() {
  const app = express();
  const allowedOrigins = configuredOrigins();
  const browserCors = cors({ origin: [...allowedOrigins], credentials: true });
  app.use((req, res, next) => {
    res.vary("Origin");
    const origin = req.get("Origin");
    if (origin === undefined) return next();
    if (!allowedOrigins.has(origin)) {
      return res.status(403).json({ error: "Origin not allowed" });
    }
    return browserCors(req, res, next);
  });
  app.use(express.json());

  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/complaints", complaintsRouter);
  app.use("/complaints/:complaintId/schedules", schedulesRouter);
  app.use("/complaints/:complaintId/pangkat", pangkatRouter);
  app.use("/complaints/:complaintId/attendance", attendanceRouter);
  app.use("/complaints/:complaintId/documents", documentsRouter);
  app.use("/schedules", allSchedulesRouter);
  app.use("/notifications", notificationsRouter);
  app.use("/audit-logs", auditLogsRouter);
  app.use("/reports", reportsRouter);
  app.use("/users", usersRouter);
  app.use("/lupon-profiles", luponProfilesRouter);
  app.use("/settings", settingsRouter);
  app.use("/reference-data", referenceDataRouter);

  return app;
}

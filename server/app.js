import express from "express";
import { createTransactionsRouter } from "./routes/transactions.js";
import { createAnalyticsRouter } from "./routes/analytics.js";
import { DEFAULT_TIME_ZONE } from "./services/businessDay.js";

export function createApp({ Transaction, isDbConnected, timeZone = DEFAULT_TIME_ZONE }) {
  const app = express();
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    const connected = isDbConnected();
    res.status(connected ? 200 : 503).json({ success: connected, database: connected ? "connected" : "disconnected" });
  });

  app.use("/api/transactions", createTransactionsRouter({ Transaction, isDbConnected, timeZone }));
  app.use("/api/analytics", createAnalyticsRouter({ Transaction, isDbConnected, timeZone }));

  app.use((req, res) => res.status(404).json({ success: false, error: "Not found." }));

  // Never leak stack traces or driver messages to the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, error: "Request body is not valid JSON." });
    console.error("[server]", err);
    res.status(500).json({ success: false, error: "Something went wrong on the server. Please try again." });
  });

  return app;
}

import { Router } from "express";
import { getDailyAnalytics } from "../services/analytics.js";

export function createAnalyticsRouter({ Transaction, isDbConnected, timeZone }) {
  const router = Router();

  // GET /api/analytics/today
  router.get("/today", async (_req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      res.json(await getDailyAnalytics({ Transaction, timeZone }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

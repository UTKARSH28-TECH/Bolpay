import { Router } from "express";
import { getDailyAnalytics } from "../services/analytics.js";
import { scopeToShop } from "../services/shopScope.js";

/** Must be mounted behind authentication: figures cover req.auth.shopId only. */
export function createAnalyticsRouter({ Transaction, isDbConnected, timeZone }) {
  const router = Router();

  // GET /api/analytics/today
  router.get("/today", async (req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const shopTransactions = scopeToShop(Transaction, req.auth.shopId);
      res.json(await getDailyAnalytics({ Transaction: shopTransactions, timeZone: req.auth.timeZone ?? timeZone }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

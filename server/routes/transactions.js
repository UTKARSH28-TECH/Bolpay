import { Router } from "express";
import { validateSale } from "../validation/validateSale.js";
import { getRecentTransactions, MAX_LIMIT, parseLimit } from "../services/recentTransactions.js";
import { scopeToShop } from "../services/shopScope.js";
import { DEFAULT_TIME_ZONE } from "../services/businessDay.js";

/**
 * `Transaction` (the model) and `isDbConnected` are injected so the route can be tested.
 * Must be mounted behind authentication: req.auth.shopId decides which shop's data is used.
 */
export function createTransactionsRouter({ Transaction, isDbConnected, timeZone = DEFAULT_TIME_ZONE }) {
  const router = Router();

  // GET /api/transactions?limit=5  (latest first, read-only)
  router.get("/", async (req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const limit = parseLimit(req.query.limit);
      if (limit === null) {
        return res.status(400).json({ success: false, error: `limit must be a whole number between 1 and ${MAX_LIMIT}.` });
      }
      const shopTransactions = scopeToShop(Transaction, req.auth.shopId);
      res.json({
        success: true,
        timeZone: req.auth.timeZone ?? timeZone,
        transactions: await getRecentTransactions({ Transaction: shopTransactions, limit })
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const result = validateSale(req.body);
      if (!result.ok) {
        return res.status(400).json({ success: false, error: "Invalid sale.", details: result.errors });
      }
      const transaction = await scopeToShop(Transaction, req.auth.shopId).create({ ...result.sale, confirmedAt: new Date() });
      res.status(201).json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

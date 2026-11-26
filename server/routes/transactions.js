import { Router } from "express";
import { validateSale } from "../validation/validateSale.js";

/** `Transaction` (the model) and `isDbConnected` are injected so the route can be tested. */
export function createTransactionsRouter({ Transaction, isDbConnected }) {
  const router = Router();

  router.post("/", async (req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const result = validateSale(req.body);
      if (!result.ok) {
        return res.status(400).json({ success: false, error: "Invalid sale.", details: result.errors });
      }
      const transaction = await Transaction.create({ ...result.sale, confirmedAt: new Date() });
      res.status(201).json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

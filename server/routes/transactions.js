import { Router } from "express";
import mongoose from "mongoose";
import { validateSale } from "../validation/validateSale.js";
import { getRecentTransactions, MAX_LIMIT, parseLimit } from "../services/recentTransactions.js";
import { CheckoutError, finalizeSale, mongoTransactions } from "../services/checkout.js";
import { scopeToShop } from "../services/shopScope.js";
import { DEFAULT_TIME_ZONE } from "../services/businessDay.js";

const publicSale = (doc) => {
  const { idempotencyKey: _key, requestHash: _hash, __v: _v, ...sale } = doc.toObject ? doc.toObject() : doc;
  return sale;
};

const unavailable = (res) => res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });

/**
 * Models and `runTransaction` are injected so the routes can be tested.
 * Must be mounted behind authentication: req.auth.shopId decides which shop's data is used.
 */
export function createTransactionsRouter({ Transaction, Product, StockMovement, Counter, runTransaction, isDbConnected, timeZone = DEFAULT_TIME_ZONE }) {
  const router = Router();
  const models = { Transaction, Product, StockMovement, Counter };
  const transact = runTransaction ?? ((fn) => mongoTransactions(Transaction.db)(fn));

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

  // One sale of this shop, for its receipt.
  router.get("/:id", async (req, res, next) => {
    try {
      if (!isDbConnected()) return unavailable(res);
      const sale = mongoose.isValidObjectId(req.params.id) && (await scopeToShop(Transaction, req.auth.shopId).findOne({ _id: req.params.id }));
      if (!sale) return res.status(404).json({ success: false, error: "Sale not found." });
      res.json({ success: true, timeZone: req.auth.timeZone ?? timeZone, transaction: publicSale(sale) });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/transactions is checkout: product ids, quantities, discount and payments in;
  // a sale priced from the shop's products out, with its stock deducted.
  router.post("/", async (req, res, next) => {
    try {
      if (!isDbConnected()) return unavailable(res);
      const input = validateSale(req.body);
      if (!input.ok) {
        return res.status(400).json({ success: false, error: "Invalid sale.", details: input.errors });
      }
      const { sale, repeated } = await finalizeSale({ models, runTransaction: transact, auth: req.auth, sale: input.sale });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), transaction: publicSale(sale) });
    } catch (err) {
      if (err instanceof CheckoutError) {
        return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
      }
      next(err);
    }
  });

  return router;
}

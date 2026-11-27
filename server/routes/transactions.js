import { Router } from "express";
import mongoose from "mongoose";
import { validateSale } from "../validation/validateSale.js";
import { getRecentTransactions, MAX_LIMIT, parseLimit } from "../services/recentTransactions.js";
import { CheckoutError, finalizeSale, mongoTransactions } from "../services/checkout.js";
import { scopeToShop } from "../services/shopScope.js";
import { publicMovement } from "../services/productViews.js";
import { recordRefund, reversalBlock, reverseSale } from "../services/reversal.js";
import { parseHistoryQuery, searchSales } from "../services/saleHistory.js";
import { validateRefund, validateReversal } from "../validation/validateReversal.js";
import { DEFAULT_TIME_ZONE } from "../services/businessDay.js";

/** A sale as it leaves the server: without the keys used to recognise repeated requests. */
const publicSale = (doc) => {
  const { idempotencyKey: _key, requestHash: _hash, __v: _v, reversal, refunds, ...sale } = doc.toObject ? doc.toObject() : doc;
  const withoutKey = ({ requestId: _requestId, ...entry }) => entry;
  // What goods cost is for the owner's reports only, never for receipts or sale screens.
  const items = sale.items?.map(({ costPaise: _costPaise, ...item }) => item);
  return { ...sale, items, ...(reversal && { reversal: withoutKey(reversal) }), ...(refunds?.length && { refunds: refunds.map(withoutKey) }) };
};

const unavailable = (res) => res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });

/**
 * Models and `runTransaction` are injected so the routes can be tested.
 * Must be mounted behind authentication: req.auth.shopId decides which shop's data is used.
 */
export function createTransactionsRouter({ Transaction, Product, StockMovement, Counter, Customer, LedgerEntry, runTransaction, isDbConnected, timeZone = DEFAULT_TIME_ZONE }) {
  const router = Router();
  const models = { Transaction, Product, StockMovement, Counter, Customer, LedgerEntry };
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

  // Search and page through all of this shop's sales.
  router.get("/history", async (req, res, next) => {
    try {
      if (!isDbConnected()) return unavailable(res);
      const { query, errors } = parseHistoryQuery(req.query);
      if (errors) return res.status(400).json({ success: false, error: Object.values(errors)[0], fields: errors });
      const zone = req.auth.timeZone ?? timeZone;
      res.json({ success: true, timeZone: zone, ...(await searchSales(scopeToShop(Transaction, req.auth.shopId), query, zone)) });
    } catch (err) {
      next(err);
    }
  });

  // One sale of this shop, with its stock records.
  router.get("/:id", async (req, res, next) => {
    try {
      if (!isDbConnected()) return unavailable(res);
      const sale = mongoose.isValidObjectId(req.params.id) && (await scopeToShop(Transaction, req.auth.shopId).findOne({ _id: req.params.id }));
      if (!sale) return res.status(404).json({ success: false, error: "Sale not found." });
      const movements = sale.saleNumber ? await StockMovement.find({ shopId: req.auth.shopId, saleId: sale._id }).sort({ createdAt: 1, seq: 1 }).lean() : [];
      const blocked = reversalBlock(sale);
      res.json({
        success: true,
        timeZone: req.auth.timeZone ?? timeZone,
        transaction: publicSale(sale),
        movements: movements.map(publicMovement),
        reversible: !blocked,
        ...(blocked && { reversalBlocked: blocked })
      });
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

  /** Reversals and refunds: the owner only, on a sale of this shop. */
  const ownerAction = (validate, act) => async (req, res, next) => {
    try {
      if (!isDbConnected()) return unavailable(res);
      if (req.auth.role !== "owner") return res.status(403).json({ success: false, error: "Only the shop owner can reverse sales and record refunds." });
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, error: "Sale not found." });
      const input = validate(req.body);
      if (!input.ok) return res.status(400).json({ success: false, error: Object.values(input.errors)[0], fields: input.errors });
      const { sale, repeated } = await act({ auth: req.auth, saleId: req.params.id, ...input.value });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), transaction: publicSale(sale) });
    } catch (err) {
      if (err instanceof CheckoutError) return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
      next(err);
    }
  };

  router.post("/:id/reversal", ownerAction(validateReversal, (input) => reverseSale({ models, runTransaction: transact, ...input })));
  router.post("/:id/refunds", ownerAction(validateRefund, (input) => recordRefund({ Transaction, ...input })));

  return router;
}

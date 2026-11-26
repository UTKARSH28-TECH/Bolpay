import { Router } from "express";
import { validateSale } from "../validation/validateSale.js";
import { getRecentTransactions, MAX_LIMIT, parseLimit } from "../services/recentTransactions.js";
import { buildSale, requestHash } from "../services/saleBuilder.js";
import { scopeToShop } from "../services/shopScope.js";
import { DEFAULT_TIME_ZONE } from "../services/businessDay.js";

const publicSale = (doc) => {
  const { idempotencyKey: _key, requestHash: _hash, __v: _v, ...sale } = doc.toObject ? doc.toObject() : doc;
  return sale;
};

/** The answer for a key that already has a sale: the same bill again, or a different one. */
function replay(res, existing, hash) {
  if (existing.requestHash === hash) return res.status(200).json({ success: true, repeated: true, transaction: publicSale(existing) });
  return res.status(409).json({
    success: false,
    code: "IDEMPOTENCY_KEY_REUSED",
    error: "An earlier version of this bill was already saved.",
    transaction: { _id: existing._id, total: existing.total, confirmedAt: existing.confirmedAt }
  });
}

/**
 * `Transaction`, `Product` (models) and `isDbConnected` are injected so the routes can be tested.
 * Must be mounted behind authentication: req.auth.shopId decides which shop's data is used.
 */
export function createTransactionsRouter({ Transaction, Product, isDbConnected, timeZone = DEFAULT_TIME_ZONE }) {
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

  // POST /api/transactions: product ids and quantities in, a sale priced from the shop's products out.
  router.post("/", async (req, res, next) => {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const input = validateSale(req.body);
      if (!input.ok) {
        return res.status(400).json({ success: false, error: "Invalid sale.", details: input.errors });
      }
      const { idempotencyKey, transcript, lines } = input.sale;
      const sales = scopeToShop(Transaction, req.auth.shopId);
      const hash = requestHash(lines);

      // Checked first: a retry gets the original sale even if prices or products have changed since.
      const existing = await sales.findOne({ idempotencyKey });
      if (existing) return replay(res, existing, hash);

      const products = await scopeToShop(Product, req.auth.shopId).find({ _id: { $in: lines.map((l) => l.productId) }, isDeleted: false });
      const built = buildSale(lines, products);
      if (built.problems) {
        return res.status(400).json({ success: false, code: "INVALID_ITEMS", error: built.problems[0].error, items: built.problems });
      }
      if (built.priceChanges) {
        return res.status(409).json({
          success: false,
          code: "PRICE_CHANGED",
          error: "A price has changed since the item was added. Check the bill and save again.",
          items: built.priceChanges
        });
      }

      let transaction;
      try {
        transaction = await sales.create({ ...built.sale, transcript, idempotencyKey, requestHash: hash, confirmedAt: new Date() });
      } catch (err) {
        // The same key arrived twice at once: the unique index let one through.
        const winner = err.code === 11000 && (await sales.findOne({ idempotencyKey }));
        if (winner) return replay(res, winner, hash);
        throw err;
      }
      res.status(201).json({ success: true, transaction: publicSale(transaction) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

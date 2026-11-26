import { Router } from "express";
import mongoose from "mongoose";
import { adjustStock, flushShop, inventoryOverview, InventoryError, STOCK_FILTERS } from "../services/inventory.js";
import { publicMovement, publicProduct } from "../services/productViews.js";
import { toMilli, UNITS } from "../services/units.js";
import { validateAdjustment } from "../validation/validateAdjustment.js";

const invalid = (res, fields) => res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields });

/** Mounted behind authenticate + requireShop. */
export function createInventoryRouter({ Product, StockMovement }) {
  const router = Router();
  const models = { Product, StockMovement };

  router.get("/", async (req, res) => {
    const overview = await inventoryOverview(models, req.auth.shopId, { includeCost: req.auth.role === "owner" });
    res.json({ success: true, overview });
  });

  // Active products to reorder: out of stock first, then low.
  router.get("/low-stock", async (req, res) => {
    const find = (status) =>
      Product.find({ shopId: req.auth.shopId, isDeleted: false, status: "active", ...STOCK_FILTERS[status] }).sort({ name: 1 }).limit(200);
    const [out, low] = await Promise.all([find("out"), find("low")]);
    const view = (p) => publicProduct(p, { includeCost: req.auth.role === "owner" });
    res.json({ success: true, products: [...out, ...low].map(view) });
  });

  router.get("/history", async (req, res) => {
    const { productId, page = "1", limit = "20" } = req.query;
    const pageNumber = Number(page);
    const size = Number(limit);
    if (productId !== undefined && !(typeof productId === "string" && mongoose.isValidObjectId(productId))) {
      return invalid(res, { productId: "Invalid product." });
    }
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 10_000) return invalid(res, { page: "Invalid page." });
    if (!Number.isInteger(size) || size < 1 || size > 100) return invalid(res, { limit: "Use 1 to 100." });

    await flushShop(models, req.auth.shopId); // include any change not yet copied to history
    const filter = { shopId: req.auth.shopId, ...(productId && { productId }) };
    const [movements, total] = await Promise.all([
      StockMovement.find(filter)
        .sort({ createdAt: -1, seq: -1, _id: -1 })
        .skip((pageNumber - 1) * size)
        .limit(size)
        .lean(),
      StockMovement.countDocuments(filter)
    ]);
    res.json({ success: true, movements: movements.map(publicMovement), total, page: pageNumber, limit: size });
  });

  router.post("/adjustments", async (req, res) => {
    if (req.auth.role !== "owner") return res.status(403).json({ success: false, error: "Only the shop owner can change products and stock." });
    const input = validateAdjustment(req.body);
    if (!input.ok) return invalid(res, input.errors);
    const { productId, type, amount, field, reason, requestId } = input.value;

    try {
      const { product, movement, repeated } = await adjustStock(models, {
        shopId: req.auth.shopId,
        productId,
        type,
        reason,
        requestId,
        user: req.auth.user,
        amountMilli: (p) => {
          const milli = toMilli(amount, p.unit);
          if (milli === null) {
            const message = UNITS[p.unit].decimals === 0 ? "Enter a whole number." : "Use at most 3 decimals (up to 1,000,000).";
            throw new InventoryError(400, "Please check the highlighted fields.", { [field]: message });
          }
          return milli;
        }
      });
      res.status(repeated ? 200 : 201).json({
        success: true,
        repeated,
        product: publicProduct(product, { includeCost: true }),
        movement: publicMovement(movement)
      });
    } catch (err) {
      if (!(err instanceof InventoryError)) throw err;
      res.status(err.status).json({ success: false, error: err.message, ...(err.fields && { fields: err.fields }) });
    }
  });

  return router;
}

// All stock changes happen here.
//
// MongoDB is a standalone server, so a multi-document transaction is not available. Instead:
//   1. one atomic update changes the product's stock AND stores the movement on the product;
//   2. the movement is then copied to the history collection and cleared from the product.
// If the process stops between 1 and 2, the movement is still on the product and is copied the next
// time stock is read or changed. So stock can never change without its history record.
import mongoose from "mongoose";
import { fromMilli, fromPaise, unitLabel } from "./units.js";

export class InventoryError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const movementFor = ({ product, type, beforeMilli, afterMilli, reason, user, requestId, seq }) => ({
  _id: new mongoose.Types.ObjectId(),
  shopId: product.shopId,
  productId: product._id,
  productName: product.name,
  unit: product.unit,
  unitLabel: unitLabel(product.unit, product.customUnit),
  type,
  deltaMilli: afterMilli - beforeMilli,
  beforeMilli,
  afterMilli,
  reason,
  userId: user._id,
  userName: user.name,
  requestId: requestId ?? null,
  seq,
  createdAt: new Date()
});

/** Step 2. Safe to run any number of times, also from two requests at once. */
export async function flushPending({ Product, StockMovement }, product) {
  const movement = product?.pendingMovement;
  if (!movement) return;
  try {
    await StockMovement.create(movement);
  } catch (err) {
    if (err.code !== 11000) throw err; // already copied
  }
  await Product.updateOne({ _id: product._id, "pendingMovement._id": movement._id }, { $set: { pendingMovement: null } }, { timestamps: false });
}

export async function flushShop(models, shopId) {
  const waiting = await models.Product.find({ shopId, pendingMovement: { $ne: null } });
  for (const product of waiting) await flushPending(models, product);
}

const MAX_ATTEMPTS = 50;

/**
 * Applies one adjustment. `amountMilli(product)` returns the amount in the product's current unit:
 * the quantity to add or remove, or (correction, count) the new stock level.
 * Returns { product, movement, repeated }.
 */
export async function adjustStock(models, { shopId, productId, type, amountMilli, reason, requestId, user }) {
  const { Product, StockMovement } = models;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const product = await Product.findOne({ _id: productId, shopId, isDeleted: false });
    if (!product) throw new InventoryError(404, "Product not found.");
    if (product.pendingMovement) {
      await flushPending(models, product);
      continue;
    }
    if (requestId) {
      const done = await StockMovement.findOne({ shopId, productId, requestId });
      if (done) return { product, movement: done, repeated: true };
    }

    const amount = amountMilli(product);
    const before = product.stockMilli;
    const after = type === "stock_in" ? before + amount : type === "stock_out" ? before - amount : amount;
    const label = unitLabel(product.unit, product.customUnit);
    if (after < 0) {
      throw new InventoryError(409, `Only ${fromMilli(before)} ${label} in stock. Stock cannot go below zero.`, {
        quantity: "More than the stock on hand."
      });
    }
    if (type === "correction" && after === before) {
      throw new InventoryError(400, "That is already the recorded stock.", { newStock: "Enter a different quantity." });
    }

    const movement = movementFor({ product, type, beforeMilli: before, afterMilli: after, reason, user, requestId, seq: product.revision + 1 });
    const updated = await Product.findOneAndUpdate(
      { _id: productId, shopId, isDeleted: false, revision: product.revision, pendingMovement: null },
      { $set: { stockMilli: after, pendingMovement: movement }, $inc: { revision: 1 } },
      { returnDocument: "after" }
    );
    if (!updated) continue; // someone else changed the product first: recalculate

    await flushPending(models, updated);
    updated.pendingMovement = null;
    return { product: updated, movement, repeated: false };
  }
  throw new InventoryError(409, "This product is being changed by others. Please try again.");
}

export function stockStatus({ stockMilli, minStockMilli }) {
  if (stockMilli <= 0) return "out";
  if (minStockMilli > 0 && stockMilli <= minStockMilli) return "low";
  return "in";
}

const lowExpression = { $lte: ["$stockMilli", "$minStockMilli"] };
/** Database filters matching stockStatus(). */
export const STOCK_FILTERS = {
  out: { stockMilli: { $lte: 0 } },
  low: { stockMilli: { $gt: 0 }, minStockMilli: { $gt: 0 }, $expr: lowExpression },
  in: { stockMilli: { $gt: 0 }, $or: [{ minStockMilli: 0 }, { $expr: { $not: [lowExpression] } }] }
};

/** Counts for active products; deleted ones are only counted as deleted. */
export async function inventoryOverview({ Product }, shopId, { includeCost }) {
  const all = await Product.find({ shopId }).select("stockMilli minStockMilli status isDeleted unit customUnit category costPricePaise").lean();
  const live = all.filter((p) => !p.isDeleted);
  const active = live.filter((p) => p.status === "active");

  const byUnit = new Map();
  let valuePaise = 0;
  let withoutCost = 0;
  for (const p of active) {
    const label = unitLabel(p.unit, p.customUnit);
    byUnit.set(label, (byUnit.get(label) ?? 0) + p.stockMilli);
    if (p.costPricePaise === null || p.costPricePaise === undefined) {
      if (p.stockMilli > 0) withoutCost++;
    } else {
      valuePaise += Math.round((p.stockMilli * p.costPricePaise) / 1000);
    }
  }

  return {
    totalProducts: live.length,
    inactiveProducts: live.length - active.length,
    deletedProducts: all.length - live.length,
    lowStock: active.filter((p) => stockStatus(p) === "low").length,
    outOfStock: active.filter((p) => stockStatus(p) === "out").length,
    // Different units cannot be added together, so stock is totalled per unit.
    stockByUnit: [...byUnit].filter(([, milli]) => milli > 0).map(([unit, milli]) => ({ unit, quantity: fromMilli(milli) })),
    categories: [...new Set(live.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    ...(includeCost && { stockValue: fromPaise(valuePaise), productsWithoutCost: withoutCost })
  };
}

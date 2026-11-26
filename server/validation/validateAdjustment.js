// Stock adjustment input. The quantity is checked against the product's unit when it is applied.
import mongoose from "mongoose";

// "initial" is written only when a product is created.
export const ADJUSTMENT_TYPES = ["stock_in", "stock_out", "correction", "count"];
const SETS_LEVEL = new Set(["correction", "count"]);

export function validateAdjustment(body) {
  const errors = {};
  const { productId, type, quantity, newStock, reason = "", requestId } = body ?? {};

  if (typeof productId !== "string" || !mongoose.isValidObjectId(productId)) errors.productId = "Choose a product.";
  if (!ADJUSTMENT_TYPES.includes(type)) errors.type = "Choose the kind of adjustment.";

  const setsLevel = SETS_LEVEL.has(type);
  const field = setsLevel ? "newStock" : "quantity";
  const amount = setsLevel ? newStock : quantity;
  const minimumOk = typeof amount === "number" && Number.isFinite(amount) && (setsLevel ? amount >= 0 : amount > 0);
  if (!errors.type && !minimumOk) errors[field] = setsLevel ? "Enter the stock level, 0 or more." : "Enter a quantity above 0.";

  if (typeof reason !== "string" || reason.trim().length > 200) errors.reason = "Use up to 200 characters.";
  else if (type !== "stock_in" && !reason.trim()) errors.reason = "Give a reason for this change.";

  if (requestId !== undefined && !(typeof requestId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(requestId))) {
    errors.requestId = "Invalid request id.";
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { productId, type, amount, field, reason: reason.trim(), requestId } };
}

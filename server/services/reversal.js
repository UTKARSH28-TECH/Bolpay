// Reversing a sale and recording refunds. The original sale is never deleted or rewritten: it gets a
// status, a record of the reversal, and records of money handed back.
// A reversal returns stock. It does NOT mean money was refunded, and no refund is ever verified here.
import mongoose from "mongoose";
import { CheckoutError } from "./checkout.js";
import { movementFor } from "./inventory.js";
import { postEntry } from "./ledger.js";
import { scopeToShop } from "./shopScope.js";
import { convertQuantity, fromMilli, fromPaise, unitLabel } from "./units.js";

const notFound = () => new CheckoutError(404, "NOT_FOUND", "Sale not found.");

/** Why this sale cannot be reversed, or "" when it can. */
export function reversalBlock(sale) {
  if (sale.status === "reversed") return "This sale has already been reversed.";
  // Sales saved before checkout existed never took stock, so returning "their" stock would invent it.
  if (sale.status !== "completed") return "This sale was recorded before checkout existed. It never deducted stock, so it cannot be reversed.";
  return "";
}

/** The quantity to put back, in the product's current unit, or null when it cannot be expressed in it. */
function returnQuantity(movement, product) {
  const sold = -movement.deltaMilli;
  if (product.unit === movement.unit) {
    return unitLabel(product.unit, product.customUnit) === movement.unitLabel ? sold : null;
  }
  return convertQuantity(fromMilli(sold), movement.unit, product.unit);
}

/** Full reversal: every quantity the sale deducted goes back, in one transaction. Returns { sale, repeated }. */
export async function reverseSale({ models, runTransaction, auth, saleId, requestId, reason }) {
  const { Transaction, Product, StockMovement, Customer, LedgerEntry } = models;
  const { shopId, user } = auth;
  const sales = scopeToShop(Transaction, shopId);

  return runTransaction(async (session) => {
    const options = { session };
    const sale = await sales.findOne({ _id: saleId }, null, options);
    if (!sale) throw notFound();
    if (sale.status === "reversed") {
      if (sale.reversal?.requestId === requestId) return { sale, repeated: true };
      throw new CheckoutError(409, "ALREADY_REVERSED", "This sale has already been reversed.");
    }
    const blocked = reversalBlock(sale);
    if (blocked) throw new CheckoutError(409, "NOT_REVERSIBLE", blocked);

    // What actually left stock, from the history written with the sale.
    const sold = await StockMovement.find({ shopId, saleId: sale._id, type: "sale" }, null, options).sort({ productId: 1 });
    const known = new Set(sold.map((m) => String(m._id)));
    if (!sold.length || !sale.items.every((item) => known.has(String(item.stockMovementId)))) {
      throw new CheckoutError(409, "NOT_REVERSIBLE", "The stock records of this sale are incomplete, so it cannot be reversed automatically.");
    }

    const reversalId = new mongoose.Types.ObjectId();
    const movements = [];
    for (const movement of sold) {
      // A deleted product still gets its stock back, so restoring it later shows the right figure.
      const product = await Product.findOne({ _id: movement.productId, shopId }, null, options);
      const quantityMilli = product && returnQuantity(movement, product);
      if (!(quantityMilli > 0)) {
        throw new CheckoutError(409, "NOT_REVERSIBLE", `${movement.productName} is now measured differently (it was sold in ${movement.unitLabel}). Correct its stock by hand.`);
      }
      const before = await Product.findOneAndUpdate(
        { _id: product._id, shopId },
        { $inc: { stockMilli: quantityMilli, revision: 1 } },
        { session, returnDocument: "before" }
      );
      movements.push({
        ...movementFor({
          product: before,
          type: "sale_reversal",
          beforeMilli: before.stockMilli,
          afterMilli: before.stockMilli + quantityMilli,
          reason: `Reversal of ${sale.saleNumber}: ${reason}`,
          user,
          seq: before.revision + 1
        }),
        saleId: sale._id,
        reversalId
      });
    }
    await StockMovement.insertMany(movements, options);

    // Take the credit off the khata again with a new entry; earlier entries and repayments stay.
    // If the customer has already paid some of it, the balance goes below zero: the shop owes them.
    if (sale.creditPaise) {
      const posted = await postEntry({ Customer, LedgerEntry }, session, {
        shopId,
        customerId: sale.customer.customerId,
        type: "sale_reversal",
        effectPaise: -sale.creditPaise,
        saleId: sale._id,
        saleNumber: sale.saleNumber,
        reversalId,
        description: `Reversal of ${sale.saleNumber}: ${reason}`,
        recordedBy: { userId: user._id, name: user.name }
      });
      if (!posted) throw new CheckoutError(409, "NOT_REVERSIBLE", "The customer account of this sale is missing, so it cannot be reversed automatically.");
    }

    const updated = await Transaction.findOneAndUpdate(
      { _id: sale._id, shopId, status: "completed" }, // only one reversal can ever match
      {
        $set: {
          status: "reversed",
          reversal: { _id: reversalId, requestId, reason, reversedAt: new Date(), reversedBy: { userId: user._id, name: user.name } }
        }
      },
      { session, returnDocument: "after" }
    );
    if (!updated) throw new CheckoutError(409, "ALREADY_REVERSED", "This sale has already been reversed.");
    return { sale: updated, repeated: false };
  });
}

/**
 * Records money the shopkeeper says was handed back on a reversed sale. One atomic write, which
 * also guarantees that refunds never add up to more than was paid. Returns { sale, repeated }.
 */
export async function recordRefund({ Transaction, auth, saleId, requestId, method, amountPaise, reference }) {
  const { shopId, user } = auth;
  const updated = await Transaction.findOneAndUpdate(
    {
      _id: saleId,
      shopId,
      status: "reversed",
      "refunds.requestId": { $ne: requestId },
      $expr: { $lte: [{ $add: [{ $ifNull: ["$refundedPaise", 0] }, amountPaise] }, { $subtract: ["$totalPaise", { $ifNull: ["$creditPaise", 0] }] }] }
    },
    {
      $inc: { refundedPaise: amountPaise },
      $push: { refunds: { requestId, method, amountPaise, reference, recordedAt: new Date(), recordedBy: { userId: user._id, name: user.name } } }
    },
    { returnDocument: "after" }
  );
  if (updated) return { sale: updated, repeated: false };

  const sale = await scopeToShop(Transaction, shopId).findOne({ _id: saleId });
  if (!sale) throw notFound();
  const same = sale.refunds?.find((r) => r.requestId === requestId);
  if (same) {
    if (same.method === method && same.amountPaise === amountPaise && same.reference === reference) return { sale, repeated: true };
    throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "A different refund was already recorded with this request.");
  }
  if (sale.status !== "reversed") throw new CheckoutError(409, "NOT_REVERSED", "Reverse the sale before recording a refund.");
  const remaining = fromPaise(sale.totalPaise - (sale.creditPaise ?? 0) - (sale.refundedPaise ?? 0));
  throw new CheckoutError(409, "REFUND_TOO_LARGE", `Only ₹${remaining} is left to refund on this sale.`, { remaining });
}

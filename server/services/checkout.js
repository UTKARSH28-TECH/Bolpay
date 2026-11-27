// Finalizing a sale. The sale, every stock deduction, its history records and the sale number are
// written in ONE MongoDB transaction: either all of them happen or none does.
// No payment is ever "verified" here: the shopkeeper states what was received.
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { movementFor } from "./inventory.js";
import { ensureCounter, postEntry } from "./ledger.js";
import { buildSale } from "./saleBuilder.js";
import { scopeToShop } from "./shopScope.js";
import { fromMilli, fromPaise, toMilli, unitLabel } from "./units.js";

export class CheckoutError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const saleNumberLabel = (seq) => `S-${String(seq).padStart(6, "0")}`;

/** Identifies the whole checkout (not the server's prices), to tell a retry from a different one. */
export const checkoutHash = ({ lines, discount, payments, customerId }) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        items: lines.map((l) => [l.productId, toMilli(l.quantity, l.unit), l.unit]),
        discount: discount ? [discount.type, discount.valueHundredths] : null,
        payments: [...payments].sort((a, b) => a.method.localeCompare(b.method)).map((p) => [p.method, p.amountPaise, p.reference]),
        customer: customerId // left out when there is none, so earlier fingerprints still match
      })
    )
    .digest("hex");

/** Discount in whole paise, rounded half up; null when it would leave nothing to pay. */
export function discountPaise(subtotalPaise, discount) {
  if (!discount) return 0;
  const value =
    discount.type === "amount"
      ? discount.valueHundredths
      : Number((BigInt(subtotalPaise) * BigInt(discount.valueHundredths) + 5000n) / 10000n);
  return value < subtotalPaise ? value : null;
}

/** Runs `fn(session)` as a transaction. MongoDB's driver repeats it after a temporary conflict. */
export const mongoTransactions = (connection) => async (fn) => {
  const session = await connection.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }
    );
    return result;
  } finally {
    await session.endSession();
  }
};

/** Per product: the total quantity asked for, and the first request line asking. Sorted by id. */
function demandByProduct(items) {
  const demand = new Map();
  items.forEach((item, index) => {
    const entry = demand.get(item.productId) ?? { quantityMilli: 0, index };
    entry.quantityMilli += item.quantityMilli;
    demand.set(item.productId, entry);
  });
  return new Map([...demand].sort(([a], [b]) => a.localeCompare(b)));
}

const shortage = (product, { quantityMilli, index }) => ({
  index,
  productId: String(product._id),
  name: product.name,
  requested: fromMilli(quantityMilli),
  available: fromMilli(product.stockMilli ?? 0),
  unitLabel: unitLabel(product.unit, product.customUnit)
});

const noStock = (items) =>
  new CheckoutError(
    409,
    "INSUFFICIENT_STOCK",
    `Not enough stock: ${items.map((i) => `${i.name} (${i.available} ${i.unitLabel} in stock)`).join(", ")}.`,
    { items }
  );

/**
 * `sale` is the output of validateSale. Returns { sale: document, repeated }.
 * Throws CheckoutError for anything the shopkeeper can fix; nothing is written in that case.
 */
export async function finalizeSale({ models, runTransaction, auth, sale: request }) {
  const { Transaction, Product, StockMovement, Counter, Customer, LedgerEntry } = models;
  const { shopId, user, shop } = auth;
  const { idempotencyKey, transcript, lines, discount, payments, customerId } = request;
  const sales = scopeToShop(Transaction, shopId);
  const hash = checkoutHash(request);

  const replay = (existing) => {
    if (existing.requestHash === hash) return { sale: existing, repeated: true };
    throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "An earlier version of this bill was already saved.", {
      transaction: { _id: existing._id, saleNumber: existing.saleNumber, total: existing.total, confirmedAt: existing.confirmedAt }
    });
  };

  // Checked first: a retry gets the original sale even if prices, stock or products changed since.
  const existing = await sales.findOne({ idempotencyKey });
  if (existing) return replay(existing);

  await ensureCounter(Counter, shopId);

  try {
    return await runTransaction(async (session) => {
      const options = { session };
      const done = await sales.findOne({ idempotencyKey }, null, options);
      if (done) return replay(done);

      const products = await scopeToShop(Product, shopId).find({ _id: { $in: lines.map((l) => l.productId) }, isDeleted: false }, null, options);
      const built = buildSale(lines, products);
      if (built.problems) throw new CheckoutError(400, "INVALID_ITEMS", built.problems[0].error, { items: built.problems });
      if (built.priceChanges) {
        throw new CheckoutError(409, "PRICE_CHANGED", "A price has changed since the item was added. Check the bill and save again.", {
          items: built.priceChanges
        });
      }

      const byId = new Map(products.map((p) => [String(p._id), p]));
      const demand = demandByProduct(built.sale.items);
      const short = [...demand].filter(([id, d]) => !(byId.get(id).stockMilli >= d.quantityMilli)).map(([id, d]) => shortage(byId.get(id), d));
      if (short.length) throw noStock(short);

      const subtotalPaise = built.sale.totalPaise;
      const off = discountPaise(subtotalPaise, discount);
      if (off === null) throw new CheckoutError(400, "INVALID_DISCOUNT", "The discount must be less than the bill amount.");
      const payablePaise = subtotalPaise - off;
      const paidPaise = payments.reduce((sum, p) => sum + p.amountPaise, 0);
      if (paidPaise !== payablePaise) {
        throw new CheckoutError(409, "PAYMENT_MISMATCH", `Payments add up to ₹${fromPaise(paidPaise)}, but ₹${fromPaise(payablePaise)} is payable.`, {
          payable: fromPaise(payablePaise)
        });
      }

      let customer = null;
      if (customerId) {
        customer = await Customer.findOne({ _id: customerId, shopId }, null, options);
        // Another shop's customer looks the same as one that does not exist.
        if (!customer || customer.status !== "active") throw new CheckoutError(400, "INVALID_CUSTOMER", "This customer is not available. Choose another.");
      }
      const creditPaise = payments.find((p) => p.method === "credit")?.amountPaise ?? 0;

      const saleId = new mongoose.Types.ObjectId();
      const counter = await Counter.findOneAndUpdate({ shopId }, { $inc: { seq: 1 } }, { session, returnDocument: "after" });
      const saleNumber = saleNumberLabel(counter.seq);

      const movements = [];
      for (const [id, d] of demand) {
        // The stock condition is part of the write itself, so stock can never go below zero.
        const before = await Product.findOneAndUpdate(
          { _id: id, shopId, isDeleted: false, status: "active", stockMilli: { $gte: d.quantityMilli } },
          { $inc: { stockMilli: -d.quantityMilli, revision: 1 } },
          { session, returnDocument: "before" }
        );
        if (!before) throw noStock([shortage(byId.get(id), d)]);
        movements.push({
          ...movementFor({
            product: before,
            type: "sale",
            beforeMilli: before.stockMilli,
            afterMilli: before.stockMilli - d.quantityMilli,
            reason: `Sale ${saleNumber}`,
            user,
            seq: before.revision + 1
          }),
          saleId
        });
      }
      await StockMovement.insertMany(movements, options);

      if (creditPaise) {
        await postEntry({ Customer, LedgerEntry }, session, {
          shopId,
          customerId: customer._id,
          type: "credit_sale",
          effectPaise: creditPaise,
          saleId,
          saleNumber,
          description: `Credit sale ${saleNumber}`,
          recordedBy: { userId: user._id, name: user.name }
        });
      }

      const movementOf = new Map(movements.map((m) => [String(m.productId), m._id]));
      const saved = await sales.create(
        {
          _id: saleId,
          items: built.sale.items.map((item) => ({ ...item, stockMovementId: movementOf.get(item.productId) })),
          status: "completed",
          saleNumber,
          subtotalPaise,
          ...(discount && { discount: { type: discount.type, value: discount.valueHundredths / 100, amountPaise: off } }),
          totalPaise: payablePaise,
          total: fromPaise(payablePaise), // the amount payable; read by the dashboard and analytics
          payments: payments.map((p) => ({ ...p, status: p.method === "upi" ? "marked_received" : p.method === "credit" ? "on_credit" : "recorded" })),
          ...(customer && { customer: { customerId: customer._id, code: customer.code, name: customer.name, phone: customer.phone ?? "" } }),
          ...(creditPaise && { creditPaise }),
          shop: { name: shop?.name ?? "", phone: shop?.phone ?? "", address: shop?.address ?? {} },
          soldBy: { userId: user._id, name: user.name },
          transcript,
          idempotencyKey,
          requestHash: hash,
          confirmedAt: new Date(),
          schemaVersion: 3
        },
        options
      );
      return { sale: saved, repeated: false };
    });
  } catch (err) {
    // The same key arrived twice at once and the other request won.
    if (err.code === 11000) {
      const winner = await sales.findOne({ idempotencyKey });
      if (winner) return replay(winner);
    }
    if (/Transaction numbers are only allowed|replica set member/i.test(err.message ?? "")) {
      throw new CheckoutError(503, "TRANSACTIONS_UNAVAILABLE", "Checkout needs MongoDB to run as a replica set. See MONGODB_REPLICA_SET_SETUP.md.");
    }
    throw err;
  }
}

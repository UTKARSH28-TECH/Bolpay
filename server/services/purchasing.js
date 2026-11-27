// Receiving a purchase and reversing one. Each is a single MongoDB transaction covering the
// purchase, every stock change with its history, the supplier ledger and the running numbers.
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { CheckoutError, discountPaise } from "./checkout.js";
import { movementFor } from "./inventory.js";
import { ensureCounter, nextNumber } from "./ledger.js";
import { postSupplierEntry, supplierPaymentNumber } from "./supplierLedger.js";
import { convertQuantity, fromMilli, fromPaise, linePaise, toMilli, unitLabel } from "./units.js";

export const purchaseNumber = (seq) => `PUR-${String(seq).padStart(6, "0")}`;

export const purchaseHash = ({ supplierId, purchaseDate, invoiceNumber, notes, lines, discount, payments }) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        supplierId,
        purchaseDate,
        invoiceNumber,
        notes,
        items: lines.map((l) => [l.productId, toMilli(l.quantity, l.unit), l.unit, l.unitCostPaise]),
        discount: discount ? [discount.type, discount.valueHundredths] : null,
        payments: [...payments].sort((a, b) => a.method.localeCompare(b.method)).map((p) => [p.method, p.amountPaise, p.reference])
      })
    )
    .digest("hex");

/** Item records from the request and the shop's products, or the list of what is wrong. */
export function buildPurchaseItems(lines, products) {
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const items = [];
  const problems = [];
  lines.forEach((line, index) => {
    const product = byId.get(line.productId);
    const problem = (error) => problems.push({ index, productId: line.productId, error });
    // Another shop's product, a deleted one and a made-up id look the same on purpose.
    if (!product) return problem("This product is not available.");
    const stockQuantityMilli = convertQuantity(line.quantity, line.unit, product.unit);
    if (!(stockQuantityMilli > 0)) {
      return problem(`${product.name} is stocked per ${unitLabel(product.unit, product.customUnit)}; that quantity or unit does not fit.`);
    }
    const quantityMilli = toMilli(line.quantity, line.unit);
    items.push({
      productId: product._id,
      productName: product.name,
      quantityMilli,
      unit: line.unit,
      unitLabel: unitLabel(line.unit, product.customUnit),
      unitCostPaise: line.unitCostPaise,
      subtotalPaise: linePaise(quantityMilli, line.unitCostPaise),
      stockQuantityMilli,
      stockUnitLabel: unitLabel(product.unit, product.customUnit)
    });
  });
  return problems.length ? { problems } : { items };
}

/** Per product, sorted by id: how much of it, in stock units. */
const demandByProduct = (items) => {
  const demand = new Map();
  for (const item of items) {
    const id = String(item.productId);
    demand.set(id, (demand.get(id) ?? 0) + item.stockQuantityMilli);
  }
  return new Map([...demand].sort(([a], [b]) => a.localeCompare(b)));
};

/** `purchase` is the output of validatePurchase. Returns { purchase, repeated }. */
export async function createPurchase({ models, runTransaction, auth, purchase: request }) {
  const { Purchase, Product, StockMovement, Supplier, SupplierEntry, Counter } = models;
  const { shopId, user } = auth;
  const { requestId, supplierId, purchaseDate, invoiceNumber, notes, lines, discount, payments } = request;
  const hash = purchaseHash(request);
  const by = { userId: user._id, name: user.name };

  const replay = (existing) => {
    if (existing.requestHash === hash) return { purchase: existing, repeated: true };
    throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "An earlier version of this purchase was already saved.", { purchase: { id: String(existing._id), number: existing.number } });
  };
  const duplicateInvoice = (other) =>
    new CheckoutError(409, "DUPLICATE_INVOICE", `Invoice ${invoiceNumber} from this supplier is already recorded as ${other.number}.`, { purchase: { id: String(other._id), number: other.number } });
  const invoiceKey = invoiceNumber.toLowerCase();
  const sameInvoice = (options) => Purchase.findOne({ shopId, "supplier.supplierId": supplierId, invoiceKey, status: "received" }, null, options);

  const existing = await Purchase.findOne({ shopId, requestId });
  if (existing) return replay(existing);
  await ensureCounter(Counter, shopId);

  try {
    return await runTransaction(async (session) => {
      const options = { session };
      const done = await Purchase.findOne({ shopId, requestId }, null, options);
      if (done) return replay(done);

      const supplier = await Supplier.findOne({ _id: supplierId, shopId }, null, options);
      if (!supplier || supplier.status !== "active") throw new CheckoutError(400, "INVALID_SUPPLIER", "This supplier is not available. Choose another.");
      if (invoiceKey) {
        const other = await sameInvoice(options);
        if (other) throw duplicateInvoice(other);
      }

      const products = await Product.find({ _id: { $in: lines.map((l) => l.productId) }, shopId, isDeleted: false }, null, options);
      const built = buildPurchaseItems(lines, products);
      if (built.problems) throw new CheckoutError(400, "INVALID_ITEMS", built.problems[0].error, { items: built.problems });

      const subtotalPaise = built.items.reduce((sum, i) => sum + i.subtotalPaise, 0);
      if (subtotalPaise <= 0) throw new CheckoutError(400, "INVALID_TOTAL", "Enter the purchase prices: the total cannot be zero.");
      const off = discountPaise(subtotalPaise, discount);
      if (off === null) throw new CheckoutError(400, "INVALID_DISCOUNT", "The discount must be less than the purchase amount.");
      const totalPaise = subtotalPaise - off;
      const paidPaise = payments.reduce((sum, p) => sum + p.amountPaise, 0);
      if (paidPaise > totalPaise) {
        throw new CheckoutError(409, "PAYMENT_EXCEEDS_TOTAL", `Payments of ₹${fromPaise(paidPaise)} are more than the total of ₹${fromPaise(totalPaise)}.`, { total: fromPaise(totalPaise) });
      }

      const purchaseId = new mongoose.Types.ObjectId();
      const number = purchaseNumber(await nextNumber(Counter, shopId, "purchaseSeq", session));

      const movements = [];
      for (const [id, milli] of demandByProduct(built.items)) {
        const before = await Product.findOneAndUpdate(
          { _id: id, shopId, isDeleted: false },
          { $inc: { stockMilli: milli, revision: 1 } },
          { session, returnDocument: "before" }
        );
        movements.push({
          ...movementFor({ product: before, type: "purchase", beforeMilli: before.stockMilli, afterMilli: before.stockMilli + milli, reason: `Purchase ${number} from ${supplier.name}`, user, seq: before.revision + 1 }),
          purchaseId
        });
      }
      await StockMovement.insertMany(movements, options);

      // The account: the whole purchase is owed, then each payment made on receipt reduces it.
      const account = { shopId, supplierId: supplier._id, purchaseId, purchaseNumber: number, recordedBy: by };
      await postSupplierEntry({ Supplier, SupplierEntry }, session, { ...account, type: "purchase", effectPaise: totalPaise, onceKey: `${purchaseId}:purchase`, description: `Purchase ${number}` });
      for (const payment of payments) {
        const paymentNumber = supplierPaymentNumber(await nextNumber(Counter, shopId, "supplierPaymentSeq", session));
        await postSupplierEntry({ Supplier, SupplierEntry }, session, {
          ...account,
          type: "payment",
          effectPaise: -payment.amountPaise,
          number: paymentNumber,
          method: payment.method,
          reference: payment.reference,
          description: `Paid on receipt of ${number}`
        });
      }

      const movementOf = new Map(movements.map((m) => [String(m.productId), m._id]));
      const [saved] = await Purchase.create(
        [
          {
            _id: purchaseId,
            shopId,
            number,
            supplier: { supplierId: supplier._id, code: supplier.code, name: supplier.name, phone: supplier.phone ?? "", gstin: supplier.gstin },
            invoiceNumber,
            ...(invoiceKey && { invoiceKey }),
            purchaseDate,
            items: built.items.map((item) => ({ ...item, stockMovementId: movementOf.get(String(item.productId)) })),
            subtotalPaise,
            ...(discount && { discount: { type: discount.type, value: discount.valueHundredths / 100, amountPaise: off } }),
            totalPaise,
            payments,
            paidPaise,
            payablePaise: totalPaise - paidPaise,
            notes,
            status: "received",
            createdBy: by,
            requestId,
            requestHash: hash
          }
        ],
        options
      );
      return { purchase: saved, repeated: false };
    });
  } catch (err) {
    if (err.code === 11000) {
      const winner = await Purchase.findOne({ shopId, requestId });
      if (winner) return replay(winner);
      const other = invoiceKey && (await sameInvoice());
      if (other) throw duplicateInvoice(other);
    }
    throw err;
  }
}

/**
 * Why each product cannot give the goods back, if any. Stock is not tracked by batch, so the test is
 * that the shop still has at least the quantity received, in a unit it can be expressed in.
 */
export async function reversalShortages(Product, purchase, shopId, session) {
  const wanted = new Map();
  for (const item of purchase.items) {
    const id = String(item.productId);
    const entry = wanted.get(id) ?? { name: item.productName, milli: 0, stockUnitLabel: item.stockUnitLabel };
    entry.milli += item.stockQuantityMilli;
    wanted.set(id, entry);
  }
  const lines = [];
  const problems = [];
  for (const [id, { name, milli, stockUnitLabel }] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
    const product = await Product.findOne({ _id: id, shopId }, null, session ? { session } : {});
    if (!product || unitLabel(product.unit, product.customUnit) !== stockUnitLabel) {
      problems.push(`${name} is now measured differently, so this purchase cannot be reversed automatically.`);
    } else if (product.stockMilli < milli) {
      problems.push(`${name}: ${fromMilli(milli)} ${stockUnitLabel} were received but only ${fromMilli(product.stockMilli)} are left.`);
    } else {
      lines.push({ product, milli });
    }
  }
  return { lines, problems };
}

/** Returns all goods of a purchase to the supplier. Returns { purchase, repeated }. */
export async function reversePurchase({ models, runTransaction, auth, purchaseId, requestId, reason }) {
  const { Purchase, Product, StockMovement, Supplier, SupplierEntry } = models;
  const { shopId, user } = auth;
  const by = { userId: user._id, name: user.name };

  return runTransaction(async (session) => {
    const options = { session };
    const purchase = await Purchase.findOne({ _id: purchaseId, shopId }, null, options);
    if (!purchase) throw new CheckoutError(404, "NOT_FOUND", "Purchase not found.");
    if (purchase.status === "reversed") {
      if (purchase.reversal?.requestId === requestId) return { purchase, repeated: true };
      throw new CheckoutError(409, "ALREADY_REVERSED", "This purchase has already been reversed.");
    }
    const { lines, problems } = await reversalShortages(Product, purchase, shopId, session);
    if (problems.length) throw new CheckoutError(409, "NOT_REVERSIBLE", problems.join(" "), { problems });

    const reversalId = new mongoose.Types.ObjectId();
    const movements = [];
    for (const { product, milli } of lines) {
      // The stock condition is part of the write, so stock can never go below zero.
      const before = await Product.findOneAndUpdate(
        { _id: product._id, shopId, stockMilli: { $gte: milli } },
        { $inc: { stockMilli: -milli, revision: 1 } },
        { session, returnDocument: "before" }
      );
      if (!before) throw new CheckoutError(409, "NOT_REVERSIBLE", `${product.name} no longer has enough stock.`);
      movements.push({
        ...movementFor({ product: before, type: "purchase_reversal", beforeMilli: before.stockMilli, afterMilli: before.stockMilli - milli, reason: `Reversal of ${purchase.number}: ${reason}`, user, seq: before.revision + 1 }),
        purchaseId: purchase._id,
        reversalId
      });
    }
    await StockMovement.insertMany(movements, options);

    // The purchase comes off the account. Payments stay; if more was paid than is now owed,
    // the balance goes below zero: the supplier owes the shop. No refund is assumed.
    const posted = await postSupplierEntry({ Supplier, SupplierEntry }, session, {
      shopId,
      supplierId: purchase.supplier.supplierId,
      type: "purchase_reversal",
      effectPaise: -purchase.totalPaise,
      purchaseId: purchase._id,
      purchaseNumber: purchase.number,
      onceKey: `${purchase._id}:reversal`,
      description: `Reversal of ${purchase.number}: ${reason}`,
      recordedBy: by
    });
    if (!posted) throw new CheckoutError(409, "NOT_REVERSIBLE", "The supplier account of this purchase is missing.");

    const updated = await Purchase.findOneAndUpdate(
      { _id: purchase._id, shopId, status: "received" },
      { $set: { status: "reversed", reversal: { _id: reversalId, requestId, reason, reversedAt: new Date(), reversedBy: by } } },
      { session, returnDocument: "after" }
    );
    if (!updated) throw new CheckoutError(409, "ALREADY_REVERSED", "This purchase has already been reversed.");
    return { purchase: updated, repeated: false };
  });
}

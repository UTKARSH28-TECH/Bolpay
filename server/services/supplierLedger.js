// The only place a supplier's balance changes, always together with the entry that explains it.
import { CheckoutError } from "./checkout.js";
import { ensureCounter, nextNumber } from "./ledger.js";
import { fromPaise } from "./units.js";

export const supplierCode = (seq) => `SUP-${String(seq).padStart(4, "0")}`;
export const supplierPaymentNumber = (seq) => `SP-${String(seq).padStart(6, "0")}`;

/** Must run inside a transaction. Returns null when there is no such supplier in the shop. */
export async function postSupplierEntry({ Supplier, SupplierEntry }, session, { shopId, supplierId, effectPaise, ...entry }) {
  const supplier = await Supplier.findOneAndUpdate(
    { _id: supplierId, shopId },
    { $inc: { balancePaise: effectPaise, ledgerSeq: 1 } },
    { session, returnDocument: "after" }
  );
  if (!supplier) return null;
  const [saved] = await SupplierEntry.create(
    [{ shopId, supplierId, seq: supplier.ledgerSeq, amountPaise: Math.abs(effectPaise), effectPaise, balanceAfterPaise: supplier.balancePaise, createdAt: new Date(), ...entry }],
    { session }
  );
  return { supplier, entry: saved };
}

/**
 * Money between the shop and a supplier outside a purchase:
 *  - "payment": the shop pays what it owes (never more than that);
 *  - "refund_received": the supplier hands back what they owe the shop (never more than that).
 * Recorded as stated; nothing is verified or sent. Returns { entry, supplier, repeated }.
 */
export async function recordSupplierMoney({ models, runTransaction, auth, supplierId, type, requestId, method, amountPaise, reference }) {
  const { Supplier, SupplierEntry, Counter } = models;
  const { shopId, user } = auth;
  const paying = type === "payment";

  const replay = async (existing) => {
    const same = String(existing.supplierId) === String(supplierId) && existing.type === type && existing.amountPaise === amountPaise && existing.method === method && existing.reference === reference;
    if (!same) throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "A different payment was already recorded with this request.");
    return { entry: existing, supplier: await Supplier.findOne({ _id: supplierId, shopId }), repeated: true };
  };

  const existing = await SupplierEntry.findOne({ shopId, requestId });
  if (existing) return replay(existing);
  await ensureCounter(Counter, shopId);

  try {
    return await runTransaction(async (session) => {
      const options = { session };
      const done = await SupplierEntry.findOne({ shopId, requestId }, null, options);
      if (done) return replay(done);

      const supplier = await Supplier.findOne({ _id: supplierId, shopId }, null, options);
      if (!supplier) throw new CheckoutError(404, "NOT_FOUND", "Supplier not found.");
      const open = Math.max(0, paying ? supplier.balancePaise : -supplier.balancePaise);
      if (amountPaise > open) {
        throw new CheckoutError(
          409,
          paying ? "EXCEEDS_PAYABLE" : "EXCEEDS_CREDIT",
          paying ? `Only ₹${fromPaise(open)} is payable to this supplier.` : `This supplier owes the shop only ₹${fromPaise(open)}.`,
          { available: fromPaise(open) }
        );
      }
      const number = supplierPaymentNumber(await nextNumber(Counter, shopId, "supplierPaymentSeq", session));
      const posted = await postSupplierEntry(models, session, {
        shopId,
        supplierId,
        type,
        effectPaise: paying ? -amountPaise : amountPaise,
        number,
        method,
        reference,
        description: paying ? "Payment to supplier" : "Money received back from supplier",
        recordedBy: { userId: user._id, name: user.name },
        requestId
      });
      return { ...posted, repeated: false };
    });
  } catch (err) {
    if (err.code === 11000) {
      const winner = await SupplierEntry.findOne({ shopId, requestId });
      if (winner) return replay(winner);
    }
    throw err;
  }
}

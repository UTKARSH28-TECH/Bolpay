// The only place a customer's balance changes. Balance and entry are written in the same transaction,
// so the balance always equals the sum of the entries.
import { CheckoutError } from "./checkout.js";
import { fromPaise } from "./units.js";

export const paymentNumberLabel = (seq) => `P-${String(seq).padStart(6, "0")}`;
export const customerCode = (seq) => `C-${String(seq).padStart(4, "0")}`;

/**
 * Changes the balance by `effectPaise` and writes the entry explaining it. Must run inside a
 * transaction. Returns null when the customer does not match `condition`.
 */
export async function postEntry({ Customer, LedgerEntry }, session, { shopId, customerId, condition = {}, effectPaise, ...entry }) {
  const customer = await Customer.findOneAndUpdate(
    { _id: customerId, shopId, ...condition },
    { $inc: { balancePaise: effectPaise, ledgerSeq: 1 } },
    { session, returnDocument: "after" }
  );
  if (!customer) return null;
  const [saved] = await LedgerEntry.create(
    [{ shopId, customerId, seq: customer.ledgerSeq, amountPaise: Math.abs(effectPaise), effectPaise, balanceAfterPaise: customer.balancePaise, createdAt: new Date(), ...entry }],
    { session }
  );
  return { customer, entry: saved };
}

/** One shop's next running number of a kind ("customerSeq", "paymentSeq"). */
export async function nextNumber(Counter, shopId, field, session) {
  const counter = await Counter.findOneAndUpdate({ shopId }, { $inc: { [field]: 1 } }, { session, returnDocument: "after" });
  return counter[field];
}

export async function ensureCounter(Counter, shopId) {
  try {
    await Counter.updateOne({ shopId }, { $setOnInsert: { seq: 0 } }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err; // another request created it first
  }
}

/**
 * Money moving between the shop and a customer outside a sale:
 *  - "repayment": the customer pays what they owe (never more than that);
 *  - "balance_refund": the shop hands back what it owes the customer (never more than that).
 * Nothing is verified with a bank. Returns { entry, customer, repeated }.
 */
export async function recordMoney({ models, runTransaction, auth, customerId, type, requestId, method, amountPaise, reference }) {
  const { Customer, LedgerEntry, Counter } = models;
  const { shopId, user } = auth;
  const repayment = type === "repayment";

  const replay = async (existing) => {
    const same = String(existing.customerId) === String(customerId) && existing.type === type && existing.amountPaise === amountPaise && existing.method === method && existing.reference === reference;
    if (!same) throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "A different payment was already recorded with this request.");
    return { entry: existing, customer: await Customer.findOne({ _id: customerId, shopId }), repeated: true };
  };

  const existing = await LedgerEntry.findOne({ shopId, requestId });
  if (existing) return replay(existing);
  await ensureCounter(Counter, shopId);

  try {
    return await runTransaction(async (session) => {
      const options = { session };
      const done = await LedgerEntry.findOne({ shopId, requestId }, null, options);
      if (done) return replay(done);

      const customer = await Customer.findOne({ _id: customerId, shopId }, null, options);
      if (!customer) throw new CheckoutError(404, "NOT_FOUND", "Customer not found.");
      // What can still move in this direction.
      const open = Math.max(0, repayment ? customer.balancePaise : -customer.balancePaise);
      if (amountPaise > open) {
        throw new CheckoutError(
          409,
          repayment ? "EXCEEDS_BALANCE" : "EXCEEDS_ADVANCE",
          repayment ? `Only ₹${fromPaise(open)} is outstanding.` : `The shop owes this customer only ₹${fromPaise(open)}.`,
          { available: fromPaise(open) }
        );
      }
      const number = paymentNumberLabel(await nextNumber(Counter, shopId, "paymentSeq", session));
      const posted = await postEntry(models, session, {
        shopId,
        customerId,
        type,
        effectPaise: repayment ? -amountPaise : amountPaise,
        number,
        method,
        reference,
        description: repayment ? "Payment received" : "Money returned to customer",
        recordedBy: { userId: user._id, name: user.name },
        requestId
      });
      return { ...posted, repeated: false };
    });
  } catch (err) {
    if (err.code === 11000) {
      const winner = await LedgerEntry.findOne({ shopId, requestId });
      if (winner) return replay(winner);
    }
    throw err;
  }
}

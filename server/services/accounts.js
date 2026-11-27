// Shared by the customer khata and the supplier ledger: statements, and audited corrections
// (including opening balances). A correction is a new entry; nothing is ever edited.
import { localDayRange } from "./businessDay.js";
import { CheckoutError } from "./checkout.js";
import { isDate } from "./period.js";
import { fromPaise, toPaise } from "./units.js";

const STATEMENT_LIMIT = 2000;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function validateAdjustmentEntry(body) {
  const errors = {};
  const { requestId, direction, amount, reason } = body && typeof body === "object" ? body : {};
  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  if (direction !== "increase" && direction !== "decrease") errors.direction = "Choose whether the balance goes up or down.";
  const amountPaise = toPaise(amount);
  if (!(amountPaise > 0)) errors.amount = "Enter an amount above 0 with at most 2 decimals.";
  const why = typeof reason === "string" ? reason.trim() : "";
  if (why.length < 3 || why.length > 200) errors.reason = "Give a reason (3 to 200 characters).";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { requestId, effectPaise: direction === "increase" ? amountPaise : -amountPaise, reason: why } };
}

/**
 * Writes one "adjustment" entry. `post(session, entry)` is the ledger's own poster, `Entry` its model,
 * `ownerKey` the field naming whose account it is. Returns { entry, repeated }.
 */
export async function recordAdjustment({ Entry, post, ownerKey, ownerId, runTransaction, auth, requestId, effectPaise, reason }) {
  const { shopId, user } = auth;
  const replay = (existing) => {
    const same = existing.type === "adjustment" && String(existing[ownerKey]) === String(ownerId) && existing.effectPaise === effectPaise && existing.description === reason;
    if (!same) throw new CheckoutError(409, "IDEMPOTENCY_KEY_REUSED", "A different entry was already recorded with this request.");
    return { entry: existing, repeated: true };
  };
  const existing = await Entry.findOne({ shopId, requestId });
  if (existing) return replay(existing);
  try {
    return await runTransaction(async (session) => {
      const done = await Entry.findOne({ shopId, requestId }, null, { session });
      if (done) return replay(done);
      const posted = await post(session, { shopId, [ownerKey]: ownerId, type: "adjustment", effectPaise, description: reason, recordedBy: { userId: user._id, name: user.name }, requestId });
      if (!posted) throw new CheckoutError(404, "NOT_FOUND", "Account not found.");
      return { entry: posted.entry, repeated: false };
    });
  } catch (err) {
    if (err.code === 11000) {
      const winner = await Entry.findOne({ shopId, requestId });
      if (winner) return replay(winner);
    }
    throw err;
  }
}

/** Opening balance, the period's entries with running balance, and the closing balance; or { error }. */
export async function buildStatement(Entry, scope, { from, to }, timeZone) {
  for (const value of [from, to]) if (value && !isDate(value)) return { error: "Use a date." };
  if (from && to && from > to) return { error: "The end date is before the start date." };
  const range = {};
  if (from) range.$gte = localDayRange(from, timeZone).start;
  if (to) range.$lt = localDayRange(to, timeZone).end;
  const previous = from ? await Entry.findOne({ ...scope, createdAt: { $lt: range.$gte } }).sort({ seq: -1 }).lean() : null;
  const entries = await Entry.find({ ...scope, ...((from || to) && { createdAt: range }) }).sort({ seq: 1 }).limit(STATEMENT_LIMIT + 1).lean();
  if (entries.length > STATEMENT_LIMIT) return { error: "Too many entries for one statement. Choose a shorter period." };

  const opening = previous?.balanceAfterPaise ?? 0;
  return {
    entries,
    from: from || null,
    to: to || null,
    opening: fromPaise(opening),
    closing: fromPaise(entries.length ? entries.at(-1).balanceAfterPaise : opening),
    /** Sum of amounts by entry type; adjustments keep their sign. */
    sum: (type) => fromPaise(entries.filter((e) => e.type === type).reduce((total, e) => total + (type === "adjustment" ? e.effectPaise : e.amountPaise), 0))
  };
}

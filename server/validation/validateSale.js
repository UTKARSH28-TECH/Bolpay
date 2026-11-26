// The server never trusts the browser: every field is checked and money is recalculated.
// This module does NOT interpret speech or match products (that stays in the frontend NLP layer).

export const SAVEABLE_DECISIONS = ["accept", "confirmed"];
const MAX_ITEMS = 50;
const MAX_QUANTITY = 1000;

const round2 = (n) => Math.round(n * 100) / 100;
const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isMoney = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isOptionalScore = (v) => v === undefined || v === null || (typeof v === "number" && v >= 0 && v <= 1 + 1e-6);

/**
 * Returns { ok: true, sale } with server-recomputed subtotals/total,
 * or { ok: false, errors: [...] } describing what is wrong.
 */
export function validateSale(body) {
  const errors = [];
  if (!body || typeof body !== "object") return { ok: false, errors: ["Request body must be a JSON object."] };

  if (!isNonEmptyString(body.transcript)) errors.push("transcript is required.");
  if (!Array.isArray(body.items) || body.items.length === 0) {
    errors.push("items must be a non-empty array.");
    return { ok: false, errors };
  }
  if (body.items.length > MAX_ITEMS) errors.push(`items cannot contain more than ${MAX_ITEMS} entries.`);

  const items = [];
  body.items.slice(0, MAX_ITEMS).forEach((raw, i) => {
    const at = `items[${i}]`;
    if (!raw || typeof raw !== "object") return errors.push(`${at} must be an object.`);

    if (!isNonEmptyString(raw.productName)) errors.push(`${at}.productName is required.`);
    if (!isNonEmptyString(raw.productId)) errors.push(`${at}.productId is required (unresolved items cannot be saved).`);
    if (!Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > MAX_QUANTITY)
      errors.push(`${at}.quantity must be a whole number between 1 and ${MAX_QUANTITY}.`);
    if (!isMoney(raw.unitPrice)) errors.push(`${at}.unitPrice must be a number >= 0.`);
    if (!isMoney(raw.subtotal)) errors.push(`${at}.subtotal must be a number >= 0.`);
    if (!SAVEABLE_DECISIONS.includes(raw.decision))
      errors.push(`${at}.decision must be "accept" or "confirmed" (review/unresolved items must be confirmed first).`);
    for (const key of ["levenshteinScore", "tfidfScore", "combinedScore"]) {
      if (!isOptionalScore(raw[key])) errors.push(`${at}.${key} must be between 0 and 1.`);
    }

    if (isMoney(raw.unitPrice) && Number.isInteger(raw.quantity) && isMoney(raw.subtotal)) {
      const expected = round2(raw.quantity * raw.unitPrice);
      if (round2(raw.subtotal) !== expected) errors.push(`${at}.subtotal (${raw.subtotal}) does not equal quantity x unitPrice (${expected}).`);
      items.push({
        productId: raw.productId,
        productName: raw.productName?.trim(),
        quantity: raw.quantity,
        unitPrice: raw.unitPrice,
        subtotal: expected, // server-calculated
        matchedAlias: raw.matchedAlias ?? null,
        levenshteinScore: raw.levenshteinScore ?? null,
        tfidfScore: raw.tfidfScore ?? null,
        combinedScore: raw.combinedScore ?? null,
        decision: raw.decision
      });
    }
  });

  if (!isMoney(body.total)) errors.push("total must be a number >= 0.");
  if (errors.length > 0) return { ok: false, errors };

  const total = round2(items.reduce((sum, it) => sum + it.subtotal, 0));
  if (round2(body.total) !== total) return { ok: false, errors: [`total (${body.total}) does not match the sum of item subtotals (${total}).`] };

  return { ok: true, sale: { transcript: body.transcript.trim(), items, total } };
}

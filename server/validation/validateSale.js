// Shape of a sale request. The browser says WHICH products and HOW MUCH; it never sets a price.
// Prices, totals and product rules are applied by services/saleBuilder.js.
import mongoose from "mongoose";
import { toMilli, UNITS } from "../services/units.js";

export const SAVEABLE_DECISIONS = ["accept", "confirmed"];
export const MAX_ITEMS = 50;
const MAX_TRANSCRIPT = 500;
const SCORES = ["levenshteinScore", "tfidfScore", "combinedScore"];

const isOptionalScore = (v) => v === undefined || v === null || (typeof v === "number" && v >= 0 && v <= 1 + 1e-6);

/** Returns { ok: true, sale } or { ok: false, errors: [...] }. */
export function validateSale(body) {
  if (!body || typeof body !== "object") return { ok: false, errors: ["Request body must be a JSON object."] };
  const errors = [];
  const { idempotencyKey, transcript = "", items } = body;

  if (!(typeof idempotencyKey === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))) {
    errors.push("idempotencyKey is required (8 to 64 letters, numbers, - or _).");
  }
  if (typeof transcript !== "string" || transcript.length > MAX_TRANSCRIPT) {
    errors.push(`transcript must be text of up to ${MAX_TRANSCRIPT} characters.`);
  }
  if (!Array.isArray(items) || items.length === 0) {
    errors.push("items must be a non-empty array.");
    return { ok: false, errors };
  }
  if (items.length > MAX_ITEMS) errors.push(`items cannot contain more than ${MAX_ITEMS} entries.`);

  const lines = [];
  items.slice(0, MAX_ITEMS).forEach((raw, i) => {
    const at = `items[${i}]`;
    if (!raw || typeof raw !== "object") return errors.push(`${at} must be an object.`);
    const { productId, quantity, unit, expectedUnitPrice, matchedAlias, decision = "confirmed" } = raw;

    if (typeof productId !== "string" || !mongoose.isValidObjectId(productId)) errors.push(`${at}.productId is required.`);
    if (!Object.hasOwn(UNITS, unit)) errors.push(`${at}.unit is not a known unit.`);
    else if (!(toMilli(quantity, unit) > 0)) errors.push(`${at}.quantity must be above 0 and valid for ${unit}.`);
    if (expectedUnitPrice !== undefined && !(typeof expectedUnitPrice === "number" && expectedUnitPrice >= 0)) {
      errors.push(`${at}.expectedUnitPrice must be a number >= 0.`);
    }
    if (!SAVEABLE_DECISIONS.includes(decision)) errors.push(`${at}.decision must be "accept" or "confirmed".`);
    if (matchedAlias !== undefined && matchedAlias !== null && (typeof matchedAlias !== "string" || matchedAlias.length > 100)) {
      errors.push(`${at}.matchedAlias must be short text.`);
    }
    for (const key of SCORES) if (!isOptionalScore(raw[key])) errors.push(`${at}.${key} must be between 0 and 1.`);

    lines.push({
      productId,
      quantity,
      unit,
      expectedUnitPrice,
      match: {
        matchedAlias: matchedAlias ?? null,
        levenshteinScore: raw.levenshteinScore ?? null,
        tfidfScore: raw.tfidfScore ?? null,
        combinedScore: raw.combinedScore ?? null,
        decision
      }
    });
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, sale: { idempotencyKey, transcript: transcript.trim(), lines } };
}

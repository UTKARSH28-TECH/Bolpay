// Shape of a sale request. The browser says WHICH products and HOW MUCH; it never sets a price.
// Prices, totals and product rules are applied by services/saleBuilder.js.
import mongoose from "mongoose";
import { toMilli, toPaise, UNITS } from "../services/units.js";

export const SAVEABLE_DECISIONS = ["accept", "confirmed"];
export const MAX_ITEMS = 50;
const MAX_TRANSCRIPT = 500;
export const MONEY_METHODS = ["cash", "upi", "card"]; // money actually handed over
export const PAYMENT_METHODS = [...MONEY_METHODS, "credit"]; // "credit" goes on the customer's khata
const MAX_REFERENCE = 40;

/** { type, valueHundredths }, or null for no discount. Problems are added to `errors`. */
function readDiscount(raw, errors) {
  if (raw === undefined || raw === null) return null;
  const { type, value } = typeof raw === "object" ? raw : {};
  if (type !== "amount" && type !== "percent") {
    errors.push('discount.type must be "amount" or "percent".');
    return null;
  }
  const hundredths = toPaise(value); // two decimals at most, for rupees and for percent
  if (hundredths === null || (type === "percent" && value >= 100)) {
    errors.push(type === "percent" ? "discount.value must be from 0 to below 100, with 2 decimals at most." : "discount.value must be 0 or more, with 2 decimals at most.");
    return null;
  }
  return hundredths === 0 ? null : { type, valueHundredths: hundredths };
}

function readPayments(raw, errors) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > PAYMENT_METHODS.length) {
    errors.push("payments must list how the bill was paid.");
    return [];
  }
  const payments = [];
  raw.forEach((entry, i) => {
    const at = `payments[${i}]`;
    const { method, amount, reference = "", received } = entry && typeof entry === "object" ? entry : {};
    if (!PAYMENT_METHODS.includes(method)) return errors.push(`${at}.method must be cash, upi, card or credit.`);
    if (payments.some((p) => p.method === method)) return errors.push(`${at}: ${method} is listed twice.`);
    const amountPaise = toPaise(amount);
    if (!(amountPaise > 0)) return errors.push(`${at}.amount must be above 0 with 2 decimals at most.`);
    if (typeof reference !== "string" || reference.trim().length > MAX_REFERENCE) {
      return errors.push(`${at}.reference must be up to ${MAX_REFERENCE} characters.`);
    }
    // A UPI payment is never assumed: the shopkeeper has to say the money arrived.
    if (method === "upi" && received !== true) return errors.push(`${at}: mark the UPI payment as received first.`);
    payments.push({ method, amountPaise, reference: reference.trim() });
  });
  return payments;
}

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

  const discount = readDiscount(body.discount, errors);
  const payments = readPayments(body.payments, errors);
  const { customerId } = body;
  if (customerId !== undefined && customerId !== null && !(typeof customerId === "string" && mongoose.isValidObjectId(customerId))) {
    errors.push("customerId is not valid.");
  } else if (!customerId && payments.some((p) => p.method === "credit")) {
    errors.push("Choose a customer to sell on credit.");
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, sale: { idempotencyKey, transcript: transcript.trim(), lines, discount, payments, ...(customerId && { customerId }) } };
}

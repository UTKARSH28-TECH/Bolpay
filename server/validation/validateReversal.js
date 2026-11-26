// Shapes of reversal and refund requests.
import { toPaise } from "../services/units.js";
import { PAYMENT_METHODS } from "./validateSale.js";

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const text = (value) => (typeof value === "string" ? value.trim() : null);

export function validateReversal(body) {
  const errors = {};
  const { requestId, reason } = body && typeof body === "object" ? body : {};
  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  const why = text(reason);
  if (!why || why.length < 3 || why.length > 200) errors.reason = "Give a reason (3 to 200 characters).";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { requestId, reason: why } };
}

export function validateRefund(body) {
  const errors = {};
  const { requestId, method, amount, reference = "" } = body && typeof body === "object" ? body : {};
  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  if (!PAYMENT_METHODS.includes(method)) errors.method = "Choose cash, UPI or card.";
  const amountPaise = toPaise(amount);
  if (!(amountPaise > 0)) errors.amount = "Enter an amount above 0 with at most 2 decimals.";
  const note = text(reference);
  if (note === null || note.length > 80) errors.reference = "Use up to 80 characters.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { requestId, method, amountPaise, reference: note } };
}

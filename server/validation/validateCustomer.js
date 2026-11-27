// Customer details, and money received from or returned to a customer.
import { CUSTOMER_STATUSES } from "../models/Customer.js";
import { toPaise } from "../services/units.js";
import { MONEY_METHODS } from "./validateSale.js";

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function validateCustomer(body) {
  const errors = {};
  const source = body && typeof body === "object" ? body : {};
  const text = (key, max) => {
    const raw = source[key];
    if (raw === undefined || raw === null) return "";
    if (typeof raw !== "string" || raw.trim().length > max) {
      errors[key] = `Use up to ${max} characters.`;
      return "";
    }
    return raw.trim();
  };
  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (name.length < 2 || name.length > 80) errors.name = "Enter the customer's name (2 to 80 characters).";
  const phone = text("phone", 20).replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{8,15}$/.test(phone)) errors.phone = "Enter a phone number with 8 to 15 digits.";
  const status = source.status ?? "active";
  if (!CUSTOMER_STATUSES.includes(status)) errors.status = "Choose active or inactive.";
  // Listed field by field: a balance, code or shop sent by the browser is never read.
  const value = { name, phone, address: text("address", 200), notes: text("notes", 300), status };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function validateMoney(body) {
  const errors = {};
  const { requestId, method, amount, reference = "" } = body && typeof body === "object" ? body : {};
  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  if (!MONEY_METHODS.includes(method)) errors.method = "Choose cash, UPI or card.";
  const amountPaise = toPaise(amount);
  if (!(amountPaise > 0)) errors.amount = "Enter an amount above 0 with at most 2 decimals.";
  const note = typeof reference === "string" ? reference.trim() : null;
  if (note === null || note.length > 80) errors.reference = "Use up to 80 characters.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { requestId, method, amountPaise, reference: note } };
}

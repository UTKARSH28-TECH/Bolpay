// Shapes of supplier, purchase and supplier-money requests. The browser says what was bought, how
// much and at what price; every total and balance is calculated by the server.
import mongoose from "mongoose";
import { SUPPLIER_STATUSES } from "../models/Supplier.js";
import { SUPPLIER_METHODS } from "../models/SupplierEntry.js";
import { toMilli, toPaise, UNITS } from "../services/units.js";
import { isEmail } from "./validateAccount.js";

export const MAX_PURCHASE_LINES = 100;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

const reader = (source, errors) => (key, max) => {
  const raw = source[key];
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string" || raw.trim().length > max) {
    errors[key] = `Use up to ${max} characters.`;
    return "";
  }
  return raw.trim();
};
const result = (errors, value) => (Object.keys(errors).length ? { ok: false, errors } : { ok: true, value });
const object = (body) => (body && typeof body === "object" ? body : {});

export function validateSupplier(body) {
  const errors = {};
  const source = object(body);
  const text = reader(source, errors);
  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (name.length < 2 || name.length > 100) errors.name = "Enter the supplier's name (2 to 100 characters).";
  const phone = text("phone", 20).replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{8,15}$/.test(phone)) errors.phone = "Enter a phone number with 8 to 15 digits.";
  const email = text("email", 254).toLowerCase();
  if (email && !isEmail(email)) errors.email = "Enter a valid email address.";
  // Shape only. No tax is calculated and the number is not checked with any authority.
  const gstin = text("gstin", 20).toUpperCase().replace(/\s/g, "");
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) errors.gstin = "A GSTIN has 15 letters and digits.";
  const status = source.status ?? "active";
  if (!SUPPLIER_STATUSES.includes(status)) errors.status = "Choose active or inactive.";
  return result(errors, { name, phone, email, gstin, address: text("address", 200), notes: text("notes", 300), status });
}

export function validateSupplierMoney(body) {
  const errors = {};
  const { requestId, method, amount, reference = "" } = object(body);
  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  if (!SUPPLIER_METHODS.includes(method)) errors.method = "Choose cash, UPI or bank transfer.";
  const amountPaise = toPaise(amount);
  if (!(amountPaise > 0)) errors.amount = "Enter an amount above 0 with at most 2 decimals.";
  const note = typeof reference === "string" ? reference.trim() : null;
  if (note === null || note.length > 80) errors.reference = "Use up to 80 characters.";
  return result(errors, { requestId, method, amountPaise, reference: note });
}

const isDate = (t) => typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t);

/** `today` is the shop's current date, so a purchase cannot be dated in the future. */
export function validatePurchase(body, today) {
  const errors = {};
  const source = object(body);
  const text = reader(source, errors);
  const { requestId, supplierId, purchaseDate, items, discount, payments = [] } = source;

  if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) errors.requestId = "A request id is required.";
  if (!(typeof supplierId === "string" && mongoose.isValidObjectId(supplierId))) errors.supplierId = "Choose a supplier.";
  if (!isDate(purchaseDate)) errors.purchaseDate = "Enter the purchase date.";
  else if (purchaseDate > today) errors.purchaseDate = "The purchase date cannot be in the future.";
  const invoiceNumber = text("invoiceNumber", 40);
  const notes = text("notes", 300);

  const lines = [];
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_PURCHASE_LINES) {
    errors.items = `Add between 1 and ${MAX_PURCHASE_LINES} products.`;
  } else {
    items.forEach((raw, i) => {
      const { productId, quantity, unit, unitCost } = object(raw);
      const unitCostPaise = toPaise(unitCost);
      if (typeof productId !== "string" || !mongoose.isValidObjectId(productId)) errors[`items.${i}`] = "Choose a product.";
      else if (!Object.hasOwn(UNITS, unit) || !(toMilli(quantity, unit) > 0)) errors[`items.${i}`] = "Enter a quantity that fits the unit.";
      else if (unitCostPaise === null) errors[`items.${i}`] = "Enter a price of 0 or more with at most 2 decimals.";
      else lines.push({ productId, quantity, unit, unitCostPaise });
    });
  }

  let reduction = null;
  if (discount !== undefined && discount !== null) {
    const { type, value } = object(discount);
    const hundredths = toPaise(value);
    if ((type !== "amount" && type !== "percent") || hundredths === null || (type === "percent" && value >= 100)) errors.discount = "Enter a discount below the purchase amount.";
    else if (hundredths > 0) reduction = { type, valueHundredths: hundredths };
  }

  const paid = [];
  if (!Array.isArray(payments) || payments.length > SUPPLIER_METHODS.length) errors.payments = "Check the payments.";
  else {
    for (const entry of payments) {
      const { method, amount, reference = "" } = object(entry);
      const amountPaise = toPaise(amount);
      if (!SUPPLIER_METHODS.includes(method) || paid.some((p) => p.method === method) || !(amountPaise > 0) || typeof reference !== "string" || reference.trim().length > 80) {
        errors.payments = "Each payment needs its own method (cash, UPI or bank) and an amount above 0.";
        break;
      }
      paid.push({ method, amountPaise, reference: reference.trim() });
    }
  }

  return result(errors, { requestId, supplierId, purchaseDate, invoiceNumber, notes, lines, discount: reduction, payments: paid });
}

// Searching a shop's past sales. Everything is filtered and paged by the database.
import mongoose from "mongoose";
import { localDayRange } from "./businessDay.js";
import { saleNumberLabel } from "./checkout.js";
import { fromPaise, toPaise } from "./units.js";

export const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const METHODS = ["cash", "upi", "card", "credit", "split"];
const STATUSES = ["completed", "reversed"];

const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) && new Date(`${text}T00:00:00Z`).toISOString().startsWith(text);

/** { query } or { errors }. Values that are not single short strings are refused. */
export function parseHistoryQuery(raw) {
  const errors = {};
  const text = {};
  for (const key of ["number", "from", "to", "method", "status", "amount", "customer", "page", "limit"]) {
    const value = raw[key];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || value.length > 30) errors[key] = "Invalid value.";
    else text[key] = value.trim();
  }

  const query = { page: 1, limit: PAGE_SIZE };
  if (text.number) {
    const digits = /^(?:s-?)?(\d{1,9})$/i.exec(text.number)?.[1];
    if (!digits) errors.number = "Enter a receipt number such as S-000012 or 12.";
    else query.saleNumber = saleNumberLabel(Number(digits));
  }
  for (const key of ["from", "to"]) {
    if (!text[key]) continue;
    if (!isDate(text[key])) errors[key] = "Use a date.";
    else query[key] = text[key];
  }
  if (query.from && query.to && query.from > query.to) errors.to = "The end date is before the start date.";
  if (text.method) {
    if (!METHODS.includes(text.method)) errors.method = "Unknown payment method.";
    else query.method = text.method;
  }
  if (text.status) {
    if (!STATUSES.includes(text.status)) errors.status = "Unknown status.";
    else query.status = text.status;
  }
  if (text.amount) {
    const paise = /^\d{1,8}(\.\d{1,2})?$/.test(text.amount) ? toPaise(Number(text.amount)) : null;
    if (paise === null) errors.amount = "Enter an amount such as 58.50.";
    else query.amountPaise = paise;
  }
  if (text.customer) {
    if (!/^[a-f0-9]{24}$/i.test(text.customer)) errors.customer = "Unknown customer.";
    else query.customerId = text.customer;
  }
  for (const [key, max] of [["page", 100_000], ["limit", MAX_PAGE_SIZE]]) {
    if (text[key] === undefined) continue;
    const value = Number(text[key]);
    if (!Number.isInteger(value) || value < 1 || value > max) errors[key] = "Invalid value.";
    else query[key] = value;
  }
  return Object.keys(errors).length ? { errors } : { query };
}

export function historyFilter(query, timeZone) {
  const and = [];
  if (query.saleNumber) and.push({ saleNumber: query.saleNumber });
  if (query.customerId) and.push({ "customer.customerId": new mongoose.Types.ObjectId(query.customerId) });
  if (query.from || query.to) {
    const range = {};
    if (query.from) range.$gte = localDayRange(query.from, timeZone).start;
    if (query.to) range.$lt = localDayRange(query.to, timeZone).end;
    and.push({ confirmedAt: range });
  }
  if (query.method === "split") and.push({ "payments.1": { $exists: true } });
  else if (query.method) and.push({ "payments.method": query.method }); // includes split bills with this method
  if (query.status === "reversed") and.push({ status: "reversed" });
  if (query.status === "completed") and.push({ status: { $ne: "reversed" } }); // older sales have no status
  if (query.amountPaise !== undefined) {
    and.push({ $or: [{ totalPaise: query.amountPaise }, { totalPaise: { $exists: false }, total: fromPaise(query.amountPaise) }] });
  }
  return and.length ? { $and: and } : {};
}

const row = (doc) => ({
  id: String(doc._id),
  ...(doc.saleNumber && { saleNumber: doc.saleNumber }),
  confirmedAt: doc.confirmedAt,
  total: doc.total,
  discount: doc.discount?.amountPaise ? fromPaise(doc.discount.amountPaise) : 0,
  payments: (doc.payments ?? []).map((p) => ({ method: p.method, amount: fromPaise(p.amountPaise) })),
  status: doc.status ?? "completed",
  beforeCheckout: !doc.status,
  refunded: fromPaise(doc.refundedPaise ?? 0),
  ...(doc.customer?.name && { customerName: doc.customer.name }),
  itemCount: doc.items.length,
  itemNames: doc.items.slice(0, 3).map((i) => i.productName)
});

/** `sales` is a shop-scoped Transaction accessor. */
export async function searchSales(sales, query, timeZone) {
  const filter = historyFilter(query, timeZone);
  const fields = { saleNumber: 1, confirmedAt: 1, total: 1, discount: 1, payments: 1, status: 1, refundedPaise: 1, "customer.name": 1, "items.productName": 1 };
  const [docs, total] = await Promise.all([
    sales.find(filter, fields).sort({ confirmedAt: -1, _id: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    sales.count(filter)
  ]);
  return { sales: docs.map(row), total, page: query.page, limit: query.limit };
}

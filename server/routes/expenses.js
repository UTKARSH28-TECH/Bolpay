// Shop expenses. Owner only. Mounted behind authenticate + requireShop. Nothing is deleted.
import { createHash } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { EXPENSE_CATEGORIES, EXPENSE_METHODS } from "../models/Expense.js";
import { getBusinessDate } from "../services/businessDay.js";
import { ensureCounter, nextNumber } from "../services/ledger.js";
import { isDate } from "../services/period.js";
import { fromPaise, toPaise } from "../services/units.js";

const PAGE_SIZE = 20;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const FIELDS = ["category", "amountPaise", "date", "description", "method", "supplierId", "vendorName", "notes"];

export function validateExpense(body, today) {
  const errors = {};
  const source = body && typeof body === "object" ? body : {};
  const text = (key, max) => {
    const raw = source[key] ?? "";
    if (typeof raw !== "string" || raw.trim().length > max) {
      errors[key] = `Use up to ${max} characters.`;
      return "";
    }
    return raw.trim();
  };
  const amountPaise = toPaise(source.amount);
  if (!(amountPaise > 0)) errors.amount = "Enter an amount above 0 with at most 2 decimals.";
  if (!EXPENSE_CATEGORIES.includes(source.category)) errors.category = "Choose a category.";
  if (!EXPENSE_METHODS.includes(source.method)) errors.method = "Choose how it was paid.";
  if (!isDate(source.date)) errors.date = "Enter the date.";
  else if (source.date > today) errors.date = "The date cannot be in the future.";
  const description = text("description", 120);
  if (!errors.description && description.length < 2) errors.description = "Say what it was for.";
  const { supplierId } = source;
  if (supplierId && !(typeof supplierId === "string" && mongoose.isValidObjectId(supplierId))) errors.supplierId = "Unknown supplier.";
  const value = {
    category: source.category,
    amountPaise,
    date: source.date,
    description,
    method: source.method,
    supplierId: supplierId || null,
    vendorName: text("vendorName", 100),
    notes: text("notes", 300)
  };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export const publicExpense = (e) => ({
  id: String(e._id),
  number: e.number,
  category: e.category,
  amount: fromPaise(e.amountPaise),
  date: e.date,
  description: e.description,
  method: e.method,
  supplierId: e.supplierId ? String(e.supplierId) : "",
  vendorName: e.vendorName ?? "",
  notes: e.notes ?? "",
  status: e.status,
  createdBy: e.createdBy?.name ?? "",
  createdAt: e.createdAt,
  revision: e.revision,
  cancellation: e.cancellation?.at ? { reason: e.cancellation.reason, at: e.cancellation.at, by: e.cancellation.by?.name ?? "" } : null,
  history: (e.history ?? []).map((h) => ({
    replacedAt: h.replacedAt,
    replacedBy: h.replacedBy?.name ?? "",
    amount: fromPaise(h.previous.amountPaise),
    date: h.previous.date,
    category: h.previous.category,
    description: h.previous.description
  }))
});

const invalid = (res, fields) => res.status(400).json({ success: false, error: Object.values(fields)[0], fields });
const missing = (res) => res.status(404).json({ success: false, error: "Expense not found." });
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createExpensesRouter({ Expense, Supplier, Counter, timeZone }) {
  const router = Router();
  router.use((req, res, next) => (req.auth.role === "owner" ? next() : res.status(403).json({ success: false, error: "Only the shop owner can see and record expenses." })));
  const todayOf = (req) => getBusinessDate(new Date(), req.auth.timeZone ?? timeZone);
  const load = async (req) => mongoose.isValidObjectId(req.params.id) && (await Expense.findOne({ _id: req.params.id, shopId: req.auth.shopId }));

  /** The linked supplier must belong to this shop; its name becomes the vendor name when none is typed. */
  const withSupplier = async (shopId, value) => {
    if (!value.supplierId) return value;
    const supplier = await Supplier.findOne({ _id: value.supplierId, shopId });
    return supplier ? { ...value, vendorName: value.vendorName || supplier.name } : null;
  };

  router.get("/", async (req, res) => {
    const query = {};
    for (const key of ["from", "to", "category", "q", "status", "page"]) {
      const value = req.query[key];
      if (value === undefined || value === "") continue;
      if (typeof value !== "string" || value.length > 60) return invalid(res, { [key]: "Invalid value." });
      query[key] = value.trim();
    }
    for (const key of ["from", "to"]) if (query[key] && !isDate(query[key])) return invalid(res, { [key]: "Use a date." });
    if (query.from && query.to && query.from > query.to) return invalid(res, { to: "The end date is before the start date." });
    if (query.category && !EXPENSE_CATEGORIES.includes(query.category)) return invalid(res, { category: "Unknown category." });
    const status = query.status ?? "active";
    if (!["active", "cancelled", "all"].includes(status)) return invalid(res, { status: "Unknown status." });
    const page = query.page === undefined ? 1 : /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : null;
    if (page === null) return invalid(res, { page: "Invalid page." });

    const filter = {
      shopId: req.auth.shopId,
      ...(status !== "all" && { status }),
      ...(query.category && { category: query.category }),
      ...((query.from || query.to) && { date: { ...(query.from && { $gte: query.from }), ...(query.to && { $lte: query.to }) } })
    };
    if (query.q) {
      const match = new RegExp(escapeRegex(query.q), "i");
      filter.$or = [{ description: match }, { vendorName: match }, { number: match }, { notes: match }];
    }
    const today = todayOf(req);
    const sum = async (extra) => {
      const [row] = await Expense.aggregate([{ $match: { ...extra, shopId: req.auth.shopId, status: "active" } }, { $group: { _id: null, paise: { $sum: "$amountPaise" } } }]);
      return fromPaise(row?.paise ?? 0);
    };
    const [found, total, byCategory, todayTotal, monthTotal] = await Promise.all([
      Expense.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE),
      Expense.countDocuments(filter),
      Expense.aggregate([{ $match: { ...filter, status: "active" } }, { $group: { _id: "$category", paise: { $sum: "$amountPaise" } } }, { $sort: { paise: -1 } }]),
      sum({ date: today }),
      sum({ date: { $gte: `${today.slice(0, 8)}01`, $lte: today } })
    ]);
    res.json({
      success: true,
      expenses: found.map(publicExpense),
      total,
      page,
      limit: PAGE_SIZE,
      filteredAmount: fromPaise(byCategory.reduce((s, c) => s + c.paise, 0)),
      byCategory: byCategory.map((c) => ({ category: c._id, amount: fromPaise(c.paise) })),
      todayAmount: todayTotal,
      monthAmount: monthTotal,
      today
    });
  });

  router.post("/", async (req, res) => {
    const { requestId } = req.body ?? {};
    if (!(typeof requestId === "string" && REQUEST_ID.test(requestId))) return invalid(res, { requestId: "A request id is required." });
    const input = validateExpense(req.body, todayOf(req));
    if (!input.ok) return invalid(res, input.errors);
    const { shopId, user } = req.auth;
    const hash = createHash("sha256").update(JSON.stringify(FIELDS.map((f) => input.value[f]))).digest("hex");
    const replay = (existing) =>
      existing.requestHash === hash
        ? res.status(200).json({ success: true, repeated: true, expense: publicExpense(existing) })
        : res.status(409).json({ success: false, code: "IDEMPOTENCY_KEY_REUSED", error: "An earlier version of this expense was already saved." });
    const existing = await Expense.findOne({ shopId, requestId });
    if (existing) return replay(existing);
    const value = await withSupplier(shopId, input.value);
    if (!value) return invalid(res, { supplierId: "Unknown supplier." });
    await ensureCounter(Counter, shopId);
    const number = `EXP-${String(await nextNumber(Counter, shopId, "expenseSeq")).padStart(6, "0")}`;
    try {
      const expense = await Expense.create({ ...value, shopId, number, createdBy: { userId: user._id, name: user.name }, requestId, requestHash: hash });
      res.status(201).json({ success: true, expense: publicExpense(expense) });
    } catch (err) {
      const winner = err.code === 11000 && (await Expense.findOne({ shopId, requestId }));
      if (winner) return replay(winner);
      throw err;
    }
  });

  router.get("/:id", async (req, res) => {
    const expense = await load(req);
    if (!expense) return missing(res);
    res.json({ success: true, expense: publicExpense(expense) });
  });

  // A correction keeps the replaced values. `revision` stops two edits overwriting each other.
  router.put("/:id", async (req, res) => {
    const expense = await load(req);
    if (!expense) return missing(res);
    if (expense.status !== "active") return res.status(409).json({ success: false, error: "A cancelled expense cannot be changed." });
    const input = validateExpense(req.body, todayOf(req));
    if (!input.ok) return invalid(res, input.errors);
    const value = await withSupplier(req.auth.shopId, input.value);
    if (!value) return invalid(res, { supplierId: "Unknown supplier." });
    const previous = Object.fromEntries(FIELDS.map((f) => [f, expense[f]]));
    const updated = await Expense.findOneAndUpdate(
      { _id: expense._id, shopId: req.auth.shopId, status: "active", revision: Number.isInteger(req.body.revision) ? req.body.revision : expense.revision },
      { $set: value, $inc: { revision: 1 }, $push: { history: { replacedAt: new Date(), replacedBy: { userId: req.auth.user._id, name: req.auth.user.name }, previous } } },
      { returnDocument: "after", runValidators: true }
    );
    if (!updated) return res.status(409).json({ success: false, code: "CHANGED", error: "This expense was changed meanwhile. Reload and try again." });
    res.json({ success: true, expense: publicExpense(updated) });
  });

  router.post("/:id/cancel", async (req, res) => {
    const expense = await load(req);
    if (!expense) return missing(res);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < 3 || reason.length > 200) return invalid(res, { reason: "Give a reason (3 to 200 characters)." });
    const updated = await Expense.findOneAndUpdate(
      { _id: expense._id, shopId: req.auth.shopId, status: "active" },
      { $set: { status: "cancelled", cancellation: { reason, at: new Date(), by: { userId: req.auth.user._id, name: req.auth.user.name } } }, $inc: { revision: 1 } },
      { returnDocument: "after" }
    );
    // Already cancelled: answering with the record makes a repeated press harmless.
    res.json({ success: true, expense: publicExpense(updated ?? (await load(req))) });
  });

  return router;
}

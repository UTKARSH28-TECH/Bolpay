// Customers and their khata. Every query is limited to the signed-in shop. Mounted behind
// authenticate + requireShop. Customers and ledger entries cannot be deleted.
import { Router } from "express";
import mongoose from "mongoose";
import { localDayRange } from "../services/businessDay.js";
import { CheckoutError, mongoTransactions } from "../services/checkout.js";
import { customerCode, ensureCounter, nextNumber, recordMoney } from "../services/ledger.js";
import { fromPaise } from "../services/units.js";
import { validateCustomer, validateMoney } from "../validation/validateCustomer.js";

const PAGE_SIZE = 20;
const STATEMENT_LIMIT = 2000;

export const publicCustomer = (c) => ({
  id: String(c._id),
  code: c.code,
  name: c.name,
  phone: c.phone ?? "",
  address: c.address,
  notes: c.notes,
  status: c.status,
  balance: fromPaise(c.balancePaise), // above 0: owes the shop; below 0: the shop owes them
  createdAt: c.createdAt
});

const publicEntry = (e) => ({
  id: String(e._id),
  type: e.type,
  amount: fromPaise(e.amountPaise),
  effect: fromPaise(e.effectPaise),
  balanceAfter: fromPaise(e.balanceAfterPaise),
  ...(e.saleId && { saleId: String(e.saleId), saleNumber: e.saleNumber }),
  ...(e.number && { number: e.number, method: e.method }),
  reference: e.reference,
  description: e.description,
  recordedBy: e.recordedBy?.name ?? "",
  createdAt: e.createdAt
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const notFound = (res) => res.status(404).json({ success: false, error: "Customer not found." });
const invalid = (res, fields) => res.status(400).json({ success: false, error: Object.values(fields)[0], fields });
const page = (raw) => (raw === undefined ? 1 : /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : null);
const isDate = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t);

export function createCustomersRouter({ Customer, LedgerEntry, Counter, Transaction, runTransaction, timeZone }) {
  const router = Router();
  const models = { Customer, LedgerEntry, Counter };
  const transact = runTransaction ?? ((fn) => mongoTransactions(Transaction.db)(fn));

  const duplicatePhone = async (res, shopId, phone) => {
    const other = await Customer.findOne({ shopId, phone });
    return res.status(409).json({ success: false, code: "DUPLICATE_PHONE", error: `${other?.name ?? "Another customer"} (${other?.code ?? ""}) already has this phone number.`, fields: { phone: "Already used by another customer." } });
  };

  /** Loads the customer of this shop named in the address, or answers 404. */
  const load = async (req, res) => {
    const customer = mongoose.isValidObjectId(req.params.id) && (await Customer.findOne({ _id: req.params.id, shopId: req.auth.shopId }));
    if (!customer) notFound(res);
    return customer;
  };

  router.get("/", async (req, res) => {
    const { q = "", status = "active", due, page: rawPage, limit: rawLimit } = req.query;
    const number = page(rawPage);
    const limit = rawLimit === undefined ? PAGE_SIZE : Number(rawLimit);
    if (typeof q !== "string" || q.length > 80) return invalid(res, { q: "Search is too long." });
    if (!["active", "inactive", "all"].includes(status)) return invalid(res, { status: "Unknown status." });
    if (number === null || !Number.isInteger(limit) || limit < 1 || limit > 50) return invalid(res, { page: "Invalid page." });

    const filter = { shopId: req.auth.shopId, ...(status !== "all" && { status }), ...(due === "true" && { balancePaise: { $gt: 0 } }) };
    const text = q.trim();
    if (text) {
      const match = new RegExp(escapeRegex(text), "i"); // typed text is never treated as a pattern
      const digits = text.replace(/[\s-]/g, "");
      filter.$or = [{ name: match }, { code: match }, ...(/^\+?\d{3,}$/.test(digits) ? [{ phone: new RegExp(escapeRegex(digits)) }] : [])];
    }
    const [customers, total, owed] = await Promise.all([
      Customer.find(filter).collation({ locale: "en", strength: 2 }).sort({ name: 1, _id: 1 }).skip((number - 1) * limit).limit(limit),
      Customer.countDocuments(filter),
      Customer.aggregate([
        { $match: { shopId: req.auth.shopId, balancePaise: { $gt: 0 } } },
        { $group: { _id: null, paise: { $sum: "$balancePaise" }, customers: { $sum: 1 } } }
      ])
    ]);
    res.json({
      success: true,
      customers: customers.map(publicCustomer),
      total,
      page: number,
      limit,
      outstanding: { amount: fromPaise(owed[0]?.paise ?? 0), customers: owed[0]?.customers ?? 0 }
    });
  });

  router.post("/", async (req, res) => {
    const input = validateCustomer(req.body);
    if (!input.ok) return invalid(res, input.errors);
    const { phone, status: _status, ...details } = input.value;
    const { shopId, user } = req.auth;
    if (phone && (await Customer.findOne({ shopId, phone }))) return duplicatePhone(res, shopId, phone);
    await ensureCounter(Counter, shopId);
    const code = customerCode(await nextNumber(Counter, shopId, "customerSeq"));
    try {
      const customer = await Customer.create({ ...details, ...(phone && { phone }), shopId, code, createdBy: user._id });
      res.status(201).json({ success: true, customer: publicCustomer(customer) });
    } catch (err) {
      if (err.code === 11000 && phone) return duplicatePhone(res, shopId, phone);
      throw err;
    }
  });

  router.get("/:id", async (req, res) => {
    const customer = await load(req, res);
    if (customer) res.json({ success: true, timeZone: req.auth.timeZone ?? timeZone, customer: publicCustomer(customer) });
  });

  router.put("/:id", async (req, res) => {
    const customer = await load(req, res);
    if (!customer) return;
    const input = validateCustomer({ ...req.body, status: req.body?.status ?? customer.status });
    if (!input.ok) return invalid(res, input.errors);
    const { phone, ...details } = input.value;
    if (details.status !== customer.status && req.auth.role !== "owner") {
      return res.status(403).json({ success: false, error: "Only the shop owner can deactivate or reactivate a customer." });
    }
    try {
      const updated = await Customer.findOneAndUpdate(
        { _id: customer._id, shopId: req.auth.shopId },
        phone ? { $set: { ...details, phone } } : { $set: details, $unset: { phone: 1 } },
        { returnDocument: "after", runValidators: true }
      );
      res.json({ success: true, customer: publicCustomer(updated) });
    } catch (err) {
      if (err.code === 11000) return duplicatePhone(res, req.auth.shopId, phone);
      throw err;
    }
  });

  // The ledger, newest first. `type` narrows it, for example to repayments.
  router.get("/:id/ledger", async (req, res) => {
    const customer = await load(req, res);
    if (!customer) return;
    const number = page(req.query.page);
    const { type } = req.query;
    if (number === null) return invalid(res, { page: "Invalid page." });
    if (type !== undefined && !["repayment", "credit_sale", "sale_reversal", "balance_refund"].includes(type)) return invalid(res, { type: "Unknown entry type." });
    const filter = { shopId: req.auth.shopId, customerId: customer._id, ...(type && { type }) };
    const [entries, total] = await Promise.all([
      LedgerEntry.find(filter).sort({ seq: -1 }).skip((number - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      LedgerEntry.countDocuments(filter)
    ]);
    res.json({ success: true, entries: entries.map(publicEntry), total, page: number, limit: PAGE_SIZE, timeZone: req.auth.timeZone ?? timeZone });
  });

  // One entry, for a printable payment confirmation.
  router.get("/:id/ledger/:entryId", async (req, res) => {
    const customer = await load(req, res);
    if (!customer) return;
    const entry = mongoose.isValidObjectId(req.params.entryId) && (await LedgerEntry.findOne({ _id: req.params.entryId, shopId: req.auth.shopId, customerId: customer._id }).lean());
    if (!entry) return res.status(404).json({ success: false, error: "Entry not found." });
    res.json({ success: true, timeZone: req.auth.timeZone ?? timeZone, customer: publicCustomer(customer), entry: publicEntry(entry) });
  });

  // Opening balance, every entry of the period with its running balance, and the closing balance.
  router.get("/:id/statement", async (req, res) => {
    const customer = await load(req, res);
    if (!customer) return;
    const { from, to } = req.query;
    for (const [key, value] of Object.entries({ from, to })) {
      if (value !== undefined && value !== "" && !(typeof value === "string" && isDate(value))) return invalid(res, { [key]: "Use a date." });
    }
    if (from && to && from > to) return invalid(res, { to: "The end date is before the start date." });
    const zone = req.auth.timeZone ?? timeZone;
    const scope = { shopId: req.auth.shopId, customerId: customer._id };
    const range = {};
    if (from) range.$gte = localDayRange(from, zone).start;
    if (to) range.$lt = localDayRange(to, zone).end;

    const previous = from ? await LedgerEntry.findOne({ ...scope, createdAt: { $lt: range.$gte } }).sort({ seq: -1 }).lean() : null;
    const entries = await LedgerEntry.find({ ...scope, ...((from || to) && { createdAt: range }) }).sort({ seq: 1 }).limit(STATEMENT_LIMIT + 1).lean();
    if (entries.length > STATEMENT_LIMIT) return invalid(res, { from: "Too many entries for one statement. Choose a shorter period." });

    const opening = previous?.balanceAfterPaise ?? 0;
    const sum = (type) => fromPaise(entries.filter((e) => e.type === type).reduce((total, e) => total + e.amountPaise, 0));
    res.json({
      success: true,
      timeZone: zone,
      customer: publicCustomer(customer),
      from: from || null,
      to: to || null,
      opening: fromPaise(opening),
      entries: entries.map(publicEntry),
      totals: { creditSales: sum("credit_sale"), repayments: sum("repayment"), reversals: sum("sale_reversal"), refunds: sum("balance_refund") },
      closing: fromPaise(entries.length ? entries.at(-1).balanceAfterPaise : opening),
      current: fromPaise(customer.balancePaise)
    });
  });

  /** Money received from a customer (anyone) or returned to one (the owner). */
  const money = (type, ownerOnly) => async (req, res) => {
    if (ownerOnly && req.auth.role !== "owner") return res.status(403).json({ success: false, error: "Only the shop owner can return money to a customer." });
    if (!mongoose.isValidObjectId(req.params.id) || !(await Customer.exists({ _id: req.params.id, shopId: req.auth.shopId }))) return notFound(res);
    const input = validateMoney(req.body);
    if (!input.ok) return invalid(res, input.errors);
    try {
      const { entry, customer, repeated } = await recordMoney({ models, runTransaction: transact, auth: req.auth, customerId: req.params.id, type, ...input.value });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), entry: publicEntry(entry), customer: publicCustomer(customer) });
    } catch (err) {
      if (err instanceof CheckoutError) return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
      throw err;
    }
  };
  router.post("/:id/repayments", money("repayment", false));
  router.post("/:id/balance-refunds", money("balance_refund", true));

  return router;
}

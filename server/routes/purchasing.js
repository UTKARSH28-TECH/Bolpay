// Suppliers and purchases. Mounted behind authenticate + requireShop. Purchase prices are cost
// information, so everything here is for the shop owner only. Nothing here can be deleted.
import { Router } from "express";
import mongoose from "mongoose";
import { buildStatement, recordAdjustment, validateAdjustmentEntry } from "../services/accounts.js";
import { getBusinessDate } from "../services/businessDay.js";
import { CheckoutError, mongoTransactions } from "../services/checkout.js";
import { ensureCounter, nextNumber } from "../services/ledger.js";
import { publicMovement } from "../services/productViews.js";
import { createPurchase, purchaseNumber, reversalShortages, reversePurchase } from "../services/purchasing.js";
import { postSupplierEntry, recordSupplierMoney, supplierCode } from "../services/supplierLedger.js";
import { fromMilli, fromPaise } from "../services/units.js";
import { validatePurchase, validateSupplier, validateSupplierMoney } from "../validation/validatePurchasing.js";
import { validateReversal } from "../validation/validateReversal.js";

const PAGE_SIZE = 20;
const ENTRY_TYPES = ["purchase", "payment", "purchase_reversal", "refund_received", "adjustment"];

export const publicSupplier = (s) => ({
  id: String(s._id),
  code: s.code,
  name: s.name,
  phone: s.phone ?? "",
  email: s.email,
  address: s.address,
  gstin: s.gstin,
  notes: s.notes,
  status: s.status,
  balance: fromPaise(s.balancePaise), // above 0: the shop owes them; below 0: they owe the shop
  createdAt: s.createdAt
});

const publicEntry = (e) => ({
  id: String(e._id),
  type: e.type,
  amount: fromPaise(e.amountPaise),
  effect: fromPaise(e.effectPaise),
  balanceAfter: fromPaise(e.balanceAfterPaise),
  ...(e.purchaseId && { purchaseId: String(e.purchaseId), purchaseNumber: e.purchaseNumber }),
  ...(e.number && { number: e.number, method: e.method }),
  reference: e.reference,
  description: e.description,
  recordedBy: e.recordedBy?.name ?? "",
  createdAt: e.createdAt
});

const purchaseRow = (p) => ({
  id: String(p._id),
  number: p.number,
  supplierId: String(p.supplier.supplierId),
  supplierName: p.supplier.name,
  invoiceNumber: p.invoiceNumber,
  purchaseDate: p.purchaseDate,
  total: fromPaise(p.totalPaise),
  paid: fromPaise(p.paidPaise),
  payable: fromPaise(p.payablePaise),
  status: p.status,
  itemCount: p.items.length
});

const publicPurchase = (p) => ({
  ...purchaseRow(p),
  supplier: { id: String(p.supplier.supplierId), code: p.supplier.code, name: p.supplier.name, phone: p.supplier.phone, gstin: p.supplier.gstin },
  items: p.items.map((i) => ({
    productId: String(i.productId),
    productName: i.productName,
    quantity: fromMilli(i.quantityMilli),
    unit: i.unit,
    unitLabel: i.unitLabel,
    unitCost: fromPaise(i.unitCostPaise),
    subtotal: fromPaise(i.subtotalPaise),
    stockQuantity: fromMilli(i.stockQuantityMilli),
    stockUnitLabel: i.stockUnitLabel
  })),
  subtotal: fromPaise(p.subtotalPaise),
  discount: p.discount?.amountPaise ? { type: p.discount.type, value: p.discount.value, amount: fromPaise(p.discount.amountPaise) } : null,
  payments: p.payments.map((x) => ({ method: x.method, amount: fromPaise(x.amountPaise), reference: x.reference })),
  notes: p.notes,
  createdBy: p.createdBy?.name ?? "",
  createdAt: p.createdAt,
  reversal: p.reversal?.reversedAt ? { reason: p.reversal.reason, reversedAt: p.reversal.reversedAt, reversedBy: p.reversal.reversedBy?.name ?? "" } : null
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const invalid = (res, fields) => res.status(400).json({ success: false, error: Object.values(fields)[0], fields });
const missing = (res, what) => res.status(404).json({ success: false, error: `${what} not found.` });
const page = (raw) => (raw === undefined ? 1 : typeof raw === "string" && /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : null);
const isDate = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t));
const ownerOnly = (req, res, next) =>
  req.auth.role === "owner" ? next() : res.status(403).json({ success: false, error: "Only the shop owner can see and record purchases." });
/** Answers a business error; anything else goes to the error handler. */
const explain = (res, err) => {
  if (!(err instanceof CheckoutError)) throw err;
  return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
};

export function createPurchasingRouters({ Supplier, SupplierEntry, Purchase, Product, StockMovement, Counter, Transaction, runTransaction, timeZone }) {
  const models = { Supplier, SupplierEntry, Purchase, Product, StockMovement, Counter };
  const transact = runTransaction ?? ((fn) => mongoTransactions(Transaction.db)(fn));
  const zoneOf = (req) => req.auth.timeZone ?? timeZone;

  // ---------- suppliers ----------
  const suppliers = Router();
  suppliers.use(ownerOnly);

  const load = async (req, res) => {
    const supplier = mongoose.isValidObjectId(req.params.id) && (await Supplier.findOne({ _id: req.params.id, shopId: req.auth.shopId }));
    if (!supplier) missing(res, "Supplier");
    return supplier;
  };
  const duplicatePhone = async (res, shopId, phone) => {
    const other = await Supplier.findOne({ shopId, phone });
    return res.status(409).json({ success: false, code: "DUPLICATE_PHONE", error: `${other?.name ?? "Another supplier"} (${other?.code ?? ""}) already has this phone number.`, fields: { phone: "Already used by another supplier." } });
  };

  suppliers.get("/", async (req, res) => {
    const { q = "", status = "active", due, page: rawPage, limit: rawLimit } = req.query;
    const number = page(rawPage);
    const limit = rawLimit === undefined ? PAGE_SIZE : Number(rawLimit);
    if (typeof q !== "string" || q.length > 100) return invalid(res, { q: "Search is too long." });
    if (!["active", "inactive", "all"].includes(status)) return invalid(res, { status: "Unknown status." });
    if (number === null || !Number.isInteger(limit) || limit < 1 || limit > 50) return invalid(res, { page: "Invalid page." });

    const filter = { shopId: req.auth.shopId, ...(status !== "all" && { status }), ...(due === "true" && { balancePaise: { $gt: 0 } }) };
    const text = q.trim();
    if (text) {
      const match = new RegExp(escapeRegex(text), "i"); // typed text is never treated as a pattern
      const digits = text.replace(/[\s-]/g, "");
      filter.$or = [{ name: match }, { code: match }, ...(/^\+?\d{3,}$/.test(digits) ? [{ phone: new RegExp(escapeRegex(digits)) }] : [])];
    }
    const [found, total, owed] = await Promise.all([
      Supplier.find(filter).collation({ locale: "en", strength: 2 }).sort({ name: 1, _id: 1 }).skip((number - 1) * limit).limit(limit),
      Supplier.countDocuments(filter),
      Supplier.aggregate([
        { $match: { shopId: req.auth.shopId, balancePaise: { $gt: 0 } } },
        { $group: { _id: null, paise: { $sum: "$balancePaise" }, suppliers: { $sum: 1 } } }
      ])
    ]);
    res.json({ success: true, suppliers: found.map(publicSupplier), total, page: number, limit, payable: { amount: fromPaise(owed[0]?.paise ?? 0), suppliers: owed[0]?.suppliers ?? 0 } });
  });

  suppliers.post("/", async (req, res) => {
    const input = validateSupplier(req.body);
    if (!input.ok) return invalid(res, input.errors);
    const { phone, status: _status, ...details } = input.value;
    const { shopId, user } = req.auth;
    if (phone && (await Supplier.findOne({ shopId, phone }))) return duplicatePhone(res, shopId, phone);
    await ensureCounter(Counter, shopId);
    const code = supplierCode(await nextNumber(Counter, shopId, "supplierSeq"));
    try {
      const supplier = await Supplier.create({ ...details, ...(phone && { phone }), shopId, code, createdBy: user._id });
      res.status(201).json({ success: true, supplier: publicSupplier(supplier) });
    } catch (err) {
      if (err.code === 11000 && phone) return duplicatePhone(res, shopId, phone);
      throw err;
    }
  });

  suppliers.get("/:id", async (req, res) => {
    const supplier = await load(req, res);
    if (supplier) res.json({ success: true, timeZone: zoneOf(req), supplier: publicSupplier(supplier) });
  });

  suppliers.put("/:id", async (req, res) => {
    const supplier = await load(req, res);
    if (!supplier) return;
    const input = validateSupplier({ ...req.body, status: req.body?.status ?? supplier.status });
    if (!input.ok) return invalid(res, input.errors);
    const { phone, ...details } = input.value;
    try {
      const updated = await Supplier.findOneAndUpdate(
        { _id: supplier._id, shopId: req.auth.shopId },
        phone ? { $set: { ...details, phone } } : { $set: details, $unset: { phone: 1 } },
        { returnDocument: "after", runValidators: true }
      );
      res.json({ success: true, supplier: publicSupplier(updated) });
    } catch (err) {
      if (err.code === 11000) return duplicatePhone(res, req.auth.shopId, phone);
      throw err;
    }
  });

  suppliers.get("/:id/ledger", async (req, res) => {
    const supplier = await load(req, res);
    if (!supplier) return;
    const number = page(req.query.page);
    const { type } = req.query;
    if (number === null) return invalid(res, { page: "Invalid page." });
    if (type !== undefined && !ENTRY_TYPES.includes(type)) return invalid(res, { type: "Unknown entry type." });
    const filter = { shopId: req.auth.shopId, supplierId: supplier._id, ...(type && { type }) };
    const [entries, total] = await Promise.all([
      SupplierEntry.find(filter).sort({ seq: -1 }).skip((number - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      SupplierEntry.countDocuments(filter)
    ]);
    res.json({ success: true, entries: entries.map(publicEntry), total, page: number, limit: PAGE_SIZE, timeZone: zoneOf(req) });
  });

  suppliers.get("/:id/ledger/:entryId", async (req, res) => {
    const supplier = await load(req, res);
    if (!supplier) return;
    const entry = mongoose.isValidObjectId(req.params.entryId) && (await SupplierEntry.findOne({ _id: req.params.entryId, shopId: req.auth.shopId, supplierId: supplier._id }).lean());
    if (!entry) return missing(res, "Entry");
    res.json({ success: true, timeZone: zoneOf(req), supplier: publicSupplier(supplier), entry: publicEntry(entry) });
  });

  const money = (type) => async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id) || !(await Supplier.exists({ _id: req.params.id, shopId: req.auth.shopId }))) return missing(res, "Supplier");
    const input = validateSupplierMoney(req.body);
    if (!input.ok) return invalid(res, input.errors);
    try {
      const { entry, supplier, repeated } = await recordSupplierMoney({ models, runTransaction: transact, auth: req.auth, supplierId: req.params.id, type, ...input.value });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), entry: publicEntry(entry), supplier: publicSupplier(supplier) });
    } catch (err) {
      explain(res, err);
    }
  };
  suppliers.get("/:id/statement", async (req, res) => {
    const supplier = await load(req, res);
    if (!supplier) return;
    const { from, to } = req.query;
    if ([from, to].some((v) => v !== undefined && typeof v !== "string")) return invalid(res, { from: "Use a date." });
    const statement = await buildStatement(SupplierEntry, { shopId: req.auth.shopId, supplierId: supplier._id }, { from, to }, zoneOf(req));
    if (statement.error) return invalid(res, { from: statement.error });
    const { entries, sum, ...period } = statement;
    res.json({
      success: true,
      timeZone: zoneOf(req),
      supplier: publicSupplier(supplier),
      ...period,
      entries: entries.map(publicEntry),
      totals: { purchases: sum("purchase"), payments: sum("payment"), reversals: sum("purchase_reversal"), refunds: sum("refund_received"), adjustments: sum("adjustment") },
      current: fromPaise(supplier.balancePaise)
    });
  });

  suppliers.post("/:id/adjustments", async (req, res) => {
    const supplier = await load(req, res);
    if (!supplier) return;
    const input = validateAdjustmentEntry(req.body);
    if (!input.ok) return invalid(res, input.errors);
    try {
      const { entry, repeated } = await recordAdjustment({
        Entry: SupplierEntry,
        post: (session, fields) => postSupplierEntry(models, session, fields),
        ownerKey: "supplierId",
        ownerId: supplier._id,
        runTransaction: transact,
        auth: req.auth,
        ...input.value
      });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), entry: publicEntry(entry), supplier: publicSupplier(await Supplier.findById(supplier._id)) });
    } catch (err) {
      explain(res, err);
    }
  });

  suppliers.post("/:id/payments", money("payment"));
  suppliers.post("/:id/refunds-received", money("refund_received"));

  // ---------- purchases ----------
  const purchases = Router();
  purchases.use(ownerOnly);

  purchases.get("/", async (req, res) => {
    const query = {};
    for (const key of ["q", "supplier", "from", "to", "status", "page"]) {
      const value = req.query[key];
      if (value === undefined || value === "") continue;
      if (typeof value !== "string" || value.length > 40) return invalid(res, { [key]: "Invalid value." });
      query[key] = value.trim();
    }
    const number = page(query.page);
    if (number === null) return invalid(res, { page: "Invalid page." });
    if (query.supplier && !/^[a-f0-9]{24}$/i.test(query.supplier)) return invalid(res, { supplier: "Unknown supplier." });
    for (const key of ["from", "to"]) if (query[key] && !isDate(query[key])) return invalid(res, { [key]: "Use a date." });
    if (query.from && query.to && query.from > query.to) return invalid(res, { to: "The end date is before the start date." });
    if (query.status && !["received", "reversed"].includes(query.status)) return invalid(res, { status: "Unknown status." });

    const filter = {
      shopId: req.auth.shopId,
      ...(query.supplier && { "supplier.supplierId": new mongoose.Types.ObjectId(query.supplier) }),
      ...(query.status && { status: query.status }),
      ...((query.from || query.to) && { purchaseDate: { ...(query.from && { $gte: query.from }), ...(query.to && { $lte: query.to }) } })
    };
    if (query.q) {
      // "12" or "PUR-000012" finds our number; any text also matches the supplier's invoice or name.
      const digits = /^(?:pur-?)?(\d{1,9})$/i.exec(query.q)?.[1];
      const match = new RegExp(escapeRegex(query.q), "i");
      filter.$or = [...(digits ? [{ number: purchaseNumber(Number(digits)) }] : []), { invoiceNumber: match }, { "supplier.name": match }];
    }
    const [found, total] = await Promise.all([
      Purchase.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).skip((number - 1) * PAGE_SIZE).limit(PAGE_SIZE),
      Purchase.countDocuments(filter)
    ]);
    res.json({ success: true, purchases: found.map(purchaseRow), total, page: number, limit: PAGE_SIZE, today: getBusinessDate(new Date(), zoneOf(req)) });
  });

  purchases.post("/", async (req, res) => {
    const input = validatePurchase(req.body, getBusinessDate(new Date(), zoneOf(req)));
    if (!input.ok) return invalid(res, input.errors);
    try {
      const { purchase, repeated } = await createPurchase({ models, runTransaction: transact, auth: req.auth, purchase: input.value });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), purchase: publicPurchase(purchase) });
    } catch (err) {
      explain(res, err);
    }
  });

  purchases.get("/:id", async (req, res) => {
    const { shopId } = req.auth;
    const purchase = mongoose.isValidObjectId(req.params.id) && (await Purchase.findOne({ _id: req.params.id, shopId }));
    if (!purchase) return missing(res, "Purchase");
    const [movements, supplier, check] = await Promise.all([
      StockMovement.find({ shopId, purchaseId: purchase._id }).sort({ createdAt: 1, seq: 1 }).lean(),
      Supplier.findOne({ _id: purchase.supplier.supplierId, shopId }),
      purchase.status === "received" ? reversalShortages(Product, purchase, shopId) : { problems: ["This purchase has already been reversed."] }
    ]);
    res.json({
      success: true,
      timeZone: zoneOf(req),
      purchase: publicPurchase(purchase),
      movements: movements.map(publicMovement),
      supplierBalance: fromPaise(supplier?.balancePaise ?? 0),
      reversible: check.problems.length === 0,
      ...(check.problems.length && { reversalBlocked: check.problems.join(" ") })
    });
  });

  purchases.post("/:id/reversal", async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return missing(res, "Purchase");
    const input = validateReversal(req.body);
    if (!input.ok) return invalid(res, input.errors);
    try {
      const { purchase, repeated } = await reversePurchase({ models, runTransaction: transact, auth: req.auth, purchaseId: req.params.id, ...input.value });
      res.status(repeated ? 200 : 201).json({ success: true, ...(repeated && { repeated }), purchase: publicPurchase(purchase) });
    } catch (err) {
      explain(res, err);
    }
  });

  return { suppliers, purchases };
}

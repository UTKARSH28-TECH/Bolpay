import { Router } from "express";
import mongoose from "mongoose";
import { flushPending, movementFor, STOCK_FILTERS } from "../services/inventory.js";
import { publicProduct } from "../services/productViews.js";
import { normalizeAlias, validateProduct } from "../validation/validateProduct.js";
import { barcodeVariants, normalizeBarcode } from "../services/barcode.js";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const invalid = (res, fields) => res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields });
const notFound = (res) => res.status(404).json({ success: false, error: "Product not found." });
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Turns a unique-index violation into a message for the shopkeeper; anything else is rethrown. */
function duplicate(res, err) {
  const field = err.code === 11000 && ["sku", "barcode"].find((key) => err.keyPattern?.[key]);
  if (!field) throw err;
  const label = field === "sku" ? "SKU" : "barcode";
  return res.status(409).json({
    success: false,
    code: `DUPLICATE_${field.toUpperCase()}`,
    error: `Another product in your shop already uses this ${label}.`,
    fields: { [field]: `This ${label} is already in use.` }
  });
}

/**
 * Mounted behind authenticate + requireShop. Every query includes req.auth.shopId, so another shop's
 * product is simply "not found". Staff may read; only the owner may change products.
 */
export function createProductsRouter({ Product, StockMovement }) {
  const router = Router();
  const models = { Product, StockMovement };
  const view = (req) => (p) => publicProduct(p, { includeCost: req.auth.role === "owner" });

  const ownerOnly = (req, res, next) =>
    req.auth.role === "owner" ? next() : res.status(403).json({ success: false, error: "Only the shop owner can change products and stock." });

  router.param("id", (req, res, next, id) => (mongoose.isValidObjectId(id) ? next() : notFound(res)));

  /** Aliases that other products of this shop also use (voice matching could not tell them apart). */
  async function aliasWarnings(shopId, product) {
    const mine = [normalizeAlias(product.name), ...product.aliases];
    const others = await Product.find({ shopId, isDeleted: false, _id: { $ne: product._id } })
      .select("name aliases")
      .lean();
    return mine.flatMap((alias) => {
      const owner = others.find((o) => normalizeAlias(o.name) === alias || o.aliases.includes(alias));
      return owner ? [{ alias, usedBy: owner.name }] : [];
    });
  }

  /** The fields a bill needs. No purchase cost. */
  const sellable = (p) => {
    const { id, name, aliases, sku, barcode, unit, customUnit, unitLabel, sellingPrice, stock } = publicProduct(p, { includeCost: false });
    return { id, name, aliases, sku, barcode, unit, customUnit, unitLabel, sellingPrice, stock };
  };

  // Barcode scan: this shop's products only. An exact code wins; otherwise the UPC-A / EAN-13 twin.
  // An unknown code is an ordinary answer (empty list), not an error.
  router.get("/lookup", async (req, res) => {
    const code = normalizeBarcode(req.query.barcode);
    if (!code) return invalid(res, { barcode: "Enter 3 to 64 letters, numbers or symbols." });
    const found = await Product.find({ shopId: req.auth.shopId, isDeleted: false, barcode: { $in: barcodeVariants(code) } }).sort({ name: 1 });
    const exact = found.filter((p) => p.barcode === code);
    const matches = (exact.length ? exact : found).map((p) => ({ ...sellable(p), status: p.status }));
    res.json({ success: true, barcode: code, matches });
  });

  // Everything Voice POS needs to match and price a bill. No purchase costs.
  router.get("/catalogue", async (req, res) => {
    const products = await Product.find({ shopId: req.auth.shopId, isDeleted: false, status: "active" }).sort({ name: 1 }).limit(5000);
    res.json({ success: true, products: products.map(sellable) });
  });

  router.get("/", async (req, res) => {
    const query = {};
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value !== "string" || value.length > 100) return invalid(res, { [key]: "Invalid value." });
      query[key] = value.trim();
    }
    const page = Number(query.page || 1);
    const limit = Number(query.limit || DEFAULT_LIMIT);
    if (!Number.isInteger(page) || page < 1 || page > 10_000) return invalid(res, { page: "Invalid page." });
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return invalid(res, { limit: `Use 1 to ${MAX_LIMIT}.` });
    if (query.stock && !["all", ...Object.keys(STOCK_FILTERS)].includes(query.stock)) return invalid(res, { stock: "Invalid stock filter." });
    if (query.status && !["all", "active", "inactive"].includes(query.status)) return invalid(res, { status: "Invalid status." });

    const deleted = query.deleted === "true";
    const filter = { shopId: req.auth.shopId, isDeleted: deleted };
    const and = [];
    if (query.category) filter.category = query.category;
    if (query.barcode) filter.barcode = query.barcode; // exact match
    const lowOrOut = query.stock === "low" || query.stock === "out";
    // Low and out-of-stock lists cover active products, matching the overview counts.
    const status = query.status || (lowOrOut ? "active" : "all");
    if (status !== "all") filter.status = status;
    if (STOCK_FILTERS[query.stock]) and.push(STOCK_FILTERS[query.stock]);
    if (query.q) {
      const match = new RegExp(escapeRegex(query.q), "i"); // typed text is never treated as a pattern
      and.push({ $or: [{ name: match }, { sku: match }, { barcode: match }, { aliases: match }] });
    }
    if (and.length) filter.$and = and;

    const [products, total] = await Promise.all([
      Product.find(filter)
        .collation({ locale: "en", strength: 2 })
        .sort({ name: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Product.countDocuments(filter)
    ]);
    res.json({ success: true, products: products.map(view(req)), total, page, limit });
  });

  router.get("/:id", async (req, res) => {
    const product = await Product.findOne({ _id: req.params.id, shopId: req.auth.shopId });
    if (!product) return notFound(res);
    await flushPending(models, product);
    res.json({ success: true, product: view(req)(product) });
  });

  router.post("/", ownerOnly, async (req, res) => {
    const input = validateProduct(req.body, { isNew: true });
    if (!input.ok) return invalid(res, input.errors);
    const { sku, barcode, ...fields } = input.value;
    const draft = {
      ...fields,
      ...(sku && { sku }),
      ...(barcode && { barcode }),
      _id: new mongoose.Types.ObjectId(),
      shopId: req.auth.shopId,
      createdBy: req.auth.user._id
    };
    // Opening stock and its history record are saved in the same atomic write.
    draft.pendingMovement = movementFor({
      product: draft, type: "initial", beforeMilli: 0, afterMilli: draft.stockMilli, reason: "Opening stock", user: req.auth.user, seq: 0
    });

    let product;
    try {
      product = await Product.create(draft);
    } catch (err) {
      return duplicate(res, err);
    }
    await flushPending(models, product);
    res.status(201).json({ success: true, product: view(req)(product), aliasWarnings: await aliasWarnings(req.auth.shopId, product) });
  });

  // Replaces the editable details. Stock is deliberately not editable here.
  router.put("/:id", ownerOnly, async (req, res) => {
    const input = validateProduct(req.body, { isNew: false });
    if (!input.ok) return invalid(res, input.errors);
    const { sku, barcode, ...fields } = input.value;
    const where = { _id: req.params.id, shopId: req.auth.shopId, isDeleted: false };

    const existing = await Product.findOne(where);
    if (!existing) return notFound(res);
    const unitChanged = existing.unit !== fields.unit || existing.customUnit !== fields.customUnit;
    // 5 kg must not silently become 5 g: the unit can change only while there is no stock.
    const unitError = { unit: "Set the stock to 0 with an adjustment before changing the unit." };
    if (unitChanged && existing.stockMilli !== 0) return invalid(res, unitError);

    const unset = {};
    const set = { ...fields };
    if (sku) set.sku = sku;
    else unset.sku = "";
    if (barcode) set.barcode = barcode;
    else unset.barcode = "";

    let product;
    try {
      product = await Product.findOneAndUpdate(
        { ...where, ...(unitChanged && { stockMilli: 0 }) },
        { $set: set, $unset: unset, $inc: { revision: 1 } },
        { returnDocument: "after", runValidators: true }
      );
    } catch (err) {
      return duplicate(res, err);
    }
    if (!product) return unitChanged ? invalid(res, unitError) : notFound(res);
    res.json({ success: true, product: view(req)(product), aliasWarnings: await aliasWarnings(req.auth.shopId, product) });
  });

  // Soft delete: the product and its history stay in the database.
  router.delete("/:id", ownerOnly, async (req, res) => {
    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, shopId: req.auth.shopId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date() }, $inc: { revision: 1 } },
      { returnDocument: "after" }
    );
    if (!product) return notFound(res);
    res.json({ success: true, product: view(req)(product) });
  });

  router.post("/:id/restore", ownerOnly, async (req, res) => {
    let product;
    try {
      product = await Product.findOneAndUpdate(
        { _id: req.params.id, shopId: req.auth.shopId, isDeleted: true },
        { $set: { isDeleted: false, deletedAt: null }, $inc: { revision: 1 } },
        { returnDocument: "after" }
      );
    } catch (err) {
      return duplicate(res, err); // the code was given to another product meanwhile
    }
    if (!product) return notFound(res);
    res.json({ success: true, product: view(req)(product) });
  });

  return router;
}

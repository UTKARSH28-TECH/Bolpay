// Product input -> stored form. Only listed fields are returned, so shopId, stock history,
// deletion flags and the like cannot be set by a request.
import { PRODUCT_STATUSES } from "../models/Product.js";
import { toMilli, toPaise, UNITS } from "../services/units.js";

const MAX_ALIASES = 20;

export const normalizeAlias = (alias) => alias.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** `isNew` allows the opening stock; later changes to stock go through inventory adjustments. */
export function validateProduct(body, { isNew }) {
  const errors = {};
  const source = body && typeof body === "object" && !Array.isArray(body) ? body : {};

  const text = (key, max) => {
    const raw = source[key];
    if (raw === undefined || raw === null) return "";
    if (typeof raw !== "string" || raw.trim().length > max) {
      errors[key] = `Use up to ${max} characters.`;
      return "";
    }
    return raw.replace(/\s+/g, " ").trim();
  };

  const name = text("name", 100);
  if (!errors.name && !name) errors.name = "Enter the product name.";

  const sku = text("sku", 40).toUpperCase();
  if (sku && !/^[A-Z0-9][A-Z0-9 ._/-]*$/.test(sku)) errors.sku = "Use letters, numbers, spaces and . _ / - only.";

  const barcode = text("barcode", 64);
  if (barcode && !/^[\x21-\x7e]{3,64}$/.test(barcode)) errors.barcode = "Use 3 to 64 characters without spaces.";

  const unit = source.unit;
  if (!Object.hasOwn(UNITS, unit)) errors.unit = "Choose a unit.";
  const customUnit = unit === "other" ? text("customUnit", 16) : "";
  if (unit === "other" && !customUnit && !errors.customUnit) errors.customUnit = "Name the unit, for example bundle.";

  const sellingPricePaise = toPaise(source.sellingPrice);
  if (sellingPricePaise === null) errors.sellingPrice = "Enter a price from 0, with at most 2 decimals.";

  let costPricePaise = null;
  if (source.costPrice !== undefined && source.costPrice !== null) {
    costPricePaise = toPaise(source.costPrice);
    if (costPricePaise === null) errors.costPrice = "Enter a cost from 0, with at most 2 decimals.";
  }

  const quantity = (key) => {
    const raw = source[key];
    if (raw === undefined || raw === null) return 0;
    const milli = toMilli(raw, Object.hasOwn(UNITS, unit) ? unit : "other");
    if (milli === null) {
      errors[key] = UNITS[unit]?.decimals === 0 ? "Enter a whole number, 0 or more." : "Enter 0 or more, with at most 3 decimals.";
      return 0;
    }
    return milli;
  };
  const minStockMilli = quantity("minStock");

  let stockMilli = 0;
  if (isNew) stockMilli = quantity("stock");
  else if (source.stock !== undefined) errors.stock = "Change stock with a stock adjustment, so it is recorded.";

  const status = source.status ?? "active";
  if (!PRODUCT_STATUSES.includes(status)) errors.status = "Choose active or inactive.";

  let aliases = [];
  if (source.aliases !== undefined) {
    const list = source.aliases;
    if (!Array.isArray(list) || list.some((a) => typeof a !== "string" || a.length > 60)) {
      errors.aliases = "Each alias must be text of up to 60 characters.";
    } else {
      aliases = [...new Set(list.map(normalizeAlias).filter(Boolean))];
      if (aliases.length > MAX_ALIASES) errors.aliases = `Use at most ${MAX_ALIASES} aliases.`;
    }
  }

  const value = {
    name,
    sku: sku || undefined,
    barcode: barcode || undefined,
    category: text("category", 40),
    description: text("description", 500),
    sellingPricePaise,
    costPricePaise,
    unit,
    customUnit,
    minStockMilli,
    aliases,
    status,
    ...(isNew && { stockMilli })
  };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

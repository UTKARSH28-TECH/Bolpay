// Quantity, money and validation rules. No database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stockStatus } from "../services/inventory.js";
import { fromMilli, toMilli, toPaise, unitLabel } from "../services/units.js";
import { validateAdjustment } from "../validation/validateAdjustment.js";
import { validateProduct } from "../validation/validateProduct.js";

const base = { name: "Sugar", unit: "kg", sellingPrice: 45 };

test("quantities are exact and respect the unit", () => {
  assert.equal(toMilli(1.25, "kg"), 1250);
  assert.equal(toMilli(0.001, "l"), 1);
  assert.equal(toMilli(3, "piece"), 3000);
  assert.equal(toMilli(2.5, "piece"), null, "no half pieces");
  assert.equal(toMilli(1.5, "g"), null);
  assert.equal(toMilli(0.0001, "kg"), null);
  for (const bad of [-1, NaN, Infinity, 1_000_001, "3", null]) assert.equal(toMilli(bad, "kg"), null, String(bad));
  assert.equal(toMilli(1, "furlong"), null);
  assert.equal(fromMilli(toMilli(0.1, "kg") + toMilli(0.2, "kg")), 0.3);
});

test("money is whole paise", () => {
  assert.equal(toPaise(45), 4500);
  assert.equal(toPaise(19.99), 1999);
  assert.equal(toPaise(0), 0);
  for (const bad of [-1, 1.005, "10", NaN, 10_000_001]) assert.equal(toPaise(bad), null, String(bad));
});

test("stock status", () => {
  assert.equal(stockStatus({ stockMilli: 0, minStockMilli: 0 }), "out");
  assert.equal(stockStatus({ stockMilli: 5000, minStockMilli: 5000 }), "low", "at the threshold counts as low");
  assert.equal(stockStatus({ stockMilli: 5001, minStockMilli: 5000 }), "in");
  assert.equal(stockStatus({ stockMilli: 1, minStockMilli: 0 }), "in", "no threshold, no warning");
});

test("a valid product is normalised", () => {
  const r = validateProduct(
    { ...base, name: "  Parle-G  ", sku: "pg-1", barcode: "8901719100000", stock: 2.5, minStock: 1, costPrice: 40.5,
      aliases: ["Parle G", "parle  g", " Parle Glucose ", ""], shopId: "x", isDeleted: true, pendingMovement: {}, revision: 9 },
    { isNew: true }
  );
  assert.equal(r.ok, true);
  assert.equal(r.value.name, "Parle-G");
  assert.equal(r.value.sku, "PG-1");
  assert.equal(r.value.stockMilli, 2500);
  assert.equal(r.value.costPricePaise, 4050);
  assert.deepEqual(r.value.aliases, ["parle g", "parle glucose"]);
  for (const key of ["shopId", "isDeleted", "pendingMovement", "revision"]) assert.equal(key in r.value, false, key);
});

test("optional fields may be left out", () => {
  const { value } = validateProduct(base, { isNew: true });
  assert.equal(value.sku, undefined);
  assert.equal(value.barcode, undefined);
  assert.equal(value.costPricePaise, null);
  assert.equal(value.stockMilli, 0);
  assert.equal(value.status, "active");
});

test("bad product input is reported per field", () => {
  const r = validateProduct(
    { name: "", sku: "a*b", barcode: "1 2", unit: "kg", sellingPrice: -1, costPrice: "5", stock: -2, minStock: "1",
      status: "gone", aliases: [{ $ne: 1 }], category: { $gt: "" } },
    { isNew: true }
  );
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ["aliases", "barcode", "category", "costPrice", "minStock", "name", "sellingPrice", "sku", "status", "stock"]);
  assert.ok(validateProduct({ ...base, unit: "other" }, { isNew: true }).errors.customUnit);
  assert.ok(validateProduct({ ...base, unit: "toString" }, { isNew: true }).errors.unit);
  assert.ok(validateProduct({ ...base, aliases: Array.from({ length: 21 }, (_, i) => `a${i}`) }, { isNew: true }).errors.aliases);
  assert.equal(unitLabel("other", "bundle"), "bundle");
});

test("stock cannot be edited through a product update", () => {
  const r = validateProduct({ ...base, stock: 100 }, { isNew: false });
  assert.match(r.errors.stock, /adjustment/);
});

test("adjustment input rules", () => {
  const id = "650000000000000000000001";
  assert.equal(validateAdjustment({ productId: id, type: "stock_in", quantity: 5 }).ok, true, "reason optional when adding");
  assert.ok(validateAdjustment({ productId: id, type: "stock_out", quantity: 1 }).errors.reason);
  assert.ok(validateAdjustment({ productId: id, type: "correction", newStock: 1 }).errors.reason);
  assert.ok(validateAdjustment({ productId: id, type: "stock_in", quantity: 0 }).errors.quantity);
  assert.ok(validateAdjustment({ productId: id, type: "stock_in", quantity: -3 }).errors.quantity);
  assert.ok(validateAdjustment({ productId: id, type: "count", newStock: -1, reason: "x" }).errors.newStock);
  assert.equal(validateAdjustment({ productId: id, type: "count", newStock: 0, reason: "shelf empty" }).ok, true);
  assert.ok(validateAdjustment({ productId: id, type: "initial", quantity: 5 }).errors.type, "opening stock cannot be faked");
  assert.ok(validateAdjustment({ productId: "nope", type: "stock_in", quantity: 1 }).errors.productId);
  assert.ok(validateAdjustment({ productId: id, type: "stock_in", quantity: 1, requestId: { $ne: null } }).errors.requestId);
});

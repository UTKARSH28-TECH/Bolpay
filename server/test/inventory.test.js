// Product and inventory APIs against a REAL MongoDB in a throwaway database, with real sign-in.
// Skipped unless MONGODB_TEST_URI is set.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Product } from "../models/Product.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";

const uri = process.env.MONGODB_TEST_URI;
const PASSWORD = "a-long-test-password"; // test value only
const MODELS = { User, Shop, Session, Product, StockMovement };

describe("products and inventory [real MongoDB]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b;

  const client = () => {
    let cookie = "";
    const request = async (method, path, body) => {
      const res = await fetch(base + path, {
        method,
        headers: { ...(method !== "GET" && { "Content-Type": "application/json" }), ...(cookie && { Cookie: cookie }) },
        body: method === "GET" ? undefined : JSON.stringify(body ?? {})
      });
      const set = res.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      return { status: res.status, body: await res.json() };
    };
    return {
      get: (p) => request("GET", p),
      post: (p, body) => request("POST", p, body),
      put: (p, body) => request("PUT", p, body),
      del: (p) => request("DELETE", p)
    };
  };

  const owner = async (email, shop) => {
    const c = client();
    assert.equal((await c.post("/api/auth/register", { name: email.split("@")[0], email, password: PASSWORD })).status, 201);
    assert.equal((await c.put("/api/shop/me", { name: shop, category: "kirana" })).status, 201);
    return c;
  };

  const product = (over = {}) => ({ name: "Parle-G", unit: "packet", sellingPrice: 10, stock: 20, minStock: 5, ...over });
  const create = async (who, over) => {
    const res = await who.post("/api/products", product(over));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.product;
  };
  const adjust = (who, productId, type, extra) => who.post("/api/inventory/adjustments", { productId, type, ...extra });
  const history = async (who, query = "") => (await who.get(`/api/inventory/history?limit=100${query}`)).body.movements;
  const names = async (who, query = "") => (await who.get(`/api/products?${query}`)).body.products.map((p) => p.name);

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_inv_${Date.now()}` });
    assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
    await Promise.all([...Object.values(MODELS), Transaction].map((m) => m.init()));
    const config = loadConfig({});
    config.rateLimits = { ...config.rateLimits, registerPerIp: 10_000 };
    server = createApp({ Transaction, isDbConnected: isDatabaseConnected, models: MODELS, config }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });
  beforeEach(async () => {
    await Promise.all([...Object.values(MODELS), Transaction].map((m) => m.deleteMany({})));
    a = await owner("asha@example.test", "Shop A");
    b = await owner("bala@example.test", "Shop B");
  });

  // ---------- products ----------
  test("create and read a product; money and stock are stored as whole numbers", async () => {
    const created = await create(a, { unit: "kg", sellingPrice: 45.5, costPrice: 40, stock: 12.25, sku: "sug-1", barcode: "890000000001" });
    assert.equal(created.sellingPrice, 45.5);
    assert.equal(created.stock, 12.25);
    assert.equal(created.sku, "SUG-1");
    const stored = await Product.findOne({}).lean();
    assert.equal(stored.sellingPricePaise, 4550);
    assert.equal(stored.stockMilli, 12250);
    assert.equal(stored.pendingMovement, null);
    assert.equal(String(stored.shopId), String((await Shop.findOne({ name: "Shop A" }))._id));
    assert.equal((await a.get(`/api/products/${created.id}`)).body.product.name, "Parle-G");
  });

  test("opening stock is recorded in the history with the user", async () => {
    await create(a);
    const [movement, ...rest] = await history(a);
    assert.equal(rest.length, 0);
    assert.deepEqual(
      [movement.type, movement.before, movement.change, movement.after, movement.userName, movement.unitLabel],
      ["initial", 0, 20, 20, "asha", "packet"]
    );
    assert.ok(movement.createdAt);
  });

  test("update changes details but never stock", async () => {
    const p = await create(a, { costPrice: 8 });
    const updated = await a.put(`/api/products/${p.id}`, { name: "Parle-G Gold", unit: "packet", sellingPrice: 12, aliases: ["parle ji"] });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.product.name, "Parle-G Gold");
    assert.equal(updated.body.product.stock, 20);
    assert.equal(updated.body.product.costPrice, null, "omitted optional fields are cleared");
    const refused = await a.put(`/api/products/${p.id}`, { name: "X", unit: "packet", sellingPrice: 1, stock: 999 });
    assert.equal(refused.status, 400);
    assert.ok(refused.body.fields.stock);
    assert.equal((await history(a)).length, 1);
  });

  test("the unit can change only when there is no stock", async () => {
    const p = await create(a);
    const change = { name: p.name, unit: "box", sellingPrice: 10 };
    const refused = await a.put(`/api/products/${p.id}`, change);
    assert.equal(refused.status, 400);
    assert.ok(refused.body.fields.unit);
    await adjust(a, p.id, "count", { newStock: 0, reason: "repacking" });
    assert.equal((await a.put(`/api/products/${p.id}`, change)).status, 200);
  });

  test("invalid products are refused and nothing is saved", async () => {
    const res = await a.post("/api/products", { name: "", unit: "piece", sellingPrice: -5, stock: 1.5 });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.fields).sort(), ["name", "sellingPrice", "stock"]);
    assert.equal(await Product.countDocuments(), 0);
    assert.equal(await StockMovement.countDocuments(), 0);
  });

  // ---------- duplicate codes ----------
  test("SKU and barcode are unique within a shop, not across shops", async () => {
    await create(a, { sku: "AB-1", barcode: "111111" });
    const sameSku = await a.post("/api/products", product({ name: "Other", sku: "ab-1" }));
    assert.equal(sameSku.status, 409);
    assert.equal(sameSku.body.code, "DUPLICATE_SKU");
    assert.ok(sameSku.body.fields.sku);
    const sameCode = await a.post("/api/products", product({ name: "Other", barcode: "111111" }));
    assert.equal(sameCode.status, 409);
    assert.equal(sameCode.body.code, "DUPLICATE_BARCODE");
    assert.doesNotMatch(JSON.stringify(sameCode.body), /E11000|index/i);

    await create(b, { sku: "AB-1", barcode: "111111" }); // another shop may use the same codes
    await create(a, { name: "No codes 1" });
    await create(a, { name: "No codes 2" }); // blank codes never collide
    assert.equal(await Product.countDocuments(), 4);
    assert.equal(await StockMovement.countDocuments(), 4, "a refused product leaves no history");
  });

  test("editing a product cannot take another product's code, and changes nothing", async () => {
    await create(a, { name: "One", barcode: "111111" });
    const two = await create(a, { name: "Two", barcode: "222222" });
    const res = await a.put(`/api/products/${two.id}`, { name: "Renamed", unit: "packet", sellingPrice: 1, barcode: "111111" });
    assert.equal(res.status, 409);
    assert.equal((await a.get(`/api/products/${two.id}`)).body.product.name, "Two");
  });

  test("simultaneous creation with one barcode produces exactly one product", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => a.post("/api/products", product({ name: `P${i}`, barcode: "999999" }))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
    assert.equal(await Product.countDocuments(), 1);
  });

  // ---------- delete and restore ----------
  test("delete is soft, hides the product, frees its codes and keeps history", async () => {
    const p = await create(a, { sku: "S1", barcode: "111111" });
    assert.equal((await a.del(`/api/products/${p.id}`)).status, 200);
    assert.equal((await a.del(`/api/products/${p.id}`)).status, 404);
    assert.deepEqual(await names(a), []);
    assert.deepEqual(await names(a, "deleted=true"), ["Parle-G"]);
    assert.equal(await Product.countDocuments(), 1);
    assert.equal((await history(a)).length, 1);
    assert.equal((await adjust(a, p.id, "stock_in", { quantity: 1 })).status, 404);

    await create(a, { name: "Replacement", sku: "S1", barcode: "111111" });
    const blocked = await a.post(`/api/products/${p.id}/restore`);
    assert.equal(blocked.status, 409, "its codes now belong to another product");
    assert.deepEqual(await names(a), ["Replacement"]);
  });

  test("a deleted product can be restored with its stock", async () => {
    const p = await create(a);
    await a.del(`/api/products/${p.id}`);
    const restored = await a.post(`/api/products/${p.id}/restore`);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.product.stock, 20);
    assert.deepEqual(await names(a), ["Parle-G"]);
    assert.equal((await a.post(`/api/products/${p.id}/restore`)).status, 404);
  });

  // ---------- stock adjustments ----------
  test("additions, reductions, corrections and counts each record before and after", async () => {
    const p = await create(a);
    assert.equal((await adjust(a, p.id, "stock_in", { quantity: 30, reason: "new delivery" })).body.product.stock, 50);
    assert.equal((await adjust(a, p.id, "stock_out", { quantity: 8, reason: "damaged" })).body.product.stock, 42);
    assert.equal((await adjust(a, p.id, "correction", { newStock: 40, reason: "typing mistake" })).body.product.stock, 40);
    assert.equal((await adjust(a, p.id, "count", { newStock: 40, reason: "monthly count" })).body.product.stock, 40);

    const rows = (await history(a)).reverse();
    assert.deepEqual(
      rows.map((m) => [m.type, m.before, m.change, m.after]),
      [["initial", 0, 20, 20], ["stock_in", 20, 30, 50], ["stock_out", 50, -8, 42], ["correction", 42, -2, 40], ["count", 40, 0, 40]]
    );
    assert.equal(rows[2].reason, "damaged");
  });

  test("invalid adjustments change nothing", async () => {
    const p = await create(a);
    const tooMany = await adjust(a, p.id, "stock_out", { quantity: 21, reason: "x" });
    assert.equal(tooMany.status, 409);
    assert.match(tooMany.body.error, /Only 20 packet/);
    for (const [type, extra] of [
      ["stock_in", { quantity: 0 }],
      ["stock_in", { quantity: -5 }],
      ["stock_in", { quantity: 1.5 }],
      ["stock_in", { quantity: "5" }],
      ["stock_out", { quantity: 1 }],
      ["correction", { newStock: 20, reason: "same" }],
      ["correction", { newStock: -1, reason: "x" }],
      ["initial", { quantity: 5 }]
    ]) {
      assert.equal((await adjust(a, p.id, type, extra)).status, 400, `${type} ${JSON.stringify(extra)}`);
    }
    assert.equal((await adjust(a, "650000000000000000000009", "stock_in", { quantity: 1 })).status, 404);
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 20);
    assert.equal((await history(a)).length, 1);
  });

  test("simultaneous adjustments never lose an update", async () => {
    const p = await create(a, { stock: 100 });
    const results = await Promise.all(Array.from({ length: 12 }, () => adjust(a, p.id, "stock_in", { quantity: 5 })));
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.status)));
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 160);
    const rows = (await history(a)).filter((m) => m.type === "stock_in");
    assert.equal(rows.length, 12);
    assert.deepEqual(rows.map((m) => m.after).sort((x, y) => x - y), Array.from({ length: 12 }, (_, i) => 105 + i * 5));
  });

  test("simultaneous reductions cannot take stock below zero", async () => {
    const p = await create(a, { stock: 10 });
    const results = await Promise.all(Array.from({ length: 6 }, () => adjust(a, p.id, "stock_out", { quantity: 3, reason: "x" })));
    assert.equal(results.filter((r) => r.status === 201).length, 3);
    assert.equal(results.filter((r) => r.status === 409).length, 3);
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 1);
    assert.equal((await history(a)).length, 4);
  });

  test("a repeated request id is applied once, even when sent at the same moment", async () => {
    const p = await create(a);
    const send = () => adjust(a, p.id, "stock_in", { quantity: 10, requestId: "request-0001" });
    const results = await Promise.all([send(), send(), send()]);
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 200 && r.body.repeated).length, 2);
    assert.equal((await send()).body.repeated, true);
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 30);
    assert.equal((await history(a)).length, 2);
  });

  test("a change interrupted before reaching the history is completed later, once", async () => {
    const p = await create(a);
    const original = StockMovement.create;
    StockMovement.create = async () => {
      throw new Error("simulated crash");
    };
    const silence = console.error;
    console.error = () => {};
    try {
      assert.equal((await adjust(a, p.id, "stock_in", { quantity: 5 })).status, 500);
    } finally {
      StockMovement.create = original;
      console.error = silence;
    }
    assert.equal(await StockMovement.countDocuments(), 1, "not yet in history");
    assert.ok((await Product.findById(p.id)).pendingMovement, "but kept on the product");

    const rows = await history(a);
    assert.deepEqual(rows.map((m) => m.after), [25, 20]);
    assert.equal((await history(a)).length, 2);
    assert.equal((await Product.findById(p.id)).pendingMovement, null);
  });

  // ---------- low and out of stock, overview, search ----------
  async function catalogue() {
    await create(a, { name: "Atta", category: "Grocery", unit: "kg", stock: 25, minStock: 5, costPrice: 30, sku: "ATT-1" });
    await create(a, { name: "Biscuit", category: "Snacks", stock: 4, minStock: 5, costPrice: 4, aliases: ["biskut"] });
    await create(a, { name: "Cola", category: "Drinks", unit: "bottle", stock: 0, minStock: 6, barcode: "5449000000996" });
    await create(a, { name: "Dal", category: "Grocery", unit: "kg", stock: 5, minStock: 5 });
    await create(a, { name: "Eclairs", category: "Snacks", stock: 100, minStock: 0 });
    await create(a, { name: "Old soap", status: "inactive", stock: 0 });
  }

  test("low-stock and out-of-stock detection", async () => {
    await catalogue();
    assert.deepEqual(await names(a, "stock=low"), ["Biscuit", "Dal"]);
    assert.deepEqual(await names(a, "stock=out"), ["Cola"]);
    assert.deepEqual(await names(a, "stock=in"), ["Atta", "Eclairs"]);
    const reorder = (await a.get("/api/inventory/low-stock")).body.products;
    assert.deepEqual(reorder.map((p) => [p.name, p.stockStatus]), [["Cola", "out"], ["Biscuit", "low"], ["Dal", "low"]]);

    const { overview } = (await a.get("/api/inventory")).body;
    assert.equal(overview.totalProducts, 6);
    assert.equal(overview.inactiveProducts, 1);
    assert.equal(overview.lowStock, 2);
    assert.equal(overview.outOfStock, 1);
    assert.deepEqual(overview.categories, ["Drinks", "Grocery", "Snacks"]);
    assert.deepEqual(Object.fromEntries(overview.stockByUnit.map((u) => [u.unit, u.quantity])), { kg: 30, packet: 104 });
    assert.equal(overview.stockValue, 25 * 30 + 4 * 4);
    assert.equal(overview.productsWithoutCost, 2); // Dal and Eclairs
  });

  test("search covers name, SKU, barcode and aliases; filters combine; text is not a pattern", async () => {
    await catalogue();
    assert.deepEqual(await names(a, "q=att"), ["Atta"]);
    assert.deepEqual(await names(a, "q=ATT-1"), ["Atta"]);
    assert.deepEqual(await names(a, "q=5449000"), ["Cola"]);
    assert.deepEqual(await names(a, "q=biskut"), ["Biscuit"]);
    assert.deepEqual(await names(a, "barcode=5449000000996"), ["Cola"]);
    assert.deepEqual(await names(a, "category=Grocery"), ["Atta", "Dal"]);
    assert.deepEqual(await names(a, "category=Grocery&stock=low"), ["Dal"]);
    assert.deepEqual(await names(a, "status=inactive"), ["Old soap"]);
    assert.deepEqual(await names(a, `q=${encodeURIComponent(".*")}`), []);
    assert.deepEqual(await names(a, `q=${encodeURIComponent("(a+)+$")}`), []);
    const page = (await a.get("/api/products?limit=2&page=2")).body;
    assert.equal(page.total, 6);
    assert.deepEqual(page.products.map((p) => p.name), ["Cola", "Dal"]);
    for (const bad of ["limit=0", "limit=201", "page=x", "stock=some", "status=zz", "q=a&q=b"]) {
      assert.equal((await a.get(`/api/products?${bad}`)).status, 400, bad);
    }
  });

  test("an alias shared with another product is saved but reported", async () => {
    await create(a, { name: "Masala Tea", aliases: ["chai"] });
    const res = await a.post("/api/products", product({ name: "Plain Tea", aliases: ["Chai"] }));
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.aliasWarnings, [{ alias: "chai", usedBy: "Masala Tea" }]);
  });

  // ---------- access ----------
  test("every product and inventory endpoint requires sign-in", async () => {
    const anonymous = client();
    const id = "650000000000000000000001";
    const calls = [
      anonymous.get("/api/products"), anonymous.get(`/api/products/${id}`), anonymous.post("/api/products", product()),
      anonymous.put(`/api/products/${id}`, product()), anonymous.del(`/api/products/${id}`), anonymous.post(`/api/products/${id}/restore`),
      anonymous.get("/api/inventory"), anonymous.get("/api/inventory/low-stock"), anonymous.get("/api/inventory/history"),
      anonymous.post("/api/inventory/adjustments", { productId: id, type: "stock_in", quantity: 1 })
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
    assert.equal(await Product.countDocuments(), 0);
  });

  test("another shop can neither see nor touch a product, even by its id", async () => {
    const mine = await create(a, { sku: "A-1", barcode: "111111", stock: 7, minStock: 10, costPrice: 5 });
    const shopA = await Shop.findOne({ name: "Shop A" });

    assert.equal((await b.get(`/api/products/${mine.id}`)).status, 404);
    assert.equal((await b.put(`/api/products/${mine.id}`, { name: "Stolen", unit: "packet", sellingPrice: 1 })).status, 404);
    assert.equal((await b.del(`/api/products/${mine.id}`)).status, 404);
    assert.equal((await b.post(`/api/products/${mine.id}/restore`)).status, 404);
    assert.equal((await adjust(b, mine.id, "stock_out", { quantity: 7, reason: "x" })).status, 404);
    assert.deepEqual(await names(b, `shopId=${shopA._id}`), []);
    assert.deepEqual(await names(b, "barcode=111111"), []);
    assert.deepEqual(await history(b, `&productId=${mine.id}`), []);
    assert.deepEqual((await b.get("/api/inventory/low-stock")).body.products, []);
    assert.equal((await b.get("/api/inventory")).body.overview.totalProducts, 0);

    // A forged shop id in the body is ignored.
    const forged = await b.post("/api/products", product({ name: "Mine anyway", shopId: String(shopA._id) }));
    assert.equal(forged.status, 201);
    assert.deepEqual(await names(a), ["Parle-G"]);

    const unchanged = (await a.get(`/api/products/${mine.id}`)).body.product;
    assert.deepEqual([unchanged.name, unchanged.stock, unchanged.isDeleted], ["Parle-G", 7, false]);
    assert.equal((await history(a)).length, 1);
    assert.equal((await a.get("/api/products/not-an-id")).status, 404);
  });

  test("staff can look but not change, and do not see purchase cost", async () => {
    const mine = await create(a, { costPrice: 5 });
    const staff = client();
    await staff.post("/api/auth/register", { name: "Staff", email: "staff@example.test", password: PASSWORD });
    await User.updateOne({ email: "staff@example.test" }, { role: "staff", shopId: (await Shop.findOne({ name: "Shop A" }))._id });

    const seen = (await staff.get("/api/products")).body.products;
    assert.equal(seen.length, 1);
    assert.equal("costPrice" in seen[0], false);
    assert.equal("stockValue" in (await staff.get("/api/inventory")).body.overview, false);
    for (const res of [
      await staff.post("/api/products", product({ name: "X" })),
      await staff.put(`/api/products/${mine.id}`, product()),
      await staff.del(`/api/products/${mine.id}`),
      await staff.post(`/api/products/${mine.id}/restore`),
      await adjust(staff, mine.id, "stock_in", { quantity: 1 })
    ]) {
      assert.equal(res.status, 403);
    }
    assert.equal(await Product.countDocuments(), 1);
    assert.equal((await history(a)).length, 1);
  });

  test("a finalized sale deducts stock and shows in the stock history", async () => {
    const p = await create(a);
    const sale = {
      idempotencyKey: "stock-check-1",
      transcript: "do parle ji",
      items: [{ productId: p.id, quantity: 2, unit: "packet" }],
      payments: [{ method: "cash", amount: p.sellingPrice * 2 }]
    };
    assert.equal((await a.post("/api/transactions", sale)).status, 201);
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 18);
    assert.equal((await a.get(`/api/inventory/history?productId=${p.id}`)).body.movements[0].type, "sale");
  });
});

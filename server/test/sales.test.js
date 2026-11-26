// Sale pricing, idempotency, isolation and old-record compatibility against a REAL MongoDB with real sign-in.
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

describe("sales [real MongoDB]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, parle, sugar;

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
    return { get: (p) => request("GET", p), post: (p, body) => request("POST", p, body), put: (p, body) => request("PUT", p, body), del: (p) => request("DELETE", p) };
  };

  const owner = async (email, shop) => {
    const c = client();
    assert.equal((await c.post("/api/auth/register", { name: "Owner", email, password: PASSWORD })).status, 201);
    assert.equal((await c.put("/api/shop/me", { name: shop, category: "kirana" })).status, 201);
    return c;
  };
  const addProduct = async (who, over) => {
    const res = await who.post("/api/products", { unit: "packet", sellingPrice: 10, stock: 20, ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    prices.set(res.body.product.id, res.body.product.sellingPrice);
    return res.body.product;
  };

  let keys = 0;
  const line = (p, quantity = 1, over = {}) => ({ productId: p.id, quantity, unit: p.unit, ...over });
  const prices = new Map(); // product id -> selling price when it was created
  const cash = (items) => {
    const total = items.reduce((sum, i) => sum + Math.round(Math.round(i.quantity * 1000) * Math.round((i.expectedUnitPrice ?? prices.get(i.productId) ?? 1) * 100) / 1000), 0);
    return [{ method: "cash", amount: total / 100 }];
  };
  const bill = (items, key = `bill-key-${++keys}`) => ({ idempotencyKey: key, items, payments: cash(items) });
  const sell = (who, body) => who.post("/api/transactions", body);
  const count = () => Transaction.countDocuments();

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_sales_${Date.now()}` });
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
    parle = await addProduct(a, { name: "Parle-G" });
    sugar = await addProduct(a, { name: "Sugar", unit: "kg", sellingPrice: 45.5, stock: 3 });
  });

  test("the stored sale uses database prices and exact amounts, and deducts stock", async () => {
    const res = await sell(a, bill([line(parle, 3, { unitPrice: 0.5 }), line(sugar, 0.25)]));
    assert.equal(res.status, 201);
    assert.equal(res.body.transaction.total, 41.38); // 30 + 11.375 rounded half up
    const stored = await Transaction.findOne({}).lean();
    assert.equal(stored.totalPaise, 4138);
    assert.equal(stored.schemaVersion, 3);
    assert.deepEqual(stored.items.map((i) => [i.quantityMilli, i.unitPricePaise, i.subtotalPaise, i.unitLabel]), [
      [3000, 1000, 3000, "packet"],
      [250, 4550, 1138, "kg"]
    ]);
    assert.equal((await a.get(`/api/products/${parle.id}`)).body.product.stock, 17);
    assert.equal((await a.get(`/api/products/${sugar.id}`)).body.product.stock, 2.75);
  });

  test("deleted, inactive and other-shop products cannot be sold", async () => {
    const theirs = await addProduct(b, { name: "Theirs", sellingPrice: 999 });
    const gone = await addProduct(a, { name: "Gone" });
    await a.del(`/api/products/${gone.id}`);
    const off = await addProduct(a, { name: "Off", status: "inactive" });
    for (const p of [theirs, gone, off]) {
      const res = await sell(a, bill([line(parle), line(p)]));
      assert.equal(res.status, 400, p.name);
      assert.equal(res.body.code, "INVALID_ITEMS");
      assert.equal(res.body.items[0].index, 1);
      assert.doesNotMatch(JSON.stringify(res.body), /999/);
    }
    assert.equal(await count(), 0);
  });

  test("a price change between adding and saving must be confirmed", async () => {
    await a.put(`/api/products/${parle.id}`, { name: "Parle-G", unit: "packet", sellingPrice: 12 });
    const body = bill([line(parle, 2, { expectedUnitPrice: 10 })]);
    const refused = await sell(a, body);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.items[0].unitPrice, 12);
    assert.equal(await count(), 0);
    const confirmed = await sell(a, { ...body, items: [line(parle, 2, { expectedUnitPrice: 12 })], payments: [{ method: "cash", amount: 24 }] });
    assert.equal(confirmed.status, 201, "the same key can be used: nothing was saved under it");
    assert.equal(confirmed.body.transaction.total, 24);
  });

  test("a retry returns the original sale, even after the price changed or the product was deleted", async () => {
    const body = bill([line(parle, 2, { expectedUnitPrice: 10 })]);
    const first = await sell(a, body);
    await a.put(`/api/products/${parle.id}`, { name: "Parle-G", unit: "packet", sellingPrice: 50 });
    await a.del(`/api/products/${parle.id}`);
    const retry = await sell(a, body);
    assert.equal(retry.status, 200);
    assert.equal(retry.body.repeated, true);
    assert.equal(retry.body.transaction._id, first.body.transaction._id);
    assert.equal(retry.body.transaction.total, 20);
    assert.equal(await count(), 1);
  });

  test("simultaneous retries create exactly one sale", async () => {
    const body = bill([line(parle)]);
    const results = await Promise.all(Array.from({ length: 6 }, () => sell(a, body)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    assert.equal(new Set(results.map((r) => r.body.transaction._id)).size, 1);
    assert.equal(await count(), 1);
  });

  test("one key cannot be reused for a different bill", async () => {
    await sell(a, bill([line(parle, 1)], "shared-key-1"));
    const changed = await sell(a, bill([line(parle, 2)], "shared-key-1"));
    assert.equal(changed.status, 409);
    assert.equal(changed.body.code, "IDEMPOTENCY_KEY_REUSED");
    assert.equal(changed.body.transaction.total, 10);
    assert.equal(await count(), 1);
  });

  test("keys belong to a shop: two shops may use the same one", async () => {
    const theirs = await addProduct(b, { name: "Tea", sellingPrice: 7 });
    assert.equal((await sell(a, bill([line(parle)], "same-key-123"))).status, 201);
    const other = await sell(b, bill([line(theirs)], "same-key-123"));
    assert.equal(other.status, 201);
    assert.equal(other.body.transaction.total, 7);
    assert.equal(await count(), 2);
  });

  test("older sales stay valid and appear correctly beside new ones", async () => {
    const shop = await Shop.findOne({ name: "Shop A" });
    // Exactly the shape saved before Phase 4: no units, no key, rupee floats.
    await Transaction.collection.insertOne({
      shopId: shop._id,
      transcript: "do chai",
      items: [{ productId: "tea", productName: "Tea", quantity: 2, unitPrice: 10, subtotal: 20, decision: "accept" }],
      total: 20,
      confirmedAt: new Date()
    });
    await sell(a, bill([line(sugar, 0.5)]));

    const old = await Transaction.findOne({ transcript: "do chai" });
    await assert.doesNotReject(() => old.validate());
    const list = (await a.get("/api/transactions")).body.transactions;
    assert.deepEqual(list.map((t) => [t.items[0].productName, t.items[0].quantity, t.items[0].unitLabel]), [["Sugar", 0.5, "kg"], ["Tea", 2, undefined]]);

    const today = (await a.get("/api/analytics/today")).body;
    assert.equal(today.summary.totalSales, 42.75);
    assert.equal(today.summary.itemsSold, 3, "2 teas + one weighed line");
    assert.deepEqual(today.topProducts.map((p) => [p.productName, p.quantity, p.unit, p.revenue]), [["Sugar", 0.5, "kg", 22.75], ["Tea", 2, undefined, 20]]);
  });

  test("the voice catalogue lists only my active products, without purchase costs", async () => {
    await addProduct(a, { name: "Costly", costPrice: 3, aliases: ["mahanga"] });
    await addProduct(a, { name: "Hidden", status: "inactive" });
    await addProduct(b, { name: "Theirs" });
    const { products } = (await a.get("/api/products/catalogue")).body;
    assert.deepEqual(products.map((p) => p.name), ["Costly", "Parle-G", "Sugar"]);
    assert.deepEqual(Object.keys(products[0]).sort(), ["aliases", "barcode", "customUnit", "id", "name", "sellingPrice", "sku", "stock", "unit", "unitLabel"]);
    assert.equal((await client().get("/api/products/catalogue")).status, 401);
  });
});

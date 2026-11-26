// Barcode lookup: unit checks, and the endpoint against a REAL MongoDB with real sign-in
// (the latter is skipped unless MONGODB_TEST_URI is set).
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
import { barcodeVariants, normalizeBarcode } from "../services/barcode.js";

test("barcode text is normalised or refused", () => {
  assert.equal(normalizeBarcode(" 8901 7191 0000 0 "), "8901719100000");
  assert.equal(normalizeBarcode("AB-12.x"), "AB-12.x");
  for (const bad of [undefined, "", "12", ["123456"], { $ne: null }, "x".repeat(65), "चाय123", "9".repeat(200)]) {
    assert.equal(normalizeBarcode(bad), null);
  }
  assert.deepEqual(barcodeVariants("036000291452"), ["036000291452", "0036000291452"]);
  assert.deepEqual(barcodeVariants("0036000291452"), ["0036000291452", "036000291452"]);
  assert.deepEqual(barcodeVariants("8901719100000"), ["8901719100000"]);
});

const uri = process.env.MONGODB_TEST_URI;
const MODELS = { User, Shop, Session, Product, StockMovement };

describe("GET /api/products/lookup [real MongoDB]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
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
    return { get: (p) => request("GET", p), post: (p, body) => request("POST", p, body), put: (p, body) => request("PUT", p, body), del: (p) => request("DELETE", p) };
  };
  const owner = async (email) => {
    const c = client();
    assert.equal((await c.post("/api/auth/register", { name: "Owner", email, password: "a-long-test-password" })).status, 201);
    assert.equal((await c.put("/api/shop/me", { name: `Shop ${email}`, category: "kirana" })).status, 201);
    return c;
  };
  const add = async (who, barcode, over = {}) => {
    const res = await who.post("/api/products", { name: "Maggi", unit: "packet", sellingPrice: 14, costPrice: 11, stock: 5, barcode, ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.product;
  };
  const lookup = (who, code) => who.get(`/api/products/lookup?barcode=${encodeURIComponent(code)}`);

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_barcode_${Date.now()}` });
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
    await Promise.all(Object.values(MODELS).map((m) => m.deleteMany({})));
    a = await owner("a@example.test");
    b = await owner("b@example.test");
  });

  test("finds my product with price, unit and stock, but no purchase cost", async () => {
    const p = await add(a, "8901719100000");
    const res = await lookup(a, "8901 7191 0000 0");
    assert.equal(res.status, 200);
    assert.equal(res.body.barcode, "8901719100000");
    assert.deepEqual(res.body.matches.map((m) => [m.id, m.name, m.sellingPrice, m.unit, m.stock, m.status]), [[p.id, "Maggi", 14, "packet", 5, "active"]]);
    assert.equal("costPrice" in res.body.matches[0], false);
  });

  test("another shop's barcode is simply unknown, and each shop gets its own product", async () => {
    await add(a, "111111");
    assert.deepEqual((await lookup(b, "111111")).body.matches, []);
    assert.deepEqual((await b.get("/api/products/lookup?barcode=111111&shopId=" + (await Shop.findOne({}))._id)).body.matches, []);
    await add(b, "111111", { name: "Theirs", sellingPrice: 99 });
    assert.deepEqual((await lookup(a, "111111")).body.matches.map((m) => m.name), ["Maggi"]);
    assert.deepEqual((await lookup(b, "111111")).body.matches.map((m) => m.name), ["Theirs"]);
  });

  test("unknown is an empty list; invalid input is 400; visitors are refused", async () => {
    assert.deepEqual((await lookup(a, "000000000")).body.matches, []);
    for (const bad of ["", "?barcode=12", "?barcode=a&barcode=b", "?barcode[$ne]=1"]) {
      assert.equal((await a.get(`/api/products/lookup${bad}`)).status, 400, bad);
    }
    assert.equal((await client().get("/api/products/lookup?barcode=111111")).status, 401);
  });

  test("UPC-A and its EAN-13 form find the same product; an exact code wins over the twin", async () => {
    await add(a, "036000291452", { name: "Short" });
    assert.deepEqual((await lookup(a, "0036000291452")).body.matches.map((m) => m.name), ["Short"]);
    await add(a, "0036000291452", { name: "Long" });
    assert.deepEqual((await lookup(a, "0036000291452")).body.matches.map((m) => m.name), ["Long"]);
    assert.deepEqual((await lookup(a, "036000291452")).body.matches.map((m) => m.name), ["Short"]);
  });

  test("inactive products are flagged; deleted ones are not found", async () => {
    const off = await add(a, "222222", { status: "inactive" });
    assert.deepEqual((await lookup(a, "222222")).body.matches.map((m) => [m.id, m.status]), [[off.id, "inactive"]]);
    await a.del(`/api/products/${off.id}`);
    assert.deepEqual((await lookup(a, "222222")).body.matches, []);
  });

  test("a lookup changes no stock", async () => {
    const p = await add(a, "333333");
    await lookup(a, "333333");
    await lookup(a, "333333");
    assert.equal((await a.get(`/api/products/${p.id}`)).body.product.stock, 5);
    assert.equal(await StockMovement.countDocuments(), 1); // the opening entry only
  });
});

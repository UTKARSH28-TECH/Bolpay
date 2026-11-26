// Authentication, shop, isolation and migration tests against a REAL MongoDB in a throwaway database.
// Skipped unless MONGODB_TEST_URI is set.
//   PowerShell:  $env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test"; npm test
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Product } from "../models/Product.js";
import { Session } from "../models/Session.js";
import { StockMovement } from "../models/StockMovement.js";
import { Shop } from "../models/Shop.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { assignTransactions, findUnowned, unassignTransactions } from "../services/legacyMigration.js";
import { hashToken } from "../services/session.js";

const uri = process.env.MONGODB_TEST_URI;
const ORIGIN = "http://localhost:5173";
const PASSWORD = "a-long-test-password"; // test value only

describe("accounts and shop isolation [real MongoDB]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  const servers = [];

  /** Starts an app; each gets its own rate-limit counters. */
  const serve = (overrides = {}) => {
    const base = loadConfig({});
    const config = { ...base, rateLimits: { ...base.rateLimits, loginPerAccount: 100, loginPerIp: 1000, registerPerIp: 1000 }, ...overrides };
    const server = createApp({ Transaction, isDbConnected: isDatabaseConnected, models: { User, Shop, Session, Product, StockMovement }, config }).listen(0);
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
  };

  /** A minimal browser: keeps the session cookie between requests. */
  const client = (base) => {
    const state = { cookie: "" };
    const request = async (method, path, body, headers = {}) => {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(method !== "GET" && { "Content-Type": "application/json" }),
          ...(state.cookie && { Cookie: state.cookie }),
          ...headers
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) state.cookie = setCookie.split(";")[0];
      const text = await res.text();
      return { status: res.status, headers: res.headers, setCookie, text, body: text ? JSON.parse(text) : null };
    };
    return {
      state,
      get: (path, headers) => request("GET", path, undefined, headers),
      post: (path, body = {}, headers) => request("POST", path, body, headers),
      put: (path, body, headers) => request("PUT", path, body, headers),
      options: (path, headers) => request("OPTIONS", path, undefined, headers)
    };
  };

  const shopDetails = (name) => ({ name, category: "kirana" });
  // A sale of one tea priced `total`. The product is created directly in the given shop.
  let sales = 0;
  const sale = (total, product = { _id: new mongoose.Types.ObjectId() }) => ({
    idempotencyKey: `auth-test-${++sales}`,
    transcript: "ek chai",
    items: [{ productId: String(product._id), quantity: 1, unit: "piece", decision: "accept" }],
    payments: [{ method: "cash", amount: total }]
  });
  const teaFor = async (shopName, total) =>
    sale(total, await Product.create({ shopId: (await Shop.findOne({ name: shopName }))._id, name: "Tea", unit: "piece", sellingPricePaise: total * 100, stockMilli: 100_000 }));
  /** The shape stored before accounts existed. */
  const legacySale = (total) => ({ transcript: "ek chai", items: [{ productId: "tea", productName: "Tea", quantity: 1, unitPrice: total, subtotal: total, decision: "accept" }], total });

  /** A registered user with a finished shop. */
  const owner = async (base, email, shopName) => {
    const c = client(base);
    assert.equal((await c.post("/api/auth/register", { name: "Owner", email, password: PASSWORD })).status, 201);
    assert.equal((await c.put("/api/shop/me", shopDetails(shopName))).status, 201);
    return c;
  };

  let base;
  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_auth_${Date.now()}` });
    assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
    await Promise.all([User.init(), Shop.init(), Session.init(), Transaction.init()]);
    base = serve();
  });
  after(async () => {
    servers.forEach((s) => s.close());
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });
  beforeEach(async () => {
    await Promise.all([User, Shop, Session, Transaction, Product].map((m) => m.deleteMany({})));
  });

  // ---------- registration ----------
  test("registration creates a hashed account, signs in and never returns the hash", async () => {
    const c = client(base);
    const res = await c.post("/api/auth/register", { name: " Asha ", email: "Asha@Example.com", password: PASSWORD });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body.user).sort(), ["email", "id", "name", "role"]);
    assert.equal(res.body.user.email, "asha@example.com");
    assert.equal(res.body.user.role, "owner");
    assert.equal(res.body.shop, null);
    assert.doesNotMatch(res.text, /passwordHash|scrypt/);

    const stored = await mongoose.connection.db.collection("users").findOne({});
    assert.match(stored.passwordHash, /^scrypt\$/);
    assert.ok(!JSON.stringify(stored).includes(PASSWORD), "plain password must not be stored");
    assert.equal((await User.findOne({})).passwordHash, undefined, "hash is not selected by default");
    assert.equal((await c.get("/api/auth/me")).status, 200);
  });

  test("duplicate email (any letter case) is refused, including two requests at once", async () => {
    const body = { name: "A", email: "dup@example.com", password: PASSWORD };
    const results = await Promise.all([client(base).post("/api/auth/register", body), client(base).post("/api/auth/register", body)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await client(base).post("/api/auth/register", { ...body, email: "DUP@example.com" })).status, 409);
    assert.equal(await User.countDocuments(), 1);
  });

  test("invalid registration is rejected and nothing is created", async () => {
    const bad = [
      {},
      { name: "", email: "x@example.com", password: PASSWORD },
      { name: "A", email: "not-an-email", password: PASSWORD },
      { name: "A", email: "x@example.com", password: "short" },
      { name: "A", email: "x@example.com", password: "x".repeat(129) },
      { name: "A", email: { $ne: null }, password: PASSWORD },
      { name: "A", email: "same@example.com", password: "same@example.com" }
    ];
    for (const body of bad) {
      const res = await client(base).post("/api/auth/register", body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.ok(res.body.fields);
    }
    assert.equal(await User.countDocuments(), 0);
  });

  test("a request cannot choose its own role, shop or status", async () => {
    const res = await client(base).post("/api/auth/register", {
      name: "A", email: "a@example.com", password: PASSWORD, role: "staff", status: "disabled", shopId: new mongoose.Types.ObjectId()
    });
    assert.equal(res.status, 201);
    const user = await User.findOne({});
    assert.equal(user.role, "owner");
    assert.equal(user.status, "active");
    assert.equal(user.shopId, null);
  });

  // ---------- sign in / out ----------
  test("login succeeds with the right password and gives one generic error otherwise", async () => {
    await owner(base, "a@example.com", "Shop A");
    const ok = await client(base).post("/api/auth/login", { email: "A@example.com", password: PASSWORD });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.shop.name, "Shop A");
    assert.doesNotMatch(ok.text, /passwordHash|scrypt/);

    const wrong = await client(base).post("/api/auth/login", { email: "a@example.com", password: "wrong-password" });
    const unknown = await client(base).post("/api/auth/login", { email: "nobody@example.com", password: PASSWORD });
    await User.updateOne({}, { status: "disabled" });
    const disabled = await client(base).post("/api/auth/login", { email: "a@example.com", password: PASSWORD });
    for (const res of [wrong, unknown, disabled]) {
      assert.equal(res.status, 401);
      assert.equal(res.body.error, "Email or password is incorrect.");
      assert.equal(res.setCookie, null);
    }
    assert.equal((await client(base).post("/api/auth/login", { email: { $ne: null }, password: { $ne: null } })).status, 400);
  });

  test("session cookie is HttpOnly, SameSite=Lax, expires, and only its hash is stored", async () => {
    const c = client(base);
    const res = await c.post("/api/auth/register", { name: "A", email: "a@example.com", password: PASSWORD });
    assert.match(res.setCookie, /^bp_session=[A-Za-z0-9_-]{43};/);
    assert.match(res.setCookie, /HttpOnly/);
    assert.match(res.setCookie, /SameSite=Lax/);
    assert.match(res.setCookie, /Path=\//);
    assert.match(res.setCookie, /Max-Age=604800/);
    const token = c.state.cookie.split("=")[1];
    const stored = await Session.findOne({});
    assert.equal(stored.tokenHash, hashToken(token));
    assert.ok(!JSON.stringify(stored).includes(token));
  });

  test("production cookies are Secure and use the __Host- prefix", async () => {
    const secure = serve({ cookieSecure: true, cookieName: "__Host-bp_session" });
    const res = await client(secure).post("/api/auth/register", { name: "A", email: "a@example.com", password: PASSWORD });
    assert.match(res.setCookie, /^__Host-bp_session=/);
    assert.match(res.setCookie, /Secure/);
  });

  test("sign-in persists across requests; logout revokes the token itself", async () => {
    const c = await owner(base, "a@example.com", "Shop A");
    const stolen = c.state.cookie;
    assert.equal((await c.get("/api/auth/me")).status, 200);
    assert.equal((await c.get("/api/auth/me")).status, 200);

    const out = await c.post("/api/auth/logout");
    assert.equal(out.status, 200);
    assert.match(out.setCookie, /bp_session=;/);
    assert.equal(await Session.countDocuments(), 0);

    const replay = client(base);
    replay.state.cookie = stolen;
    assert.equal((await replay.get("/api/auth/me")).status, 401);
    assert.equal((await replay.get("/api/transactions")).status, 401);
    assert.equal((await replay.post("/api/auth/logout")).status, 200, "logging out twice is harmless");
  });

  test("a new login replaces the previous token (no session fixation)", async () => {
    const c = await owner(base, "a@example.com", "Shop A");
    const first = c.state.cookie;
    await c.post("/api/auth/login", { email: "a@example.com", password: PASSWORD });
    assert.notEqual(c.state.cookie, first);
    const old = client(base);
    old.state.cookie = first;
    assert.equal((await old.get("/api/auth/me")).status, 401);
  });

  test("expired, forged and disabled-account sessions are rejected", async () => {
    const c = await owner(base, "a@example.com", "Shop A");
    const forged = client(base);
    forged.state.cookie = "bp_session=" + "A".repeat(43);
    assert.equal((await forged.get("/api/auth/me")).status, 401);

    await User.updateOne({}, { status: "disabled" });
    assert.equal((await c.get("/api/auth/me")).status, 401);
    await User.updateOne({}, { status: "active" });

    await Session.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    assert.equal((await c.get("/api/auth/me")).status, 401);
  });

  test("changing the password needs the old one and signs out other browsers", async () => {
    const here = await owner(base, "a@example.com", "Shop A");
    const elsewhere = client(base);
    await elsewhere.post("/api/auth/login", { email: "a@example.com", password: PASSWORD });

    const wrong = await here.post("/api/auth/password", { currentPassword: "nope-nope", newPassword: "another-test-password" });
    assert.equal(wrong.status, 400);
    assert.equal((await here.post("/api/auth/password", { currentPassword: PASSWORD, newPassword: "short" })).status, 400);
    assert.equal((await here.post("/api/auth/password", { currentPassword: PASSWORD, newPassword: "another-test-password" })).status, 200);

    assert.equal((await here.get("/api/auth/me")).status, 200);
    assert.equal((await elsewhere.get("/api/auth/me")).status, 401);
    assert.equal((await client(base).post("/api/auth/login", { email: "a@example.com", password: PASSWORD })).status, 401);
  });

  // ---------- protected endpoints ----------
  test("every data endpoint refuses a visitor who is not signed in", async () => {
    const anonymous = client(base);
    const calls = [
      anonymous.get("/api/auth/me"),
      anonymous.get("/api/shop/me"),
      anonymous.put("/api/shop/me", shopDetails("X")),
      anonymous.post("/api/auth/password", {}),
      anonymous.get("/api/transactions"),
      anonymous.post("/api/transactions", sale(10)),
      anonymous.get("/api/analytics/today")
    ];
    for (const res of await Promise.all(calls)) {
      assert.equal(res.status, 401);
      assert.equal(res.body.code, "UNAUTHENTICATED");
    }
    assert.equal(await Transaction.countDocuments(), 0);
    assert.equal(await Shop.countDocuments(), 0);
    assert.equal((await anonymous.get("/api/health")).status, 200);
  });

  test("before onboarding there is no access to sales or figures", async () => {
    const c = client(base);
    await c.post("/api/auth/register", { name: "A", email: "a@example.com", password: PASSWORD });
    for (const res of [await c.get("/api/transactions"), await c.post("/api/transactions", sale(10)), await c.get("/api/analytics/today")]) {
      assert.equal(res.status, 403);
      assert.equal(res.body.code, "SHOP_REQUIRED");
    }
    assert.equal((await c.get("/api/shop/me")).status, 404);
  });

  // ---------- shop ----------
  test("shop is created with India defaults, linked to its owner, read back and updated", async () => {
    const c = client(base);
    await c.post("/api/auth/register", { name: "A", email: "a@example.com", password: PASSWORD });
    const created = await c.put("/api/shop/me", {
      ...shopDetails("Sharma Kirana"), phone: "98765 43210", address: { city: "Patna", pincode: "800001" }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.shop.currency, "INR");
    assert.equal(created.body.shop.timezone, "Asia/Kolkata");
    assert.equal(created.body.shop.phone, "9876543210");
    const user = await User.findOne({});
    const shop = await Shop.findOne({});
    assert.equal(String(user.shopId), String(shop._id));
    assert.equal(String(shop.ownerId), String(user._id));

    const updated = await c.put("/api/shop/me", { ...shopDetails("Sharma General Store"), language: "hi" });
    assert.equal(updated.status, 200);
    assert.equal((await c.get("/api/shop/me")).body.shop.name, "Sharma General Store");
    assert.equal((await c.get("/api/auth/me")).body.shop.language, "hi");
    assert.equal(await Shop.countDocuments(), 1);

    const bad = await c.put("/api/shop/me", { name: "", category: "x" });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.name && bad.body.fields.category);
  });

  test("two onboarding submissions at once leave exactly one shop", async () => {
    const c = client(base);
    await c.post("/api/auth/register", { name: "A", email: "a@example.com", password: PASSWORD });
    const results = await Promise.all([c.put("/api/shop/me", shopDetails("One")), c.put("/api/shop/me", shopDetails("Two"))]);
    assert.ok(results.some((r) => r.status === 201));
    assert.equal(await Shop.countDocuments(), 1);
  });

  test("staff can use the shop but cannot change its profile", async () => {
    const a = await owner(base, "a@example.com", "Shop A");
    const staff = client(base);
    await staff.post("/api/auth/register", { name: "S", email: "s@example.com", password: PASSWORD });
    await User.updateOne({ email: "s@example.com" }, { role: "staff", shopId: (await Shop.findOne({}))._id });

    assert.equal((await staff.post("/api/transactions", await teaFor("Shop A", 10))).status, 201);
    assert.equal((await staff.get("/api/shop/me")).status, 200);
    assert.equal((await staff.put("/api/shop/me", shopDetails("Taken over"))).status, 403);
    assert.equal((await a.get("/api/shop/me")).body.shop.name, "Shop A");
  });

  // ---------- isolation ----------
  test("one shop never sees or writes another shop's transactions", async () => {
    const a = await owner(base, "a@example.com", "Shop A");
    const b = await owner(base, "b@example.com", "Shop B");
    const shopA = await Shop.findOne({ name: "Shop A" });
    const shopB = await Shop.findOne({ name: "Shop B" });

    const mine = await teaFor("Shop A", 10);
    assert.equal((await a.post("/api/transactions", mine)).status, 201);
    // B tries to write into A's shop by naming it in the body and the query.
    // B cannot sell A's product, even naming A's shop.
    const stolen = await b.post(`/api/transactions?shopId=${shopA._id}`, { ...mine, idempotencyKey: "stolen-key-1", shopId: String(shopA._id) });
    assert.equal(stolen.status, 400);
    const forged = await b.post(`/api/transactions?shopId=${shopA._id}`, { ...(await teaFor("Shop B", 99)), shopId: String(shopA._id) });
    assert.equal(forged.status, 201);
    assert.equal(forged.body.transaction.shopId, String(shopB._id));
    // A record with no shop (saved before accounts existed) belongs to nobody.
    await Transaction.collection.insertOne({ ...legacySale(500), confirmedAt: new Date() });

    for (const [who, total] of [[a, 10], [b, 99]]) {
      const list = await who.get(`/api/transactions?shopId=${shopA._id}&limit=50`);
      assert.deepEqual(list.body.transactions.map((t) => t.total), [total]);
      const today = await who.get(`/api/analytics/today?shopId=${shopA._id}`);
      assert.equal(today.body.summary.totalSales, total);
      assert.equal(today.body.summary.transactionCount, 1);
      assert.deepEqual(today.body.topProducts.map((p) => p.revenue), [total]);
    }
  });

  // ---------- browser protections ----------
  test("cross-site writes are refused even with a valid cookie", async () => {
    const c = await owner(base, "a@example.com", "Shop A");
    const evil = await c.post("/api/transactions", sale(10), { Origin: "https://evil.example" });
    assert.equal(evil.status, 403);
    assert.equal((await c.post("/api/transactions", sale(10), { "Sec-Fetch-Site": "cross-site" })).status, 403);
    assert.equal((await c.put("/api/shop/me", shopDetails("Evil"), { Origin: "null" })).status, 403);
    assert.equal((await c.post("/api/auth/logout", {}, { Origin: "https://evil.example" })).status, 403);
    assert.equal((await client(base).post("/api/auth/login", { email: "a@example.com", password: PASSWORD }, { Origin: "https://evil.example" })).status, 403);
    // A plain HTML form cannot send JSON.
    assert.equal((await c.post("/api/transactions", sale(10), { "Content-Type": "text/plain" })).status, 415);
    assert.equal((await c.post("/api/transactions", sale(10), { "Content-Type": "application/x-www-form-urlencoded" })).status, 415);
    assert.equal(await Transaction.countDocuments(), 0);
    assert.equal((await c.post("/api/transactions", await teaFor("Shop A", 10), { Origin: ORIGIN })).status, 201);
  });

  test("CORS headers are given to the web app's origin only; security headers are set", async () => {
    const c = client(base);
    const allowed = await c.options("/api/transactions", { Origin: ORIGIN });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
    const denied = await c.options("/api/transactions", { Origin: "https://evil.example" });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
    assert.equal(denied.headers.get("access-control-allow-methods"), null);
    const health = await c.get("/api/health", { Origin: "https://evil.example" });
    assert.equal(health.headers.get("access-control-allow-origin"), null);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("cache-control"), "no-store");
    assert.equal(health.headers.get("x-powered-by"), null);
  });

  // ---------- rate limiting ----------
  test("repeated failed logins are blocked, per account, even with the right password afterwards", async () => {
    await owner(base, "a@example.com", "Shop A");
    const config = loadConfig({});
    const limited = serve({ rateLimits: { ...config.rateLimits, loginPerAccount: 3, loginPerIp: 100, registerPerIp: 100 } });
    const c = client(limited);
    for (let i = 0; i < 3; i++) assert.equal((await c.post("/api/auth/login", { email: "a@example.com", password: "wrong-password" })).status, 401);
    const blocked = await c.post("/api/auth/login", { email: "A@EXAMPLE.COM", password: PASSWORD });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.code, "RATE_LIMITED");
    assert.equal((await c.post("/api/auth/login", { email: "other@example.com", password: "x" })).status, 401);
  });

  test("registration is limited per address", async () => {
    const config = loadConfig({});
    const limited = serve({ rateLimits: { ...config.rateLimits, registerPerIp: 2 } });
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await client(limited).post("/api/auth/register", { name: "A", email: `r${i}@example.com`, password: PASSWORD })).status);
    }
    assert.deepEqual(statuses, [201, 201, 429]);
  });

  // ---------- migration of records saved before accounts ----------
  test("legacy records are assigned without altering them, and the step can be undone", async () => {
    const col = Transaction.collection;
    const legacy = [1, 2].map((n) => ({
      ...legacySale(n * 10), confirmedAt: new Date("2026-10-08T05:00:00Z"), updatedAt: new Date("2026-10-08T05:00:00Z"), __v: 0
    }));
    await col.insertMany(legacy.map((d) => ({ ...d })));
    const otherShop = new mongoose.Types.ObjectId();
    await col.insertOne({ ...legacySale(77), shopId: otherShop, confirmedAt: new Date() });
    const before = await findUnowned(col);
    assert.equal(before.length, 2);

    const shopId = new mongoose.Types.ObjectId();
    const ids = before.map((d) => d._id);
    assert.equal(await assignTransactions(col, ids, shopId), 2);
    assert.equal(await assignTransactions(col, ids, new mongoose.Types.ObjectId()), 0, "running again changes nothing");
    const after = await col.find({ _id: { $in: ids } }).toArray();
    assert.deepEqual(after.map(({ shopId: s, ...rest }) => rest), before, "only shopId was added");
    assert.ok(after.every((d) => d.shopId.equals(shopId)));
    assert.equal(await col.countDocuments({ shopId: otherShop }), 1);

    assert.equal(await unassignTransactions(col, ids, shopId), 2);
    assert.deepEqual(await col.find({ _id: { $in: ids } }).toArray(), before);
  });
});

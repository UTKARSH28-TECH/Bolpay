// Sales history, search, reversal and refunds, with real sign-in against a REAL MongoDB replica set.
// Skipped unless MONGODB_TEST_URI is set.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Counter } from "../models/Counter.js";
import { Product } from "../models/Product.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { hashPassword } from "../services/password.js";
import { getBusinessDate } from "../services/businessDay.js";
import { parseHistoryQuery } from "../services/saleHistory.js";
import { validateRefund, validateReversal } from "../validation/validateReversal.js";

test("search input is read strictly", () => {
  assert.equal(parseHistoryQuery({ number: "12" }).query.saleNumber, "S-000012");
  assert.equal(parseHistoryQuery({ number: "s-000012" }).query.saleNumber, "S-000012");
  assert.equal(parseHistoryQuery({ amount: "58.5" }).query.amountPaise, 5850);
  assert.deepEqual(parseHistoryQuery({}).query, { page: 1, limit: 20 });
  for (const bad of [
    { number: "abc" },
    { number: ["1", "2"] },
    { number: { $ne: null } },
    { from: "2026-02-30" },
    { from: "2026-11-02", to: "2026-11-01" },
    { method: "cheque" },
    { status: "deleted" },
    { amount: "1e9" },
    { amount: "-5" },
    { page: "0" },
    { limit: "500" }
  ]) {
    assert.ok(parseHistoryQuery(bad).errors, JSON.stringify(bad));
  }
});

test("reversal and refund requests are checked", () => {
  assert.equal(validateReversal({ requestId: "reverse-0001", reason: "  wrong item  " }).value.reason, "wrong item");
  for (const bad of [{}, { requestId: "short", reason: "abc" }, { requestId: "reverse-0001", reason: "  " }, { requestId: "reverse-0001", reason: "x".repeat(201) }]) {
    assert.equal(validateReversal(bad).ok, false, JSON.stringify(bad));
  }
  const refund = { requestId: "refund-0001", method: "cash", amount: 10 };
  assert.equal(validateRefund(refund).value.amountPaise, 1000);
  for (const bad of [{ method: "cheque" }, { amount: 0 }, { amount: -1 }, { amount: "10" }, { amount: 1.005 }, { reference: 5 }, { requestId: "x" }]) {
    assert.equal(validateRefund({ ...refund, ...bad }).ok, false, JSON.stringify(bad));
  }
});

const uri = process.env.MONGODB_TEST_URI;
const PASSWORD = "a-long-test-password";
const MODELS = { User, Shop, Session, Product, StockMovement };
const ALL = [...Object.values(MODELS), Transaction, Counter];

describe("transactions and recall [real MongoDB replica set]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, maggi, sugar;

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
    assert.equal((await c.post("/api/auth/register", { name: "Asha", email, password: PASSWORD })).status, 201);
    assert.equal((await c.put("/api/shop/me", { name: shop, category: "kirana" })).status, 201);
    return c;
  };
  const addProduct = async (who, over) => {
    const res = await who.post("/api/products", { unit: "packet", sellingPrice: 14, stock: 20, ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.product;
  };

  let keys = 0;
  const line = (p, quantity = 1) => ({ productId: p.id, quantity, unit: p.unit });
  const sell = async (who, items, total, over = {}) => {
    const res = await who.post("/api/transactions", { idempotencyKey: `recall-sale-${++keys}`, items, payments: [{ method: "cash", amount: total }], ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.transaction;
  };
  const reverse = (who, sale, over = {}) => who.post(`/api/transactions/${sale._id}/reversal`, { requestId: `reversal-${sale._id}`, reason: "Customer returned it", ...over });
  const refund = (who, sale, amount, over = {}) => who.post(`/api/transactions/${sale._id}/refunds`, { requestId: `refund-${++keys}-key`, method: "cash", amount, ...over });
  const history = async (who, query = "") => {
    const res = await who.get(`/api/transactions/history${query}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const numbers = async (query) => (await history(a, query)).sales.map((s) => s.saleNumber);
  const stockOf = async (p) => (await Product.findById(p.id).lean()).stockMilli / 1000;
  const state = async () => ({
    stock: [await stockOf(maggi), await stockOf(sugar)],
    reversals: await StockMovement.countDocuments({ type: "sale_reversal" }),
    reversed: await Transaction.countDocuments({ status: "reversed" })
  });

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_recall_${Date.now()}` });
    assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
    await Promise.all(ALL.map((m) => m.init()));
    const config = loadConfig({});
    config.rateLimits = { ...config.rateLimits, registerPerIp: 10_000, loginPerIp: 10_000, loginPerAccount: 10_000 };
    server = createApp({ Transaction, isDbConnected: isDatabaseConnected, models: MODELS, config }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });
  beforeEach(async () => {
    await Promise.all(ALL.map((m) => m.deleteMany({})));
    a = await owner("asha@example.test", "Asha Stores");
    b = await owner("bala@example.test", "Bala Mart");
    maggi = await addProduct(a, { name: "Maggi" });
    sugar = await addProduct(a, { name: "Sugar", unit: "kg", sellingPrice: 46, stock: 10 });
  });

  // ---------- history and recall ----------
  test("sales are listed newest first with their number, discount, payments and status", async () => {
    await sell(a, [line(maggi, 2)], 28);
    await sell(a, [line(maggi), line(sugar, 0.5)], 35, {
      discount: { type: "amount", value: 2 },
      payments: [{ method: "cash", amount: 20 }, { method: "upi", amount: 15, received: true }]
    });
    const { sales, total, page, limit, timeZone } = await history(a);
    assert.deepEqual([total, page, limit, timeZone], [2, 1, 20, "Asia/Kolkata"]);
    assert.deepEqual(sales.map((s) => [s.saleNumber, s.total, s.discount, s.status, s.itemCount]), [["S-000002", 35, 2, "completed", 2], ["S-000001", 28, 0, "completed", 1]]);
    assert.deepEqual(sales[0].payments, [{ method: "cash", amount: 20 }, { method: "upi", amount: 15 }]);
    assert.deepEqual(sales[0].itemNames, ["Maggi", "Sugar"]);
    assert.doesNotMatch(JSON.stringify(sales), /idempotency|requestHash|transcript/);
  });

  test("search by receipt number, amount, date, method and status", async () => {
    const first = await sell(a, [line(maggi)], 14);
    await sell(a, [line(maggi, 2)], 28, { payments: [{ method: "upi", amount: 28, received: true }] });
    await sell(a, [line(maggi, 3)], 42, { payments: [{ method: "card", amount: 40 }, { method: "cash", amount: 2 }] });
    // One sale moved to a known earlier day: 00:10 IST on 3 March is still 2 March in UTC.
    await Transaction.collection.updateOne({ _id: new mongoose.Types.ObjectId(first._id) }, { $set: { confirmedAt: new Date("2026-03-03T00:10:00+05:30") } });
    await reverse(a, first);

    assert.deepEqual(await numbers("?number=2"), ["S-000002"]);
    assert.deepEqual(await numbers("?number=S-000003"), ["S-000003"]);
    assert.deepEqual(await numbers("?number=99"), []);
    assert.deepEqual(await numbers("?amount=28"), ["S-000002"]);
    assert.deepEqual(await numbers("?amount=28.01"), []);
    assert.deepEqual(await numbers("?from=2026-03-03&to=2026-03-03"), ["S-000001"]);
    assert.deepEqual(await numbers("?to=2026-03-02"), []);
    const today = getBusinessDate(new Date(), "Asia/Kolkata");
    assert.deepEqual(await numbers(`?from=${today}`), ["S-000003", "S-000002"]);
    assert.deepEqual(await numbers("?method=upi"), ["S-000002"]);
    assert.deepEqual(await numbers("?method=cash"), ["S-000003", "S-000001"]);
    assert.deepEqual(await numbers("?method=split"), ["S-000003"]);
    assert.deepEqual(await numbers("?status=reversed"), ["S-000001"]);
    assert.deepEqual(await numbers("?status=completed"), ["S-000003", "S-000002"]);
    assert.deepEqual(await numbers("?status=completed&method=cash&amount=42"), ["S-000003"]);
    assert.equal((await a.get("/api/transactions/history?number=abc")).status, 400);
    assert.equal((await a.get("/api/transactions/history?status=reversed&status=completed")).status, 400);
  });

  test("results are paged by the server", async () => {
    for (let i = 0; i < 5; i++) await sell(a, [line(maggi)], 14);
    const second = await history(a, "?limit=2&page=2");
    assert.deepEqual([second.total, second.sales.map((s) => s.saleNumber)], [5, ["S-000003", "S-000002"]]);
    assert.deepEqual(await numbers("?limit=2&page=4"), []);
  });

  test("a sale's details include its stock records", async () => {
    const sale = await sell(a, [line(maggi, 2), line(sugar, 1)], 74);
    const { body } = await a.get(`/api/transactions/${sale._id}`);
    assert.equal(body.reversible, true);
    assert.deepEqual(body.movements.map((m) => [m.productName, m.type, m.change, m.after]).sort(), [["Maggi", "sale", -2, 18], ["Sugar", "sale", -1, 9]]);
    assert.deepEqual(body.transaction.items.map((i) => [i.productName, i.quantity, i.unitLabel, i.unitPrice, i.subtotal]), [["Maggi", 2, "packet", 14, 28], ["Sugar", 1, "kg", 46, 46]]);
  });

  test("older sales are listed and readable but cannot be reversed or refunded", async () => {
    const shop = await Shop.findOne({ name: "Asha Stores" });
    const { insertedId } = await Transaction.collection.insertOne({
      shopId: shop._id,
      transcript: "ek chai",
      items: [{ productId: "tea", productName: "Tea", quantity: 1, unitPrice: 10, subtotal: 10, decision: "accept" }],
      total: 10,
      confirmedAt: new Date("2026-01-05T10:00:00Z")
    });
    await Transaction.collection.insertOne({ transcript: "no shop", items: [{ productName: "Tea", quantity: 1, subtotal: 5 }], total: 5, confirmedAt: new Date() });
    const before = JSON.stringify(await Transaction.collection.find({ status: { $exists: false } }).sort({ _id: 1 }).toArray());

    const { sales, total } = await history(a);
    assert.deepEqual([total, sales[0].total, sales[0].beforeCheckout, sales[0].saleNumber], [1, 10, true, undefined]); // the shopless one is nobody's
    assert.deepEqual((await history(a, "?amount=10&status=completed")).total, 1);
    const old = { _id: String(insertedId) };
    const detail = (await a.get(`/api/transactions/${old._id}`)).body;
    assert.equal(detail.reversible, false);
    assert.match(detail.reversalBlocked, /before checkout/);
    assert.equal((await reverse(a, old)).body.code, "NOT_REVERSIBLE");
    assert.equal((await refund(a, old, 1)).body.code, "NOT_REVERSED");
    assert.equal(JSON.stringify(await Transaction.collection.find({ status: { $exists: false } }).sort({ _id: 1 }).toArray()), before);
    assert.equal(await stockOf(maggi), 20);
  });

  // ---------- reversal ----------
  test("reversing returns the stock with linked records and keeps the original sale", async () => {
    const sale = await sell(a, [line(maggi, 3), line(sugar, 0.5)], 65);
    const res = await reverse(a, sale);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const after = res.body.transaction;
    assert.equal(after.status, "reversed");
    assert.deepEqual([after.reversal.reason, after.reversal.reversedBy.name, "requestId" in after.reversal], ["Customer returned it", "Asha", false]);
    assert.ok(after.reversal.reversedAt);
    for (const key of ["saleNumber", "total", "totalPaise", "subtotalPaise", "confirmedAt"]) assert.equal(after[key], sale[key], key);
    assert.deepEqual(after.items, sale.items);
    assert.deepEqual(after.payments, sale.payments);
    assert.equal(after.refunds, undefined, "reversing refunds nothing by itself");
    assert.deepEqual([await stockOf(maggi), await stockOf(sugar)], [20, 10]);

    const movements = await StockMovement.find({ type: "sale_reversal" }).lean();
    assert.equal(movements.length, 2);
    for (const m of movements) {
      assert.equal(String(m.saleId), sale._id);
      assert.equal(String(m.reversalId), after.reversal._id);
      assert.match(m.reason, /^Reversal of S-000001: Customer returned it$/);
      assert.equal(m.afterMilli - m.beforeMilli, m.deltaMilli);
      assert.ok(m.deltaMilli > 0);
    }
    const stockHistory = (await a.get(`/api/inventory/history?productId=${maggi.id}`)).body.movements;
    assert.deepEqual(stockHistory.map((m) => [m.type, m.change]), [["sale_reversal", 3], ["sale", -3], ["initial", 20]]);
    assert.equal((await a.get(`/api/transactions/${sale._id}`)).body.movements.length, 4);
  });

  test("reversed sales leave today's figures; the recent list marks them", async () => {
    const gone = await sell(a, [line(maggi, 3)], 42);
    await sell(a, [line(maggi)], 14);
    await reverse(a, gone);
    const today = (await a.get("/api/analytics/today")).body;
    assert.deepEqual([today.summary.totalSales, today.summary.transactionCount, today.summary.itemsSold], [14, 1, 1]);
    const recent = (await a.get("/api/transactions?limit=5")).body.transactions;
    assert.deepEqual(recent.map((t) => [t.saleNumber, t.status]), [["S-000002", undefined], ["S-000001", "reversed"]]);
  });

  test("a sale is reversed once: retries repeat the answer, another request is refused", async () => {
    const sale = await sell(a, [line(maggi, 3)], 42);
    assert.equal((await reverse(a, sale)).status, 201);
    const retry = await reverse(a, sale);
    assert.deepEqual([retry.status, retry.body.repeated], [200, true]);
    const other = await reverse(a, sale, { requestId: "another-request-1" });
    assert.deepEqual([other.status, other.body.code], [409, "ALREADY_REVERSED"]);
    assert.deepEqual(await state(), { stock: [20, 10], reversals: 1, reversed: 1 });
  });

  test("many reversals at the same moment restore the stock once", async () => {
    const sale = await sell(a, [line(maggi, 3), line(sugar, 1)], 88);
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => reverse(a, sale, { requestId: `racing-request-${i}` })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409], JSON.stringify(results.map((r) => r.body.error)));
    assert.deepEqual(await state(), { stock: [20, 10], reversals: 2, reversed: 1 });
  });

  test("reversal beside a checkout and an adjustment loses nothing", async () => {
    const sale = await sell(a, [line(maggi, 5)], 70);
    const results = await Promise.all([
      reverse(a, sale),
      a.post("/api/transactions", { idempotencyKey: "beside-reversal-1", items: [line(maggi, 2)], payments: [{ method: "cash", amount: 28 }] }),
      a.post("/api/inventory/adjustments", { productId: maggi.id, type: "stock_in", quantity: 1, requestId: "beside-reversal-2", reason: "" })
    ]);
    assert.deepEqual(results.map((r) => r.status), [201, 201, 201]);
    assert.equal(await stockOf(maggi), 19); // 20 - 5 + 5 - 2 + 1
  });

  test("a failure part-way through a reversal changes nothing, and it can be tried again", async (t) => {
    t.mock.method(console, "error", () => {});
    const sale = await sell(a, [line(maggi, 3), line(sugar, 1)], 88);
    const sold = { stock: [17, 9], reversals: 0, reversed: 0 };

    const original = Product.findOneAndUpdate.bind(Product);
    let calls = 0;
    const second = t.mock.method(Product, "findOneAndUpdate", (...args) => {
      if (++calls === 2) throw new Error("forced failure on the second product");
      return original(...args);
    });
    assert.equal((await reverse(a, sale)).status, 500);
    assert.equal(calls, 2);
    second.mock.restore();
    assert.deepEqual(await state(), sold);

    for (const [model, method] of [[StockMovement, "insertMany"], [Transaction, "findOneAndUpdate"]]) {
      const mock = t.mock.method(model, method, () => {
        throw new Error(`forced ${method} failure`);
      });
      assert.equal((await reverse(a, sale)).status, 500, method);
      mock.mock.restore();
      assert.deepEqual(await state(), sold, method);
    }
    assert.equal((await reverse(a, sale)).status, 201);
    assert.deepEqual(await state(), { stock: [20, 10], reversals: 2, reversed: 1 });
  });

  test("stock goes back to deleted and inactive products, converted if the unit changed", async () => {
    const gone = await addProduct(a, { name: "Gone", stock: 2 });
    const sale = await sell(a, [line(gone, 2), line(sugar, 10)], 488);
    await a.del(`/api/products/${gone.id}`);
    // Sugar is sold out, so its unit may change from kg to grams.
    const changed = await a.put(`/api/products/${sugar.id}`, { name: "Sugar", unit: "g", sellingPrice: 0.05 });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal((await reverse(a, sale)).status, 201);
    assert.deepEqual([await stockOf(gone), await stockOf(sugar)], [2, 10000]);
  });

  test("a unit that cannot be converted blocks the reversal without changing anything", async () => {
    const rope = await addProduct(a, { name: "Rope", stock: 3 });
    const sale = await sell(a, [line(maggi), line(rope, 3)], 56);
    assert.equal((await a.put(`/api/products/${rope.id}`, { name: "Rope", unit: "kg", sellingPrice: 14 })).status, 200);
    const res = await reverse(a, sale);
    assert.deepEqual([res.status, res.body.code], [409, "NOT_REVERSIBLE"]);
    assert.match(res.body.error, /Rope is now measured differently/);
    assert.deepEqual([await stockOf(maggi), await stockOf(rope)], [19, 0]);
    assert.equal((await Transaction.findById(sale._id)).status, "completed");
  });

  // ---------- refunds ----------
  test("refunds are recorded after a reversal and can never exceed what was paid", async () => {
    const sale = await sell(a, [line(maggi, 3)], 37.8, { discount: { type: "percent", value: 10 } });
    assert.equal((await refund(a, sale, 1)).body.code, "NOT_REVERSED");
    await reverse(a, sale);

    const over = await refund(a, sale, 37.81);
    assert.deepEqual([over.status, over.body.code, over.body.remaining], [409, "REFUND_TOO_LARGE", 37.8]);
    const part = await refund(a, sale, 20, { method: "upi", reference: "back-1" });
    assert.equal(part.status, 201, JSON.stringify(part.body));
    assert.deepEqual(part.body.transaction.refunds.map((r) => [r.method, r.amountPaise, r.reference, r.recordedBy.name, "requestId" in r]), [["upi", 2000, "back-1", "Asha", false]]);
    assert.equal((await refund(a, sale, 17.81)).body.remaining, 17.8);
    const rest = await refund(a, sale, 17.8);
    assert.equal(rest.body.transaction.refundedPaise, 3780);
    assert.equal((await refund(a, sale, 0.01)).body.code, "REFUND_TOO_LARGE");
    assert.equal((await history(a)).sales[0].refunded, 37.8);
    assert.doesNotMatch(JSON.stringify(rest.body), /verif/i);
    assert.equal(await stockOf(maggi), 20, "refunds do not move stock");
  });

  test("a repeated refund request records one refund", async () => {
    const sale = await sell(a, [line(maggi, 3)], 42);
    await reverse(a, sale);
    const same = { requestId: "same-refund-key" };
    const results = await Promise.all(Array.from({ length: 6 }, () => refund(a, sale, 10, same)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    assert.equal((await Transaction.findById(sale._id)).refundedPaise, 1000);
    const changed = await refund(a, sale, 11, same);
    assert.deepEqual([changed.status, changed.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);
  });

  test("competing refunds cannot together exceed the amount paid", async () => {
    const sale = await sell(a, [line(maggi, 3)], 42);
    await reverse(a, sale);
    const results = await Promise.all(Array.from({ length: 6 }, () => refund(a, sale, 20)));
    assert.equal(results.filter((r) => r.status === 201).length, 2);
    assert.equal((await Transaction.findById(sale._id)).refundedPaise, 4000);
  });

  // ---------- access ----------
  test("another shop, staff, strangers and foreign origins cannot see or reverse a sale", async () => {
    const sale = await sell(a, [line(maggi, 3)], 42);
    assert.equal((await history(b)).total, 0);
    assert.equal((await history(b, "?number=1")).total, 0);
    assert.equal((await b.get(`/api/transactions/${sale._id}`)).status, 404);
    assert.equal((await reverse(b, sale)).status, 404);
    assert.equal((await refund(b, sale, 1)).status, 404);

    const shop = await Shop.findOne({ name: "Asha Stores" });
    await User.create({ name: "Helper", email: "helper@example.test", passwordHash: await hashPassword(PASSWORD), role: "staff", shopId: shop._id });
    const staff = client();
    assert.equal((await staff.post("/api/auth/login", { email: "helper@example.test", password: PASSWORD })).status, 200);
    assert.equal((await history(staff)).total, 1, "staff may look up bills");
    assert.equal((await reverse(staff, sale)).status, 403);
    assert.equal((await refund(staff, sale, 1)).status, 403);

    const anonymous = client();
    for (const res of [await anonymous.get("/api/transactions/history"), await reverse(anonymous, sale), await refund(anonymous, sale, 1)]) assert.equal(res.status, 401);
    const forged = await fetch(`${base}/api/transactions/${sale._id}/reversal`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
    assert.equal(forged.status, 415);
    assert.equal((await a.post("/api/transactions/not-an-id/reversal", {})).status, 404);
    assert.equal((await a.post(`/api/transactions/${sale._id}/reversal`, { requestId: "reason-missing-1" })).status, 400);
    assert.deepEqual(await state(), { stock: [17, 10], reversals: 0, reversed: 0 });
  });
});

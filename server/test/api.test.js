// Run with: npm test
// - HTTP tests below use IN-MEMORY STUBS in place of the Mongoose models (no database involved).
//   They verify validation, pricing, status codes and what would be handed to the database.
// - connectDatabase failure is tested for real (connects to a closed port).
// - Real persistence, concurrency and isolation are tested in sales.test.js and db.integration.test.js.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../app.js";
import { testAuth } from "./helpers/testAuth.js";
import { PRODUCTS, productId, saleStubs } from "./helpers/saleStubs.js";
import { convertQuantity, linePaise } from "../services/units.js";
import { connectDatabase } from "../config/database.js";

const { saved, Transaction, Product, checkout } = saleStubs();

let server, base, dbUp = true;
before(async () => {
  const app = createApp({ Transaction, Product, isDbConnected: () => dbUp, authenticate: testAuth, checkout });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (body) =>
  fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

let keys = 0;
/** Cash for exactly what the lines come to (any amount when a line is invalid and refused first). */
const cashFor = (items) => {
  const paise = items.reduce((sum, i) => {
    const product = Object.values(PRODUCTS).find((p) => String(p._id) === i.productId);
    const milli = product && convertQuantity(i.quantity, i.unit, product.unit);
    return sum + (milli > 0 ? linePaise(milli, product.sellingPricePaise) : 0);
  }, 0);
  return [{ method: "cash", amount: (paise || 100) / 100 }];
};
const sale = (items, over = {}) => ({ idempotencyKey: `test-key-${++keys}`, transcript: "test", items, payments: cashFor(items), ...over });
const item = (key = "tea", over = {}) => ({ productId: productId(key), quantity: 1, unit: key === "parle" ? "packet" : "piece", ...over });

test("prices and totals come from the products, not the request", async () => {
  const res = await post(
    sale([
      { ...item("parle", { quantity: 2, decision: "accept" }), unitPrice: 0.01, subtotal: 0.02, productName: "Fake name" },
      item("tea")
    ], { total: 1, transcript: "do parle ji aur ek chai" })
  );
  assert.equal(res.status, 201);
  const { transaction } = await res.json();
  assert.equal(transaction.total, 30);
  assert.equal(transaction.totalPaise, 3000);
  assert.deepEqual(transaction.items.map((i) => [i.productName, i.quantity, i.unitPrice, i.subtotal]), [["Parle-G", 2, 10, 20], ["Tea", 1, 10, 10]]);
  assert.ok(transaction.confirmedAt, "server sets confirmedAt");
  assert.equal("idempotencyKey" in transaction, false);
  assert.equal("requestHash" in transaction, false);
});

test("part quantities are priced exactly, in the product's unit", async () => {
  const half = await (await post(sale([item("sugar", { quantity: 0.5, unit: "kg" })]))).json();
  assert.equal(half.transaction.total, 22.75);
  const grams = await (await post(sale([item("sugar", { quantity: 250, unit: "g" })]))).json();
  assert.deepEqual([grams.transaction.items[0].quantity, grams.transaction.items[0].unit, grams.transaction.total], [0.25, "kg", 11.38]);
});

test("units and quantities that do not fit the product are refused", async () => {
  for (const bad of [
    item("tea", { quantity: 0.5 }),
    item("tea", { unit: "kg" }),
    item("parle", { unit: "box" }),
    item("sugar", { quantity: 1, unit: "l" }),
    item("sugar", { quantity: 0.0001, unit: "kg" })
  ]) {
    assert.equal((await post(sale([bad]))).status, 400, JSON.stringify(bad));
  }
});

test("unknown, inactive and malformed products are refused, and one bad line blocks the whole sale", async () => {
  const before = saved.length;
  const unknown = await post(sale([item("tea"), item("tea", { productId: "650000000000000000000099" })]));
  assert.equal(unknown.status, 400);
  assert.equal((await unknown.json()).items[0].error, "This product is not available.");
  assert.match((await (await post(sale([item("old")]))).json()).error, /inactive/);
  assert.equal((await post(sale([item("tea", { productId: "parle-g" })]))).status, 400);
  assert.equal(saved.length, before);
});

test("an unconfirmed (review) item is rejected", async () => {
  assert.equal((await post(sale([item("tea", { decision: "review" })]))).status, 400);
  assert.equal((await post(sale([item("tea", { decision: "confirmed" })]))).status, 201);
});

test("invalid quantity is rejected (0, negative, text, missing, too large)", async () => {
  for (const quantity of [0, -2, "2", undefined, 1_000_001]) {
    assert.equal((await post(sale([item("tea", { quantity })]))).status, 400, `quantity ${JSON.stringify(quantity)}`);
  }
});

test("a changed price is reported instead of being charged silently", async () => {
  const res = await post(sale([item("tea", { expectedUnitPrice: 8 })]));
  assert.equal(res.status, 409);
  const json = await res.json();
  assert.equal(json.code, "PRICE_CHANGED");
  assert.deepEqual(json.items.map((i) => [i.name, i.unitPrice]), [["Tea", 10]]);
  assert.equal((await post(sale([item("tea", { expectedUnitPrice: 10 })]))).status, 201);
});

test("the same key returns the first sale; a different bill under it is refused", async () => {
  const body = sale([item("tea", { quantity: 3 })]);
  const first = await post(body);
  const count = saved.length;
  const again = await post(body);
  assert.deepEqual([first.status, again.status], [201, 200]);
  const json = await again.json();
  assert.equal(json.repeated, true);
  assert.equal(json.transaction._id, (await first.json()).transaction._id);
  const different = await post({ ...body, items: [item("tea", { quantity: 4 })], payments: [{ method: "cash", amount: 40 }] });
  assert.equal(different.status, 409);
  assert.equal((await different.json()).code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(saved.length, count);
});

test("missing key, empty items, long transcript and malformed JSON are rejected; transcript is optional", async () => {
  assert.equal((await post({ transcript: "x", items: [item()] })).status, 400);
  assert.equal((await post(sale([]))).status, 400);
  assert.equal((await post(sale([item()], { transcript: "x".repeat(501) }))).status, 400);
  assert.equal((await post(sale([item()], { transcript: undefined }))).status, 201);
  const bad = await fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
  assert.equal(bad.status, 400);
});

test("database unavailable: save returns a clear 503 and /api/health reports disconnected", async () => {
  dbUp = false;
  try {
    const res = await post(sale([item()]));
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /unavailable/i);
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 503);
    assert.deepEqual(await health.json(), { success: false, database: "disconnected" });
  } finally {
    dbUp = true;
  }
  const ok = await fetch(`${base}/api/health`);
  assert.deepEqual(await ok.json(), { success: true, database: "connected" });
});

test("REAL: connectDatabase fails with a clear message when MongoDB is unreachable (no credentials leaked)", async () => {
  await assert.rejects(
    () => connectDatabase("mongodb://user:secret@127.0.0.1:1/bolpay", { timeoutMs: 1500 }),
    (err) => /Could not connect to MongoDB/.test(err.message) && !/secret/.test(err.message)
  );
});

test("REAL: connectDatabase fails clearly when MONGODB_URI is missing", async () => {
  await assert.rejects(() => connectDatabase(undefined), /MONGODB_URI is not set/);
});

test("scores that are 1 plus floating-point noise are tolerated; clearly invalid scores are not", async () => {
  assert.equal((await post(sale([item("tea", { tfidfScore: 1.0000000000000002 })]))).status, 201);
  assert.equal((await post(sale([item("tea", { combinedScore: 1.5 })]))).status, 400);
});

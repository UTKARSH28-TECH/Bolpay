// Run with: npm test
// - HTTP tests below use an IN-MEMORY STUB in place of the Mongoose model (no database involved).
//   They verify validation, status codes and what would be handed to the database.
// - connectDatabase failure is tested for real (connects to a closed port).
// - Real persistence is tested in db.integration.test.js, which only runs when MONGODB_TEST_URI is set.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../app.js";
import { testAuth } from "./helpers/testAuth.js";
import { connectDatabase } from "../config/database.js";

const saved = [];
const stubModel = {
  async create(doc) {
    const stored = { _id: `stub-${saved.length + 1}`, ...doc };
    saved.push(stored);
    return stored;
  }
};

let server, base, dbUp = true;
before(async () => {
  const app = createApp({ Transaction: stubModel, isDbConnected: () => dbUp, authenticate: testAuth });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (body) =>
  fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const item = (over = {}) => ({
  productId: "tea", productName: "Tea", quantity: 1, unitPrice: 10, subtotal: 10, matchedAlias: "chai",
  levenshteinScore: 1, tfidfScore: 1, combinedScore: 1, decision: "accept", ...over
});

test('saves "do parle ji aur ek chai"', async () => {
  const body = {
    transcript: "do parle ji aur ek chai",
    items: [item({ productId: "parle-g", productName: "Parle-G", quantity: 2, subtotal: 20, matchedAlias: "parle ji" }), item()],
    total: 30
  };
  const res = await post(body);
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.equal(json.transaction.total, 30);
  assert.ok(json.transaction.confirmedAt, "server sets confirmedAt");
});

test('saves "teen samosa"', async () => {
  const res = await post({
    transcript: "teen samosa",
    items: [item({ productId: "samosa", productName: "Samosa", quantity: 3, unitPrice: 15, subtotal: 45, matchedAlias: "samosa" })],
    total: 45
  });
  assert.equal(res.status, 201);
});

test("review item is rejected until the frontend marks it confirmed", async () => {
  const review = { transcript: "ek samosse", total: 15 };
  const samosa = { productId: "samosa", productName: "Samosa", unitPrice: 15, subtotal: 15 };
  assert.equal((await post({ ...review, items: [item({ ...samosa, decision: "review" })] })).status, 400);
  assert.equal((await post({ ...review, items: [item({ ...samosa, decision: "confirmed" })] })).status, 201);
});

test("unresolved item is rejected until the user resolves it", async () => {
  const unresolved = item({ productId: null, productName: null, unitPrice: null, subtotal: 0, decision: "unresolved" });
  assert.equal((await post({ transcript: "paanch rupay wali chocolate", items: [unresolved], total: 0 })).status, 400);
  const resolved = item({ productId: "coke", productName: "Coke", unitPrice: 40, subtotal: 40, matchedAlias: null, decision: "confirmed" });
  assert.equal((await post({ transcript: "paanch rupay wali chocolate", items: [resolved], total: 40 })).status, 201);
});

test("an unresolved item mixed into an otherwise valid sale blocks the whole sale", async () => {
  const bad = item({ productId: null, productName: "papad", decision: "unresolved", subtotal: 0, unitPrice: 0 });
  const res = await post({ transcript: "ek chai papad", items: [item(), bad], total: 10 });
  assert.equal(res.status, 400);
});

test("invalid quantity is rejected (0, negative, fractional, text)", async () => {
  for (const quantity of [0, -2, 1.5, "2"]) {
    const res = await post({ transcript: "x", items: [item({ quantity, subtotal: 10 })], total: 10 });
    assert.equal(res.status, 400, `quantity ${JSON.stringify(quantity)} should be rejected`);
  }
});

test("incorrect frontend total is rejected, not trusted", async () => {
  const res = await post({ transcript: "ek chai", items: [item()], total: 1 });
  assert.equal(res.status, 400);
  assert.match((await res.json()).details[0], /total/);
});

test("incorrect frontend subtotal is rejected, not trusted", async () => {
  const res = await post({ transcript: "do chai", items: [item({ quantity: 2, subtotal: 5 })], total: 5 });
  assert.equal(res.status, 400);
});

test("empty items array / missing transcript / malformed JSON are rejected", async () => {
  assert.equal((await post({ transcript: "x", items: [], total: 0 })).status, 400);
  assert.equal((await post({ items: [item()], total: 10 })).status, 400);
  const bad = await fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
  assert.equal(bad.status, 400);
});

test("negative price/total are rejected", async () => {
  assert.equal((await post({ transcript: "x", items: [item({ unitPrice: -10, subtotal: -10 })], total: -10 })).status, 400);
});

test("nothing invalid reached the (stub) database", () => {
  // Only the 4 valid sales above were handed to the model.
  assert.equal(saved.length, 4);
  assert.ok(saved.every((t) => t.items.every((i) => ["accept", "confirmed"].includes(i.decision))));
});

test("database unavailable: save returns a clear 503 and /api/health reports disconnected", async () => {
  dbUp = false;
  try {
    const res = await post({ transcript: "ek chai", items: [item()], total: 10 });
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
  const good = await post({ transcript: "teen samosa", items: [item({ tfidfScore: 1.0000000000000002 })], total: 10 });
  assert.equal(good.status, 201);
  const bad = await post({ transcript: "x", items: [item({ combinedScore: 1.5 })], total: 10 });
  assert.equal(bad.status, 400);
});

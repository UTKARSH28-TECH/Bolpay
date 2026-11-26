// Real MongoDB persistence test. Skipped unless MONGODB_TEST_URI points at a MongoDB you can write to.
// SAFETY: it never touches the database named in the URI. It uses a throwaway database
// (bolpay_test_<timestamp>) on the same server and drops it afterwards.
//   PowerShell:  $env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test"; npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { testAuth, TEST_SHOP_ID } from "./helpers/testAuth.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Product } from "../models/Product.js";
import { Transaction } from "../models/Transaction.js";

const TEST_DB = `bolpay_test_persist_${Date.now()}`;

const uri = process.env.MONGODB_TEST_URI;
const skip = uri ? false : "MONGODB_TEST_URI not set (real MongoDB not available)";

let server, base;
before(async () => {
  if (!uri) return;
  await connectDatabase(uri, { dbName: TEST_DB });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // finish index builds before the database is dropped
  assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
  server = createApp({ Transaction, Product, isDbConnected: isDatabaseConnected, authenticate: testAuth }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (!uri) return;
  if (mongoose.connection.name.startsWith("bolpay_test_")) await mongoose.connection.dropDatabase();
  server.close();
  await disconnectDatabase();
});

test("REAL MongoDB: a confirmed sale is persisted and can be read back", { skip }, async () => {
  const make = (name, aliases) => Product.create({ shopId: TEST_SHOP_ID, name, aliases, unit: "piece", sellingPricePaise: 1000, stockMilli: 10_000 });
  const [parle, tea] = await Promise.all([make("Parle-G", ["parle ji"]), make("Tea", ["chai"])]);
  const line = (p, quantity, alias) => ({ productId: String(p._id), quantity, unit: "piece", matchedAlias: alias, levenshteinScore: 1, tfidfScore: 1, combinedScore: 1, decision: "accept" });
  const body = { idempotencyKey: "integration-1", payments: [{ method: "cash", amount: 30 }], transcript: "do parle ji aur ek chai", items: [line(parle, 2, "parle ji"), line(tea, 1, "chai")] };
  const res = await fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal(res.status, 201);
  const { transaction } = await res.json();

  const stored = await mongoose.connection.db.collection("transactions").findOne({ _id: new mongoose.Types.ObjectId(transaction._id) });
  assert.equal(stored.total, 30);
  assert.equal(stored.items.length, 2);
  assert.ok(stored.confirmedAt && stored.createdAt && stored.updatedAt);
});

test("REAL MongoDB: invalid sale writes nothing", { skip }, async () => {
  const before = await Transaction.countDocuments();
  const res = await fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idempotencyKey: "integration-2", items: [] }) });
  assert.equal(res.status, 400);
  assert.equal(await Transaction.countDocuments(), before);
});

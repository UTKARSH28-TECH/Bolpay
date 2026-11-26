// Real MongoDB persistence test. Skipped unless MONGODB_TEST_URI points at a MongoDB you can write to.
// SAFETY: it never touches the database named in the URI. It uses a throwaway database
// (bolpay_test_<timestamp>) on the same server and drops it afterwards.
//   PowerShell:  $env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test"; npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { testAuth } from "./helpers/testAuth.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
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
  server = createApp({ Transaction, isDbConnected: isDatabaseConnected, authenticate: testAuth }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (!uri) return;
  if (mongoose.connection.name.startsWith("bolpay_test_")) await mongoose.connection.dropDatabase();
  server.close();
  await disconnectDatabase();
});

test("REAL MongoDB: a confirmed sale is persisted and can be read back", { skip }, async () => {
  const body = {
    transcript: "do parle ji aur ek chai",
    items: [
      { productId: "parle-g", productName: "Parle-G", quantity: 2, unitPrice: 10, subtotal: 20, matchedAlias: "parle ji", levenshteinScore: 1, tfidfScore: 1, combinedScore: 1, decision: "accept" },
      { productId: "tea", productName: "Tea", quantity: 1, unitPrice: 10, subtotal: 10, matchedAlias: "chai", levenshteinScore: 1, tfidfScore: 1, combinedScore: 1, decision: "accept" }
    ],
    total: 30
  };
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
  const res = await fetch(`${base}/api/transactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: "x", items: [], total: 0 }) });
  assert.equal(res.status, 400);
  assert.equal(await Transaction.countDocuments(), before);
});

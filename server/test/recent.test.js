// GET /api/transactions. HTTP tests use a stub model; the last test needs MONGODB_TEST_URI.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { testAuth, TEST_SHOP_ID } from "./helpers/testAuth.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Transaction } from "../models/Transaction.js";
import { parseLimit } from "../services/recentTransactions.js";

test("parseLimit accepts 1..50 and rejects everything else", () => {
  assert.equal(parseLimit(undefined), 5);
  assert.equal(parseLimit("1"), 1);
  assert.equal(parseLimit("50"), 50);
  for (const bad of ["0", "51", "-1", "2.5", "abc", "", ["1", "2"]]) assert.equal(parseLimit(bad), null, String(bad));
});

describe("GET /api/transactions (stub model)", () => {
  let server, base, up, fail, seen;
  const doc = {
    _id: "abc123",
    confirmedAt: new Date("2026-10-08T05:00:00Z"),
    total: 20,
    transcript: "private words",
    items: [{ productName: "Tea", quantity: 2, subtotal: 20, combinedScore: 1 }]
  };
  const stub = {
    find: (filter, projection) => {
      seen = { filter, projection };
      return {
        sort: (sort) => {
          seen.sort = sort;
          return {
            limit: (n) => {
              seen.limit = n;
              return {
                lean: async () => {
                  if (fail) throw new Error("secret driver detail");
                  return [doc];
                }
              };
            }
          };
        }
      };
    }
  };

  before(() => {
    server = createApp({ Transaction: stub, isDbConnected: () => up, authenticate: testAuth }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());
  beforeEach(() => {
    up = true;
    fail = false;
    seen = null;
  });

  test("returns newest-first query results without transcripts or scores", async () => {
    const res = await fetch(`${base}/api/transactions?limit=3`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.timeZone, "Asia/Kolkata");
    assert.deepEqual(json.transactions, [
      { id: "abc123", confirmedAt: "2026-10-08T05:00:00.000Z", total: 20, items: [{ productName: "Tea", quantity: 2, subtotal: 20 }] }
    ]);
    assert.deepEqual(seen.sort, { confirmedAt: -1, _id: -1 });
    assert.deepEqual(seen.filter, { shopId: TEST_SHOP_ID });
    assert.equal(seen.limit, 3);
  });

  test("bad limit -> 400 and the database is not queried", async () => {
    const res = await fetch(`${base}/api/transactions?limit=1000`);
    assert.equal(res.status, 400);
    assert.equal(seen, null);
  });

  test("database down -> 503", async () => {
    up = false;
    assert.equal((await fetch(`${base}/api/transactions`)).status, 503);
  });

  test("unexpected failure -> 500 without leaking internals", async () => {
    fail = true;
    const res = await fetch(`${base}/api/transactions`);
    assert.equal(res.status, 500);
    assert.doesNotMatch(JSON.stringify(await res.json()), /secret/);
  });
});

const uri = process.env.MONGODB_TEST_URI;

test("REAL MongoDB: latest sales come back first and the limit applies", { skip: uri ? false : "MONGODB_TEST_URI not set" }, async () => {
  await connectDatabase(uri, { dbName: `bolpay_test_recent_${Date.now()}` });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // finish index builds before the database is dropped
  assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
  const server = createApp({ Transaction, isDbConnected: isDatabaseConnected, authenticate: testAuth }).listen(0);
  try {
    const sale = (total, day) => ({
      shopId: TEST_SHOP_ID,
      transcript: "test",
      total,
      confirmedAt: new Date(`2026-10-0${day}T05:00:00Z`),
      items: [{ productId: "tea", productName: "Tea", quantity: 1, unitPrice: total, subtotal: total, decision: "accept" }]
    });
    await Transaction.insertMany([sale(10, 1), sale(30, 3), sale(20, 2)]);
    const json = await (await fetch(`http://127.0.0.1:${server.address().port}/api/transactions?limit=2`)).json();
    assert.deepEqual(json.transactions.map((t) => t.total), [30, 20]);
  } finally {
    server.close();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  }
});

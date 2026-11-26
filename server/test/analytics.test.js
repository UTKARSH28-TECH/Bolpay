// Analytics tests. How each group runs:
//  - "business day" tests: pure functions, no database.
//  - aggregation suite, engine = mingo: the SAME aggregation pipeline is executed by `mingo`, a JavaScript
//    implementation of MongoDB's operators. It checks our pipeline logic, but it is NOT a real MongoDB server.
//  - aggregation suite, engine = real MongoDB: identical tests run against a real server inside a throwaway
//    database (dropped afterwards). Only runs when MONGODB_TEST_URI is set; otherwise skipped.
//  - route tests use a stub model (no database) to check HTTP status codes and error handling.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Aggregator } from "mingo";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { testAuth } from "./helpers/testAuth.js";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { Transaction } from "../models/Transaction.js";
import { getBusinessDate, localDayRange } from "../services/businessDay.js";
import { getDailyAnalytics } from "../services/analytics.js";

const TZ = "Asia/Kolkata";
const NOW = new Date("2026-10-08T10:00:00Z"); // = 15:30 IST on 2026-10-08
const ist = (clock, day = "2026-10-08") => new Date(`${day}T${clock}+05:30`);

// Test-data builder. Totals are computed here from prices, independently of the code under test.
const tx = (confirmedAt, ...lines) => {
  const items = lines.map(([productId, productName, quantity, unitPrice]) => ({
    productId, productName, quantity, unitPrice, subtotal: quantity * unitPrice, decision: "accept"
  }));
  return { transcript: "test", confirmedAt, items, total: items.reduce((s, i) => s + i.subtotal, 0) };
};

const OTHER_DAYS = [
  tx(ist("23:59:59", "2026-10-07"), ["tea", "Tea", 9, 10]), // last second of yesterday (IST)
  tx(ist("00:00:00", "2026-10-09"), ["tea", "Tea", 9, 10]) // first second of tomorrow (IST)
];

// ---------- business-day helpers (pure) ----------
describe("business day (Asia/Kolkata)", () => {
  test("date is the IST date, not the UTC date", () => {
    assert.equal(getBusinessDate(new Date("2026-10-07T19:00:00Z"), TZ), "2026-10-08"); // 00:30 IST next day
    assert.equal(getBusinessDate(new Date("2026-10-08T18:29:00Z"), TZ), "2026-10-08"); // 23:59 IST
    assert.equal(getBusinessDate(new Date("2026-10-08T18:30:00Z"), TZ), "2026-10-09"); // 00:00 IST
  });
  test("day range is [00:00 IST, next 00:00 IST)", () => {
    const { start, end } = localDayRange("2026-10-08", TZ);
    assert.equal(start.toISOString(), "2026-10-07T18:30:00.000Z");
    assert.equal(end.toISOString(), "2026-10-08T18:30:00.000Z");
  });
  test("works for other zones too (UTC, New York across DST end)", () => {
    assert.equal(localDayRange("2026-10-08", "UTC").start.toISOString(), "2026-10-08T00:00:00.000Z");
    const ny = localDayRange("2026-11-01", "America/New_York"); // 25-hour day
    assert.equal((ny.end - ny.start) / 3600000, 25);
  });
});

// ---------- aggregation suite, run once per engine ----------
function defineSuite(label, { skip, makeModel }) {
  describe(`daily analytics [${label}]`, { skip }, () => {
    let model;
    const run = async (docs) => {
      model = await makeModel([...OTHER_DAYS, ...docs]);
      return getDailyAnalytics({ Transaction: model, now: NOW, timeZone: TZ });
    };

    // Hand-computed fixture:
    //  09:10  Tea x1 (10) + Samosa x2 (15 each = 30)        = 40
    //  09:50  Tea x2 (20)                                    = 20
    //  11:05  Parle-G x3 (30) + Coffee x1 (15)              = 45
    const DAY = () => [
      tx(ist("09:10:00"), ["tea", "Tea", 1, 10], ["samosa", "Samosa", 2, 15]),
      tx(ist("09:50:00"), ["tea", "Tea", 2, 10]),
      tx(ist("11:05:00"), ["parle-g", "Parle-G", 3, 10], ["coffee", "Coffee", 1, 15])
    ];

    test("1. no transactions today -> zeros and empty lists (yesterday/tomorrow ignored)", async () => {
      const r = await run([]);
      assert.equal(r.success, true);
      assert.equal(r.date, "2026-10-08");
      assert.deepEqual(r.summary, { totalSales: 0, transactionCount: 0, averageSale: 0, itemsSold: 0 });
      assert.deepEqual(r.topProducts, []);
      assert.deepEqual(r.hourlySales, []);
    });

    test("2. one transaction", async () => {
      const r = await run([tx(ist("09:15:00"), ["tea", "Tea", 2, 10])]);
      assert.deepEqual(r.summary, { totalSales: 20, transactionCount: 1, averageSale: 20, itemsSold: 2 });
      assert.deepEqual(r.topProducts, [{ productId: "tea", productName: "Tea", quantity: 2, revenue: 20 }]);
      assert.deepEqual(r.hourlySales, [{ hour: "09:00", revenue: 20, transactions: 1 }]);
    });

    test("3. multiple transactions: total revenue is 105", async () => {
      assert.equal((await run(DAY())).summary.totalSales, 105);
    });

    test("4. multiple transactions: transaction count is 3", async () => {
      assert.equal((await run(DAY())).summary.transactionCount, 3);
    });

    test("5. multiple transactions: average sale is 35 and items sold is 9", async () => {
      const { summary } = await run(DAY());
      assert.equal(summary.averageSale, 35);
      assert.equal(summary.itemsSold, 9); // 1+2 + 2 + 3+1
    });

    test("6. multiple products: quantities and revenue per product, sorted by quantity (ties by revenue, then name)", async () => {
      const { topProducts } = await run(DAY());
      assert.deepEqual(
        topProducts.map((p) => [p.productName, p.quantity, p.revenue]),
        [["Parle-G", 3, 30], ["Tea", 3, 30], ["Samosa", 2, 30], ["Coffee", 1, 15]]
      );
    });

    test("7. hourly aggregation: revenue and transaction count per hour, quiet hour shown as 0", async () => {
      const { hourlySales } = await run(DAY());
      assert.deepEqual(hourlySales, [
        { hour: "09:00", revenue: 60, transactions: 2 },
        { hour: "10:00", revenue: 0, transactions: 0 },
        { hour: "11:00", revenue: 45, transactions: 1 }
      ]);
    });

    test("8. the same product in different transactions is merged", async () => {
      const r = await run([tx(ist("09:00:00"), ["tea", "Tea", 1, 10]), tx(ist("12:00:00"), ["tea", "Tea", 4, 10])]);
      assert.deepEqual(r.topProducts, [{ productId: "tea", productName: "Tea", quantity: 5, revenue: 50 }]);
    });

    test("9. local-day boundaries: 00:30 IST counts today (it is still yesterday in UTC)", async () => {
      const r = await run([tx(ist("00:30:00"), ["tea", "Tea", 1, 10])]);
      assert.equal(r.summary.transactionCount, 1);
      assert.equal(r.hourlySales[0].hour, "00:00");
    });
  });
}

// engine 1: mingo (always runs)
defineSuite("pipeline run by mingo, not a real MongoDB", {
  makeModel: async (docs) => ({ aggregate: async (pipeline) => new Aggregator(pipeline).run(docs) })
});

// engine 2: real MongoDB, isolated throwaway database
const REAL_URI = process.env.MONGODB_TEST_URI;
const TEST_DB = `bolpay_test_${Date.now()}`;
defineSuite("real MongoDB", {
  skip: REAL_URI ? false : "MONGODB_TEST_URI not set (no real MongoDB available)",
  makeModel: async (docs) => {
    if (mongoose.connection.readyState !== 1) {
      await connectDatabase(REAL_URI, { dbName: TEST_DB });
      await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // finish index builds before the database is dropped
    }
    assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
    await Transaction.deleteMany({});
    await Transaction.insertMany(docs);
    return Transaction;
  }
});
after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name.startsWith("bolpay_test_")) {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  }
});

// ---------- HTTP route (stub model, no database) ----------
describe("GET /api/analytics/today (stub model)", () => {
  let server, base, up = true, behaviour = "ok";
  const stub = {
    aggregate: async () => {
      if (behaviour === "throw") throw new Error("secret driver detail");
      return [{ summary: [], topProducts: [], hourly: [] }];
    }
  };
  before(() => {
    server = createApp({ Transaction: stub, isDbConnected: () => up, timeZone: TZ, authenticate: testAuth }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());
  beforeEach(() => { up = true; behaviour = "ok"; });

  test("empty day returns zeros, no NaN", async () => {
    const res = await fetch(`${base}/api/analytics/today`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.deepEqual(json.summary, { totalSales: 0, transactionCount: 0, averageSale: 0, itemsSold: 0 });
    assert.match(json.date, /^\d{4}-\d{2}-\d{2}$/);
  });
  test("database down -> 503 with a clear message", async () => {
    up = false;
    const res = await fetch(`${base}/api/analytics/today`);
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /unavailable/i);
  });
  test("unexpected failure -> 500 without leaking internals", async () => {
    behaviour = "throw";
    const res = await fetch(`${base}/api/analytics/today`);
    assert.equal(res.status, 500);
    assert.doesNotMatch(JSON.stringify(await res.json()), /secret/);
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatINR, normalizeAnalytics, isEmptyDay, formatDisplayDate } from "./helpers.js";

test("formatINR", () => {
  assert.equal(formatINR(450), "₹450");
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(25.5), "₹25.50");
  assert.equal(formatINR(NaN), "₹0");
  assert.equal(formatINR(undefined), "₹0");
  assert.equal(formatINR(12500), "₹12,500");
});

test("normalizeAnalytics: empty / malformed input never yields NaN or missing fields", () => {
  for (const raw of [undefined, null, {}, { summary: { totalSales: "x", averageSale: NaN } }, { topProducts: "no", hourlySales: 5 }]) {
    const a = normalizeAnalytics(raw);
    assert.deepEqual(a.summary, { totalSales: 0, transactionCount: 0, averageSale: 0, itemsSold: 0 });
    assert.deepEqual(a.topProducts, []);
    assert.deepEqual(a.hourlySales, []);
    assert.equal(isEmptyDay(a), true);
  }
});

test("normalizeAnalytics keeps real values from the API response shape", () => {
  const a = normalizeAnalytics({
    date: "2026-10-08",
    summary: { totalSales: 105, transactionCount: 3, averageSale: 35, itemsSold: 9 },
    topProducts: [{ productName: "Tea", quantity: 3, revenue: 30 }],
    hourlySales: [{ hour: "09:00", revenue: 60, transactions: 2 }]
  });
  assert.equal(a.summary.totalSales, 105);
  assert.equal(a.topProducts[0].productName, "Tea");
  assert.deepEqual(a.hourlySales[0], { hour: "09:00", revenue: 60, transactions: 2 });
  assert.equal(isEmptyDay(a), false);
});

test("formatDisplayDate", () => {
  assert.match(formatDisplayDate("2026-10-08"), /8 Oct,? 2026/);
  assert.equal(formatDisplayDate("garbage"), "");
});

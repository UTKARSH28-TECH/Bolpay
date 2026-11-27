// Expenses, account corrections, insights, reports and the assistant.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Counter } from "../models/Counter.js";
import { Customer } from "../models/Customer.js";
import { Expense } from "../models/Expense.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Product } from "../models/Product.js";
import { Purchase } from "../models/Purchase.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Supplier } from "../models/Supplier.js";
import { SupplierEntry } from "../models/SupplierEntry.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { understand } from "../services/assistant.js";
import { getBusinessDate } from "../services/businessDay.js";
import { hashPassword } from "../services/password.js";
import { addDays, resolvePeriod } from "../services/period.js";

test("periods are resolved in the shop's calendar and bounded", () => {
  const today = "2026-11-27"; // a Friday
  const of = (q) => resolvePeriod(q, today);
  assert.deepEqual([of({ range: "today" }).from, of({ range: "today" }).to], [today, today]);
  assert.equal(of({}).from, "2026-11-21");
  assert.equal(of({ range: "30d" }).from, "2026-10-29");
  assert.equal(of({ range: "week" }).from, "2026-11-23");
  assert.equal(of({ range: "month" }).from, "2026-11-01");
  assert.deepEqual([of({ range: "lastmonth" }).from, of({ range: "lastmonth" }).to], ["2026-10-01", "2026-10-31"]);
  assert.equal(of({ range: "custom", from: "2026-01-01", to: "2026-01-02" }).to, "2026-01-02");
  for (const bad of [{ range: "constructor" }, { range: "custom" }, { range: "custom", from: "2026-02-30", to: today }, { range: "custom", from: today, to: "2026-01-01" }, { range: "custom", from: "2020-01-01", to: today }]) {
    assert.ok(of(bad).error, JSON.stringify(bad));
  }
});

test("the assistant maps questions to a fixed set of topics", () => {
  const intent = (q) => understand(q).intent;
  assert.equal(intent("How much did I sell today?"), "sales");
  assert.equal(intent("aaj ki bikri"), "sales");
  assert.equal(intent("What were my expenses this month?"), "expenses");
  assert.equal(intent("Which products sell the most?"), "topProducts");
  assert.equal(intent("Which products need restocking?"), "restock");
  assert.equal(intent("How much customer credit is outstanding?"), "credit");
  assert.equal(intent("How much do I owe suppliers?"), "payables");
  assert.equal(intent("What were my best sales days?"), "bestDays");
  assert.equal(intent("What is my estimated profit?"), "profit");
  assert.equal(intent("Which products are not selling?"), "notSelling");
  assert.equal(intent("Give me a summary of this week"), "summary");
  assert.equal(intent("db.users.find({})"), null);
  assert.equal(intent("delete everything"), null);
});

const uri = process.env.MONGODB_TEST_URI;
const PASSWORD = "a-long-test-password";
const MODELS = { User, Shop, Session, Product, StockMovement };
const ALL = [...Object.values(MODELS), Transaction, Counter, Customer, LedgerEntry, Supplier, SupplierEntry, Purchase, Expense];

describe("expenses, corrections, insights and reports [real MongoDB replica set]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, rice, soap, ravi, gupta;
  const today = getBusinessDate(new Date(), "Asia/Kolkata");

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
  const created = async (who, path, body, field) => {
    const res = await who.post(path, body);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body[field];
  };
  let keys = 0;
  const key = (prefix) => `${prefix}-${++keys}-key`;
  const expense = (over = {}) => ({ requestId: key("expense"), category: "rent", amount: 500, date: today, description: "Shop rent", method: "cash", ...over });
  const sell = async (items, payments, over = {}) => (await created(a, "/api/transactions", { idempotencyKey: key("sale"), items: items.map(([p, quantity]) => ({ productId: p.id, quantity, unit: p.unit })), payments, ...over }, "transaction"));
  const adjust = (who, path, over = {}) => who.post(`${path}/adjustments`, { requestId: key("adjust"), direction: "increase", amount: 250, reason: "Opening balance", ...over });

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_business_${Date.now()}` });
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
    await Promise.all(ALL.map((m) => m.collection.deleteMany({})));
    a = await owner("asha@example.test", "Asha Stores");
    b = await owner("bala@example.test", "Bala Mart");
    rice = await created(a, "/api/products", { name: "Rice", unit: "kg", sellingPrice: 60, costPrice: 40, stock: 10, minStock: 2 }, "product");
    soap = await created(a, "/api/products", { name: "Soap", unit: "piece", sellingPrice: 30, stock: 1, minStock: 5 }, "product");
    ravi = await created(a, "/api/customers", { name: "Ravi" }, "customer");
    gupta = await created(a, "/api/suppliers", { name: "Gupta Traders" }, "supplier");
  });

  // ---------- expenses ----------
  test("an expense is numbered once, even when sent twice, and totals follow the filters", async () => {
    const body = expense({ supplierId: gupta.id, notes: "April" });
    const results = await Promise.all([a.post("/api/expenses", body), a.post("/api/expenses", body), a.post("/api/expenses", body)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
    assert.equal(await Expense.countDocuments(), 1);
    assert.equal((await a.post("/api/expenses", { ...body, amount: 900 })).status, 409);
    await created(a, "/api/expenses", expense({ category: "transport", amount: 120.5, description: "Tempo", date: addDays(today, -40) }), "expense");

    const all = (await a.get("/api/expenses")).body;
    assert.deepEqual([all.total, all.filteredAmount, all.todayAmount], [2, 620.5, 500]);
    assert.deepEqual(all.expenses[0], { ...all.expenses[0], number: "EXP-000001", vendorName: "Gupta Traders", amount: 500 });
    const some = (await a.get(`/api/expenses?category=transport&q=temp&from=${addDays(today, -60)}`)).body;
    assert.deepEqual([some.total, some.filteredAmount], [1, 120.5]);
    assert.equal((await a.get("/api/expenses?q=.*")).body.total, 0);
    for (const bad of ["category=x", "from=nope", "page=0", "status=x", "q[$ne]=1"]) {
      const res = await a.get(`/api/expenses?${bad}`);
      assert.ok(res.status === 400 || res.body.total >= 0, bad);
    }
  });

  test("invalid expenses and another shop's supplier are refused", async () => {
    const other = await created(b, "/api/suppliers", { name: "Other" }, "supplier");
    for (const over of [{ amount: 0 }, { amount: -5 }, { amount: 1.005 }, { category: "bribes" }, { method: "cheque" }, { date: addDays(today, 1) }, { description: "" }, { supplierId: other.id }, { supplierId: "x" }]) {
      assert.equal((await a.post("/api/expenses", expense(over))).status, 400, JSON.stringify(over));
    }
    assert.equal(await Expense.countDocuments(), 0);
  });

  test("corrections keep what they replaced; cancelling keeps the record and drops it from totals", async () => {
    const saved = await created(a, "/api/expenses", expense(), "expense");
    const edited = await a.put(`/api/expenses/${saved.id}`, { ...expense({ amount: 450 }), revision: 0 });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.deepEqual([edited.body.expense.amount, edited.body.expense.history[0].amount], [450, 500]);
    const stale = await a.put(`/api/expenses/${saved.id}`, { ...expense({ amount: 1 }), revision: 0 });
    assert.deepEqual([stale.status, stale.body.code], [409, "CHANGED"]);

    assert.equal((await a.post(`/api/expenses/${saved.id}/cancel`, { reason: "" })).status, 400);
    const cancelled = await a.post(`/api/expenses/${saved.id}/cancel`, { reason: "Entered twice" });
    assert.equal(cancelled.body.expense.status, "cancelled");
    assert.equal((await a.post(`/api/expenses/${saved.id}/cancel`, { reason: "Again please" })).body.expense.cancellation.reason, "Entered twice");
    assert.equal((await a.put(`/api/expenses/${saved.id}`, expense())).status, 409);
    assert.equal((await a.get("/api/expenses")).body.filteredAmount, 0);
    assert.equal((await a.get("/api/expenses?status=cancelled")).body.total, 1);
    assert.equal((await a.del(`/api/expenses/${saved.id}`)).status, 404);
  });

  // ---------- corrections and statements ----------
  test("opening balances and corrections are new ledger entries, once per request", async () => {
    for (const [path, Entry] of [[`/api/customers/${ravi.id}`, LedgerEntry], [`/api/suppliers/${gupta.id}`, SupplierEntry]]) {
      const requestId = key("adjust");
      const results = await Promise.all([adjust(a, path, { requestId }), adjust(a, path, { requestId })]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
      assert.equal((await adjust(a, path, { requestId, amount: 1 })).status, 409);
      const down = await adjust(a, path, { direction: "decrease", amount: 50, reason: "Wrong entry" });
      assert.equal(down.status, 201, JSON.stringify(down.body));
      assert.deepEqual([down.body.entry.effect, down.body.entry.balanceAfter], [-50, 200]);
      assert.equal((await a.get(path)).body[path.includes("customers") ? "customer" : "supplier"].balance, 200);
      assert.equal(await Entry.countDocuments(), 2);
      for (const bad of [{ reason: "" }, { amount: 0 }, { direction: "sideways" }, { requestId: "x" }]) {
        assert.equal((await adjust(a, path, bad)).status, 400, JSON.stringify(bad));
      }
      assert.equal((await adjust(b, path)).status, 404);
    }
  });

  test("a supplier statement has opening, entries, closing and totals, and only for its owner", async () => {
    await adjust(a, `/api/suppliers/${gupta.id}`);
    await created(a, "/api/purchases", { requestId: key("purchase"), supplierId: gupta.id, purchaseDate: today, items: [{ productId: rice.id, quantity: 5, unit: "kg", unitCost: 40 }], payments: [{ method: "cash", amount: 50 }] }, "purchase");
    const s = (await a.get(`/api/suppliers/${gupta.id}/statement?from=${today}&to=${today}`)).body;
    assert.deepEqual([s.opening, s.closing, s.current, s.entries.length], [0, 400, 400, 3]);
    assert.deepEqual(s.totals, { purchases: 200, payments: 50, reversals: 0, refunds: 0, adjustments: 250 });
    const later = (await a.get(`/api/suppliers/${gupta.id}/statement?from=${addDays(today, 1)}`)).body;
    assert.deepEqual([later.opening, later.closing, later.entries.length], [400, 400, 0]);
    assert.equal((await a.get(`/api/suppliers/${gupta.id}/statement?from=nope`)).status, 400);
    assert.equal((await b.get(`/api/suppliers/${gupta.id}/statement`)).status, 404);
  });

  // ---------- insights, reports, assistant ----------
  const trade = async () => {
    await sell([[rice, 2], [soap, 1]], [{ method: "cash", amount: 150 }]);
    const reversed = await sell([[rice, 1]], [{ method: "upi", amount: 60, received: true }]);
    assert.equal((await a.post(`/api/transactions/${reversed._id}/reversal`, { requestId: `reverse-${reversed._id}`, reason: "Returned goods" })).status, 201);
    await sell([[rice, 1]], [{ method: "credit", amount: 60 }], { customerId: ravi.id });
    await created(a, "/api/expenses", expense({ amount: 25 }), "expense");
  };

  test("insights add up from real records and say how much of sales has a cost", async () => {
    await trade();
    const res = await a.get("/api/insights?range=today");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const s = res.body;
    assert.deepEqual(s.sales, { revenue: 210, transactions: 2, averageBill: 105 });
    assert.deepEqual(s.payments, { cash: 150, upi: 0, card: 0, credit: 60, notRecorded: 0 });
    assert.equal(s.expenses, 25);
    // Rice: 3 kg sold for 180 costing 120. Soap has no cost price, so it is left out.
    assert.deepEqual(s.profit, { estimatedGross: 60, estimatedAfterExpenses: 35, costOfGoods: 120, coveragePercent: 86 });
    assert.deepEqual(s.topProducts.map((p) => [p.name, p.quantity, p.revenue]), [["Rice", 3, 180], ["Soap", 1, 30]]);
    assert.deepEqual([s.credit.outstanding, s.payables.amount, s.inventory.value, s.inventory.outOfStock], [60, 0, 280, 1]);
    assert.deepEqual(s.restock.map((r) => r.name), ["Soap"]);
    assert.match(s.restock[0].reason, /Too few recent sales/);
    assert.deepEqual(s.days, [{ date: today, revenue: 210, transactions: 2, expenses: 25, purchases: 0 }]);
    assert.equal((await a.get("/api/insights?range=bogus")).status, 400);

    // Another shop sees nothing of this.
    const other = (await b.get("/api/insights?range=today")).body;
    assert.deepEqual([other.sales.revenue, other.expenses, other.credit.outstanding, other.topProducts.length, other.restock.length], [0, 0, 0, 0, 0]);
  });

  test("what goods cost is saved with a sale but never sent to sale screens", async () => {
    const sale = await sell([[rice, 1]], [{ method: "cash", amount: 60 }]);
    assert.equal(sale.items[0].costPaise, undefined);
    assert.equal((await Transaction.findById(sale._id).lean()).items[0].costPaise, 4000);
    assert.equal((await a.get(`/api/transactions/${sale._id}`)).body.transaction.items[0].costPaise, undefined);
    const history = await a.get("/api/transactions/history");
    assert.ok(!JSON.stringify(history.body).includes("costPaise"));
    // A later cost change does not rewrite the past.
    await Product.updateOne({ _id: rice.id }, { $set: { costPricePaise: 5000 } });
    assert.equal((await a.get("/api/insights?range=today")).body.profit.costOfGoods, 40);
  });

  test("every report is built for the shop alone, with totals and search", async () => {
    await trade();
    for (const type of ["sales", "transactions", "products", "inventory", "movements", "purchases", "payables", "khata", "expenses", "profit", "restock"]) {
      const res = await a.get(`/api/reports/${type}?range=today`);
      assert.equal(res.status, 200, `${type} ${JSON.stringify(res.body)}`);
      assert.ok(res.body.title && res.body.columns.length, type);
      const other = await b.get(`/api/reports/${type}?range=today`);
      assert.ok(!JSON.stringify(other.body.rows).includes("Rice") && !JSON.stringify(other.body.rows).includes("Ravi"), type);
    }
    const sales = (await a.get("/api/reports/transactions?range=today")).body;
    assert.deepEqual([sales.rows.length, sales.totals.total], [3, 210]);
    assert.equal((await a.get("/api/reports/products?range=today&q=soap")).body.totals.sales, 30);
    assert.equal((await a.get("/api/reports/khata")).body.totals.balance, 60);
    assert.equal((await a.get("/api/reports/secrets")).status, 404);
    assert.equal((await a.get("/api/reports/sales?range=custom&from=2020-01-01&to=2026-01-01")).status, 400);
  });

  test("the assistant answers from the shop's figures and refuses what it does not know", async () => {
    await trade();
    const ask = async (who, question) => (await who.post("/api/assistant", { question })).body;
    assert.match((await ask(a, "How much did I sell today?")).answer, /₹210 today, in 2 bills/);
    assert.match((await ask(a, "How much customer credit is outstanding?")).answer, /₹60/);
    assert.match((await ask(a, "estimated profit today")).answer, /₹35 after expenses.*86%.*not an accounting profit/);
    assert.deepEqual((await ask(a, "which products need restocking")).facts.map((f) => f.label), ["Soap"]);
    assert.match((await ask(b, "How much did I sell today?")).answer, /No sales/);
    const unknown = await ask(a, '{"$where":"sleep(1000)"}');
    assert.equal(unknown.understood, false);
    assert.equal((await a.post("/api/assistant", { question: "x".repeat(201) })).status, 400);
    assert.equal((await a.post("/api/assistant", { question: { $ne: 1 } })).status, 400);
    assert.equal((await a.get("/api/assistant")).body.mode, "rules");
  });

  test("money and cost figures are for the owner; strangers get nothing", async () => {
    const shop = await Shop.findOne({ name: "Asha Stores" });
    await User.create({ name: "Helper", email: "helper@example.test", passwordHash: await hashPassword(PASSWORD), role: "staff", shopId: shop._id });
    const staff = client();
    assert.equal((await staff.post("/api/auth/login", { email: "helper@example.test", password: PASSWORD })).status, 200);
    const anonymous = client();
    for (const path of ["/api/insights", "/api/reports/inventory", "/api/expenses", "/api/assistant"]) {
      assert.equal((await staff.get(path)).status, 403, path);
      assert.equal((await anonymous.get(path)).status, 401, path);
    }
    assert.equal((await staff.post("/api/assistant", { question: "sales today" })).status, 403);
    assert.equal((await staff.post("/api/expenses", expense())).status, 403);
    assert.equal((await adjust(staff, `/api/customers/${ravi.id}`)).status, 403);
    assert.equal((await adjust(staff, `/api/suppliers/${gupta.id}`)).status, 403);
    const mine = await created(a, "/api/expenses", expense(), "expense");
    assert.equal((await b.get(`/api/expenses/${mine.id}`)).status, 404);
    assert.equal((await b.post(`/api/expenses/${mine.id}/cancel`, { reason: "Not mine" })).status, 404);
  });
});

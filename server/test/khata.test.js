// Customers, credit sales, the khata ledger, repayments, statements and reversals, with real sign-in
// against a REAL MongoDB replica set. Skipped unless MONGODB_TEST_URI is set.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Counter } from "../models/Counter.js";
import { Customer } from "../models/Customer.js";
import { LedgerEntry } from "../models/LedgerEntry.js";
import { Product } from "../models/Product.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { hashPassword } from "../services/password.js";
import { getBusinessDate } from "../services/businessDay.js";
import { checkoutHash } from "../services/checkout.js";
import { validateCustomer, validateMoney } from "../validation/validateCustomer.js";
import { validateSale } from "../validation/validateSale.js";

test("customer details are checked and only the listed fields are kept", () => {
  const ok = validateCustomer({ name: " Ravi Kumar ", phone: "98765 43210", balance: -5000, balancePaise: -1, shopId: "x", code: "C-9999" });
  assert.deepEqual(ok.value, { name: "Ravi Kumar", phone: "9876543210", address: "", notes: "", status: "active" });
  for (const bad of [{ name: "R" }, { name: "Ravi", phone: "12ab" }, { name: "Ravi", status: "deleted" }, { name: "Ravi", notes: "x".repeat(301) }, { name: { $ne: null } }]) {
    assert.equal(validateCustomer(bad).ok, false, JSON.stringify(bad));
  }
});

test("repayments are cash, UPI or card with a positive amount", () => {
  const payment = { requestId: "repay-0001", method: "cash", amount: 10 };
  assert.equal(validateMoney(payment).value.amountPaise, 1000);
  for (const bad of [{ method: "credit" }, { amount: 0 }, { amount: -5 }, { amount: "5" }, { amount: 1.001 }, { requestId: "x" }, { reference: 1 }]) {
    assert.equal(validateMoney({ ...payment, ...bad }).ok, false, JSON.stringify(bad));
  }
});

test("credit needs a customer; a bill without one fingerprints as before", () => {
  const base = { idempotencyKey: "khata-validate", items: [{ productId: "650000000000000000000001", quantity: 1, unit: "piece" }] };
  assert.equal(validateSale({ ...base, payments: [{ method: "credit", amount: 10 }] }).ok, false);
  assert.equal(validateSale({ ...base, payments: [{ method: "cash", amount: 10 }], customerId: "nobody" }).ok, false);
  assert.equal(validateSale({ ...base, payments: [{ method: "credit", amount: 10 }], customerId: "650000000000000000000002" }).ok, true);
  const plain = { lines: [{ productId: "p", quantity: 1, unit: "piece" }], discount: null, payments: [{ method: "cash", amountPaise: 100, reference: "" }] };
  assert.equal(checkoutHash(plain), checkoutHash({ ...plain, customerId: undefined }));
  assert.notEqual(checkoutHash(plain), checkoutHash({ ...plain, customerId: "c1" }));
});

const uri = process.env.MONGODB_TEST_URI;
const PASSWORD = "a-long-test-password";
const MODELS = { User, Shop, Session, Product, StockMovement };
const ALL = [...Object.values(MODELS), Transaction, Counter, Customer, LedgerEntry];

describe("customers and khata [real MongoDB replica set]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, rice, ravi;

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
  const addCustomer = async (who, over) => {
    const res = await who.post("/api/customers", { name: "Ravi Kumar", ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.customer;
  };

  let keys = 0;
  const key = (prefix) => `${prefix}-${++keys}-key`;
  const credit = (amount) => ({ method: "credit", amount });
  const cash = (amount) => ({ method: "cash", amount });
  /** Sells `quantity` kg of rice at ₹100 per kg. */
  const sell = (who, quantity, payments, over = {}) =>
    who.post("/api/transactions", { idempotencyKey: key("sale"), items: [{ productId: rice.id, quantity, unit: "kg" }], payments, ...over });
  const sold = async (quantity, payments, over = {}) => {
    const res = await sell(a, quantity, payments, { customerId: ravi.id, ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.transaction;
  };
  const repay = (who, customer, amount, over = {}) => who.post(`/api/customers/${customer.id}/repayments`, { requestId: key("repay"), method: "cash", amount, ...over });
  const reverse = (sale, over = {}) => a.post(`/api/transactions/${sale._id}/reversal`, { requestId: `reverse-${sale._id}`, reason: "Goods returned", ...over });
  const balanceOf = async (customer) => (await a.get(`/api/customers/${customer.id}`)).body.customer.balance;
  const ledger = async (customer) => (await a.get(`/api/customers/${customer.id}/ledger`)).body.entries;
  const stock = async () => (await Product.findById(rice.id).lean()).stockMilli / 1000;
  /** The balance must always equal the sum of the entries, and each running balance must follow. */
  const consistent = async (customer) => {
    const entries = await LedgerEntry.find({ customerId: customer.id }).sort({ seq: 1 }).lean();
    let running = 0;
    entries.forEach((e, i) => {
      running += e.effectPaise;
      assert.equal(e.seq, i + 1);
      assert.equal(e.balanceAfterPaise, running);
    });
    assert.equal((await Customer.findById(customer.id).lean()).balancePaise, running);
  };

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_khata_${Date.now()}` });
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
    await Promise.all(ALL.map((m) => m.collection.deleteMany({}))); // the driver: ledger models refuse deletes
    a = await owner("asha@example.test", "Asha Stores");
    b = await owner("bala@example.test", "Bala Mart");
    const res = await a.post("/api/products", { name: "Rice", unit: "kg", sellingPrice: 100, stock: 100 });
    rice = res.body.product;
    ravi = await addCustomer(a, { phone: "9876543210", address: "Gali 3" });
  });

  // ---------- customers ----------
  test("customers are added with a per-shop number and no balance", async () => {
    assert.deepEqual([ravi.code, ravi.balance, ravi.status], ["C-0001", 0, "active"]);
    assert.ok(ravi.createdAt);
    const meena = await addCustomer(a, { name: "Meena", balance: 999 });
    assert.deepEqual([meena.code, meena.balance, meena.phone], ["C-0002", 0, ""]);
    assert.equal((await addCustomer(b, { name: "Other", phone: "9876543210" })).code, "C-0001", "another shop numbers and phones on its own");
    await addCustomer(a, { name: "Third" }); // two customers without a phone are fine
  });

  test("one phone number belongs to one customer of a shop", async () => {
    const res = await a.post("/api/customers", { name: "Ravi again", phone: "98765-43210" });
    assert.deepEqual([res.status, res.body.code], [409, "DUPLICATE_PHONE"]);
    assert.match(res.body.error, /Ravi Kumar \(C-0001\)/);
    const meena = await addCustomer(a, { name: "Meena", phone: "9000000001" });
    assert.equal((await a.put(`/api/customers/${meena.id}`, { name: "Meena", phone: "9876543210" })).status, 409);
  });

  test("editing keeps the number and balance; search finds by name, phone or number", async () => {
    await sold(1, [credit(100)]);
    const res = await a.put(`/api/customers/${ravi.id}`, { name: "Ravi K", phone: "", notes: "Pays monthly", balance: 0, code: "C-0099" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.customer.name, res.body.customer.phone, res.body.customer.balance, res.body.customer.code, res.body.customer.notes], ["Ravi K", "", 100, "C-0001", "Pays monthly"]);
    await addCustomer(a, { name: "Meena (tea)", phone: "9000000001" });
    const names = async (q) => (await a.get(`/api/customers?${q}`)).body.customers.map((c) => c.name);
    assert.deepEqual(await names("q=ravi"), ["Ravi K"]);
    assert.deepEqual(await names("q=90000"), ["Meena (tea)"]);
    assert.deepEqual(await names("q=C-0002"), ["Meena (tea)"]);
    assert.deepEqual(await names("q=(tea"), ["Meena (tea)"]);
    assert.deepEqual(await names("q=.*"), []);
    assert.deepEqual(await names("due=true"), ["Ravi K"]);
    const list = (await a.get("/api/customers")).body;
    assert.deepEqual([list.total, list.outstanding], [2, { amount: 100, customers: 1 }]);
    assert.equal((await a.get("/api/customers?q=a&q=b")).status, 400);
  });

  // ---------- credit at checkout ----------
  test("a sale can be linked to a customer without credit, and needs no customer for cash", async () => {
    const plain = await sell(a, 1, [cash(100)]);
    assert.deepEqual([plain.status, plain.body.transaction.customer, plain.body.transaction.creditPaise], [201, undefined, undefined]);
    const linked = await sold(1, [cash(100)]);
    assert.deepEqual([linked.customer.name, linked.customer.code, linked.creditPaise], ["Ravi Kumar", "C-0001", undefined]);
    assert.equal(await balanceOf(ravi), 0);
    assert.equal((await ledger(ravi)).length, 0);
    const purchases = (await a.get(`/api/transactions/history?customer=${ravi.id}`)).body;
    assert.deepEqual([purchases.total, purchases.sales[0].customerName], [1, "Ravi Kumar"]);
  });

  test("a split bill with credit adds only the credit part to the khata", async () => {
    const sale = await sold(10, [cash(300), { method: "upi", amount: 200, received: true }, credit(500)]);
    assert.equal(sale.total, 1000);
    assert.equal(sale.creditPaise, 50000);
    assert.deepEqual(sale.payments.map((p) => [p.method, p.amountPaise, p.status]), [["cash", 30000, "recorded"], ["upi", 20000, "marked_received"], ["credit", 50000, "on_credit"]]);
    assert.equal(await balanceOf(ravi), 500);
    const [entry] = await ledger(ravi);
    assert.deepEqual([entry.type, entry.amount, entry.effect, entry.balanceAfter, entry.saleNumber, entry.saleId, entry.recordedBy], ["credit_sale", 500, 500, 500, sale.saleNumber, sale._id, "Asha"]);
    assert.equal((await a.get("/api/transactions/history?method=credit")).body.total, 1);
    assert.equal((await a.get("/api/analytics/today")).body.summary.totalSales, 1000);
    await consistent(ravi);
  });

  test("payments including credit must still add up, and the customer must be usable", async () => {
    const wrong = await sell(a, 10, [cash(300), credit(500)], { customerId: ravi.id });
    assert.deepEqual([wrong.status, wrong.body.code], [409, "PAYMENT_MISMATCH"]);
    assert.equal((await sell(a, 1, [credit(100)])).status, 400);
    const theirs = await addCustomer(b, { name: "Theirs" });
    await a.put(`/api/customers/${ravi.id}`, { name: "Ravi Kumar", status: "inactive" });
    for (const customerId of [theirs.id, ravi.id, "650000000000000000000009"]) {
      const res = await sell(a, 1, [credit(100)], { customerId });
      assert.deepEqual([res.status, res.body.code], [400, "INVALID_CUSTOMER"], customerId);
    }
    assert.deepEqual([await stock(), await Transaction.countDocuments(), await LedgerEntry.countDocuments()], [100, 0, 0]);
  });

  test("a failure after the khata was updated undoes the sale, stock and balance", async (t) => {
    t.mock.method(console, "error", () => {});
    for (const [model, method] of [[LedgerEntry, "create"], [Transaction, "create"]]) {
      const mock = t.mock.method(model, method, async () => {
        throw new Error(`forced ${method} failure`);
      });
      assert.equal((await sell(a, 2, [credit(200)], { customerId: ravi.id })).status, 500, method);
      mock.mock.restore();
      assert.deepEqual([await stock(), await Transaction.countDocuments(), await LedgerEntry.countDocuments(), await balanceOf(ravi)], [100, 0, 0, 0], method);
    }
  });

  test("a repeated credit checkout charges the khata once; a changed customer is refused", async () => {
    const meena = await addCustomer(a, { name: "Meena" });
    const body = { idempotencyKey: "credit-retry-key", items: [{ productId: rice.id, quantity: 1, unit: "kg" }], payments: [credit(100)], customerId: ravi.id };
    const results = await Promise.all(Array.from({ length: 5 }, () => a.post("/api/transactions", body)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 201]);
    assert.equal(await balanceOf(ravi), 100);
    assert.equal((await ledger(ravi)).length, 1);
    const moved = await a.post("/api/transactions", { ...body, customerId: meena.id });
    assert.deepEqual([moved.status, moved.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);
  });

  test("many credit sales at once keep the balance exact", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => sell(a, 1, [credit(100)], { customerId: ravi.id })));
    assert.deepEqual(results.map((r) => r.status), Array(8).fill(201), JSON.stringify(results.map((r) => r.body.error)));
    assert.equal(await balanceOf(ravi), 800);
    await consistent(ravi);
  });

  // ---------- repayments ----------
  test("partial and full repayments reduce the balance and are listed with numbers", async () => {
    await sold(5, [credit(500)]);
    const part = await repay(a, ravi, 200, { method: "upi", reference: "txn-5" });
    assert.equal(part.status, 201, JSON.stringify(part.body));
    assert.deepEqual([part.body.entry.number, part.body.entry.method, part.body.entry.effect, part.body.entry.balanceAfter, part.body.customer.balance], ["P-000001", "upi", -200, 300, 300]);
    assert.equal((await repay(a, ravi, 300)).body.customer.balance, 0);
    const history = (await a.get(`/api/customers/${ravi.id}/ledger?type=repayment`)).body.entries;
    assert.deepEqual(history.map((e) => [e.number, e.amount]), [["P-000002", 300], ["P-000001", 200]]);
    const one = await a.get(`/api/customers/${ravi.id}/ledger/${history[0].id}`);
    assert.deepEqual([one.status, one.body.entry.number, one.body.customer.name], [200, "P-000002", "Ravi Kumar"]);
    assert.doesNotMatch(JSON.stringify(history), /verif|requestId/i);
    await consistent(ravi);
  });

  test("more than the outstanding amount is refused", async () => {
    await sold(1, [credit(100)]);
    const over = await repay(a, ravi, 100.01);
    assert.deepEqual([over.status, over.body.code, over.body.available], [409, "EXCEEDS_BALANCE", 100]);
    await repay(a, ravi, 100);
    const none = await repay(a, ravi, 1);
    assert.deepEqual([none.body.code, none.body.available], ["EXCEEDS_BALANCE", 0]);
    assert.equal(await balanceOf(ravi), 0);
  });

  test("a repeated repayment is recorded once; the same request with another amount is refused", async () => {
    await sold(5, [credit(500)]);
    const same = { requestId: "repay-same-key" };
    const results = await Promise.all(Array.from({ length: 6 }, () => repay(a, ravi, 100, same)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    assert.equal(await balanceOf(ravi), 400);
    const changed = await repay(a, ravi, 150, same);
    assert.deepEqual([changed.status, changed.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);
    await consistent(ravi);
  });

  test("competing repayments cannot together take more than is owed", async () => {
    await sold(5, [credit(500)]);
    const results = await Promise.all(Array.from({ length: 6 }, () => repay(a, ravi, 200)));
    assert.equal(results.filter((r) => r.status === 201).length, 2, JSON.stringify(results.map((r) => r.body.code ?? r.status)));
    assert.equal(await balanceOf(ravi), 100);
    await consistent(ravi);
  });

  test("a failed repayment leaves the balance and ledger as they were", async (t) => {
    t.mock.method(console, "error", () => {});
    await sold(1, [credit(100)]);
    const mock = t.mock.method(LedgerEntry, "create", async () => {
      throw new Error("forced entry failure");
    });
    assert.equal((await repay(a, ravi, 40)).status, 500);
    mock.mock.restore();
    assert.deepEqual([await balanceOf(ravi), (await ledger(ravi)).length], [100, 1]);
    assert.equal((await repay(a, ravi, 40)).body.entry.number, "P-000001", "the number was not used up");
  });

  test("ledger entries cannot be edited or deleted", async () => {
    await sold(1, [credit(100)]);
    for (const attempt of [() => LedgerEntry.updateOne({}, { amountPaise: 1 }), () => LedgerEntry.deleteMany({}), () => LedgerEntry.findOneAndDelete({}), async () => (await LedgerEntry.findOne()).save().then((d) => ((d.amountPaise = 1), d.save()))]) {
      await assert.rejects(async () => attempt(), /append-only/);
    }
    const entry = (await ledger(ravi))[0];
    assert.equal((await a.del(`/api/customers/${ravi.id}/ledger/${entry.id}`)).status, 404);
    assert.equal((await a.del(`/api/customers/${ravi.id}`)).status, 404);
  });

  // ---------- statements ----------
  test("a statement shows the opening balance, entries with running balance, and totals", async () => {
    const first = await sold(5, [credit(500)]);
    await repay(a, ravi, 100);
    // Move those two entries to January so that they fall before the period.
    await LedgerEntry.collection.updateMany({}, { $set: { createdAt: new Date("2026-01-10T12:00:00+05:30") } });
    const second = await sold(2, [credit(200)]);
    await repay(a, ravi, 50);
    await reverse(second);

    const today = getBusinessDate(new Date(), "Asia/Kolkata");
    const s = (await a.get(`/api/customers/${ravi.id}/statement?from=2026-02-01&to=${today}`)).body;
    assert.equal(s.opening, 400);
    assert.deepEqual(s.entries.map((e) => [e.type, e.effect, e.balanceAfter]), [["credit_sale", 200, 600], ["repayment", -50, 550], ["sale_reversal", -200, 350]]);
    assert.deepEqual(s.totals, { creditSales: 200, repayments: 50, reversals: 200, refunds: 0, adjustments: 0 });
    assert.deepEqual([s.closing, s.current, s.customer.name], [350, 350, "Ravi Kumar"]);

    const january = (await a.get(`/api/customers/${ravi.id}/statement?from=2026-01-01&to=2026-01-31`)).body;
    assert.deepEqual([january.opening, january.closing, january.current, january.entries.length], [0, 400, 350, 2]);
    const gap = (await a.get(`/api/customers/${ravi.id}/statement?from=2026-02-01&to=2026-02-28`)).body;
    assert.deepEqual([gap.opening, gap.closing, gap.entries.length], [400, 400, 0]);
    const all = (await a.get(`/api/customers/${ravi.id}/statement`)).body;
    assert.deepEqual([all.opening, all.closing, all.entries.length], [0, 350, 5]);
    assert.equal(all.entries[0].saleNumber, first.saleNumber);
    for (const bad of ["from=2026-02-30", "from=2026-03-01&to=2026-02-01", "from=a"]) assert.equal((await a.get(`/api/customers/${ravi.id}/statement?${bad}`)).status, 400, bad);
  });

  // ---------- reversal ----------
  test("reversing an unpaid credit sale clears it with a linked entry; the original stays", async () => {
    const sale = await sold(5, [credit(500)]);
    const res = await reverse(sale);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(await balanceOf(ravi), 0);
    const entries = await ledger(ravi);
    assert.deepEqual(entries.map((e) => [e.type, e.effect, e.balanceAfter]), [["sale_reversal", -500, 0], ["credit_sale", 500, 500]]);
    assert.equal(entries[0].saleId, sale._id);
    assert.equal(String((await LedgerEntry.findOne({ type: "sale_reversal" })).reversalId), res.body.transaction.reversal._id);
    assert.equal(res.body.transaction.creditPaise, 50000);
    await consistent(ravi);
  });

  test("reversing a part-paid, part-repaid sale keeps repayments and leaves the shop owing", async () => {
    const sale = await sold(10, [cash(300), credit(700)]);
    await repay(a, ravi, 500);
    await reverse(sale);
    assert.equal(await balanceOf(ravi), -500);
    assert.deepEqual((await ledger(ravi)).map((e) => e.type), ["sale_reversal", "repayment", "credit_sale"]);
    // On the sale itself, only the money paid then can be refunded: not the credit.
    const refund = (amount) => a.post(`/api/transactions/${sale._id}/refunds`, { requestId: key("refund"), method: "cash", amount });
    const over = await refund(301);
    assert.deepEqual([over.body.code, over.body.remaining], ["REFUND_TOO_LARGE", 300]);
    assert.equal((await refund(300)).status, 201);
    // The rest, money the customer repaid, is handed back through the khata.
    assert.equal((await repay(a, ravi, 1)).body.code, "EXCEEDS_BALANCE");
    const back = (who, amount, over_ = {}) => who.post(`/api/customers/${ravi.id}/balance-refunds`, { requestId: key("back"), method: "cash", amount, ...over_ });
    assert.equal((await back(a, 500.01)).body.code, "EXCEEDS_ADVANCE");
    const same = { requestId: "hand-back-once" };
    assert.equal((await back(a, 500, same)).status, 201);
    assert.equal((await back(a, 500, same)).status, 200);
    assert.equal(await balanceOf(ravi), 0);
    assert.equal((await back(a, 1)).body.code, "EXCEEDS_ADVANCE");
    await consistent(ravi);
  });

  test("an advance is used up by the next credit sale", async () => {
    const sale = await sold(2, [credit(200)]);
    await repay(a, ravi, 200);
    await reverse(sale);
    assert.equal(await balanceOf(ravi), -200);
    await sold(3, [credit(300)]);
    assert.equal(await balanceOf(ravi), 100);
    await consistent(ravi);
  });

  test("a fully credit sale has nothing to refund on the sale", async () => {
    const sale = await sold(1, [credit(100)]);
    await reverse(sale);
    const res = await a.post(`/api/transactions/${sale._id}/refunds`, { requestId: key("refund"), method: "cash", amount: 1 });
    assert.deepEqual([res.body.code, res.body.remaining], ["REFUND_TOO_LARGE", 0]);
  });

  test("retried and simultaneous reversals adjust the khata once, even for a deactivated customer", async () => {
    const sale = await sold(5, [credit(500)]);
    await a.put(`/api/customers/${ravi.id}`, { name: "Ravi Kumar", status: "inactive" });
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => reverse(sale, { requestId: `racing-reverse-${i}` })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
    assert.equal(await LedgerEntry.countDocuments({ type: "sale_reversal" }), 1);
    assert.equal(await balanceOf(ravi), 0);
    await consistent(ravi);
  });

  test("a failed khata adjustment stops the whole reversal", async (t) => {
    t.mock.method(console, "error", () => {});
    const sale = await sold(5, [credit(500)]);
    const mock = t.mock.method(LedgerEntry, "create", async () => {
      throw new Error("forced adjustment failure");
    });
    assert.equal((await reverse(sale)).status, 500);
    mock.mock.restore();
    assert.deepEqual([await stock(), (await Transaction.findById(sale._id)).status, await balanceOf(ravi)], [95, "completed", 500]);
    assert.equal((await reverse(sale)).status, 201);
    assert.deepEqual([await stock(), await balanceOf(ravi)], [100, 0]);
  });

  // ---------- access ----------
  test("one shop cannot see or touch another shop's customers", async () => {
    await sold(1, [credit(100)]);
    const entry = (await ledger(ravi))[0];
    assert.equal((await b.get("/api/customers")).body.total, 0);
    assert.deepEqual((await b.get("/api/customers")).body.outstanding, { amount: 0, customers: 0 });
    assert.equal((await b.get(`/api/transactions/history?customer=${ravi.id}`)).body.total, 0);
    for (const path of [`/${ravi.id}`, `/${ravi.id}/ledger`, `/${ravi.id}/statement`, `/${ravi.id}/ledger/${entry.id}`]) {
      assert.equal((await b.get(`/api/customers${path}`)).status, 404, path);
    }
    assert.equal((await b.put(`/api/customers/${ravi.id}`, { name: "Taken" })).status, 404);
    assert.equal((await repay(b, ravi, 10)).status, 404);
    assert.equal((await a.get("/api/customers/not-an-id")).status, 404);
    const theirs = await addCustomer(b, { name: "Theirs" });
    assert.equal((await a.get(`/api/customers/${theirs.id}/ledger/${entry.id}`)).status, 404);
    assert.equal(await balanceOf(ravi), 100);
  });

  test("staff sell on credit and collect, but cannot deactivate or hand money back", async () => {
    const shop = await Shop.findOne({ name: "Asha Stores" });
    await User.create({ name: "Helper", email: "helper@example.test", passwordHash: await hashPassword(PASSWORD), role: "staff", shopId: shop._id });
    const staff = client();
    assert.equal((await staff.post("/api/auth/login", { email: "helper@example.test", password: PASSWORD })).status, 200);
    await addCustomer(staff, { name: "Walk In" });
    assert.equal((await sell(staff, 1, [credit(100)], { customerId: ravi.id })).status, 201);
    assert.equal((await repay(staff, ravi, 40)).status, 201);
    assert.equal((await staff.put(`/api/customers/${ravi.id}`, { name: "Ravi Kumar", status: "inactive" })).status, 403);
    assert.equal((await staff.post(`/api/customers/${ravi.id}/balance-refunds`, { requestId: key("back"), method: "cash", amount: 1 })).status, 403);
    const anonymous = client();
    for (const res of [await anonymous.get("/api/customers"), await repay(anonymous, ravi, 1), await anonymous.post("/api/customers", { name: "x y" })]) assert.equal(res.status, 401);
    const forged = await fetch(`${base}/api/customers`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
    assert.equal(forged.status, 415);
  });

  test("a deactivated customer keeps history and can still pay what is owed", async () => {
    await sold(1, [credit(100)]);
    await a.put(`/api/customers/${ravi.id}`, { name: "Ravi Kumar", status: "inactive" });
    assert.equal((await a.get("/api/customers")).body.total, 0);
    assert.equal((await a.get("/api/customers?status=inactive")).body.total, 1);
    assert.equal((await ledger(ravi)).length, 1);
    assert.equal((await repay(a, ravi, 100)).status, 201);
  });
});

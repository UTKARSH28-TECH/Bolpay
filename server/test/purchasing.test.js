// Suppliers, purchases, stock receiving, the supplier ledger, payments and reversals, with real
// sign-in against a REAL MongoDB replica set. Skipped unless MONGODB_TEST_URI is set.
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Counter } from "../models/Counter.js";
import { Product } from "../models/Product.js";
import { Purchase } from "../models/Purchase.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Supplier } from "../models/Supplier.js";
import { SupplierEntry } from "../models/SupplierEntry.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { hashPassword } from "../services/password.js";
import { getBusinessDate } from "../services/businessDay.js";
import { validatePurchase, validateSupplier, validateSupplierMoney } from "../validation/validatePurchasing.js";

test("supplier details are checked; a GSTIN is only shape-checked", () => {
  const ok = validateSupplier({ name: " Gupta Traders ", phone: "98765-00000", gstin: "10abcde1234f1z5", balance: 9, balancePaise: 9, code: "SUP-9999" });
  assert.deepEqual(ok.value, { name: "Gupta Traders", phone: "9876500000", email: "", gstin: "10ABCDE1234F1Z5", address: "", notes: "", status: "active" });
  for (const bad of [{ name: "G" }, { name: "Gupta", email: "x" }, { name: "Gupta", gstin: "123" }, { name: "Gupta", phone: "abc" }, { name: "Gupta", status: "gone" }]) {
    assert.equal(validateSupplier(bad).ok, false, JSON.stringify(bad));
  }
});

test("purchase and payment requests are checked", () => {
  const line = { productId: "650000000000000000000001", quantity: 2, unit: "kg", unitCost: 40 };
  const base = { requestId: "purchase-0001", supplierId: "650000000000000000000002", purchaseDate: "2026-11-01", items: [line] };
  const ok = (over) => validatePurchase({ ...base, ...over }, "2026-11-27").ok;
  assert.equal(ok({}), true);
  assert.equal(ok({ purchaseDate: "2026-11-27" }), true);
  for (const bad of [
    { purchaseDate: "2026-11-28" },
    { purchaseDate: "2026-02-30" },
    { supplierId: "x" },
    { items: [] },
    { items: [{ ...line, quantity: 0 }] },
    { items: [{ ...line, quantity: -1 }] },
    { items: [{ ...line, unitCost: -1 }] },
    { items: [{ ...line, unitCost: 1.005 }] },
    { items: [{ ...line, unit: "crate" }] },
    { discount: { type: "percent", value: 100 } },
    { payments: [{ method: "cheque", amount: 1 }] },
    { payments: [{ method: "cash", amount: 0 }] },
    { payments: [{ method: "cash", amount: 1 }, { method: "cash", amount: 1 }] },
    { requestId: "x" }
  ]) {
    assert.equal(ok(bad), false, JSON.stringify(bad));
  }
  assert.equal(validateSupplierMoney({ requestId: "pay-00000001", method: "bank", amount: 10 }).ok, true);
  assert.equal(validateSupplierMoney({ requestId: "pay-00000001", method: "card", amount: 10 }).ok, false);
});

const uri = process.env.MONGODB_TEST_URI;
const PASSWORD = "a-long-test-password";
const MODELS = { User, Shop, Session, Product, StockMovement };
const ALL = [...Object.values(MODELS), Transaction, Counter, Supplier, SupplierEntry, Purchase];

describe("suppliers and purchasing [real MongoDB replica set]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, gupta, rice, soap;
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
  const addSupplier = async (who, over) => {
    const res = await who.post("/api/suppliers", { name: "Gupta Traders", ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.supplier;
  };
  const addProduct = async (who, over) => (await who.post("/api/products", { sellingPrice: 20, stock: 10, unit: "packet", ...over })).body.product;

  let keys = 0;
  const key = (prefix) => `${prefix}-${++keys}-key`;
  const line = (p, quantity, unitCost, unit = p.unit) => ({ productId: p.id, quantity, unit, unitCost });
  const order = (items, over = {}) => ({ requestId: key("purchase"), supplierId: gupta.id, purchaseDate: today, items, ...over });
  const buy = async (items, over = {}) => {
    const res = await a.post("/api/purchases", order(items, over));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.purchase;
  };
  const pay = (who, supplier, amount, over = {}) => who.post(`/api/suppliers/${supplier.id}/payments`, { requestId: key("pay"), method: "cash", amount, ...over });
  const reverse = (purchase, over = {}) => a.post(`/api/purchases/${purchase.id}/reversal`, { requestId: `reverse-${purchase.id}`, reason: "Wrong goods sent", ...over });
  const stockOf = async (p) => (await Product.findById(p.id).lean()).stockMilli / 1000;
  const balanceOf = async (s) => (await a.get(`/api/suppliers/${s.id}`)).body.supplier.balance;
  const ledger = async (s) => (await a.get(`/api/suppliers/${s.id}/ledger`)).body.entries;
  const written = async () => ({
    purchases: await Purchase.countDocuments(),
    movements: await StockMovement.countDocuments({ type: "purchase" }),
    entries: await SupplierEntry.countDocuments(),
    stock: [await stockOf(rice), await stockOf(soap)],
    balance: (await Supplier.findById(gupta.id).lean()).balancePaise / 100
  });
  const nothing = { purchases: 0, movements: 0, entries: 0, stock: [10, 10], balance: 0 };
  const consistent = async (supplier) => {
    const entries = await SupplierEntry.find({ supplierId: supplier.id }).sort({ seq: 1 }).lean();
    let running = 0;
    entries.forEach((e, i) => {
      running += e.effectPaise;
      assert.equal(e.seq, i + 1);
      assert.equal(e.balanceAfterPaise, running);
    });
    assert.equal((await Supplier.findById(supplier.id).lean()).balancePaise, running);
  };

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_purchasing_${Date.now()}` });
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
    gupta = await addSupplier(a, { phone: "9876500000" });
    rice = await addProduct(a, { name: "Rice", unit: "kg", sellingPrice: 60 });
    soap = await addProduct(a, { name: "Soap", unit: "piece", sellingPrice: 30 });
  });

  // ---------- suppliers ----------
  test("suppliers get a number, can be edited and searched, and keep one phone each", async () => {
    assert.deepEqual([gupta.code, gupta.balance, gupta.status], ["SUP-0001", 0, "active"]);
    const dup = await a.post("/api/suppliers", { name: "Copy", phone: "98765 00000" });
    assert.deepEqual([dup.status, dup.body.code], [409, "DUPLICATE_PHONE"]);
    const other = await addSupplier(a, { name: "Mehta (soap)", phone: "9000000002", email: "m@example.test", gstin: "10ABCDE1234F1Z5" });
    assert.equal(other.code, "SUP-0002");
    const edited = await a.put(`/api/suppliers/${other.id}`, { name: "Mehta Soaps", phone: "", balance: 500, code: "SUP-0099" });
    assert.deepEqual([edited.body.supplier.name, edited.body.supplier.phone, edited.body.supplier.balance, edited.body.supplier.code], ["Mehta Soaps", "", 0, "SUP-0002"]);
    const names = async (q) => (await a.get(`/api/suppliers?${q}`)).body.suppliers.map((s) => s.name);
    assert.deepEqual(await names("q=gup"), ["Gupta Traders"]);
    assert.deepEqual(await names("q=98765"), ["Gupta Traders"]);
    assert.deepEqual(await names("q=.*"), []);
    await a.put(`/api/suppliers/${other.id}`, { name: "Mehta Soaps", status: "inactive" });
    assert.deepEqual(await names(""), ["Gupta Traders"]);
    assert.deepEqual(await names("status=inactive"), ["Mehta Soaps"]);
    assert.equal((await a.del(`/api/suppliers/${other.id}`)).status, 404);
  });

  // ---------- purchases ----------
  test("a purchase calculates totals, adds stock with linked records and posts the account", async () => {
    const purchase = await buy([line(rice, 25, 42.5), line(soap, 3, 18)], {
      invoiceNumber: "INV-77",
      notes: "Delivered by cart",
      discount: { type: "amount", value: 16.5 },
      payments: [{ method: "cash", amount: 300 }, { method: "bank", amount: 200, reference: "neft-1" }]
    });
    assert.deepEqual([purchase.number, purchase.status, purchase.subtotal, purchase.discount.amount, purchase.total, purchase.paid, purchase.payable], ["PUR-000001", "received", 1116.5, 16.5, 1100, 500, 600]);
    assert.deepEqual(purchase.items.map((i) => [i.productName, i.quantity, i.unitLabel, i.unitCost, i.subtotal]), [["Rice", 25, "kg", 42.5, 1062.5], ["Soap", 3, "piece", 18, 54]]);
    assert.deepEqual([purchase.supplier.name, purchase.supplier.code, purchase.invoiceNumber, purchase.createdBy], ["Gupta Traders", "SUP-0001", "INV-77", "Asha"]);
    assert.ok(purchase.createdAt);
    assert.deepEqual([await stockOf(rice), await stockOf(soap)], [35, 13]);

    const movements = await StockMovement.find({ type: "purchase" }).lean();
    assert.equal(movements.length, 2);
    for (const m of movements) {
      assert.equal(String(m.purchaseId), purchase.id);
      assert.match(m.reason, /^Purchase PUR-000001 from Gupta Traders$/);
      assert.equal(m.afterMilli - m.beforeMilli, m.deltaMilli);
    }
    const entries = await ledger(gupta);
    assert.deepEqual(entries.map((e) => [e.type, e.effect, e.balanceAfter, e.purchaseNumber]), [
      ["payment", -200, 600, "PUR-000001"],
      ["payment", -300, 800, "PUR-000001"],
      ["purchase", 1100, 1100, "PUR-000001"]
    ]);
    assert.deepEqual(entries.slice(0, 2).map((e) => [e.number, e.method, e.reference]), [["SP-000002", "bank", "neft-1"], ["SP-000001", "cash", ""]]);
    assert.equal(await balanceOf(gupta), 600);
    const history = (await a.get(`/api/inventory/history?productId=${rice.id}`)).body.movements;
    assert.deepEqual(history.map((m) => [m.type, m.change, m.after]), [["purchase", 25, 35], ["initial", 10, 10]]);
    // Selling prices and cost prices of products are left alone.
    assert.equal((await Product.findById(rice.id).lean()).sellingPricePaise, 6000);
    await consistent(gupta);
  });

  test("compatible units are converted for stock; percent discounts round to the paisa", async () => {
    const purchase = await buy([line(rice, 500, 0.05, "g"), line(soap, 2, 200, "dozen")], { discount: { type: "percent", value: 2.5 } });
    assert.deepEqual(purchase.items.map((i) => [i.quantity, i.unitLabel, i.subtotal, i.stockQuantity, i.stockUnitLabel]), [[500, "g", 25, 0.5, "kg"], [2, "dozen", 400, 24, "piece"]]);
    assert.deepEqual([purchase.subtotal, purchase.discount.amount, purchase.total], [425, 10.63, 414.37]);
    assert.deepEqual([await stockOf(rice), await stockOf(soap)], [10.5, 34]);
  });

  test("totals sent by the browser are ignored", async () => {
    const res = await a.post("/api/purchases", { ...order([{ ...line(soap, 2, 10), subtotal: 1 }]), total: 1, paid: 999, payable: 0, status: "reversed", number: "PUR-999999", shopId: "650000000000000000000009" });
    assert.deepEqual([res.status, res.body.purchase.total, res.body.purchase.paid, res.body.purchase.number, res.body.purchase.status], [201, 20, 0, "PUR-000001", "received"]);
  });

  test("invalid purchases write nothing", async () => {
    const theirs = await addProduct(b, { name: "Theirs" });
    const gone = await addProduct(a, { name: "Gone" });
    await a.del(`/api/products/${gone.id}`);
    const cases = [
      [order([line(rice, 1, 10), line(theirs, 1, 10)]), "INVALID_ITEMS"],
      [order([line(gone, 1, 10)]), "INVALID_ITEMS"],
      [order([line(soap, 1, 10, "kg")]), "INVALID_ITEMS"],
      [order([line(soap, 1.5, 10)]), undefined],
      [order([line(soap, 1, 0)]), "INVALID_TOTAL"],
      [order([line(soap, 1, 10)], { discount: { type: "amount", value: 10 } }), "INVALID_DISCOUNT"],
      [order([line(soap, 1, 10)], { payments: [{ method: "cash", amount: 10.01 }] }), "PAYMENT_EXCEEDS_TOTAL"],
      [order([line(soap, 1, 10)], { supplierId: (await addSupplier(b, { name: "Theirs" })).id }), "INVALID_SUPPLIER"]
    ];
    for (const [body, code] of cases) {
      const res = await a.post("/api/purchases", body);
      assert.ok(res.status === 400 || res.status === 409, JSON.stringify(res.body));
      assert.equal(res.body.code, code, JSON.stringify(res.body));
    }
    await a.put(`/api/suppliers/${gupta.id}`, { name: "Gupta Traders", status: "inactive" });
    assert.equal((await a.post("/api/purchases", order([line(soap, 1, 10)]))).body.code, "INVALID_SUPPLIER");
    assert.deepEqual(await written(), nothing);
  });

  test("a failure after the stock was changed leaves no trace; a retry then works", async (t) => {
    t.mock.method(console, "error", () => {});
    const body = order([line(rice, 5, 40), line(soap, 5, 10)], { payments: [{ method: "cash", amount: 50 }] });
    for (const [model, method] of [[StockMovement, "insertMany"], [SupplierEntry, "create"], [Purchase, "create"]]) {
      const mock = t.mock.method(model, method, async () => {
        throw new Error(`forced ${method} failure`);
      });
      assert.equal((await a.post("/api/purchases", body)).status, 500, method);
      mock.mock.restore();
      assert.deepEqual(await written(), nothing, method);
    }
    const res = await a.post("/api/purchases", body);
    assert.deepEqual([res.status, res.body.purchase.number], [201, "PUR-000001"]);
  });

  test("a repeated or simultaneous purchase is received once; a changed one is refused", async () => {
    const body = order([line(soap, 5, 10)]);
    const results = await Promise.all(Array.from({ length: 6 }, () => a.post("/api/purchases", body)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    assert.deepEqual([await stockOf(soap), await balanceOf(gupta), await Purchase.countDocuments()], [15, 50, 1]);
    const changed = await a.post("/api/purchases", { ...body, items: [line(soap, 6, 10)] });
    assert.deepEqual([changed.status, changed.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);
    assert.equal(await stockOf(soap), 15);
  });

  test("one supplier invoice cannot be entered twice, even at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => a.post("/api/purchases", order([line(soap, 5, 10)], { invoiceNumber: "A-1" }))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409], JSON.stringify(results.map((r) => r.body.error)));
    assert.equal(results.find((r) => r.status === 409).body.code, "DUPLICATE_INVOICE");
    assert.equal(await stockOf(soap), 15);
    assert.equal((await a.post("/api/purchases", order([line(soap, 1, 10)], { invoiceNumber: "a-1" }))).body.code, "DUPLICATE_INVOICE");
    // Another supplier may use the same number, and blank numbers never collide.
    const mehta = await addSupplier(a, { name: "Mehta" });
    await buy([line(soap, 1, 10)], { supplierId: mehta.id, invoiceNumber: "A-1" });
    await buy([line(soap, 1, 10)]);
    await buy([line(soap, 1, 10)]);
  });

  test("purchases beside sales keep stock exact", async () => {
    const results = await Promise.all([
      ...Array.from({ length: 4 }, () => a.post("/api/purchases", order([line(soap, 5, 10)]))),
      ...Array.from({ length: 4 }, () => a.post("/api/transactions", { idempotencyKey: key("sale"), items: [{ productId: soap.id, quantity: 2, unit: "piece" }], payments: [{ method: "cash", amount: 60 }] }))
    ]);
    assert.deepEqual(results.map((r) => r.status), Array(8).fill(201), JSON.stringify(results.map((r) => r.body.error)));
    assert.equal(await stockOf(soap), 22); // 10 + 20 - 8
    await consistent(gupta);
  });

  test("purchases are listed and found by number, invoice, supplier and date", async () => {
    const mehta = await addSupplier(a, { name: "Mehta" });
    await buy([line(soap, 1, 10)], { purchaseDate: "2026-01-10", invoiceNumber: "JAN-5" });
    await buy([line(soap, 1, 10)], { supplierId: mehta.id });
    const numbers = async (q) => (await a.get(`/api/purchases?${q}`)).body.purchases.map((p) => p.number);
    assert.deepEqual(await numbers(""), ["PUR-000002", "PUR-000001"]);
    assert.deepEqual(await numbers("q=1"), ["PUR-000001"]);
    assert.deepEqual(await numbers("q=jan-5"), ["PUR-000001"]);
    assert.deepEqual(await numbers("q=meh"), ["PUR-000002"]);
    assert.deepEqual(await numbers(`supplier=${gupta.id}`), ["PUR-000001"]);
    assert.deepEqual(await numbers("from=2026-01-01&to=2026-01-31"), ["PUR-000001"]);
    assert.deepEqual(await numbers(`from=${today}`), ["PUR-000002"]);
    assert.deepEqual(await numbers("status=reversed"), []);
    for (const bad of ["supplier=x", "from=nope", "status=x", "q=a&q=b", "from=2026-02-01&to=2026-01-01"]) assert.equal((await a.get(`/api/purchases?${bad}`)).status, 400, bad);
  });

  // ---------- payments ----------
  test("partial and full payments reduce what is payable and are numbered", async () => {
    await buy([line(rice, 10, 50)]);
    const part = await pay(a, gupta, 200, { method: "upi", reference: "txn-1" });
    assert.equal(part.status, 201, JSON.stringify(part.body));
    assert.deepEqual([part.body.entry.number, part.body.entry.effect, part.body.supplier.balance], ["SP-000001", -200, 300]);
    assert.equal((await pay(a, gupta, 300, { method: "bank" })).body.supplier.balance, 0);
    const history = (await a.get(`/api/suppliers/${gupta.id}/ledger?type=payment`)).body.entries;
    assert.deepEqual(history.map((e) => [e.number, e.amount, e.method]), [["SP-000002", 300, "bank"], ["SP-000001", 200, "upi"]]);
    const one = await a.get(`/api/suppliers/${gupta.id}/ledger/${history[0].id}`);
    assert.deepEqual([one.status, one.body.entry.number, one.body.supplier.name], [200, "SP-000002", "Gupta Traders"]);
    assert.doesNotMatch(JSON.stringify(history), /verif|requestId/i);
    assert.deepEqual((await a.get("/api/suppliers")).body.payable, { amount: 0, suppliers: 0 });
    await consistent(gupta);
  });

  test("more than is payable is refused; repeats record once; competing payments cannot overpay", async () => {
    await buy([line(rice, 10, 50)]);
    const over = await pay(a, gupta, 500.01);
    assert.deepEqual([over.status, over.body.code, over.body.available], [409, "EXCEEDS_PAYABLE", 500]);
    const same = { requestId: "supplier-pay-once" };
    const repeats = await Promise.all(Array.from({ length: 5 }, () => pay(a, gupta, 100, same)));
    assert.deepEqual(repeats.map((r) => r.status).sort(), [200, 200, 200, 200, 201]);
    assert.equal(await balanceOf(gupta), 400);
    assert.equal((await pay(a, gupta, 150, same)).body.code, "IDEMPOTENCY_KEY_REUSED");
    const racing = await Promise.all(Array.from({ length: 5 }, () => pay(a, gupta, 150)));
    assert.equal(racing.filter((r) => r.status === 201).length, 2, JSON.stringify(racing.map((r) => r.body.code ?? r.status)));
    assert.equal(await balanceOf(gupta), 100);
    await consistent(gupta);
  });

  test("a failed payment changes nothing, and ledger entries cannot be edited or deleted", async (t) => {
    t.mock.method(console, "error", () => {});
    await buy([line(soap, 1, 100)]);
    const mock = t.mock.method(SupplierEntry, "create", async () => {
      throw new Error("forced entry failure");
    });
    assert.equal((await pay(a, gupta, 40)).status, 500);
    mock.mock.restore();
    assert.deepEqual([await balanceOf(gupta), (await ledger(gupta)).length], [100, 1]);
    for (const attempt of [() => SupplierEntry.updateOne({}, { amountPaise: 1 }), () => SupplierEntry.deleteMany({}), () => SupplierEntry.findOneAndDelete({})]) {
      await assert.rejects(async () => attempt(), /append-only/);
    }
    assert.equal((await pay(a, gupta, 40)).body.entry.number, "SP-000001", "the number was not used up");
  });

  // ---------- reversal ----------
  test("reversing takes the goods out, adjusts the account and keeps the purchase and payments", async () => {
    const purchase = await buy([line(rice, 5, 40), line(soap, 5, 10)], { invoiceNumber: "R-1", payments: [{ method: "cash", amount: 100 }] });
    assert.equal((await a.get(`/api/purchases/${purchase.id}`)).body.reversible, true);
    const res = await reverse(purchase);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.purchase.status, res.body.purchase.total, res.body.purchase.paid, res.body.purchase.reversal.reason, res.body.purchase.reversal.reversedBy], ["reversed", 250, 100, "Wrong goods sent", "Asha"]);
    assert.deepEqual([await stockOf(rice), await stockOf(soap)], [10, 10]);
    const movements = await StockMovement.find({ type: "purchase_reversal" }).lean();
    assert.equal(movements.length, 2);
    assert.ok(movements.every((m) => String(m.purchaseId) === purchase.id && m.deltaMilli < 0));
    assert.deepEqual((await ledger(gupta)).map((e) => [e.type, e.effect, e.balanceAfter]), [["purchase_reversal", -250, -100], ["payment", -100, 150], ["purchase", 250, 250]]);

    // The shop had paid 100: the supplier owes it, but nothing says it was returned.
    assert.equal((await pay(a, gupta, 1)).body.code, "EXCEEDS_PAYABLE");
    const back = (amount, over = {}) => a.post(`/api/suppliers/${gupta.id}/refunds-received`, { requestId: key("back"), method: "cash", amount, ...over });
    assert.deepEqual((await back(100.01)).body.code, "EXCEEDS_CREDIT");
    assert.equal((await back(100)).status, 201);
    assert.equal(await balanceOf(gupta), 0);
    assert.equal((await back(1)).body.code, "EXCEEDS_CREDIT");
    await consistent(gupta);
    // The same invoice may now be entered correctly.
    await buy([line(soap, 1, 10)], { invoiceNumber: "R-1" });
  });

  test("goods already sold or used cannot be returned", async () => {
    const purchase = await buy([line(rice, 5, 40), line(soap, 5, 10)]);
    await a.post("/api/inventory/adjustments", { productId: soap.id, type: "stock_out", quantity: 11, reason: "Sold elsewhere", requestId: "take-soap-out" });
    const detail = (await a.get(`/api/purchases/${purchase.id}`)).body;
    assert.equal(detail.reversible, false);
    assert.match(detail.reversalBlocked, /Soap: 5 piece were received but only 4 are left/);
    const res = await reverse(purchase);
    assert.deepEqual([res.status, res.body.code], [409, "NOT_REVERSIBLE"]);
    assert.deepEqual([await stockOf(rice), await stockOf(soap), await balanceOf(gupta), (await Purchase.findById(purchase.id)).status], [15, 4, 250, "received"]);
  });

  test("a purchase is reversed once, also when many try at the same moment", async () => {
    const purchase = await buy([line(soap, 5, 10)]);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => reverse(purchase, { requestId: `racing-reversal-${i}` })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409], JSON.stringify(results.map((r) => r.body.error)));
    assert.deepEqual([await stockOf(soap), await balanceOf(gupta)], [10, 0]);
    assert.equal(await SupplierEntry.countDocuments({ type: "purchase_reversal" }), 1);
    const winner = results.findIndex((r) => r.status === 201);
    assert.equal((await reverse(purchase, { requestId: `racing-reversal-${winner}` })).status, 200);
  });

  test("a failed reversal changes nothing", async (t) => {
    t.mock.method(console, "error", () => {});
    const purchase = await buy([line(rice, 5, 40), line(soap, 5, 10)]);
    const mock = t.mock.method(SupplierEntry, "create", async () => {
      throw new Error("forced adjustment failure");
    });
    assert.equal((await reverse(purchase)).status, 500);
    mock.mock.restore();
    assert.deepEqual([await stockOf(rice), await stockOf(soap), await balanceOf(gupta), await StockMovement.countDocuments({ type: "purchase_reversal" })], [15, 15, 250, 0]);
    assert.equal((await reverse(purchase)).status, 201);
  });

  // ---------- access ----------
  test("another shop, staff, strangers and foreign requests get nothing", async () => {
    const purchase = await buy([line(soap, 1, 10)]);
    const entry = (await ledger(gupta))[0];
    assert.equal((await b.get("/api/suppliers")).body.total, 0);
    assert.equal((await b.get("/api/purchases")).body.total, 0);
    assert.equal((await b.get(`/api/purchases?supplier=${gupta.id}`)).body.total, 0);
    for (const path of [`/suppliers/${gupta.id}`, `/suppliers/${gupta.id}/ledger`, `/suppliers/${gupta.id}/ledger/${entry.id}`, `/purchases/${purchase.id}`]) {
      assert.equal((await b.get(`/api${path}`)).status, 404, path);
    }
    assert.equal((await b.put(`/api/suppliers/${gupta.id}`, { name: "Taken" })).status, 404);
    assert.equal((await pay(b, gupta, 1)).status, 404);
    assert.equal((await b.post(`/api/purchases/${purchase.id}/reversal`, { requestId: "foreign-reverse", reason: "nope nope" })).status, 404);

    const shop = await Shop.findOne({ name: "Asha Stores" });
    await User.create({ name: "Helper", email: "helper@example.test", passwordHash: await hashPassword(PASSWORD), role: "staff", shopId: shop._id });
    const staff = client();
    assert.equal((await staff.post("/api/auth/login", { email: "helper@example.test", password: PASSWORD })).status, 200);
    for (const res of [await staff.get("/api/suppliers"), await staff.get("/api/purchases"), await staff.get(`/api/purchases/${purchase.id}`), await staff.post("/api/purchases", order([line(soap, 1, 1)])), await pay(staff, gupta, 1)]) {
      assert.equal(res.status, 403);
    }
    const anonymous = client();
    for (const res of [await anonymous.get("/api/suppliers"), await anonymous.get("/api/purchases"), await anonymous.post("/api/purchases", {})]) assert.equal(res.status, 401);
    const forged = await fetch(`${base}/api/purchases`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
    assert.equal(forged.status, 415);
    assert.deepEqual([await stockOf(soap), await balanceOf(gupta)], [11, 10]);
  });
});

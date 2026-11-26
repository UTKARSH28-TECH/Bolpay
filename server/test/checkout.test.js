// Checkout: payments, discounts, stock, atomicity, idempotency and concurrency, with real sign-in
// against a REAL MongoDB replica set. Skipped unless MONGODB_TEST_URI is set.
//   PowerShell:  $env:MONGODB_TEST_URI="mongodb://127.0.0.1:27017/bolpay_test?replicaSet=rs0"; npm test
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from "../config/database.js";
import { Counter } from "../models/Counter.js";
import { Product } from "../models/Product.js";
import { Session } from "../models/Session.js";
import { Shop } from "../models/Shop.js";
import { StockMovement } from "../models/StockMovement.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { discountPaise } from "../services/checkout.js";
import { validateSale } from "../validation/validateSale.js";
import { validateShop } from "../validation/validateShop.js";

test("discounts are whole paise, rounded half up, and must leave something to pay", () => {
  const percent = (p) => ({ type: "percent", valueHundredths: p * 100 });
  assert.equal(discountPaise(4138, null), 0);
  assert.equal(discountPaise(4138, { type: "amount", valueHundredths: 138 }), 138);
  assert.equal(discountPaise(1005, percent(10)), 101); // 100.5 paise
  assert.equal(discountPaise(999, percent(33.33)), 333);
  assert.equal(discountPaise(1000, { type: "amount", valueHundredths: 1000 }), null);
  assert.equal(discountPaise(1, percent(99.99)), null);
});

test("checkout requests with bad discounts or payments are refused before anything is read", () => {
  const base = { idempotencyKey: "validate-key", items: [{ productId: "650000000000000000000001", quantity: 1, unit: "piece" }] };
  const ok = (over) => validateSale({ ...base, payments: [{ method: "cash", amount: 10 }], ...over }).ok;
  assert.equal(ok({}), true);
  assert.equal(ok({ discount: { type: "percent", value: 12.5 } }), true);
  for (const discount of [{ type: "percent", value: 100 }, { type: "percent", value: -1 }, { type: "amount", value: 1.005 }, { type: "off", value: 1 }, "10%"]) {
    assert.equal(ok({ discount }), false, JSON.stringify(discount));
  }
  for (const payments of [
    undefined,
    [],
    [{ method: "cheque", amount: 10 }],
    [{ method: "cash", amount: 0 }],
    [{ method: "cash", amount: -10 }],
    [{ method: "cash", amount: "10" }],
    [{ method: "cash", amount: 5 }, { method: "cash", amount: 5 }],
    [{ method: "upi", amount: 10 }], // not marked received
    [{ method: "upi", amount: 10, received: "yes" }],
    [{ method: "card", amount: 10, reference: "x".repeat(41) }]
  ]) {
    assert.equal(validateSale({ ...base, payments }).ok, false, JSON.stringify(payments));
  }
});

test("a shop's UPI ID is checked, and left alone when not sent", () => {
  const shop = { name: "Shop", category: "kirana" };
  assert.equal(validateShop({ ...shop, upiId: "asha.store@okbank", upiName: "Asha Store" }).value.upiId, "asha.store@okbank");
  for (const upiId of ["asha", "@bank", "asha@", "a b@bank", "asha@bank&am=1"]) assert.equal(validateShop({ ...shop, upiId }).ok, false, upiId);
  assert.equal("upiId" in validateShop(shop).value, false);
});

const uri = process.env.MONGODB_TEST_URI;
const MODELS = { User, Shop, Session, Product, StockMovement };
const ALL = [...Object.values(MODELS), Transaction, Counter];

describe("checkout [real MongoDB replica set]", { skip: uri ? false : "MONGODB_TEST_URI not set" }, () => {
  let server, base, a, b, maggi, sugar;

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
    assert.equal((await c.post("/api/auth/register", { name: "Asha", email, password: "a-long-test-password" })).status, 201);
    assert.equal((await c.put("/api/shop/me", { name: shop, category: "kirana", phone: "9876543210" })).status, 201);
    return c;
  };
  const addProduct = async (who, over) => {
    const res = await who.post("/api/products", { unit: "packet", sellingPrice: 14, stock: 10, ...over });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.product;
  };

  let keys = 0;
  const line = (p, quantity = 1, over = {}) => ({ productId: p.id, quantity, unit: p.unit, ...over });
  const cash = (amount) => [{ method: "cash", amount }];
  const order = (items, payments, over = {}) => ({ idempotencyKey: `checkout-key-${++keys}`, items, payments, ...over });
  const checkout = (who, body) => who.post("/api/transactions", body);
  const stockOf = async (p) => (await Product.findById(p.id).lean()).stockMilli / 1000;
  /** Everything checkout writes, for "nothing changed" assertions. */
  const written = async () => ({
    sales: await Transaction.countDocuments(),
    saleMovements: await StockMovement.countDocuments({ type: "sale" }),
    counter: (await Counter.findOne().lean())?.seq ?? 0,
    stock: [await stockOf(maggi), await stockOf(sugar)]
  });
  const untouched = { sales: 0, saleMovements: 0, counter: 0, stock: [10, 5] };

  before(async () => {
    await connectDatabase(uri, { dbName: `bolpay_test_checkout_${Date.now()}` });
    assert.ok(mongoose.connection.name.startsWith("bolpay_test_"), "refusing to touch a non-test database");
    await Promise.all(ALL.map((m) => m.init()));
    const config = loadConfig({});
    config.rateLimits = { ...config.rateLimits, registerPerIp: 10_000 };
    server = createApp({ Transaction, isDbConnected: isDatabaseConnected, models: MODELS, config }).listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server.close();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });
  beforeEach(async () => {
    await Promise.all(ALL.map((m) => m.deleteMany({})));
    a = await owner("asha@example.test", "Asha Stores");
    b = await owner("bala@example.test", "Bala Mart");
    maggi = await addProduct(a, { name: "Maggi" });
    sugar = await addProduct(a, { name: "Sugar", unit: "kg", sellingPrice: 46, stock: 5 });
  });

  test("a cash sale records the sale, deducts stock and writes linked movements", async () => {
    const res = await checkout(a, order([line(maggi, 3), line(sugar, 0.5)], cash(65)));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const sale = res.body.transaction;
    assert.deepEqual([sale.saleNumber, sale.status, sale.subtotalPaise, sale.totalPaise, sale.total], ["S-000001", "completed", 6500, 6500, 65]);
    assert.deepEqual(sale.payments, [{ method: "cash", amountPaise: 6500, reference: "", status: "recorded" }]);
    assert.equal(sale.shop.name, "Asha Stores");
    assert.equal(sale.shop.phone, "9876543210");
    assert.equal(sale.soldBy.name, "Asha");
    assert.ok(sale.confirmedAt && sale.createdAt);
    assert.deepEqual([await stockOf(maggi), await stockOf(sugar)], [7, 4.5]);

    const movements = await StockMovement.find({ type: "sale" }).lean();
    assert.equal(movements.length, 2);
    for (const item of sale.items) {
      const movement = movements.find((m) => String(m._id) === item.stockMovementId);
      assert.equal(String(movement.saleId), sale._id);
      assert.equal(String(movement.productId), item.productId);
      assert.equal(movement.deltaMilli, -item.quantityMilli);
      assert.equal(movement.afterMilli, movement.beforeMilli - item.quantityMilli);
      assert.equal(movement.reason, "Sale S-000001");
    }
    const history = (await a.get(`/api/inventory/history?productId=${maggi.id}`)).body.movements;
    assert.deepEqual(history.map((m) => [m.type, m.change, m.after]), [["sale", -3, 7], ["initial", 10, 10]]);
    // The next sale gets the next number.
    assert.equal((await checkout(a, order([line(maggi)], cash(14)))).body.transaction.saleNumber, "S-000002");
  });

  test("UPI is only marked as received, card only recorded", async () => {
    const upi = await checkout(a, order([line(maggi)], [{ method: "upi", amount: 14, received: true, reference: "txn 1234" }]));
    assert.deepEqual(upi.body.transaction.payments, [{ method: "upi", amountPaise: 1400, reference: "txn 1234", status: "marked_received" }]);
    const card = await checkout(a, order([line(maggi)], [{ method: "card", amount: 14 }]));
    assert.equal(card.body.transaction.payments[0].status, "recorded");
    assert.doesNotMatch(JSON.stringify([upi.body, card.body]), /verif/i);
  });

  test("a split payment must add up to the amount payable", async () => {
    const split = [{ method: "cash", amount: 20 }, { method: "upi", amount: 15, received: true }, { method: "card", amount: 7 }];
    const res = await checkout(a, order([line(maggi, 3)], split));
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.transaction.payments.map((p) => [p.method, p.amountPaise]), [["cash", 2000], ["upi", 1500], ["card", 700]]);
  });

  test("payments that are short or over are refused and nothing is written", async () => {
    for (const payments of [cash(41.99), cash(42.01), [{ method: "cash", amount: 20 }, { method: "card", amount: 20 }]]) {
      const res = await checkout(a, order([line(maggi, 3)], payments));
      assert.deepEqual([res.status, res.body.code, res.body.payable], [409, "PAYMENT_MISMATCH", 42]);
    }
    assert.deepEqual(await written(), untouched);
  });

  test("discounts are applied by the server, by amount or percent", async () => {
    const flat = await checkout(a, order([line(maggi, 3)], cash(40), { discount: { type: "amount", value: 2 } }));
    assert.equal(flat.status, 201, JSON.stringify(flat.body));
    assert.deepEqual(flat.body.transaction.discount, { type: "amount", value: 2, amountPaise: 200 });
    assert.deepEqual([flat.body.transaction.subtotalPaise, flat.body.transaction.totalPaise], [4200, 4000]);
    const percent = await checkout(a, order([line(maggi, 3)], cash(37.8), { discount: { type: "percent", value: 10 } }));
    assert.deepEqual([percent.status, percent.body.transaction.totalPaise], [201, 3780]);
    // Reports show what was actually payable.
    assert.equal((await a.get("/api/analytics/today")).body.summary.totalSales, 77.8);
    const tooMuch = await checkout(a, order([line(maggi)], cash(1), { discount: { type: "amount", value: 14 } }));
    assert.deepEqual([tooMuch.status, tooMuch.body.code], [400, "INVALID_DISCOUNT"]);
  });

  test("prices and totals sent by the browser are never used", async () => {
    const res = await checkout(a, order([{ ...line(maggi, 2), unitPrice: 1, subtotal: 2 }], cash(28), { total: 2, totalPaise: 200, subtotalPaise: 200, status: "x", saleNumber: "S-999999", shopId: "650000000000000000000009" }));
    assert.deepEqual([res.status, res.body.transaction.total, res.body.transaction.saleNumber], [201, 28, "S-000001"]);
    const cheap = await checkout(a, order([line(maggi, 2)], cash(2)));
    assert.equal(cheap.body.code, "PAYMENT_MISMATCH");
    const stale = await checkout(a, order([line(maggi, 1, { expectedUnitPrice: 1 })], cash(1)));
    assert.equal(stale.body.code, "PRICE_CHANGED");
  });

  test("insufficient stock blocks the whole sale and names every short product", async () => {
    const res = await checkout(a, order([line(maggi, 11), line(sugar, 5.001)], cash(1)));
    assert.deepEqual([res.status, res.body.code], [409, "INSUFFICIENT_STOCK"]);
    assert.deepEqual(
      res.body.items.map((i) => [i.name, i.requested, i.available, i.unitLabel]).sort(),
      [["Maggi", 11, 10, "packet"], ["Sugar", 5.001, 5, "kg"]]
    );
    // One short line also stops the lines that had enough.
    assert.equal((await checkout(a, order([line(maggi, 1), line(sugar, 6)], cash(290)))).body.code, "INSUFFICIENT_STOCK");
    assert.deepEqual(await written(), untouched);
  });

  test("two lines of one product are counted together", async () => {
    const over = await checkout(a, order([line(maggi, 6), line(maggi, 5)], cash(154)));
    assert.deepEqual([over.body.code, over.body.items[0].requested], ["INSUFFICIENT_STOCK", 11]);
    const exact = await checkout(a, order([line(maggi, 6), line(maggi, 4)], cash(140)));
    assert.equal(exact.status, 201);
    assert.equal(await stockOf(maggi), 0);
    assert.equal(await StockMovement.countDocuments({ type: "sale" }), 1);
    assert.equal((await checkout(a, order([line(maggi)], cash(14)))).body.code, "INSUFFICIENT_STOCK");
  });

  test("invalid quantities and units are refused", async () => {
    for (const bad of [line(maggi, 0), line(maggi, -1), line(maggi, 1.5), line(maggi, 1, { unit: "kg" }), line(sugar, 0.0001), line(maggi, "2")]) {
      assert.equal((await checkout(a, order([bad], cash(14)))).status, 400, JSON.stringify(bad));
    }
    assert.deepEqual(await written(), untouched);
  });

  test("a failure on the second deduction rolls back the first", async (t) => {
    const original = Product.findOneAndUpdate.bind(Product);
    let calls = 0;
    t.mock.method(Product, "findOneAndUpdate", (...args) => {
      if (++calls === 2) throw new Error("forced failure on the second product");
      return original(...args);
    });
    t.mock.method(console, "error", () => {});
    const res = await checkout(a, order([line(maggi, 3), line(sugar, 1)], cash(88)));
    assert.equal(res.status, 500);
    assert.equal(calls, 2, "the first deduction had been made inside the transaction");
    assert.deepEqual(await written(), untouched);
  });

  test("a failure while writing the movements or the sale rolls back everything; a retry then works", async (t) => {
    t.mock.method(console, "error", () => {});
    const body = order([line(maggi, 2)], cash(28));
    for (const [model, method] of [[StockMovement, "insertMany"], [Transaction, "create"]]) {
      const mock = t.mock.method(model, method, async () => {
        throw new Error(`forced ${method} failure`);
      });
      assert.equal((await checkout(a, body)).status, 500, method);
      mock.mock.restore();
      assert.deepEqual(await written(), untouched, method);
    }
    const retried = await checkout(a, body);
    assert.deepEqual([retried.status, retried.body.transaction.saleNumber], [201, "S-000001"]);
  });

  test("a retried checkout returns the same sale and deducts once, even after stock ran out", async () => {
    const body = order([line(maggi, 10)], cash(140));
    const first = await checkout(a, body);
    const again = await checkout(a, body);
    assert.deepEqual([first.status, again.status, again.body.repeated], [201, 200, true]);
    assert.equal(again.body.transaction._id, first.body.transaction._id);
    assert.deepEqual(await written(), { sales: 1, saleMovements: 1, counter: 1, stock: [0, 5] });
  });

  test("the same key with a different discount or payment is refused", async () => {
    const body = order([line(maggi, 2)], cash(28));
    await checkout(a, body);
    for (const change of [
      { payments: [{ method: "card", amount: 28 }] },
      { payments: [{ method: "cash", amount: 28, reference: "other" }] },
      { discount: { type: "amount", value: 1 }, payments: cash(27) }
    ]) {
      const res = await checkout(a, { ...body, ...change });
      assert.deepEqual([res.status, res.body.code], [409, "IDEMPOTENCY_KEY_REUSED"], JSON.stringify(change));
      assert.equal(res.body.transaction.saleNumber, "S-000001");
    }
    assert.equal(await stockOf(maggi), 8);
  });

  test("simultaneous submissions of one checkout make one sale", async () => {
    const body = order([line(maggi, 2), line(sugar, 1)], cash(74));
    const results = await Promise.all(Array.from({ length: 8 }, () => checkout(a, body)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 200, 200, 201]);
    assert.equal(new Set(results.map((r) => r.body.transaction._id)).size, 1);
    assert.deepEqual(await written(), { sales: 1, saleMovements: 2, counter: 1, stock: [8, 4] });
  });

  test("competing checkouts can never oversell", async () => {
    const results = await Promise.all(Array.from({ length: 16 }, () => checkout(a, order([line(maggi, 1)], cash(14)))));
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 201).length, 10, JSON.stringify(results.map((r) => r.body.code ?? r.status)));
    assert.equal(results.filter((r) => r.body.code === "INSUFFICIENT_STOCK").length, 6);
    assert.deepEqual(await written(), { sales: 10, saleMovements: 10, counter: 10, stock: [0, 5] });
    const numbers = results.filter((r) => r.status === 201).map((r) => r.body.transaction.saleNumber);
    assert.equal(new Set(numbers).size, 10);
    const seqs = (await StockMovement.find({ type: "sale" }).sort({ seq: 1 }).lean()).map((m) => m.afterMilli);
    assert.equal(new Set(seqs).size, 10, "every deduction started from a different stock level");
  });

  test("stock adjustments running beside checkouts are not lost", async () => {
    const adjust = (n) => a.post("/api/inventory/adjustments", { productId: maggi.id, type: "stock_in", quantity: 1, requestId: `adjust-${n}-request`, reason: "" });
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => checkout(a, order([line(maggi, 1)], cash(14)))),
      ...Array.from({ length: 5 }, (_, n) => adjust(n))
    ]);
    assert.deepEqual(results.map((r) => r.status), Array(10).fill(201), JSON.stringify(results.map((r) => r.body.error)));
    assert.equal(await stockOf(maggi), 10);
    const history = (await a.get(`/api/inventory/history?productId=${maggi.id}&limit=50`)).body.movements;
    assert.equal(history.length, 11);
    assert.equal(history.reduce((sum, m) => sum + m.change, 0), 10);
  });

  test("one shop cannot sell, read or number another shop's sales", async () => {
    const mine = (await checkout(a, order([line(maggi)], cash(14)))).body.transaction;
    const stolen = await checkout(b, order([line(maggi)], cash(14)));
    assert.deepEqual([stolen.status, stolen.body.code], [400, "INVALID_ITEMS"]);
    assert.equal(await stockOf(maggi), 9);
    assert.equal((await b.get(`/api/transactions/${mine._id}`)).status, 404);
    const own = await a.get(`/api/transactions/${mine._id}`);
    assert.deepEqual([own.status, own.body.transaction.saleNumber], [200, "S-000001"]);
    assert.equal("idempotencyKey" in own.body.transaction, false);
    assert.equal("requestHash" in own.body.transaction, false);
    assert.equal((await client().get(`/api/transactions/${mine._id}`)).status, 401);
    assert.equal((await a.get("/api/transactions/not-an-id")).status, 404);
    const theirs = await addProduct(b, { name: "Chips" });
    assert.equal((await checkout(b, order([line(theirs)], cash(14)))).body.transaction.saleNumber, "S-000001");
  });

  test("deleted and inactive products cannot be sold, and keep their stock", async () => {
    const off = await addProduct(a, { name: "Off", status: "inactive" });
    const gone = await addProduct(a, { name: "Gone" });
    await a.del(`/api/products/${gone.id}`);
    for (const p of [off, gone]) {
      assert.equal((await checkout(a, order([line(maggi), line(p)], cash(28)))).body.code, "INVALID_ITEMS");
      assert.equal(await stockOf(p), 10);
    }
    assert.deepEqual(await written(), untouched);
  });

  test("historical sales without a shop are never read or changed", async () => {
    const old = Array.from({ length: 13 }, (_, i) => ({
      transcript: "ek chai",
      items: [{ productId: "tea", productName: "Tea", quantity: 1, unitPrice: 10, subtotal: 10, decision: "accept" }],
      total: 10,
      confirmedAt: new Date(Date.now() - i * 1000)
    }));
    await Transaction.collection.insertMany(old);
    const snapshot = async () => JSON.stringify(await Transaction.collection.find({ shopId: { $exists: false } }).sort({ _id: 1 }).toArray());
    const before = await snapshot();
    assert.equal((await checkout(a, order([line(maggi)], cash(14)))).status, 201);
    assert.equal((await a.get("/api/transactions?limit=50")).body.transactions.length, 1);
    assert.equal((await a.get(`/api/transactions/${(await Transaction.findOne({ shopId: { $exists: false } }))._id}`)).status, 404);
    assert.equal((await a.get("/api/analytics/today")).body.summary.totalSales, 14);
    assert.equal(await snapshot(), before);
  });

  test("the shop's UPI details can be saved, survive other edits and are returned", async () => {
    const shop = { name: "Asha Stores", category: "kirana" };
    assert.equal((await a.put("/api/shop/me", { ...shop, upiId: "asha@okbank", upiName: "Asha" })).body.shop.upiId, "asha@okbank");
    assert.equal((await a.put("/api/shop/me", shop)).body.shop.upiId, "asha@okbank");
    assert.equal((await a.put("/api/shop/me", { ...shop, upiId: "not a upi id" })).status, 400);
    assert.equal((await a.put("/api/shop/me", { ...shop, upiId: "" })).body.shop.upiId, "");
  });
});

// In-memory stand-ins for the Transaction and Product models, for route tests without a database.
import mongoose from "mongoose";
import { TEST_SHOP_ID } from "./testAuth.js";

const id = (n) => new mongoose.Types.ObjectId(`65000000000000000000000${n}`);

const product = (n, name, unit, sellingPricePaise, over = {}) => ({
  _id: id(n), shopId: TEST_SHOP_ID, name, unit, customUnit: "", sellingPricePaise, status: "active", isDeleted: false, stockMilli: 1_000_000_000, revision: 0, ...over
});

export const PRODUCTS = {
  parle: product(1, "Parle-G", "packet", 1000),
  tea: product(2, "Tea", "piece", 1000),
  sugar: product(3, "Sugar", "kg", 4550),
  old: product(4, "Old soap", "piece", 500, { status: "inactive" })
};

export const productId = (key) => String(PRODUCTS[key]._id);

export function saleStubs() {
  const saved = [];
  const Transaction = {
    findOne: async ({ shopId, idempotencyKey }) =>
      saved.find((s) => String(s.shopId) === String(shopId) && s.idempotencyKey === idempotencyKey) ?? null,
    create: async (input) => {
      const doc = Array.isArray(input) ? input[0] : input; // arrays are used inside a transaction
      const stored = { _id: `stub-${saved.length + 1}`, ...doc };
      saved.push(stored);
      return Array.isArray(input) ? [stored] : stored;
    }
  };
  const Product = {
    find: async ({ _id, shopId }) =>
      Object.values(PRODUCTS).filter((p) => _id.$in.includes(String(p._id)) && String(p.shopId) === String(shopId)),
    findOneAndUpdate: async ({ _id }) => ({ ...Object.values(PRODUCTS).find((p) => String(p._id) === String(_id)) })
  };
  // Stock writes are only recorded here; real behaviour is tested against MongoDB in checkout.test.js.
  let seq = 0;
  const checkout = {
    Product,
    StockMovement: { insertMany: async () => {} },
    Counter: { updateOne: async () => {}, findOneAndUpdate: async () => ({ seq: ++seq }) },
    runTransaction: (fn) => fn({})
  };
  return { saved, Transaction, Product, checkout };
}

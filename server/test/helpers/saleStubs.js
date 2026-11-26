// In-memory stand-ins for the Transaction and Product models, for route tests without a database.
import mongoose from "mongoose";
import { TEST_SHOP_ID } from "./testAuth.js";

const id = (n) => new mongoose.Types.ObjectId(`65000000000000000000000${n}`);

const product = (n, name, unit, sellingPricePaise, over = {}) => ({
  _id: id(n), shopId: TEST_SHOP_ID, name, unit, customUnit: "", sellingPricePaise, status: "active", isDeleted: false, ...over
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
    create: async (doc) => {
      const stored = { _id: `stub-${saved.length + 1}`, ...doc };
      saved.push(stored);
      return stored;
    }
  };
  const Product = {
    find: async ({ _id, shopId }) =>
      Object.values(PRODUCTS).filter((p) => _id.$in.includes(String(p._id)) && String(p.shopId) === String(shopId))
  };
  return { saved, Transaction, Product };
}

// Stands in for the real authentication middleware in tests of the transaction routes.
// The real middleware is tested in auth.test.js.
import mongoose from "mongoose";

export const TEST_SHOP_ID = new mongoose.Types.ObjectId("650000000000000000000001");

const user = { _id: new mongoose.Types.ObjectId("650000000000000000000002"), name: "Test Owner" };

export function testAuth(req, _res, next) {
  req.auth = { shopId: TEST_SHOP_ID, role: "owner", user, shop: { name: "Test Shop" } };
  next();
}

import mongoose from "mongoose";

// One running sale number per shop. Increased inside the checkout transaction, so a failed
// checkout does not use up a number.
const counterSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true, unique: true },
    seq: { type: Number, required: true, default: 0 }, // sales
    customerSeq: { type: Number },
    paymentSeq: { type: Number },
    supplierSeq: { type: Number },
    purchaseSeq: { type: Number },
    supplierPaymentSeq: { type: Number },
    expenseSeq: { type: Number }
  },
  { versionKey: false }
);

export const Counter = mongoose.model("Counter", counterSchema); // collection: counters

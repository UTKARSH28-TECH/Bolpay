import mongoose from "mongoose";

export const MOVEMENT_TYPES = ["initial", "stock_in", "stock_out", "correction", "count", "sale", "sale_reversal", "purchase", "purchase_reversal"];

// The stock history. Append-only: the API has no way to change or delete a record.
const movementSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true }, // as it was at the time
    unit: { type: String, required: true },
    unitLabel: { type: String, required: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    deltaMilli: { type: Number, required: true },
    beforeMilli: { type: Number, required: true, min: 0 },
    afterMilli: { type: Number, required: true, min: 0 },
    reason: { type: String, default: "" },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    userName: { type: String, required: true },
    requestId: { type: String, default: null }, // lets a retried request be recognised
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" }, // types "sale" and "sale_reversal"
    reversalId: { type: mongoose.Schema.Types.ObjectId }, // reversal types
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: "Purchase" }, // purchase types
    seq: { type: Number, required: true }, // product revision after this change
    createdAt: { type: Date, required: true }
  },
  { versionKey: false }
);

movementSchema.index({ shopId: 1, createdAt: -1, seq: -1 });
movementSchema.index({ shopId: 1, productId: 1, createdAt: -1, seq: -1 });
movementSchema.index({ productId: 1, seq: 1 }, { unique: true });
movementSchema.index({ shopId: 1, productId: 1, requestId: 1 });
movementSchema.index({ shopId: 1, saleId: 1 });
movementSchema.index({ shopId: 1, purchaseId: 1 });

export const StockMovement = mongoose.model("StockMovement", movementSchema);

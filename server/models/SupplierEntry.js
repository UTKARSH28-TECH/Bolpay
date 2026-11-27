import mongoose from "mongoose";

// The supplier ledger. Append-only: a mistake is answered by another entry, never by editing.
export const SUPPLIER_ENTRY_TYPES = [
  "purchase", // goods received (+ what the shop owes)
  "payment", // money paid to the supplier (-)
  "purchase_reversal", // a purchase undone (-)
  "refund_received", // money the supplier handed back when they owed the shop (+)
  "adjustment" // opening balance or correction by the owner, with a reason (+ or -)
];
export const SUPPLIER_METHODS = ["cash", "upi", "bank"];

const entrySchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true },
    seq: { type: Number, required: true }, // order within the supplier's account
    type: { type: String, enum: SUPPLIER_ENTRY_TYPES, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    effectPaise: { type: Number, required: true },
    balanceAfterPaise: { type: Number, required: true },
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: "Purchase" },
    purchaseNumber: { type: String },
    onceKey: { type: String }, // one "purchase" and one "purchase_reversal" entry per purchase
    number: { type: String }, // SP-000001 for money paid or received back
    method: { type: String, enum: SUPPLIER_METHODS },
    reference: { type: String, default: "" },
    description: { type: String, default: "" },
    recordedBy: { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String },
    requestId: { type: String }, // recognises a repeated submission
    createdAt: { type: Date, required: true }
  },
  { versionKey: false }
);

entrySchema.index({ supplierId: 1, seq: 1 }, { unique: true });
entrySchema.index({ shopId: 1, onceKey: 1 }, { unique: true, partialFilterExpression: { onceKey: { $type: "string" } } });
entrySchema.index({ shopId: 1, requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: "string" } } });

const refuse = () => {
  throw new Error("Ledger entries are append-only.");
};
for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"]) {
  entrySchema.pre(operation, { document: true, query: true }, refuse);
}
entrySchema.pre("save", function () {
  if (!this.isNew) refuse();
});

export const SupplierEntry = mongoose.model("SupplierEntry", entrySchema); // collection: supplierentries

import mongoose from "mongoose";

// The khata. Append-only: an entry is never edited or deleted; a mistake is answered by another entry.
export const ENTRY_TYPES = [
  "credit_sale", // goods given on credit (+)
  "repayment", // money received from the customer (-)
  "sale_reversal", // a credit sale undone (-)
  "balance_refund", // money handed back when the shop owed the customer (+)
  "adjustment" // opening balance or correction by the owner, with a reason (+ or -)
];

const entrySchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    seq: { type: Number, required: true }, // order within the customer's account
    type: { type: String, enum: ENTRY_TYPES, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    effectPaise: { type: Number, required: true }, // signed change of what the customer owes
    balanceAfterPaise: { type: Number, required: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },
    saleNumber: { type: String },
    reversalId: { type: mongoose.Schema.Types.ObjectId },
    number: { type: String }, // P-000001 for money received or handed back
    method: { type: String, enum: ["cash", "upi", "card"] },
    reference: { type: String, default: "" },
    description: { type: String, default: "" },
    recordedBy: { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String },
    requestId: { type: String }, // recognises a repeated submission
    createdAt: { type: Date, required: true }
  },
  { versionKey: false }
);

entrySchema.index({ customerId: 1, seq: 1 }, { unique: true });
entrySchema.index({ shopId: 1, customerId: 1, createdAt: 1 });
// One credit entry and at most one reversal adjustment per sale.
entrySchema.index({ shopId: 1, saleId: 1, type: 1 }, { unique: true, partialFilterExpression: { saleId: { $type: "objectId" } } });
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

export const LedgerEntry = mongoose.model("LedgerEntry", entrySchema); // collection: ledgerentries

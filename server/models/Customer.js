import mongoose from "mongoose";

export const CUSTOMER_STATUSES = ["active", "inactive"];

// Only what a shop needs to recognise a customer and their account. Customers are never deleted.
const customerSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    code: { type: String, required: true }, // C-0001, per shop
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String }, // absent when not given, so the unique index ignores it
    address: { type: String, default: "" },
    notes: { type: String, default: "" },
    status: { type: String, enum: CUSTOMER_STATUSES, default: "active" },
    // Sum of this customer's ledger effects: above 0 the customer owes the shop, below 0 the shop
    // owes the customer. Changed only by services/ledger.js, together with the entry that explains it.
    balancePaise: { type: Number, required: true, default: 0 },
    ledgerSeq: { type: Number, required: true, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
  },
  { timestamps: true }
);

customerSchema.index({ shopId: 1, code: 1 }, { unique: true });
customerSchema.index({ shopId: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: "string" } } });
customerSchema.index({ shopId: 1, status: 1, name: 1 });

export const Customer = mongoose.model("Customer", customerSchema);

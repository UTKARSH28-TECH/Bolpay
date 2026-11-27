import mongoose from "mongoose";

export const SUPPLIER_STATUSES = ["active", "inactive"];

// Suppliers are never deleted.
const supplierSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    code: { type: String, required: true }, // SUP-0001, per shop
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String }, // absent when not given, so the unique index ignores it
    email: { type: String, default: "" },
    address: { type: String, default: "" },
    gstin: { type: String, default: "" }, // kept for reference; BolPay calculates no tax
    notes: { type: String, default: "" },
    status: { type: String, enum: SUPPLIER_STATUSES, default: "active" },
    // Sum of this supplier's ledger effects: above 0 the shop owes the supplier, below 0 the supplier
    // owes the shop. Changed only by services/supplierLedger.js, with the entry that explains it.
    balancePaise: { type: Number, required: true, default: 0 },
    ledgerSeq: { type: Number, required: true, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
  },
  { timestamps: true }
);

supplierSchema.index({ shopId: 1, code: 1 }, { unique: true });
supplierSchema.index({ shopId: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: "string" } } });
supplierSchema.index({ shopId: 1, status: 1, name: 1 });

export const Supplier = mongoose.model("Supplier", supplierSchema);

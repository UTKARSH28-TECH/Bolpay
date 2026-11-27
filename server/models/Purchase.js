import mongoose from "mongoose";
import { SUPPLIER_METHODS } from "./SupplierEntry.js";

const itemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productName: { type: String, required: true },
    // As written on the supplier's bill.
    quantityMilli: { type: Number, required: true, min: 1 },
    unit: { type: String, required: true },
    unitLabel: { type: String, required: true },
    unitCostPaise: { type: Number, required: true, min: 0 },
    subtotalPaise: { type: Number, required: true, min: 0 },
    // What was added to stock, in the product's unit.
    stockQuantityMilli: { type: Number, required: true, min: 1 },
    stockUnitLabel: { type: String, required: true },
    stockMovementId: { type: mongoose.Schema.Types.ObjectId, ref: "StockMovement" }
  },
  { _id: false }
);

const person = { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String };

// Goods received from a supplier. Never deleted; a reversal is recorded on it.
const purchaseSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    number: { type: String, required: true }, // PUR-000001, per shop
    supplier: { supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true }, code: String, name: String, phone: String, gstin: String },
    invoiceNumber: { type: String, default: "" },
    invoiceKey: { type: String }, // lower-case invoice number, to stop one bill being entered twice
    purchaseDate: { type: String, required: true }, // YYYY-MM-DD, the shop's calendar
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discount: { type: { type: String, enum: ["amount", "percent"] }, value: Number, amountPaise: Number },
    totalPaise: { type: Number, required: true, min: 1 },
    payments: [{ _id: false, method: { type: String, enum: SUPPLIER_METHODS }, amountPaise: Number, reference: String }], // paid on receipt
    paidPaise: { type: Number, required: true, min: 0 },
    payablePaise: { type: Number, required: true, min: 0 }, // left on the supplier's account on receipt
    notes: { type: String, default: "" },
    status: { type: String, enum: ["received", "reversed"], required: true },
    reversal: { _id: mongoose.Schema.Types.ObjectId, requestId: String, reason: String, reversedAt: Date, reversedBy: person },
    createdBy: person,
    requestId: { type: String, required: true },
    requestHash: { type: String, required: true }
  },
  { timestamps: true }
);

purchaseSchema.index({ shopId: 1, number: 1 }, { unique: true });
purchaseSchema.index({ shopId: 1, requestId: 1 }, { unique: true });
purchaseSchema.index({ shopId: 1, "supplier.supplierId": 1, invoiceKey: 1 }, { unique: true, partialFilterExpression: { status: "received", invoiceKey: { $type: "string" } } });
purchaseSchema.index({ shopId: 1, purchaseDate: -1, createdAt: -1 });

export const Purchase = mongoose.model("Purchase", purchaseSchema);

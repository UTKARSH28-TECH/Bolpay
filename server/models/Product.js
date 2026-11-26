import mongoose from "mongoose";
import { UNITS } from "../services/units.js";

export const PRODUCT_STATUSES = ["active", "inactive"];

const productSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // sku and barcode are absent (not empty strings) when unused, so the unique indexes ignore them.
    sku: { type: String },
    barcode: { type: String },
    category: { type: String, default: "" },
    description: { type: String, default: "" },
    sellingPricePaise: { type: Number, required: true, min: 0 },
    costPricePaise: { type: Number, default: null, min: 0 }, // null = not known
    unit: { type: String, enum: Object.keys(UNITS), required: true },
    customUnit: { type: String, default: "" },
    // Thousandths of `unit`. Changed only by services/inventory.js.
    stockMilli: { type: Number, required: true, default: 0, min: 0 },
    minStockMilli: { type: Number, default: 0, min: 0 }, // 0 = no low-stock warning
    aliases: { type: [String], default: [] },
    status: { type: String, enum: PRODUCT_STATUSES, default: "active" },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // The stock movement that has changed stockMilli but is not yet in the history collection.
    pendingMovement: { type: mongoose.Schema.Types.Mixed, default: null },
    // Increases on every write; stock changes only apply to the revision they were calculated from.
    revision: { type: Number, default: 0 }
  },
  { timestamps: true }
);

productSchema.index({ shopId: 1, isDeleted: 1, name: 1 });
// Unique per shop among products that are not deleted. Deleting a product frees its codes.
const uniqueWhenPresent = (field) => [
  { shopId: 1, [field]: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false, [field]: { $type: "string" } } }
];
productSchema.index(...uniqueWhenPresent("sku"));
productSchema.index(...uniqueWhenPresent("barcode"));

export const Product = mongoose.model("Product", productSchema);

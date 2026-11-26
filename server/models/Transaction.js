import mongoose from "mongoose";

// Only items the user has confirmed (decision "accept" or "confirmed") are ever stored.
// Sales saved before Phase 4 have no unit and no *Milli / *Paise fields; they stay valid as they are.
const itemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0.001 }, // in `unit`
    unitPrice: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },

    unit: { type: String },
    unitLabel: { type: String },
    quantityMilli: { type: Number, min: 1 }, // exact quantity, thousandths of `unit`
    unitPricePaise: { type: Number, min: 0 },
    subtotalPaise: { type: Number, min: 0 },

    // How the NLP layer matched this item (null when the user picked the product manually).
    matchedAlias: { type: String, default: null },
    levenshteinScore: { type: Number, default: null },
    tfidfScore: { type: Number, default: null },
    combinedScore: { type: Number, default: null },

    decision: { type: String, enum: ["accept", "confirmed"], required: true }
  },
  { _id: false }
);

const transactionSchema = new mongoose.Schema(
  {
    // Owning shop. Not `required`, so records saved before accounts existed stay valid;
    // every write from the API goes through scopeToShop(), which always sets it.
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop" },
    transcript: { type: String, default: "", trim: true }, // empty for a bill built by hand
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    total: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, min: 0 },
    confirmedAt: { type: Date, required: true },
    // Duplicate protection: one sale per key per shop. Absent on older sales.
    idempotencyKey: { type: String },
    requestHash: { type: String },
    schemaVersion: { type: Number }
  },
  { timestamps: true } // createdAt, updatedAt
);

transactionSchema.index({ shopId: 1, confirmedAt: -1 });
transactionSchema.index({ shopId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

export const Transaction = mongoose.model("Transaction", transactionSchema); // collection: transactions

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
    stockMovementId: { type: mongoose.Schema.Types.ObjectId, ref: "StockMovement" },
    costPaise: { type: Number, min: 0 }, // what the line cost the shop, when known; owner reports only

    // How the NLP layer matched this item (null when the user picked the product manually).
    matchedAlias: { type: String, default: null },
    levenshteinScore: { type: Number, default: null },
    tfidfScore: { type: Number, default: null },
    combinedScore: { type: Number, default: null },

    decision: { type: String, enum: ["accept", "confirmed"], required: true }
  },
  { _id: false }
);

// What the shopkeeper says was received. Nothing is verified with a bank or gateway.
export const MONEY_METHODS = ["cash", "upi", "card"];
export const PAYMENT_METHODS = [...MONEY_METHODS, "credit"];
export const SALE_STATUSES = ["completed", "reversed"];

const paymentSchema = new mongoose.Schema(
  {
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    reference: { type: String, default: "" },
    status: { type: String, enum: ["recorded", "marked_received", "on_credit"], required: true }
  },
  { _id: false }
);

// The original sale stays as it was; these record what happened to it afterwards.
const person = { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String };
const reversalSchema = new mongoose.Schema({ requestId: String, reason: String, reversedAt: Date, reversedBy: person });
// Money the shopkeeper says was handed back. Never verified with a bank.
const refundSchema = new mongoose.Schema({
  requestId: String,
  method: { type: String, enum: MONEY_METHODS },
  amountPaise: { type: Number, min: 1 },
  reference: { type: String, default: "" },
  recordedAt: Date,
  recordedBy: person
});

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
    schemaVersion: { type: Number },

    // Added by checkout (schemaVersion 3). Earlier sales do not have them.
    status: { type: String, enum: SALE_STATUSES },
    saleNumber: { type: String },
    subtotalPaise: { type: Number, min: 0 }, // before the discount; total / totalPaise is what was payable
    discount: { type: { type: String, enum: ["amount", "percent"] }, value: Number, amountPaise: Number },
    payments: { type: [paymentSchema], default: undefined },
    shop: { name: String, phone: String, address: { line1: String, line2: String, city: String, state: String, pincode: String } }, // as it was
    soldBy: { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String },

    // Who bought, when the sale is linked to a customer (as they were then).
    customer: { customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" }, code: String, name: String, phone: String },
    creditPaise: { type: Number, min: 0 }, // the part put on the customer's khata

    reversal: { type: reversalSchema, default: undefined },
    refunds: { type: [refundSchema], default: undefined },
    refundedPaise: { type: Number, min: 0 }
  },
  { timestamps: true } // createdAt, updatedAt
);

transactionSchema.index({ shopId: 1, confirmedAt: -1 });
transactionSchema.index({ shopId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });

transactionSchema.index({ shopId: 1, saleNumber: 1 }, { unique: true, partialFilterExpression: { saleNumber: { $type: "string" } } });

transactionSchema.index({ shopId: 1, "customer.customerId": 1, confirmedAt: -1 });

export const Transaction = mongoose.model("Transaction", transactionSchema); // collection: transactions

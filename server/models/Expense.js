import mongoose from "mongoose";

export const EXPENSE_CATEGORIES = ["rent", "electricity", "salaries", "transport", "packaging", "maintenance", "phone_internet", "fees", "supplies", "other"];
export const EXPENSE_METHODS = ["cash", "upi", "card", "bank"];

const person = { userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, name: String };
const values = {
  category: { type: String, enum: EXPENSE_CATEGORIES },
  amountPaise: { type: Number, min: 1 },
  date: String, // YYYY-MM-DD, the shop's calendar
  description: String,
  method: { type: String, enum: EXPENSE_METHODS },
  supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
  vendorName: String,
  notes: String
};

// Money the shop spends on running itself (not stock: that is a purchase). Never deleted: an expense
// entered by mistake is cancelled, and every change keeps what it replaced.
const expenseSchema = new mongoose.Schema(
  {
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", required: true },
    number: { type: String, required: true }, // EXP-000001
    ...values,
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    cancellation: { reason: String, at: Date, by: person },
    history: { type: [{ _id: false, replacedAt: Date, replacedBy: person, previous: values }], default: undefined },
    revision: { type: Number, default: 0 },
    createdBy: person,
    requestId: { type: String, required: true },
    requestHash: { type: String, required: true }
  },
  { timestamps: true }
);

expenseSchema.index({ shopId: 1, number: 1 }, { unique: true });
expenseSchema.index({ shopId: 1, requestId: 1 }, { unique: true });
expenseSchema.index({ shopId: 1, date: -1, createdAt: -1 });

export const Expense = mongoose.model("Expense", expenseSchema);

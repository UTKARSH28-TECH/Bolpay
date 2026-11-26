import mongoose from "mongoose";

export const ROLES = ["owner", "staff"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    // The shop this user works in. Null until onboarding is finished.
    shopId: { type: mongoose.Schema.Types.ObjectId, ref: "Shop", default: null },
    role: { type: String, enum: ROLES, default: "owner", required: true },
    status: { type: String, enum: ["active", "disabled"], default: "active", required: true }
  },
  { timestamps: true }
);

export const User = mongoose.model("User", userSchema);

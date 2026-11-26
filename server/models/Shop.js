import mongoose from "mongoose";

export const SHOP_CATEGORIES = ["kirana", "snacks_tea", "bakery", "pharmacy", "stationery", "electronics", "clothing", "other"];
export const LANGUAGES = ["en", "hi"];

const shopSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    category: { type: String, enum: SHOP_CATEGORIES, required: true },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    address: {
      line1: { type: String, default: "" },
      line2: { type: String, default: "" },
      city: { type: String, default: "" },
      state: { type: String, default: "" },
      pincode: { type: String, default: "" }
    },
    // Where customers pay by UPI. Used only to draw the payment QR code.
    upiId: { type: String, default: "" },
    upiName: { type: String, default: "" },
    currency: { type: String, enum: ["INR"], default: "INR" },
    timezone: { type: String, default: "Asia/Kolkata" },
    // Business preference: default language for voice input and (later) the interface.
    language: { type: String, enum: LANGUAGES, default: "en" }
  },
  { timestamps: true }
);

export const Shop = mongoose.model("Shop", shopSchema);

// Shop details shared by onboarding and Settings. The server validates the same rules again.
import type { ShopDetails } from "../../api/account.ts";

export const CATEGORIES = [
  { value: "kirana", label: "Kirana / general store" },
  { value: "snacks_tea", label: "Tea and snacks" },
  { value: "bakery", label: "Bakery and sweets" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "stationery", label: "Stationery" },
  { value: "electronics", label: "Electronics" },
  { value: "clothing", label: "Clothing" },
  { value: "other", label: "Other" }
];

export const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" }
];

export const categoryLabel = (value: string) => CATEGORIES.find((c) => c.value === value)?.label ?? value;

export const emptyShop = (): ShopDetails => ({
  name: "",
  category: "",
  phone: "",
  email: "",
  address: { line1: "", line2: "", city: "", state: "", pincode: "" },
  language: "en",
  currency: "INR",
  timezone: "Asia/Kolkata"
});

export type ShopSection = "basics" | "contact" | "address" | "payments";
export type Errors = Record<string, string>;

export const SECTION_FIELDS: Record<ShopSection, string[]> = {
  basics: ["name", "category", "language", "currency", "timezone"],
  contact: ["phone", "email"],
  address: ["line1", "line2", "city", "state", "pincode"],
  payments: ["upiId", "upiName"]
};

export function shopErrors(shop: ShopDetails, sections: ShopSection[] = ["basics", "contact", "address", "payments"]): Errors {
  const all: Errors = {};
  const name = shop.name.trim();
  if (name.length < 2 || name.length > 80) all.name = "Enter the shop name (2 to 80 characters).";
  if (!shop.category) all.category = "Choose a shop category.";
  const phone = shop.phone.replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{8,15}$/.test(phone)) all.phone = "Enter a phone number with 8 to 15 digits.";
  if (shop.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shop.email.trim())) all.email = "Enter a valid email address.";
  if (shop.address.pincode.trim() && !/^[1-9]\d{5}$/.test(shop.address.pincode.trim())) all.pincode = "A PIN code has 6 digits.";
  if (shop.upiId?.trim() && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,34}$/.test(shop.upiId.trim())) all.upiId = "A UPI ID looks like name@bank.";
  const wanted = sections.flatMap((s) => SECTION_FIELDS[s]);
  return Object.fromEntries(Object.entries(all).filter(([key]) => wanted.includes(key)));
}

// Shop profile. Returns only the listed fields, so ownerId and other fields cannot be set by a request.
import { LANGUAGES, SHOP_CATEGORIES } from "../models/Shop.js";
import { assertValidTimeZone, DEFAULT_TIME_ZONE } from "../services/businessDay.js";
import { isEmail } from "./validateAccount.js";

export function validateShop(body) {
  const errors = {};
  const source = body && typeof body === "object" ? body : {};
  const address = source.address && typeof source.address === "object" ? source.address : {};

  /** Optional text: missing means empty; any other non-string, or text that is too long, is an error. */
  const optional = (raw, key, max) => {
    if (raw === undefined || raw === null) return "";
    if (typeof raw !== "string" || raw.trim().length > max) {
      errors[key] = `Use up to ${max} characters.`;
      return "";
    }
    return raw.trim();
  };

  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (name.length < 2 || name.length > 80) errors.name = "Enter the shop name (2 to 80 characters).";
  if (!SHOP_CATEGORIES.includes(source.category)) errors.category = "Choose a shop category.";

  const phone = optional(source.phone, "phone", 20).replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{8,15}$/.test(phone)) errors.phone = "Enter a phone number with 8 to 15 digits.";

  const email = optional(source.email, "email", 254).toLowerCase();
  if (email && !isEmail(email)) errors.email = "Enter a valid email address.";

  const pincode = optional(address.pincode, "pincode", 10);
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) errors.pincode = "A PIN code has 6 digits.";

  const language = source.language ?? "en";
  if (!LANGUAGES.includes(language)) errors.language = "Choose English or Hindi.";

  const currency = source.currency ?? "INR";
  if (currency !== "INR") errors.currency = "Only INR is supported.";

  const timezone = source.timezone ?? DEFAULT_TIME_ZONE;
  try {
    if (typeof timezone !== "string") throw new Error("type");
    assertValidTimeZone(timezone);
  } catch {
    errors.timezone = "Unknown time zone.";
  }

  // Left unchanged when not sent, so an older screen cannot erase them.
  const upi = {};
  if (source.upiId !== undefined) {
    upi.upiId = optional(source.upiId, "upiId", 100);
    if (upi.upiId && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,34}$/.test(upi.upiId)) errors.upiId = "A UPI ID looks like name@bank.";
  }
  if (source.upiName !== undefined) upi.upiName = optional(source.upiName, "upiName", 50);

  const value = {
    ...upi,
    name,
    category: source.category,
    phone,
    email,
    address: {
      line1: optional(address.line1, "line1", 120),
      line2: optional(address.line2, "line2", 120),
      city: optional(address.city, "city", 60),
      state: optional(address.state, "state", 60),
      pincode
    },
    language,
    currency,
    timezone
  };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

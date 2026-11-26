// Units and exact quantities.
// Quantities are stored as whole thousandths of the product's unit (1.25 kg -> 1250), so stock
// arithmetic never uses floating point. Money is stored as whole paise for the same reason.

export const UNITS = {
  piece: { label: "piece", decimals: 0 },
  packet: { label: "packet", decimals: 0 },
  bottle: { label: "bottle", decimals: 0 },
  box: { label: "box", decimals: 0 },
  dozen: { label: "dozen", decimals: 0 },
  kg: { label: "kg", decimals: 3 },
  g: { label: "g", decimals: 0 },
  l: { label: "L", decimals: 3 },
  ml: { label: "ml", decimals: 0 },
  other: { label: "unit", decimals: 3 } // the shop supplies its own label
};

export const MAX_QUANTITY = 1_000_000;
export const MAX_PRICE = 10_000_000;

/** Thousandths for a quantity valid in `unit`, or null. Signs are decided by the caller. */
export function toMilli(value, unit) {
  const rule = UNITS[unit];
  if (!rule || typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > MAX_QUANTITY) return null;
  const scaled = value * 10 ** rule.decimals;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return null; // too many decimal places
  return Math.round(scaled) * 10 ** (3 - rule.decimals);
}

export const fromMilli = (milli) => milli / 1000;

/** Whole paise for a rupee amount with at most two decimals, or null. */
export function toPaise(rupees) {
  if (typeof rupees !== "number" || !Number.isFinite(rupees) || rupees < 0 || rupees > MAX_PRICE) return null;
  const paise = rupees * 100;
  if (Math.abs(paise - Math.round(paise)) > 1e-6) return null;
  return Math.round(paise);
}

export const fromPaise = (paise) => paise / 100;

export const unitLabel = (unit, customUnit) => (unit === "other" && customUnit ? customUnit : UNITS[unit]?.label ?? unit);

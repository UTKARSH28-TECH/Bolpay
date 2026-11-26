// Unit rules on screen. The server applies the same table again (server/services/units.js).

const WHOLE_ONLY = new Set(["piece", "packet", "bottle", "box", "dozen", "g", "ml"]);
/** A bare number is ambiguous for these ("2 cheeni": 2 what?). */
const NEEDS_SPOKEN_UNIT = new Set(["kg", "g", "l", "ml"]);
const MAX_QUANTITY = 1_000_000;

const CONVERSIONS: Record<string, [number, number]> = {
  "g>kg": [1, 1000],
  "kg>g": [1000, 1],
  "ml>l": [1, 1000],
  "l>ml": [1000, 1],
  "dozen>piece": [12, 1],
  "piece>dozen": [1, 12]
};

export const UNIT_NAMES: Record<string, string> = {
  piece: "piece", packet: "packet", bottle: "bottle", box: "box", dozen: "dozen", kg: "kg", g: "g", l: "L", ml: "ml"
};

/** Above zero, in range, and with no more precision than the unit allows. */
export function isValidQuantity(quantity: number, unit: string): boolean {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) return false;
  const scaled = quantity * (WHOLE_ONLY.has(unit) ? 1 : 1000);
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

export type Converted = { quantity: number } | { problem: string };

/** A spoken quantity expressed in the product's unit, or why it cannot be. */
export function toProductUnit(quantity: number, spokenUnit: string | null, product: { unit: string; unitLabel: string }): Converted {
  const label = product.unitLabel;
  if (spokenUnit === null && NEEDS_SPOKEN_UNIT.has(product.unit)) {
    return { problem: `Sold per ${label}. Enter how much.` };
  }
  let value = quantity;
  if (spokenUnit !== null && spokenUnit !== product.unit) {
    const rule = CONVERSIONS[`${spokenUnit}>${product.unit}`];
    if (!rule || !isValidQuantity(quantity, spokenUnit)) {
      return { problem: `Sold per ${label}, but you said ${UNIT_NAMES[spokenUnit] ?? spokenUnit}.` };
    }
    value = (quantity * rule[0]) / rule[1];
  }
  if (!isValidQuantity(value, product.unit)) {
    return { problem: WHOLE_ONLY.has(product.unit) ? `Sold only in whole ${label}.` : `Enter at most 3 decimals of ${label}.` };
  }
  return { quantity: Math.round(value * 1000) / 1000 };
}

export const addQuantities = (a: number, b: number) => (Math.round(a * 1000) + Math.round(b * 1000)) / 1000;

/** Line amount in paise, rounded half up, in exact integer arithmetic. */
export const linePaise = (quantity: number, unitPrice: number): number =>
  Number((BigInt(Math.round(quantity * 1000)) * BigInt(Math.round(unitPrice * 100)) + 500n) / 1000n);

// What the purchase screen shows while typing. The server calculates everything again.
import { SUPPLIER_METHODS, type PurchaseInput, type SupplierMethod } from "../api/purchasing.ts";
import { textPaise } from "../checkout/checkout.ts";
import { isValidQuantity, linePaise } from "../voice/units.ts";

export interface DraftLine {
  productId: string;
  name: string;
  /** The unit the product is stocked in. */
  stockUnit: string;
  stockUnitLabel: string;
  quantity: string;
  unit: string;
  cost: string;
}

const FAMILIES = [
  ["kg", "g"],
  ["l", "ml"],
  ["piece", "dozen"]
];
/** Units a purchase of a product stocked in `unit` may be written in. */
export const purchaseUnits = (unit: string) => {
  const family = FAMILIES.find((f) => f.includes(unit));
  return family ? [unit, ...family.filter((u) => u !== unit)] : [unit];
};

export function purchaseView(
  lines: DraftLine[],
  discountType: "none" | "amount" | "percent",
  discountValue: string,
  paid: Record<SupplierMethod, string>
) {
  const rows = lines.map((line) => {
    const quantity = Number(line.quantity.trim() || NaN);
    const costPaise = line.cost.trim() === "" ? null : textPaise(line.cost);
    const problem = !isValidQuantity(quantity, line.unit) ? "Enter the quantity." : costPaise === null ? "Enter the price paid for one unit." : "";
    return { line, quantity, costPaise, problem, totalPaise: problem ? 0 : linePaise(quantity, costPaise! / 100) };
  });
  const subtotalPaise = rows.reduce((sum, r) => sum + r.totalPaise, 0);

  let discountPaise = 0;
  let discountProblem = "";
  let discount: PurchaseInput["discount"];
  if (discountType !== "none") {
    const hundredths = textPaise(discountValue);
    if (hundredths === null) discountProblem = "Enter a number with at most 2 decimals.";
    else if (hundredths > 0) {
      const off = discountType === "amount" ? hundredths : Number((BigInt(subtotalPaise) * BigInt(hundredths) + 5000n) / 10000n);
      if (off >= subtotalPaise || (discountType === "percent" && hundredths >= 10000)) discountProblem = "The discount must be less than the purchase amount.";
      else {
        discountPaise = off;
        discount = { type: discountType, value: hundredths / 100 };
      }
    }
  }
  const totalPaise = subtotalPaise - discountPaise;

  const amounts = SUPPLIER_METHODS.map((method) => [method, textPaise(paid[method])] as const);
  const paidPaise = amounts.reduce((sum, [, p]) => sum + (p ?? 0), 0);
  const paymentProblem = amounts.some(([, p]) => p === null)
    ? "Enter amounts with at most 2 decimals."
    : paidPaise > totalPaise
      ? "Payments are more than the purchase total."
      : "";
  const payments = amounts.flatMap(([method, p]) => (p ? [{ method, amount: p / 100 }] : []));

  const problem =
    lines.length === 0 ? "Add the products you received." : rows.some((r) => r.problem) ? "Complete every product line." : totalPaise <= 0 ? "The total cannot be zero." : discountProblem || paymentProblem;

  return { rows, subtotalPaise, discountPaise, discount, discountProblem, totalPaise, paidPaise, payablePaise: Math.max(0, totalPaise - paidPaise), payments, paymentProblem, problem };
}

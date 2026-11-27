// Wording for balances and ledger entries, used wherever a khata is shown.
import { formatINR } from "../../analytics/helpers.js";
import type { Entry } from "../../api/customers.ts";
import { cn } from "../../lib/cn.ts";

export const balanceText = (balance: number) => (balance > 0 ? `Owes ${formatINR(balance)}` : balance < 0 ? `Advance ${formatINR(-balance)}` : "Nothing due");

export function BalanceText({ balance, className }: { balance: number; className?: string }) {
  return <span className={cn("font-extrabold tabular-nums", balance > 0 ? "text-danger" : balance < 0 ? "text-success" : "text-muted", className)}>{balanceText(balance)}</span>;
}

export const ENTRY_LABELS: Record<Entry["type"], string> = {
  credit_sale: "Credit sale",
  repayment: "Payment received",
  sale_reversal: "Sale reversed",
  balance_refund: "Money returned",
  adjustment: "Balance correction"
};

/** "+₹500" adds to what the customer owes, "−₹200" takes away. */
export const effectText = (effect: number) => `${effect > 0 ? "+" : "−"}${formatINR(Math.abs(effect))}`;

/** A balance inside a statement column: the sign is spelt out. */
export const runningText = (balance: number) => (balance < 0 ? `${formatINR(-balance)} advance` : formatINR(balance));

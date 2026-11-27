// Wording and the owner-only gate used by supplier and purchase pages.
import { Lock, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { formatINR } from "../../analytics/helpers.js";
import type { SupplierEntry } from "../../api/purchasing.ts";
import { Badge } from "../../components/ui/Badge.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { cn } from "../../lib/cn.ts";
import { useAccount } from "../auth/AuthProvider.tsx";

export const payableText = (balance: number) => (balance > 0 ? `To pay ${formatINR(balance)}` : balance < 0 ? `Supplier owes ${formatINR(-balance)}` : "Nothing due");

export function PayableText({ balance, className }: { balance: number; className?: string }) {
  return <span className={cn("font-extrabold tabular-nums", balance > 0 ? "text-danger" : balance < 0 ? "text-success" : "text-muted", className)}>{payableText(balance)}</span>;
}

export const SUPPLIER_ENTRY_LABELS: Record<SupplierEntry["type"], string> = {
  purchase: "Purchase",
  payment: "Paid to supplier",
  purchase_reversal: "Purchase reversed",
  refund_received: "Received back",
  adjustment: "Balance correction"
};

export function PurchaseStatus({ status }: { status: "received" | "reversed" }) {
  return status === "reversed" ? (
    <Badge tone="danger" icon={<RotateCcw className="size-3" aria-hidden />}>
      Reversed
    </Badge>
  ) : (
    <Badge tone="success">Received</Badge>
  );
}

/** Purchase prices are cost information. The server refuses staff as well. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { user } = useAccount();
  return user.role === "owner" ? (
    <>{children}</>
  ) : (
    <EmptyState icon={<Lock className="size-5" aria-hidden />} title="For the shop owner" description="Suppliers and purchases show what the shop pays, so only the owner can open them." />
  );
}

/** "26 Nov 2026" from a "YYYY-MM-DD" calendar date. */
export const shortDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

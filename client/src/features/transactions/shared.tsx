// How a sale's status and payments are labelled, wherever it is shown.
import { RotateCcw } from "lucide-react";
import { METHOD_NAMES, type Method } from "../../checkout/checkout.ts";
import { Badge } from "../../components/ui/Badge.tsx";

export function StatusBadge({ status, beforeCheckout }: { status?: string; beforeCheckout?: boolean }) {
  if (status === "reversed") {
    return (
      <Badge tone="danger" icon={<RotateCcw className="size-3" aria-hidden />}>
        Reversed
      </Badge>
    );
  }
  return beforeCheckout || !status ? <Badge>Older record</Badge> : <Badge tone="success">Completed</Badge>;
}

export function paymentLabel(payments: Array<{ method: Method }>) {
  if (payments.length === 0) return "Payment not recorded";
  const names = payments.map((p) => METHOD_NAMES[p.method]);
  return names.length > 1 ? `Split: ${names.join(" + ")}` : names[0];
}

export const dateTime = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-IN", { timeZone, dateStyle: "medium", timeStyle: "short" });

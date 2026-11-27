// Purchases as rows linking to their details.
import { Link } from "react-router";
import { formatINR } from "../../analytics/helpers.js";
import type { PurchaseRow } from "../../api/purchasing.ts";
import { PurchaseStatus, shortDate } from "./shared.tsx";

export function PurchaseList({ purchases }: { purchases: PurchaseRow[] }) {
  return (
    <ul aria-label="Purchases" className="divide-y divide-line">
      {purchases.map((p) => (
        <li key={p.id}>
          <Link to={`/purchases/${p.id}`} aria-label={`${p.number}, ${formatINR(p.total)}`} className="flex items-start justify-between gap-3 rounded-lg px-1 py-3 hover:bg-canvas">
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold">{p.number}</span>
                <PurchaseStatus status={p.status} />
              </span>
              <span className="block truncate text-sm text-muted">{p.supplierName}</span>
              <span className="block text-xs text-faint">
                {shortDate(p.purchaseDate)}
                {p.invoiceNumber ? ` · Invoice ${p.invoiceNumber}` : ""} · {p.itemCount} {p.itemCount === 1 ? "line" : "lines"}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className={p.status === "reversed" ? "block font-extrabold text-faint line-through" : "block font-extrabold"}>{formatINR(p.total)}</span>
              {p.payable > 0 && <span className="block text-xs text-muted">{formatINR(p.payable)} not paid then</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

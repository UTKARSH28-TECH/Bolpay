import { AlertTriangle, Check, ChevronDown, HelpCircle } from "lucide-react";
import { formatINR } from "../../analytics/helpers.js";
import { CATALOGUE } from "../../nlp/catalogue.js";
import { Badge, type BadgeTone } from "../../components/ui/Badge.tsx";
import { Button } from "../../components/ui/Button.tsx";
import { Field, Select } from "../../components/ui/Form.tsx";
import { cn } from "../../lib/cn.ts";
import { ExplainPanel } from "./ExplainPanel.tsx";
import { useSaleSession } from "./SaleSession.tsx";
import type { SaleItem } from "./types.ts";

const STATUS: Record<string, { tone: BadgeTone; label: string; icon: typeof Check; bar: string }> = {
  accept: { tone: "success", label: "accept", icon: Check, bar: "bg-success" },
  confirmed: { tone: "success", label: "confirmed", icon: Check, bar: "bg-success" },
  review: { tone: "warning", label: "review", icon: HelpCircle, bar: "bg-warning" },
  unresolved: { tone: "danger", label: "unresolved", icon: AlertTriangle, bar: "bg-danger" }
};

export function SaleLine({ item, index }: { item: SaleItem; index: number }) {
  const { parsed, draft, saved, choose, startChanging, toggleExplain } = useSaleSession();
  const status = STATUS[item.userResolved ? "confirmed" : item.decision];
  const priced = item.userResolved || item.decision !== "unresolved";
  const changing = Boolean(draft.changing[index]);
  const explaining = Boolean(draft.explaining[index]);
  const needsProduct = !saved && !item.userResolved && (item.decision === "unresolved" || changing);

  return (
    <li className="relative py-3 pl-4">
      <span className={cn("absolute inset-y-3 left-0 w-1 rounded-full", status.bar)} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-bold">
            {item.productName ?? "Unknown product"}
            <Badge tone={status.tone} icon={<status.icon className="size-3" aria-hidden />}>
              {status.label}
            </Badge>
          </p>
          <p className="text-sm text-muted">
            Qty: {item.quantity}
            {item.unitPrice != null && ` · ${formatINR(item.unitPrice)} each`}
          </p>
          <p className="break-words text-xs text-faint">
            Heard "{item.productPhrase}" · matching score {item.combinedScore.toFixed(2)}
          </p>
        </div>
        <p className="font-extrabold tabular-nums">{priced ? formatINR(item.subtotal) : "—"}</p>
      </div>

      {!saved && !item.userResolved && item.decision === "review" && !changing && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          <p className="min-w-40 flex-1 font-semibold">
            Did you mean {item.productName} × {item.quantity}?
          </p>
          <Button size="sm" onClick={() => choose(index, item.productId!)}>
            Confirm
          </Button>
          <Button size="sm" variant="secondary" onClick={() => startChanging(index)}>
            Change
          </Button>
        </div>
      )}

      {!item.userResolved && item.decision === "unresolved" && (
        <div className="mt-2 rounded-xl bg-danger-soft p-3 text-sm text-danger">
          <p className="font-semibold">Product could not be identified.</p>
          <p>
            Best candidate: {item.bestCandidate.productName} (matching score {item.combinedScore.toFixed(2)})
          </p>
          <p className="text-xs">Best candidate, not a confirmed match. Select the correct product below.</p>
        </div>
      )}

      {needsProduct && (
        <div className="mt-2 max-w-xs">
          <Field label={`Product for "${item.productPhrase}"`} hideLabel>
            {(props) => (
              <Select {...props} defaultValue="" onChange={(e) => e.target.value && choose(index, e.target.value)}>
                <option value="">Choose product...</option>
                {CATALOGUE.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (₹{p.price})
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}

      <button
        type="button"
        onClick={() => toggleExplain(index)}
        aria-expanded={explaining}
        className="mt-2 inline-flex items-center gap-1 rounded text-xs font-bold text-brand hover:underline"
      >
        Why this match?
        <ChevronDown className={cn("size-3.5 transition-transform", explaining && "rotate-180")} aria-hidden />
      </button>
      {explaining && <ExplainPanel item={item} parsed={parsed} />}
    </li>
  );
}

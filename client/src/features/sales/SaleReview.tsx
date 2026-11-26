import { motion } from "framer-motion";
import { CheckCircle2, Plus, ShoppingCart } from "lucide-react";
import { formatINR } from "../../analytics/helpers.js";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { EmptyState, ErrorState } from "../../components/ui/States.tsx";
import { SaleLine } from "./SaleLine.tsx";
import { useSaleSession } from "./SaleSession.tsx";

/** Interpreted-sale preview. Nothing is saved until the user presses Confirm & Save Sale. */
export function SaleReview() {
  const { transcript, items, total, pending, readyToSave, saved, busy, draft, save, clear } = useSaleSession();
  const state = draft.save;

  return (
    <Card>
      <CardHeader title="Interpreted sale" description="Check every item before saving" />
      <CardBody>
        {!transcript ? (
          <EmptyState icon={<ShoppingCart className="size-5" aria-hidden />} title="No sale yet" description="Speak or type a sale to see the interpreted items." />
        ) : items.length === 0 ? (
          <EmptyState icon={<ShoppingCart className="size-5" aria-hidden />} title="No sale items found in this phrase." />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {items.map((item, i) => (
                <SaleLine key={`${draft.id}-${i}`} item={item} index={i} />
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between rounded-xl bg-nav px-4 py-3 text-nav-ink">
              <span className="text-sm font-semibold">Total{pending ? " (pending confirmation)" : ""}</span>
              <span className="text-2xl font-extrabold tabular-nums">{formatINR(total)}</span>
            </div>
          </>
        )}

        {items.length > 0 && !saved && (
          <div className="mt-3">
            <Button size="lg" className="w-full" onClick={save} disabled={!readyToSave || busy} loading={state.status === "saving"}>
              {state.status === "saving" ? "Saving..." : "Confirm & Save Sale"}
            </Button>
            {!readyToSave && <p className="mt-2 text-xs text-muted">Confirm or resolve every item above to enable saving.</p>}
            {state.status === "error" && <ErrorState message={state.error} className="mt-2" />}
          </div>
        )}

        {state.status === "saved" && (
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} role="status" className="mt-3 rounded-xl bg-success-soft p-4 text-success">
            <p className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 className="size-5" aria-hidden /> Sale saved successfully
            </p>
            <p className="mt-2 text-xs">Transaction ID</p>
            <p className="break-all font-mono text-xs">{state.transactionId}</p>
            <Button size="sm" className="mt-3" onClick={clear} icon={<Plus className="size-4" aria-hidden />}>
              New Sale
            </Button>
          </motion.div>
        )}

        <p className="mt-3 text-xs text-faint">
          {saved ? "" : "Nothing is saved until you press Confirm & Save Sale. "}Matching score is a text-similarity measure, not a probability.
        </p>
      </CardBody>
    </Card>
  );
}

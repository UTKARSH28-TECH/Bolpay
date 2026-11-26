// The editable bill. Nothing is saved until the shopkeeper presses Confirm & Save Sale.
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { ConfirmDialog } from "../../components/ui/Dialog.tsx";
import { TextInput } from "../../components/ui/Form.tsx";
import { EmptyState, ErrorState } from "../../components/ui/States.tsx";
import type { BillLine } from "../../voice/cart.ts";
import type { CatalogueProduct } from "../../voice/types.ts";
import { ExplainPanel } from "./ExplainPanel.tsx";
import { ProductPicker } from "./ProductPicker.tsx";
import { useSaleSession } from "./SaleSession.tsx";

function Line({ entry, locked }: { entry: BillLine; locked: boolean }) {
  const { dispatch } = useSaleSession();
  const [explaining, setExplaining] = useState(false);
  const { line, product, totalPaise, problem, stockWarning } = entry;
  const name = product?.name ?? "Unavailable product";
  const explain = line.explain.at(-1);

  return (
    <li aria-label={name} className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-bold">{name}</p>
          {product && (
            <p className="text-xs text-muted">
              {formatINR(product.sellingPrice)} per {product.unitLabel}
              {line.phrases.length > 0 && <> · heard "{line.phrases.join('", "')}"</>}
            </p>
          )}
        </div>
        <p className="shrink-0 font-extrabold tabular-nums">{product && !problem ? formatINR(totalPaise / 100) : "—"}</p>
      </div>

      <div className="mt-2 flex items-center gap-2">
        {product && (
          <>
            <TextInput
              aria-label={`Quantity of ${name}`}
              aria-invalid={Boolean(problem) || undefined}
              inputMode="decimal"
              value={line.quantity}
              disabled={locked}
              onChange={(e) => dispatch({ type: "quantity", productId: line.productId, quantity: e.target.value })}
              className="!w-24"
            />
            <span className="text-sm text-muted">{product.unitLabel}</span>
          </>
        )}
        <Button size="sm" variant="ghost" className="ml-auto" disabled={locked} aria-label={`Remove ${name}`} onClick={() => dispatch({ type: "remove", productId: line.productId })} icon={<Trash2 className="size-4" aria-hidden />}>
          Remove
        </Button>
      </div>

      {problem && <p className="mt-1 text-xs font-semibold text-danger">{problem}</p>}
      {stockWarning && (
        <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-warning">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          More than in stock. {stockWarning}
        </p>
      )}
      {explain && (
        <>
          <button type="button" onClick={() => setExplaining((e) => !e)} aria-expanded={explaining} className="mt-1 rounded text-xs font-bold text-brand hover:underline">
            Why this match?
          </button>
          {explaining && <ExplainPanel item={explain.item} meta={explain.meta} how={explain.how} />}
        </>
      )}
    </li>
  );
}

export function BillPanel({ products }: { products: CatalogueProduct[] }) {
  const { cart, view, dispatch, save, clear, busy } = useSaleSession();
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const state = cart.save;
  const saved = state.status === "saved";
  const locked = state.status === "saving" || saved;
  const hasContent = cart.lines.length > 0 || cart.pending.length > 0;

  return (
    <Card>
      <CardHeader
        title="Bill"
        description="Check every item before saving"
        action={
          hasContent &&
          !saved && (
            <Button size="sm" variant="ghost" disabled={locked} onClick={() => setConfirming(true)}>
              Clear bill
            </Button>
          )
        }
      />
      <CardBody>
        {view.lines.length === 0 ? (
          <EmptyState icon={<ShoppingCart className="size-5" aria-hidden />} title="No items yet" description="Speak, scan, type or search to add products." />
        ) : (
          <ul aria-label="Bill items" aria-live="polite" className="divide-y divide-line">
            {view.lines.map((entry) => (
              <Line key={`${cart.saleKey}-${entry.line.productId}`} entry={entry} locked={locked} />
            ))}
          </ul>
        )}

        {!saved &&
          (adding ? (
            <div className="mt-3">
              <ProductPicker
                products={products}
                label="Search a product to add"
                onPick={(p) => {
                  dispatch({ type: "add", productId: p.id, quantity: 1 });
                  setAdding(false);
                }}
              />
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAdding(false)}>
                Close search
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="secondary" className="mt-3" disabled={locked} onClick={() => setAdding(true)} icon={<Plus className="size-4" aria-hidden />}>
              Add item manually
            </Button>
          ))}

        {view.lines.length > 0 && (
          <div className="mt-3 flex items-baseline justify-between rounded-xl bg-nav px-4 py-3 text-nav-ink">
            <span className="text-sm font-semibold">Subtotal</span>
            <span className="text-2xl font-extrabold tabular-nums">{formatINR(saved ? state.total : view.total)}</span>
          </div>
        )}

        {view.lines.length > 0 && !saved && (
          <div className="mt-3">
            <Button size="lg" className="w-full" onClick={save} disabled={!view.canSave || busy} loading={state.status === "saving"}>
              {state.status === "saving" ? "Saving..." : "Confirm & Save Sale"}
            </Button>
            {cart.pending.length > 0 && <p className="mt-2 text-xs text-muted">Resolve or dismiss every item under review first.</p>}
            {state.status === "error" && <ErrorState message={state.error} className="mt-2" />}
            {state.status === "error" && state.code === "IDEMPOTENCY_KEY_REUSED" && (
              <Button size="sm" className="mt-2" onClick={clear}>
                Start a new bill
              </Button>
            )}
          </div>
        )}

        {state.status === "saved" && (
          <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} role="status" className="mt-3 rounded-xl bg-success-soft p-4 text-success">
            <p className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 className="size-5" aria-hidden /> {state.repeated ? "This bill had already been saved" : "Sale saved successfully"}
            </p>
            <p className="mt-2 text-xs">Transaction ID</p>
            <p className="break-all font-mono text-xs">{state.transactionId}</p>
            <Button size="sm" className="mt-3" onClick={clear} icon={<Plus className="size-4" aria-hidden />}>
              New Sale
            </Button>
          </motion.div>
        )}

        <p className="mt-3 text-xs text-faint">
          {saved ? "" : "Nothing is saved until you press Confirm & Save Sale. The server confirms prices when saving. "}Sales do not reduce stock yet.
        </p>
      </CardBody>

      <ConfirmDialog
        open={confirming}
        title="Clear this bill?"
        message="All items, including those under review, will be removed. Nothing has been saved."
        confirmLabel="Discard bill"
        cancelLabel="Keep editing"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          clear();
        }}
      />
    </Card>
  );
}

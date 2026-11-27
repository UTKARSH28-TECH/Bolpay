// One purchase: what arrived, what it cost, what was paid, and the stock records. May be reversed.
import { ArrowLeft, Printer, RotateCcw } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { ApiError } from "../api/account.ts";
import { getPurchase, reversePurchase, SUPPLIER_METHOD_NAMES, type Purchase, type PurchaseDetail } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { Dialog } from "../components/ui/Dialog.tsx";
import { Field, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { formatQuantity } from "../features/inventory/shared.tsx";
import { OwnerOnly, PayableText, PurchaseStatus, shortDate } from "../features/suppliers/shared.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";
import { newSaleKey } from "../voice/cart.ts";

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={strong ? "flex justify-between gap-3 text-base font-extrabold" : "flex justify-between gap-3"}>
    <dt>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);

function ReverseDialog({ purchase, onClose, onChanged }: { purchase: Purchase; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [requestId] = useState(newSaleKey);
  const [reason, setReason] = useState("");
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const sending = useRef(false);
  const ready = reason.trim().length >= 3 && back;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      await reversePurchase(purchase.id, { requestId, reason: reason.trim() });
      toast("success", "Purchase reversed. Stock has been taken out.");
      onChanged();
      onClose();
    } catch (err) {
      setFailure((err as ApiError).message);
      sending.current = false;
      setBusy(false);
      onChanged();
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Reverse purchase ${purchase.number}`}>
      <form noValidate onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-muted">
          All its goods are taken out of stock and {formatINR(purchase.total)} comes off the supplier's account. Payments stay on record.{" "}
          <strong className="text-ink">No refund from the supplier is assumed.</strong>
        </p>
        <Field label="Reason" hint="Required. 3 to 200 characters.">
          {(props) => <TextInput {...props} maxLength={200} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--bp-brand)]" checked={back} onChange={(e) => setBack(e.target.checked)} />
          These goods are going back to the supplier, or never arrived.
        </label>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep purchase
          </Button>
          <Button type="submit" variant="danger" disabled={!ready} loading={busy}>
            Reverse purchase
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Detail({ detail, reload }: { detail: PurchaseDetail; reload: () => void }) {
  const [reversing, setReversing] = useState(false);
  const { purchase: p, timeZone, movements } = detail;

  return (
    <>
      <PageHeader
        title={p.number}
        breadcrumbs={["Management", "Purchases", p.number]}
        description={`${shortDate(p.purchaseDate)}${p.invoiceNumber ? ` · Invoice ${p.invoiceNumber}` : ""} · recorded by ${p.createdBy}, ${dateTime(p.createdAt, timeZone)}`}
        actions={
          <>
            <ButtonLink to="/purchases" variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden />}>
              All purchases
            </ButtonLink>
            <ButtonLink to={`/purchases/${p.id}/print`} variant="secondary" icon={<Printer className="size-4" aria-hidden />}>
              Print summary
            </ButtonLink>
            {detail.reversible && (
              <Button variant="danger" onClick={() => setReversing(true)} icon={<RotateCcw className="size-4" aria-hidden />}>
                Reverse purchase
              </Button>
            )}
          </>
        }
      />
      <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <PurchaseStatus status={p.status} />
        <span className="font-semibold text-muted">Supplier</span>
        <Link to={`/suppliers/${p.supplier.id}`} className="font-bold text-brand underline">
          {p.supplier.name} ({p.supplier.code})
        </Link>
        {!detail.reversible && p.status === "received" && <span className="w-full text-muted">Cannot be reversed: {detail.reversalBlocked}</span>}
      </p>
      {p.reversal && (
        <section aria-label="Reversal" className="mb-4 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
          <p className="font-extrabold">
            Reversed on {dateTime(p.reversal.reversedAt, timeZone)} by {p.reversal.reversedBy}
          </p>
          <p>Reason: {p.reversal.reason}</p>
          <p className="mt-1">Any money already paid is still with the supplier unless you record receiving it back.</p>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Products" />
            <CardBody>
              <DataTable
                caption="Products purchased"
                rows={p.items.map((item, i) => ({ ...item, key: String(i) }))}
                rowKey={(i) => i.key}
                columns={[
                  { header: "Product", cell: (i) => <span className="font-semibold">{i.productName}</span> },
                  { header: "Quantity", cell: (i) => <span className="whitespace-nowrap">{`${formatQuantity(i.quantity)} ${i.unitLabel}`}</span> },
                  { header: "Price", align: "right", cell: (i) => formatINR(i.unitCost) },
                  { header: "Amount", align: "right", cell: (i) => formatINR(i.subtotal) }
                ]}
              />
              {p.notes && <p className="mt-3 text-sm text-muted">Notes: {p.notes}</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Stock records" description="They cannot be edited." />
            <CardBody>
              <DataTable
                caption="Stock records of this purchase"
                rows={movements}
                rowKey={(m) => m.id}
                columns={[
                  {
                    header: "Change",
                    cell: (m) => (
                      <>
                        <span className="block font-semibold">{m.productName}</span>
                        <span className="block text-xs text-faint">
                          {m.type === "purchase_reversal" ? "Taken out by reversal" : "Received"} · {dateTime(m.createdAt, timeZone)}
                        </span>
                      </>
                    )
                  },
                  { header: "Quantity", align: "right", cell: (m) => <span className="whitespace-nowrap">{`${m.change > 0 ? "+" : ""}${formatQuantity(m.change)} ${m.unitLabel}`}</span> },
                  { header: "Stock after", align: "right", cell: (m) => formatQuantity(m.after) }
                ]}
              />
            </CardBody>
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Amount" />
            <CardBody>
              <dl className="space-y-1 text-sm">
                <Line label="Subtotal" value={formatINR(p.subtotal)} />
                {p.discount && <Line label={`Discount${p.discount.type === "percent" ? ` (${p.discount.value}%)` : ""}`} value={`− ${formatINR(p.discount.amount)}`} />}
                <Line label="Total" value={formatINR(p.total)} strong />
              </dl>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Paid on receipt" description="Later payments are on the supplier's account" />
            <CardBody>
              <dl className="space-y-1 text-sm">
                {p.payments.map((x) => (
                  <div key={x.method}>
                    <Line label={SUPPLIER_METHOD_NAMES[x.method]} value={formatINR(x.amount)} />
                    {x.reference && <p className="text-xs text-faint">Ref: {x.reference}</p>}
                  </div>
                ))}
                {p.payments.length === 0 && <p className="text-muted">Nothing was paid then.</p>}
                <Line label="Left to pay then" value={formatINR(p.payable)} strong />
              </dl>
              <p className="mt-3 border-t border-line pt-2 text-sm">
                Supplier account now: <PayableText balance={detail.supplierBalance} />
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
      {reversing && <ReverseDialog purchase={p} onClose={() => setReversing(false)} onChanged={reload} />}
    </>
  );
}

function Purchase_() {
  const { purchaseId = "" } = useParams();
  const load = useCallback(() => getPurchase(purchaseId), [purchaseId]);
  const { status, data, reload } = useResource(load);
  return (
    <>
      {status === "error" && <ErrorState message="Unable to load this purchase." onRetry={reload} className="mb-4" />}
      {data ? <Detail detail={data} reload={reload} /> : status === "loading" && <SkeletonRows rows={6} label="Loading purchase..." />}
    </>
  );
}

export default function PurchaseDetailPage() {
  return (
    <OwnerOnly>
      <Purchase_ />
    </OwnerOnly>
  );
}

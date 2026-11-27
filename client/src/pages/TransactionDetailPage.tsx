// One sale: what was sold, how it was paid, what happened to stock, and what can still be done.
import { ArrowLeft, Banknote, Printer, RotateCcw } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getSale, type SaleDetail } from "../api/sales.ts";
import { METHOD_NAMES } from "../checkout/checkout.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { formatQuantity } from "../features/inventory/shared.tsx";
import { RefundDialog, ReverseDialog } from "../features/transactions/SaleActions.tsx";
import { dateTime, StatusBadge } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

const money = (paise: number) => formatINR(paise / 100);

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={strong ? "flex justify-between gap-3 text-base font-extrabold" : "flex justify-between gap-3"}>
    <dt>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);

function Detail({ detail, reload }: { detail: SaleDetail; reload: () => void }) {
  const { user } = useAccount();
  const isOwner = user.role === "owner";
  const [dialog, setDialog] = useState<"reverse" | "refund" | null>(null);
  const { transaction: sale, timeZone, movements } = detail;
  const total = sale.totalPaise ?? Math.round(sale.total * 100);
  const refunded = sale.refundedPaise ?? 0;
  const reversed = sale.status === "reversed";
  const credit = sale.creditPaise ?? 0;
  const due = reversed ? total - credit - refunded : 0; // money paid at the sale, not yet recorded as refunded

  return (
    <>
      <PageHeader
        title={sale.saleNumber ?? "Sale"}
        breadcrumbs={["Main", "Transactions", sale.saleNumber ?? "Sale"]}
        description={`${dateTime(sale.confirmedAt, timeZone)}${sale.soldBy ? ` · sold by ${sale.soldBy.name}` : ""}`}
        actions={
          <>
            <ButtonLink to="/transactions" variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden />}>
              All transactions
            </ButtonLink>
            <ButtonLink to={`/receipts/${sale._id}`} variant="secondary" icon={<Printer className="size-4" aria-hidden />}>
              Print receipt
            </ButtonLink>
            {detail.reversible && isOwner && (
              <Button variant="danger" onClick={() => setDialog("reverse")} icon={<RotateCcw className="size-4" aria-hidden />}>
                Reverse sale
              </Button>
            )}
            {due > 0 && isOwner && (
              <Button onClick={() => setDialog("refund")} icon={<Banknote className="size-4" aria-hidden />}>
                Record refund
              </Button>
            )}
          </>
        }
      />

      <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-muted">Status</span>
        <StatusBadge status={sale.status} />
        {!sale.status && <span className="text-muted">{detail.reversalBlocked}</span>}
        {sale.customer && (
          <span>
            <span className="font-semibold text-muted">Customer</span>{" "}
            <Link to={`/customers/${sale.customer.customerId}`} className="font-bold text-brand underline">
              {sale.customer.name} ({sale.customer.code})
            </Link>
          </span>
        )}
        {detail.reversible && !isOwner && <span className="text-muted">Only the owner can reverse a sale.</span>}
      </p>

      {sale.reversal && (
        <section aria-label="Reversal" className="mb-4 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
          <p className="font-extrabold">Reversed on {dateTime(sale.reversal.reversedAt, timeZone)}{sale.reversal.reversedBy ? ` by ${sale.reversal.reversedBy.name}` : ""}</p>
          <p>Reason: {sale.reversal.reason}</p>
          {credit > 0 && (
            <p className="mt-1">
              {money(credit)} of khata credit was taken off {sale.customer?.name}'s account.
            </p>
          )}
          <p className="mt-1 font-semibold">
            {due > 0 ? `${money(due)} has not been recorded as refunded.` : total === credit ? "Nothing was paid at the sale, so there is nothing to refund on it." : "The money paid is recorded as refunded."}
          </p>
        </section>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Items" />
            <CardBody>
              <DataTable
                caption="Items sold"
                rows={sale.items.map((item, i) => ({ ...item, key: String(i) }))}
                rowKey={(item) => item.key}
                columns={[
                  { header: "Product", cell: (i) => <span className="font-semibold">{i.productName}</span> },
                  { header: "Quantity", cell: (i) => <span className="whitespace-nowrap">{`${formatQuantity(i.quantity)} ${i.unitLabel ?? ""}`}</span> },
                  { header: "Price", align: "right", cell: (i) => (i.unitPrice === undefined ? "—" : formatINR(i.unitPrice)) },
                  { header: "Amount", align: "right", cell: (i) => formatINR(i.subtotal) }
                ]}
              />
            </CardBody>
          </Card>

          {movements.length > 0 && (
            <Card>
              <CardHeader title="Stock records" description="Written with this sale. They cannot be edited." />
              <CardBody>
                <DataTable
                  caption="Stock records of this sale"
                  rows={movements}
                  rowKey={(m) => m.id}
                  columns={[
                    {
                      header: "Change",
                      cell: (m) => (
                        <>
                          <span className="block font-semibold">{m.productName}</span>
                          <span className="block text-xs text-faint">
                            {m.type === "sale_reversal" ? "Returned by reversal" : "Sold"} · {dateTime(m.createdAt, timeZone)}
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
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Amount" />
            <CardBody>
              <dl className="space-y-1 text-sm">
                {sale.subtotalPaise !== undefined && <Line label="Subtotal" value={money(sale.subtotalPaise)} />}
                {sale.discount && <Line label={`Discount${sale.discount.type === "percent" ? ` (${sale.discount.value}%)` : ""}`} value={`− ${money(sale.discount.amountPaise)}`} />}
                <Line label="Final amount" value={money(total)} strong />
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Payment" description="As entered by the shop" />
            <CardBody>
              {!sale.payments?.length ? (
                <p className="text-sm text-muted">No payment was recorded for this older sale.</p>
              ) : (
                <dl className="space-y-2 text-sm">
                  {sale.payments.map((p) => (
                    <div key={p.method}>
                      <Line label={`${METHOD_NAMES[p.method]} · ${p.status === "marked_received" ? "marked received" : p.status === "on_credit" ? "on credit" : "recorded"}`} value={money(p.amountPaise)} />
                      {p.reference && <p className="text-xs text-faint">Ref: {p.reference}</p>}
                    </div>
                  ))}
                </dl>
              )}
            </CardBody>
          </Card>

          {reversed && (
            <Card>
              <CardHeader title="Refunds" description="Recorded by hand, not checked with any bank" />
              <CardBody>
                {!sale.refunds?.length ? (
                  <p className="text-sm text-muted">No refund recorded.</p>
                ) : (
                  <ul aria-label="Refunds recorded" className="space-y-2 text-sm">
                    {sale.refunds.map((r) => (
                      <li key={r._id}>
                        <p className="flex justify-between gap-3">
                          <span>{METHOD_NAMES[r.method]}</span>
                          <span className="tabular-nums">{money(r.amountPaise)}</span>
                        </p>
                        <p className="text-xs text-faint">
                          {dateTime(r.recordedAt, timeZone)}
                          {r.recordedBy ? ` · ${r.recordedBy.name}` : ""}
                          {r.reference ? ` · Ref: ${r.reference}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                <dl className="mt-3 space-y-1 border-t border-line pt-2 text-sm">
                  <Line label="Recorded as refunded" value={money(refunded)} />
                  <Line label="Not yet recorded" value={money(due)} strong />
                </dl>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {dialog === "reverse" && <ReverseDialog sale={sale} onClose={() => setDialog(null)} onChanged={reload} />}
      {dialog === "refund" && <RefundDialog sale={sale} onClose={() => setDialog(null)} onChanged={reload} />}
    </>
  );
}

export default function TransactionDetailPage() {
  const { saleId = "" } = useParams();
  const load = useCallback(() => getSale(saleId), [saleId]);
  const { status, data, reload } = useResource(load);

  return (
    <>
      {status === "error" && <ErrorState message="Unable to load this sale." onRetry={reload} className="mb-4" />}
      {data ? <Detail detail={data} reload={reload} /> : status === "loading" && <SkeletonRows rows={6} label="Loading sale..." />}
    </>
  );
}

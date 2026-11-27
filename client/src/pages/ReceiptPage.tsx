// A printable receipt of a finalized sale. It states what the shop recorded; it verifies nothing.
import { ArrowLeft, Printer } from "lucide-react";
import { useCallback } from "react";
import { useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getSale, type Sale } from "../api/sales.ts";
import { METHOD_NAMES } from "../checkout/checkout.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useResource } from "../lib/useResource.ts";

const money = (paise: number) => formatINR(paise / 100);

function Receipt({ sale, timeZone }: { sale: Sale; timeZone: string }) {
  const when = new Date(sale.confirmedAt).toLocaleString("en-IN", { timeZone, dateStyle: "medium", timeStyle: "short" });
  const address = sale.shop?.address;
  const addressLine = [address?.line1, address?.line2, address?.city, address?.state, address?.pincode].filter(Boolean).join(", ");
  const total = sale.totalPaise ?? Math.round(sale.total * 100);

  return (
    <article aria-label="Receipt" className="mx-auto w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-sm text-black shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
      {sale.status === "reversed" && sale.reversal && (
        <div role="note" className="mb-3 border-2 border-black p-2 text-center">
          <p className="text-base font-extrabold">SALE REVERSED</p>
          <p className="text-xs">{new Date(sale.reversal.reversedAt).toLocaleString("en-IN", { timeZone, dateStyle: "medium", timeStyle: "short" })}</p>
          {sale.refunds?.map((r) => (
            <p key={r._id} className="text-xs">
              Refund recorded by the shop: {money(r.amountPaise)} ({METHOD_NAMES[r.method]})
            </p>
          ))}
          {Boolean(sale.creditPaise) && <p className="text-xs">Khata credit of {money(sale.creditPaise!)} removed.</p>}
          {!sale.refunds?.length && <p className="text-xs">No refund recorded.</p>}
        </div>
      )}
      <header className="text-center">
        <h1 className="text-lg font-extrabold">{sale.shop?.name || "Sale receipt"}</h1>
        {addressLine && <p>{addressLine}</p>}
        {sale.shop?.phone && <p>Phone: {sale.shop.phone}</p>}
      </header>
      <dl className="mt-3 border-y border-dashed border-black/40 py-2">
        <div className="flex justify-between">
          <dt>Receipt no.</dt>
          <dd className="font-bold">{sale.saleNumber ?? sale._id}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Date</dt>
          <dd>{when}</dd>
        </div>
        {sale.customer && (
          <div className="flex justify-between gap-3">
            <dt>Customer</dt>
            <dd className="text-right">
              {sale.customer.name} ({sale.customer.code})
            </dd>
          </div>
        )}
        {sale.soldBy && (
          <div className="flex justify-between">
            <dt>Served by</dt>
            <dd>{sale.soldBy.name}</dd>
          </div>
        )}
      </dl>

      <table className="mt-2 w-full">
        <thead>
          <tr className="text-left text-xs">
            <th className="py-1 font-bold">Item</th>
            <th className="py-1 text-right font-bold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, i) => (
            <tr key={i} className="align-top">
              <td className="py-1 pr-2">
                <span className="block break-words font-semibold">{item.productName}</span>
                <span className="text-xs">
                  {item.quantity} {item.unitLabel ?? ""} × {formatINR(item.unitPrice)}
                </span>
              </td>
              <td className="py-1 text-right tabular-nums">{formatINR(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-2 border-t border-dashed border-black/40 pt-2">
        {sale.subtotalPaise !== undefined && (
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{money(sale.subtotalPaise)}</dd>
          </div>
        )}
        {sale.discount && (
          <div className="flex justify-between">
            <dt>Discount{sale.discount.type === "percent" ? ` (${sale.discount.value}%)` : ""}</dt>
            <dd className="tabular-nums">− {money(sale.discount.amountPaise)}</dd>
          </div>
        )}
        <div className="flex justify-between text-base font-extrabold">
          <dt>Total</dt>
          <dd className="tabular-nums">{money(total)}</dd>
        </div>
      </dl>

      {sale.payments && (
        <section aria-label="Payment" className="mt-2 border-t border-dashed border-black/40 pt-2">
          {sale.payments.map((p) => (
            <div key={p.method}>
              <p className="flex justify-between">
                <span>
                  {METHOD_NAMES[p.method]} · {p.status === "marked_received" ? "marked received by the shop" : p.status === "on_credit" ? "on credit, not yet paid at the sale" : "recorded by the shop"}
                </span>
                <span className="tabular-nums">{money(p.amountPaise)}</span>
              </p>
              {p.reference && <p className="text-xs">Ref: {p.reference}</p>}
            </div>
          ))}
        </section>
      )}

      <footer className="mt-3 border-t border-dashed border-black/40 pt-2 text-center text-xs">
        <p>Payments are as entered by the shop; BolPay has not checked them with a bank.</p>
        <p>This is not a tax invoice.</p>
        <p className="mt-1 font-bold">Thank you!</p>
      </footer>
    </article>
  );
}

export default function ReceiptPage() {
  const { saleId = "" } = useParams();
  const load = useCallback(() => getSale(saleId), [saleId]);
  const { status, data, reload } = useResource(load);

  return (
    <main className="min-h-screen p-4 print:p-0">
      <div className="mx-auto mb-3 flex max-w-sm flex-wrap justify-between gap-2 print:hidden">
        <ButtonLink to="/pos" variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
          Back to billing
        </ButtonLink>
        <ButtonLink to={`/transactions/${saleId}`} variant="ghost">
          Sale details
        </ButtonLink>
        <Button onClick={() => window.print()} disabled={!data} icon={<Printer className="size-4" aria-hidden />}>
          Print
        </Button>
      </div>
      {status === "error" && <ErrorState message="Unable to load this receipt." onRetry={reload} className="mx-auto max-w-sm" />}
      {data ? <Receipt sale={data.transaction} timeZone={data.timeZone} /> : status === "loading" && <SkeletonRows rows={5} label="Loading receipt..." />}
    </main>
  );
}

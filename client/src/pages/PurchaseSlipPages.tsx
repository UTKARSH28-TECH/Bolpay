// Printable pages: a purchase summary, and a confirmation of money paid to a supplier.
import { ArrowLeft, Printer } from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getPurchase, getSupplierEntry, SUPPLIER_METHOD_NAMES } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { formatQuantity } from "../features/inventory/shared.tsx";
import { OwnerOnly, payableText, shortDate, SUPPLIER_ENTRY_LABELS } from "../features/suppliers/shared.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

function Sheet({ back, label, ready, children }: { back: string; label: string; ready: boolean; children: ReactNode }) {
  return (
    <main className="min-h-screen p-4 print:p-0">
      <div className="mx-auto mb-3 flex max-w-md flex-wrap justify-between gap-2 print:hidden">
        <ButtonLink to={back} variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
          Back
        </ButtonLink>
        <Button onClick={() => window.print()} disabled={!ready} icon={<Printer className="size-4" aria-hidden />}>
          Print
        </Button>
      </div>
      <article aria-label={label} className="mx-auto w-full max-w-md rounded-2xl border border-line bg-white p-5 text-sm text-black shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
        {children}
      </article>
    </main>
  );
}

const line = (label: string, value: string, strong?: boolean) => (
  <div className={strong ? "flex justify-between gap-3 font-extrabold" : "flex justify-between gap-3"}>
    <dt>{label}</dt>
    <dd className="text-right tabular-nums">{value}</dd>
  </div>
);

function PurchaseSummary() {
  const { purchaseId = "" } = useParams();
  const shop = useAccount().shop!;
  const load = useCallback(() => getPurchase(purchaseId), [purchaseId]);
  const { status, data, reload } = useResource(load);
  const p = data?.purchase;

  return (
    <Sheet back={`/purchases/${purchaseId}`} label="Purchase summary" ready={Boolean(p)}>
      {status === "error" && <ErrorState message="Unable to load this purchase." onRetry={reload} />}
      {!p ? (
        status === "loading" && <SkeletonRows rows={5} label="Loading purchase..." />
      ) : (
        <>
          {p.status === "reversed" && <p className="mb-3 border-2 border-black p-2 text-center font-extrabold">PURCHASE REVERSED</p>}
          <header className="text-center">
            <h1 className="text-lg font-extrabold">{shop.name}</h1>
            <p className="font-bold">Purchase summary</p>
          </header>
          <dl className="mt-3 border-y border-dashed border-black/40 py-2">
            {line("Purchase no.", p.number)}
            {line("Date", shortDate(p.purchaseDate))}
            {line("Supplier", p.supplier.name)}
            {p.supplier.gstin && line("Supplier GSTIN", p.supplier.gstin)}
            {p.invoiceNumber && line("Supplier invoice", p.invoiceNumber)}
          </dl>
          <table className="mt-2 w-full">
            <thead>
              <tr className="text-left text-xs">
                <th className="py-1 font-bold">Item</th>
                <th className="py-1 text-right font-bold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((i, at) => (
                <tr key={at} className="align-top">
                  <td className="py-1 pr-2">
                    <span className="block break-words font-semibold">{i.productName}</span>
                    <span className="text-xs">
                      {formatQuantity(i.quantity)} {i.unitLabel} × {formatINR(i.unitCost)}
                    </span>
                  </td>
                  <td className="py-1 text-right tabular-nums">{formatINR(i.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-2 border-t border-dashed border-black/40 pt-2">
            {line("Subtotal", formatINR(p.subtotal))}
            {p.discount && line("Discount", `− ${formatINR(p.discount.amount)}`)}
            {line("Total", formatINR(p.total), true)}
            {p.payments.map((x) => (
              <div key={x.method}>{line(`Paid by ${SUPPLIER_METHOD_NAMES[x.method].toLowerCase()}`, formatINR(x.amount))}</div>
            ))}
            {line("Left to pay on receipt", formatINR(p.payable))}
          </dl>
          <p className="mt-3 text-center text-xs">The shop's own record, not a tax invoice.</p>
        </>
      )}
    </Sheet>
  );
}

function PaymentConfirmation() {
  const { supplierId = "", entryId = "" } = useParams();
  const shop = useAccount().shop!;
  const load = useCallback(() => getSupplierEntry(supplierId, entryId), [supplierId, entryId]);
  const { status, data, reload } = useResource(load);
  const entry = data?.entry.number ? data.entry : null;

  return (
    <Sheet back={`/suppliers/${supplierId}`} label="Supplier payment confirmation" ready={Boolean(entry)}>
      {status === "error" && <ErrorState message="Unable to load this payment." onRetry={reload} />}
      {data && !entry && <ErrorState message="This ledger entry is not a payment." />}
      {!data && status === "loading" && <SkeletonRows rows={4} label="Loading payment..." />}
      {data && entry && (
        <>
          <header className="text-center">
            <h1 className="text-lg font-extrabold">{shop.name}</h1>
            <p className="font-bold">{SUPPLIER_ENTRY_LABELS[entry.type]}</p>
          </header>
          <dl className="mt-3 space-y-1 border-y border-dashed border-black/40 py-2">
            {line("No.", entry.number!)}
            {line("Date", dateTime(entry.createdAt, data.timeZone))}
            {line("Supplier", `${data.supplier.name} (${data.supplier.code})`)}
            {line("Amount", formatINR(entry.amount), true)}
            {line("How", SUPPLIER_METHOD_NAMES[entry.method!])}
            {entry.reference && line("Reference", entry.reference)}
            {line("Account after this", payableText(entry.balanceAfter))}
            {line("Recorded by", entry.recordedBy)}
          </dl>
          <p className="mt-3 text-center text-xs">As recorded by the shop; BolPay has not checked this with a bank.</p>
        </>
      )}
    </Sheet>
  );
}

export const PurchasePrintPage = () => (
  <OwnerOnly>
    <PurchaseSummary />
  </OwnerOnly>
);
export const SupplierPaymentPage = () => (
  <OwnerOnly>
    <PaymentConfirmation />
  </OwnerOnly>
);

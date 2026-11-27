// A printable confirmation of money received from (or returned to) a customer.
import { ArrowLeft, Printer } from "lucide-react";
import { useCallback } from "react";
import { useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getEntry } from "../api/customers.ts";
import { METHOD_NAMES } from "../checkout/checkout.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { balanceText, ENTRY_LABELS } from "../features/customers/shared.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

export default function PaymentSlipPage() {
  const { customerId = "", entryId = "" } = useParams();
  const shop = useAccount().shop!;
  const load = useCallback(() => getEntry(customerId, entryId), [customerId, entryId]);
  const { status, data, reload } = useResource(load);
  const line = (label: string, value: string) => (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="text-right font-bold">{value}</dd>
    </div>
  );

  return (
    <main className="min-h-screen p-4 print:p-0">
      <div className="mx-auto mb-3 flex max-w-sm flex-wrap justify-between gap-2 print:hidden">
        <ButtonLink to={`/customers/${customerId}`} variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
          Back to customer
        </ButtonLink>
        <Button onClick={() => window.print()} disabled={!data} icon={<Printer className="size-4" aria-hidden />}>
          Print
        </Button>
      </div>
      {status === "error" && <ErrorState message="Unable to load this payment." onRetry={reload} className="mx-auto max-w-sm" />}
      {!data ? (
        status === "loading" && <SkeletonRows rows={5} label="Loading payment..." />
      ) : !data.entry.number ? (
        <ErrorState message="This ledger entry is not a payment." className="mx-auto max-w-sm" />
      ) : (
        <article aria-label="Payment confirmation" className="mx-auto w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-sm text-black shadow-card print:border-0 print:p-0 print:shadow-none">
          <header className="text-center">
            <h1 className="text-lg font-extrabold">{shop.name}</h1>
            <p className="font-bold">{ENTRY_LABELS[data.entry.type]}</p>
          </header>
          <dl className="mt-3 space-y-1 border-y border-dashed border-black/40 py-2">
            {line("No.", data.entry.number)}
            {line("Date", dateTime(data.entry.createdAt, data.timeZone))}
            {line("Customer", `${data.customer.name} (${data.customer.code})`)}
            {line("Amount", formatINR(data.entry.amount))}
            {line("How", METHOD_NAMES[data.entry.method!])}
            {data.entry.reference && line("Reference", data.entry.reference)}
            {line("Balance after this", balanceText(data.entry.balanceAfter))}
            {line("Recorded by", data.entry.recordedBy)}
          </dl>
          <p className="mt-3 text-center text-xs">As recorded by the shop; BolPay has not checked this with a bank.</p>
        </article>
      )}
    </main>
  );
}

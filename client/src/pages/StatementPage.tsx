// A customer's account statement for a period, to print or download.
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useCallback } from "react";
import { useParams, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getStatement, type Statement } from "../api/customers.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Field, TextInput } from "../components/ui/Form.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { balanceText, effectText, ENTRY_LABELS, runningText } from "../features/customers/shared.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { downloadCsv } from "../lib/csv.ts";
import { useResource } from "../lib/useResource.ts";

const reference = (e: Statement["entries"][number]) => e.saleNumber ?? e.number ?? "";

function csvRows(s: Statement): Array<Array<string | number>> {
  return [
    ["Customer", s.customer.name, s.customer.code],
    ["Period", s.from ?? "start", s.to ?? "today"],
    [],
    ["Date", "Entry", "Reference", "Amount", "Balance"],
    ["", "Previous balance", "", "", s.opening],
    ...s.entries.map((e) => [dateTime(e.createdAt, s.timeZone), ENTRY_LABELS[e.type], reference(e), e.effect, e.balanceAfter]),
    ["", "Closing balance", "", "", s.closing]
  ];
}

function Sheet({ statement: s, shopName }: { statement: Statement; shopName: string }) {
  const totals: Array<[string, number]> = [
    ["Credit sales", s.totals.creditSales],
    ["Payments received", s.totals.repayments],
    ["Reversals", s.totals.reversals],
    ["Money returned", s.totals.refunds]
  ];
  return (
    <article aria-label="Statement" className="mx-auto w-full max-w-2xl rounded-2xl border border-line bg-white p-5 text-sm text-black shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
      <header className="border-b border-black/30 pb-3">
        <h1 className="text-lg font-extrabold">{shopName}</h1>
        <p className="font-bold">Account statement</p>
        <p>
          {s.customer.name} ({s.customer.code}){s.customer.phone ? ` · ${s.customer.phone}` : ""}
        </p>
        <p className="text-xs">
          {s.from ? `From ${s.from}` : "From the beginning"} {s.to ? `to ${s.to}` : "to today"}
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="mt-2 w-full">
          <thead>
            <tr className="border-b border-black/30 text-left text-xs">
              <th className="py-1 pr-2 font-bold">Date and entry</th>
              <th className="py-1 pr-2 text-right font-bold">Amount</th>
              <th className="py-1 text-right font-bold">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-black/10">
              <td className="py-1 pr-2 font-semibold" colSpan={2}>
                Previous balance
              </td>
              <td className="py-1 text-right tabular-nums">{runningText(s.opening)}</td>
            </tr>
            {s.entries.map((e) => (
              <tr key={e.id} className="border-b border-black/10 align-top">
                <td className="py-1 pr-2">
                  <span className="block font-semibold">
                    {ENTRY_LABELS[e.type]} <span className="whitespace-nowrap">{reference(e)}</span>
                  </span>
                  <span className="text-xs">{dateTime(e.createdAt, s.timeZone)}</span>
                </td>
                <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums">{effectText(e.effect)}</td>
                <td className="whitespace-nowrap py-1 text-right tabular-nums">{runningText(e.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.entries.length === 0 && <p className="py-2">No entries in this period.</p>}
      <dl className="mt-3 space-y-1">
        {totals.map(([label, amount]) => (
          <div key={label} className="flex justify-between">
            <dt>{label}</dt>
            <dd className="tabular-nums">{formatINR(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-black/30 pt-1 font-extrabold">
          <dt>Closing balance for the period</dt>
          <dd>{balanceText(s.closing)}</dd>
        </div>
        <div className="flex justify-between font-extrabold">
          <dt>Balance today</dt>
          <dd>{balanceText(s.current)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs">Payments are as recorded by the shop.</p>
    </article>
  );
}

export default function StatementPage() {
  const { customerId = "" } = useParams();
  const shopName = useAccount().shop!.name;
  const [params, setParams] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const load = useCallback(() => getStatement(customerId, { from, to }), [customerId, from, to]);
  const { status, data, reload } = useResource(load);
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const backwards = Boolean(from && to && from > to);
  const ready = status === "ready" && data;

  return (
    <main className="min-h-screen p-4 print:p-0">
      <div className="mx-auto mb-3 max-w-2xl space-y-3 print:hidden">
        <div className="flex flex-wrap justify-between gap-2">
          <ButtonLink to={`/customers/${customerId}`} variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
            Back to customer
          </ButtonLink>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!ready} onClick={() => downloadCsv(`statement-${data!.customer.code}.csv`, csvRows(data!))} icon={<Download className="size-4" aria-hidden />}>
              CSV
            </Button>
            <Button disabled={!ready} onClick={() => window.print()} icon={<Printer className="size-4" aria-hidden />}>
              Print
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="From">{(props) => <TextInput {...props} type="date" value={from} onChange={(e) => set("from", e.target.value)} />}</Field>
          <Field label="To">{(props) => <TextInput {...props} type="date" value={to} onChange={(e) => set("to", e.target.value)} />}</Field>
        </div>
      </div>
      {backwards ? (
        <ErrorState message="The end date is before the start date." className="mx-auto max-w-2xl" />
      ) : status === "error" ? (
        <ErrorState message="Unable to load the statement." onRetry={reload} className="mx-auto max-w-2xl" />
      ) : ready ? (
        <Sheet statement={data} shopName={shopName} />
      ) : (
        <SkeletonRows rows={6} label="Loading statement..." />
      )}
    </main>
  );
}

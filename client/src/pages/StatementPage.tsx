// A customer's or supplier's account statement for a period, to print or download.
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useCallback } from "react";
import { useParams, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getStatement, type Statement } from "../api/customers.ts";
import { getSupplierStatement, type SupplierStatement } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Field, TextInput } from "../components/ui/Form.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { balanceText, effectText, ENTRY_LABELS, runningText } from "../features/customers/shared.tsx";
import { OwnerOnly, payableText, SUPPLIER_ENTRY_LABELS } from "../features/suppliers/shared.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { downloadCsv } from "../lib/csv.ts";
import { useResource } from "../lib/useResource.ts";

interface View {
  fileName: string;
  party: [string, string, string]; // kind, name, code
  phone: string;
  timeZone: string;
  from: string | null;
  to: string | null;
  opening: number;
  closing: number;
  current: number;
  rows: Array<{ id: string; label: string; references: string[]; createdAt: string; effect: number; balanceAfter: number }>;
  totals: Array<[string, number]>;
  running: (balance: number) => string;
  balance: (balance: number) => string;
  footnote: string;
}

const customerView = (s: Statement): View => ({
  fileName: `statement-${s.customer.code}.csv`,
  party: ["Customer", s.customer.name, s.customer.code],
  phone: s.customer.phone,
  timeZone: s.timeZone,
  from: s.from,
  to: s.to,
  opening: s.opening,
  closing: s.closing,
  current: s.current,
  rows: s.entries.map((e) => ({ id: e.id, label: ENTRY_LABELS[e.type], references: [e.saleNumber ?? e.number ?? (e.type === "adjustment" ? e.description : "")].filter(Boolean), createdAt: e.createdAt, effect: e.effect, balanceAfter: e.balanceAfter })),
  totals: [
    ["Credit sales", s.totals.creditSales],
    ["Payments received", s.totals.repayments],
    ["Reversals", s.totals.reversals],
    ["Money returned", s.totals.refunds],
    ["Corrections", s.totals.adjustments]
  ],
  running: runningText,
  balance: balanceText,
  footnote: "Payments are as recorded by the shop."
});

const supplierView = (s: SupplierStatement): View => ({
  fileName: `statement-${s.supplier.code}.csv`,
  party: ["Supplier", s.supplier.name, s.supplier.code],
  phone: s.supplier.phone,
  timeZone: s.timeZone,
  from: s.from,
  to: s.to,
  opening: s.opening,
  closing: s.closing,
  current: s.current,
  rows: s.entries.map((e) => ({ id: e.id, label: SUPPLIER_ENTRY_LABELS[e.type], references: [e.purchaseNumber, e.number, e.type === "adjustment" ? e.description : ""].filter((r): r is string => Boolean(r)), createdAt: e.createdAt, effect: e.effect, balanceAfter: e.balanceAfter })),
  totals: [
    ["Purchases", s.totals.purchases],
    ["Paid to supplier", s.totals.payments],
    ["Reversed purchases", s.totals.reversals],
    ["Received back", s.totals.refunds],
    ["Corrections", s.totals.adjustments]
  ],
  running: (b) => (b < 0 ? `${formatINR(-b)} in our favour` : formatINR(b)),
  balance: payableText,
  footnote: "As recorded by the shop. Check it against the supplier's own statement."
});

function csvRows(s: View): Array<Array<string | number>> {
  return [
    [...s.party],
    ["Period", s.from ?? "start", s.to ?? "today"],
    [],
    ["Date", "Entry", "Reference", "Amount", "Balance"],
    ["", "Previous balance", "", "", s.opening],
    ...s.rows.map((e) => [dateTime(e.createdAt, s.timeZone), e.label, e.references.join(" "), e.effect, e.balanceAfter]),
    ["", "Closing balance", "", "", s.closing]
  ];
}

function Sheet({ view: s, shopName }: { view: View; shopName: string }) {
  return (
    <article aria-label="Statement" className="mx-auto w-full max-w-2xl rounded-2xl border border-line bg-white p-5 text-sm text-black shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
      <header className="border-b border-black/30 pb-3">
        <h1 className="text-lg font-extrabold">{shopName}</h1>
        <p className="font-bold">{s.party[0]} account statement</p>
        <p>
          {s.party[1]} ({s.party[2]}){s.phone ? ` · ${s.phone}` : ""}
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
              <td className="py-1 text-right tabular-nums">{s.running(s.opening)}</td>
            </tr>
            {s.rows.map((e) => (
              <tr key={e.id} className="border-b border-black/10 align-top">
                <td className="py-1 pr-2">
                  <span className="block font-semibold">
                    {e.label}{" "}
                    {e.references.map((r) => (
                      <span key={r} className="mr-1 inline-block">
                        {r}
                      </span>
                    ))}
                  </span>
                  <span className="text-xs">{dateTime(e.createdAt, s.timeZone)}</span>
                </td>
                <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums">{effectText(e.effect)}</td>
                <td className="whitespace-nowrap py-1 text-right tabular-nums">{s.running(e.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.rows.length === 0 && <p className="py-2">No entries in this period.</p>}
      <dl className="mt-3 space-y-1">
        {s.totals.map(([label, amount]) => (
          <div key={label} className="flex justify-between">
            <dt>{label}</dt>
            <dd className="tabular-nums">{formatINR(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-black/30 pt-1 font-extrabold">
          <dt>Closing balance for the period</dt>
          <dd>{s.balance(s.closing)}</dd>
        </div>
        <div className="flex justify-between font-extrabold">
          <dt>Balance today</dt>
          <dd>{s.balance(s.current)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs">{s.footnote}</p>
    </article>
  );
}

function StatementScreen({ load, back, backLabel }: { load: (range: { from: string; to: string }) => Promise<View>; back: string; backLabel: string }) {
  const shopName = useAccount().shop!.name;
  const [params, setParams] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const run = useCallback(() => load({ from, to }), [load, from, to]);
  const { status, data, reload } = useResource(run);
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
          <ButtonLink to={back} variant="secondary" icon={<ArrowLeft className="size-4" aria-hidden />}>
            {backLabel}
          </ButtonLink>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!ready} onClick={() => downloadCsv(data!.fileName, csvRows(data!))} icon={<Download className="size-4" aria-hidden />}>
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
        <Sheet view={data} shopName={shopName} />
      ) : (
        <SkeletonRows rows={6} label="Loading statement..." />
      )}
    </main>
  );
}

export default function StatementPage() {
  const { customerId = "" } = useParams();
  const load = useCallback((range: { from: string; to: string }) => getStatement(customerId, range).then(customerView), [customerId]);
  return <StatementScreen load={load} back={`/customers/${customerId}`} backLabel="Back to customer" />;
}

export function SupplierStatementPage() {
  const { supplierId = "" } = useParams();
  const load = useCallback((range: { from: string; to: string }) => getSupplierStatement(supplierId, range).then(supplierView), [supplierId]);
  return (
    <OwnerOnly>
      <StatementScreen load={load} back={`/suppliers/${supplierId}`} backLabel="Back to supplier" />
    </OwnerOnly>
  );
}

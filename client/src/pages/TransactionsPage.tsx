// All past sales, searched by the server. "BolPay Recall" is the same page cut down to the quick
// ways of finding a bill: receipt number, amount, day, or the latest ones.
import { ReceiptText, RotateCcw, Search } from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { searchSales, type SaleRow } from "../api/sales.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { Field, Select, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { dateTime, paymentLabel, StatusBadge } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

const KEYS = ["number", "amount", "from", "to", "method", "status"] as const;

/** "YYYY-MM-DD" in the shop's time zone, `back` days ago. */
const day = (timeZone: string, back = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - back * 86_400_000));

function Row({ sale, timeZone }: { sale: SaleRow; timeZone: string }) {
  const name = sale.saleNumber ?? "No receipt number";
  const more = sale.itemCount - sale.itemNames.length;
  return (
    <li>
      <Link to={`/transactions/${sale.id}`} aria-label={`${name}, ${formatINR(sale.total)}`} className="flex items-start justify-between gap-3 rounded-lg px-1 py-3 transition hover:bg-canvas">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold">{name}</span>
            <StatusBadge status={sale.status} beforeCheckout={sale.beforeCheckout} />
          </p>
          <p className="truncate text-sm text-muted">
            {sale.itemNames.join(", ")}
            {more > 0 ? ` +${more} more` : ""}
          </p>
          <p className="text-xs text-faint">
            {dateTime(sale.confirmedAt, timeZone)} · {paymentLabel(sale.payments)}
            {sale.customerName ? ` · ${sale.customerName}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className={sale.status === "reversed" ? "font-extrabold text-faint line-through" : "font-extrabold"}>{formatINR(sale.total)}</p>
          {sale.discount > 0 && <p className="text-xs text-muted">Discount {formatINR(sale.discount)}</p>}
          {sale.refunded > 0 && <p className="text-xs text-muted">Refunded {formatINR(sale.refunded)}</p>}
        </div>
      </Link>
    </li>
  );
}

export default function TransactionsPage({ recall = false }: { recall?: boolean }) {
  const { shop } = useAccount();
  const timeZone = shop!.timezone;
  const [params, setParams] = useSearchParams();
  const value = (key: string) => params.get(key) ?? "";
  const filtered = KEYS.some((k) => value(k));
  const page = Math.max(1, Math.floor(Number(value("page"))) || 1);
  const [typed, setTyped] = useState({ number: value("number"), amount: value("amount") });
  const [inputError, setInputError] = useState<{ number?: string; amount?: string }>({});

  const search = params.toString();
  const load = useCallback(() => {
    const query = Object.fromEntries(new URLSearchParams(search));
    return searchSales({ ...query, page: Math.max(1, Math.floor(Number(query.page)) || 1), limit: recall ? 10 : 20 });
  }, [search, recall]);
  const { status, data, reload } = useResource(load);

  /** Changing a filter goes back to the first page. */
  function apply(change: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, v] of Object.entries(change)) {
      if (v) next.set(key, v);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }

  function find(e: FormEvent) {
    e.preventDefault();
    const number = typed.number.trim();
    const amount = typed.amount.trim();
    const errors = {
      ...(number && !/^(s-?)?\d{1,9}$/i.test(number) && { number: "Like S-000012 or 12." }),
      ...(amount && !/^\d{1,8}(\.\d{1,2})?$/.test(amount) && { amount: "Like 58.50." })
    };
    setInputError(errors);
    if (Object.keys(errors).length === 0) apply({ number, amount });
  }

  function clear() {
    setTyped({ number: "", amount: "" });
    setInputError({});
    setParams({}, { replace: true });
  }

  const today = day(timeZone);
  const chips: Array<[string, string, string]> = [
    ["Today", today, today],
    ["Yesterday", day(timeZone, 1), day(timeZone, 1)],
    ["Last 7 days", day(timeZone, 6), today],
    ["Any date", "", ""]
  ];

  return (
    <>
      <PageHeader
        title={recall ? "BolPay Recall" : "Transactions"}
        description={recall ? "Find a past bill quickly, to reprint or reverse it" : "Every saved sale of your shop"}
        actions={
          <ButtonLink to={recall ? "/transactions" : "/recall"} variant="secondary" icon={recall ? <ReceiptText className="size-4" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />}>
            {recall ? "All transactions" : "BolPay Recall"}
          </ButtonLink>
        }
      />

      <Card className="mb-4">
        <CardBody className="space-y-3">
          <form onSubmit={find} noValidate className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Receipt number" error={inputError.number}>
              {(field) => <TextInput {...field} autoFocus={recall} autoComplete="off" placeholder="S-000012 or 12" value={typed.number} onChange={(e) => setTyped({ ...typed, number: e.target.value })} />}
            </Field>
            <Field label="Bill amount (₹)" error={inputError.amount}>
              {(field) => <TextInput {...field} inputMode="decimal" autoComplete="off" placeholder="58.50" value={typed.amount} onChange={(e) => setTyped({ ...typed, amount: e.target.value })} />}
            </Field>
            <Button type="submit" className="sm:mt-[22px]" icon={<Search className="size-4" aria-hidden />}>
              Find
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {chips.map(([label, from, to]) => (
              <Button key={label} size="sm" variant={value("from") === from && value("to") === to ? "primary" : "secondary"} aria-pressed={value("from") === from && value("to") === to} onClick={() => apply({ from, to })}>
                {label}
              </Button>
            ))}
            {filtered && (
              <Button size="sm" variant="ghost" onClick={clear}>
                Clear filters
              </Button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={recall ? "On or from date" : "From date"}>{(field) => <TextInput {...field} type="date" value={value("from")} onChange={(e) => apply({ from: e.target.value })} />}</Field>
            <Field label="To date">{(field) => <TextInput {...field} type="date" value={value("to")} onChange={(e) => apply({ to: e.target.value })} />}</Field>
            {!recall && (
              <>
                <Field label="Payment method">
                  {(field) => (
                    <Select {...field} value={value("method")} onChange={(e) => apply({ method: e.target.value })}>
                      <option value="">All methods</option>
                      <option value="cash">Includes cash</option>
                      <option value="upi">Includes UPI</option>
                      <option value="card">Includes card</option>
                      <option value="credit">Includes khata credit</option>
                      <option value="split">Split payments</option>
                    </Select>
                  )}
                </Field>
                <Field label="Status">
                  {(field) => (
                    <Select {...field} value={value("status")} onChange={(e) => apply({ status: e.target.value })}>
                      <option value="">All statuses</option>
                      <option value="completed">Completed</option>
                      <option value="reversed">Reversed</option>
                    </Select>
                  )}
                </Field>
              </>
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          {status === "error" && <ErrorState message="Unable to load transactions." onRetry={reload} className="mb-3" />}
          {recall && !filtered && data && data.total > 0 && <h2 className="mb-1 text-sm font-bold">Recent bills</h2>}
          {status === "loading" ? (
            <SkeletonRows rows={5} label="Loading transactions..." />
          ) : !data ? null : data.total === 0 ? (
            <EmptyState
              icon={<ReceiptText className="size-5" aria-hidden />}
              title={filtered ? "No bills match" : "No sales saved yet"}
              description={filtered ? "Check the number or widen the dates." : "Completed sales will appear here."}
            />
          ) : (
            <>
              <ul aria-label="Sales" className="divide-y divide-line">
                {data.sales.map((sale) => (
                  <Row key={sale.id} sale={sale} timeZone={data.timeZone} />
                ))}
              </ul>
              <Pager
                page={page}
                limit={data.limit}
                total={data.total}
                onPage={(next) => {
                  const updated = new URLSearchParams(params);
                  updated.set("page", String(next));
                  setParams(updated, { replace: true });
                }}
              />
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}

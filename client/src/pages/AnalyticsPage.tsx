// How the shop did over a period. Owner: money, profit estimate and stock. Staff: today's sales only.
import { FileSpreadsheet, IndianRupee, Package, ReceiptText, RefreshCw, ShoppingBag, TrendingUp, Wallet } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { formatDisplayDate, formatINR } from "../analytics/helpers.js";
import { fetchTodayAnalytics } from "../api/analytics.js";
import { getInsights, periodReady, type Insights, type PeriodChoice } from "../api/business.ts";
import { HourlyChart } from "../components/charts/HourlyChart.tsx";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { StatCard } from "../components/ui/StatCard.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { DailyChart, PeriodPicker } from "../features/business/shared.tsx";
import { TodayStats, type TodayAnalytics } from "../features/dashboard/TodayStats.tsx";
import { TopProducts } from "../features/dashboard/TopProducts.tsx";
import { formatQuantity } from "../features/inventory/shared.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { useResource } from "../lib/useResource.ts";

function Today() {
  const { savedVersion } = useSaleSession();
  const { status, data, reload } = useResource<TodayAnalytics>(fetchTodayAnalytics, savedVersion);
  const loading = status === "loading";
  return (
    <section aria-label="Today by the hour" className="space-y-4">
      {status === "error" && <ErrorState message="Unable to load today's analytics. Check that the backend and database are running." onRetry={reload} />}
      <TodayStats data={data} loading={loading} />
      <div className="grid gap-4 lg:grid-cols-2">
        <HourlyChart metric="revenue" data={data?.hourlySales ?? []} loading={loading && !data} />
        <HourlyChart metric="transactions" data={data?.hourlySales ?? []} loading={loading && !data} />
      </div>
      <TopProducts products={data?.topProducts ?? null} loading={loading} searchable />
    </section>
  );
}

function Lines({ title, description, rows }: { title: string; description?: string; rows: Array<[string, ReactNode]> }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>
        <dl className="divide-y divide-line text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 py-2">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

function Overview({ data: s }: { data: Insights }) {
  const profitKnown = s.profit.coveragePercent > 0;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard featured label="Sales" value={formatINR(s.sales.revenue)} icon={<IndianRupee className="size-4" aria-hidden />} />
        <StatCard label="Bills" value={String(s.sales.transactions)} icon={<ReceiptText className="size-4" aria-hidden />} />
        <StatCard label="Average bill" value={formatINR(s.sales.averageBill)} icon={<ShoppingBag className="size-4" aria-hidden />} />
        <StatCard label="Expenses" value={formatINR(s.expenses)} icon={<Wallet className="size-4" aria-hidden />} />
        <StatCard label="Estimated profit" value={profitKnown ? formatINR(s.profit.estimatedAfterExpenses) : "—"} icon={<TrendingUp className="size-4" aria-hidden />} />
        <StatCard label="Purchases" value={formatINR(s.purchases)} icon={<Package className="size-4" aria-hidden />} />
        <StatCard label="Customers owe" value={formatINR(s.credit.outstanding)} />
        <StatCard label="Owed to suppliers" value={formatINR(s.payables.amount)} />
      </div>
      <p className="rounded-xl bg-subtle p-3 text-xs text-muted">
        {profitKnown
          ? `Estimated profit is sales minus the cost of goods sold and recorded expenses. A cost is known for ${s.profit.coveragePercent}% of sales; the rest is left out. Sales saved before cost tracking use the product's current cost. It is not an accounting profit.`
          : "Estimated profit needs cost prices. Add them to products in Inventory."}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <DailyChart title="Sales trend" label="Sales" days={s.days} value={(d) => d.revenue} />
        <DailyChart title="Expense trend" label="Expenses" days={s.days} value={(d) => d.expenses} />
        <DailyChart title="Purchase trend" label="Purchases" days={s.days} value={(d) => d.purchases} />
        <Lines
          title="How customers paid"
          rows={[
            ["Cash", formatINR(s.payments.cash)],
            ["UPI", formatINR(s.payments.upi)],
            ["Card", formatINR(s.payments.card)],
            ["Credit (khata)", formatINR(s.payments.credit)],
            ...(s.payments.notRecorded ? ([["Not recorded (older sales)", formatINR(s.payments.notRecorded)]] as Array<[string, string]>) : [])
          ]}
        />
        <Lines
          title="Sales, expenses and estimate"
          rows={[
            ["Sales", formatINR(s.sales.revenue)],
            ["Cost of goods sold (estimate)", profitKnown ? formatINR(s.profit.costOfGoods) : "—"],
            ["Gross profit (estimate)", profitKnown ? formatINR(s.profit.estimatedGross) : "—"],
            ["Expenses", formatINR(s.expenses)]
          ]}
        />
        <Lines
          title="Stock now"
          description={s.inventory.productsWithoutCost ? `${s.inventory.productsWithoutCost} stocked products have no cost price and are not valued.` : undefined}
          rows={[
            ["Value at cost", formatINR(s.inventory.value)],
            ["Low stock", String(s.inventory.lowStock)],
            ["Out of stock", String(s.inventory.outOfStock)],
            ["Turnover (cost sold ÷ stock value)", s.inventory.turnover === null ? "Not enough data" : `${s.inventory.turnover}×`]
          ]}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Best sellers" description="By sales value in this period" />
          <CardBody>
            {s.topProducts.length === 0 ? (
              <EmptyState title="Nothing sold in this period." />
            ) : (
              <DataTable
                caption="Best sellers"
                rows={s.topProducts}
                rowKey={(p) => `${p.productId}|${p.unit}`}
                columns={[
                  { header: "Product", cell: (p) => <span className="font-semibold">{p.name}</span> },
                  { header: "Quantity", align: "right", cell: (p) => `${formatQuantity(p.quantity)} ${p.unit}` },
                  { header: "Sales", align: "right", cell: (p) => formatINR(p.revenue) }
                ]}
              />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Not selling" description="In stock, no sale in this period" />
          <CardBody>
            {s.notSelling.length === 0 ? (
              <EmptyState title="Everything in stock has sold." />
            ) : (
              <DataTable
                caption="Not selling"
                rows={s.notSelling}
                rowKey={(p) => p.name}
                columns={[
                  { header: "Product", cell: (p) => <span className="font-semibold">{p.name}</span> },
                  { header: "In stock", align: "right", cell: (p) => `${formatQuantity(p.stock)} ${p.unit}` }
                ]}
              />
            )}
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader
          title="Restock suggestions"
          action={
            <ButtonLink to="/restock" size="sm" variant="ghost">
              View all
            </ButtonLink>
          }
        />
        <CardBody>
          {s.restock.length === 0 ? (
            <EmptyState title="Nothing looks low right now." />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {s.restock.slice(0, 5).map((r) => (
                <li key={r.productId} className="py-2">
                  <span className="font-semibold">{r.name}</span> <span className="text-muted">· {r.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Business({ period, version }: { period: PeriodChoice; version: number }) {
  const load = useCallback(() => getInsights(period), [period]);
  const { status, data, reload } = useResource(load, version);
  if (status === "error") return <ErrorState message="Unable to load analytics. Check that the backend and database are running." onRetry={reload} />;
  if (!data || status === "loading") return <SkeletonRows rows={6} label="Loading analytics..." />;
  return (
    <>
      <p className="mb-3 text-xs text-faint">{data.from === data.to ? formatDisplayDate(data.from) : `${formatDisplayDate(data.from)} to ${formatDisplayDate(data.to)}`}</p>
      <Overview data={data} />
    </>
  );
}

export default function AnalyticsPage() {
  const owner = useAccount().user.role === "owner";
  const { savedVersion } = useSaleSession();
  const [period, setPeriod] = useState<PeriodChoice>({ range: "7d" });
  const [version, setVersion] = useState(0);

  return (
    <>
      <PageHeader
        title="Analytics"
        breadcrumbs={["Intelligence", "Analytics"]}
        actions={
          owner && (
            <>
              <ButtonLink to="/reports" variant="secondary" icon={<FileSpreadsheet className="size-4" aria-hidden />}>
                Reports
              </ButtonLink>
              <Button onClick={() => setVersion((v) => v + 1)} icon={<RefreshCw className="size-4" aria-hidden />}>
                Refresh
              </Button>
            </>
          )
        }
      />
      {owner ? (
        <>
          <div className="mb-4">
            <PeriodPicker value={period} onChange={setPeriod} />
          </div>
          {!periodReady(period) ? (
            <EmptyState title="Choose both dates." />
          ) : (
            <Business period={period} version={version + savedVersion} />
          )}
          {period.range === "today" && (
            <div className="mt-6">
              <Today />
            </div>
          )}
        </>
      ) : (
        <Today />
      )}
    </>
  );
}

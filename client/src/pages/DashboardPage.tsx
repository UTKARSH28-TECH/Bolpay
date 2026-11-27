import { BarChart3, Mic, RefreshCw, ScanLine, Sparkles, Wallet } from "lucide-react";
import { formatDisplayDate } from "../analytics/helpers.js";
import { fetchTodayAnalytics } from "../api/analytics.js";
import { HourlyChart } from "../components/charts/HourlyChart.tsx";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { RecentSales } from "../features/dashboard/RecentSales.tsx";
import { TodayStats, type TodayAnalytics } from "../features/dashboard/TodayStats.tsx";
import { TopProducts } from "../features/dashboard/TopProducts.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { useResource } from "../lib/useResource.ts";

export default function DashboardPage() {
  const { savedVersion } = useSaleSession();
  const { status, data, loadedAt, reload } = useResource<TodayAnalytics>(fetchTodayAnalytics, savedVersion);
  const loading = status === "loading";

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={[data?.date ? formatDisplayDate(data.date) : "Today", loadedAt && `updated ${loadedAt.toLocaleTimeString("en-IN")}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button variant="secondary" onClick={reload} loading={loading} icon={<RefreshCw className="size-4" aria-hidden />}>
              Refresh
            </Button>
            <ButtonLink to="/pos" icon={<Mic className="size-4" aria-hidden />}>
              New voice sale
            </ButtonLink>
          </>
        }
      />

      {status === "error" && (
        <ErrorState message="Unable to load today's figures. Check that the backend and database are running." onRetry={reload} className="mb-4" />
      )}

      <TodayStats data={data} loading={loading} />

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <HourlyChart metric="revenue" data={data?.hourlySales ?? []} loading={loading && !data} />
        </div>
        <Card>
          <CardHeader title="Quick actions" />
          <CardBody className="flex flex-col gap-2">
            <ButtonLink to="/pos" size="lg" className="!justify-start" icon={<Mic className="size-5" aria-hidden />}>
              Record a sale
            </ButtonLink>
            <ButtonLink to="/analytics" variant="secondary" size="lg" className="!justify-start" icon={<BarChart3 className="size-5" aria-hidden />}>
              View analytics
            </ButtonLink>
            <ButtonLink to="/scan" variant="secondary" size="lg" className="!justify-start" icon={<ScanLine className="size-5" aria-hidden />}>
              Scan & Sell
            </ButtonLink>
            <ButtonLink to="/expenses" variant="secondary" size="lg" className="!justify-start" icon={<Wallet className="size-5" aria-hidden />}>
              Add an expense
            </ButtonLink>
            <ButtonLink to="/ask" variant="secondary" size="lg" className="!justify-start" icon={<Sparkles className="size-5" aria-hidden />}>
              Ask about your shop
            </ButtonLink>
          </CardBody>
        </Card>

        <div className="min-w-0 xl:col-span-2">
          <RecentSales version={savedVersion} />
        </div>
        <TopProducts
          products={data ? data.topProducts.slice(0, 5) : null}
          loading={loading}
          action={
            <ButtonLink to="/analytics" variant="ghost" size="sm">
              View all
            </ButtonLink>
          }
        />
      </div>
    </>
  );
}

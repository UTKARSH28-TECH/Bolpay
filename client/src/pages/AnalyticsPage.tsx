import { RefreshCw } from "lucide-react";
import { formatDisplayDate } from "../analytics/helpers.js";
import { fetchTodayAnalytics } from "../api/analytics.js";
import { HourlyChart } from "../components/charts/HourlyChart.tsx";
import { Button } from "../components/ui/Button.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { TodayStats, type TodayAnalytics } from "../features/dashboard/TodayStats.tsx";
import { TopProducts } from "../features/dashboard/TopProducts.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { useResource } from "../lib/useResource.ts";

export default function AnalyticsPage() {
  const { savedVersion } = useSaleSession();
  const { status, data, loadedAt, reload } = useResource<TodayAnalytics>(fetchTodayAnalytics, savedVersion);
  const loading = status === "loading";

  return (
    <>
      <PageHeader
        title="Today's Analytics"
        breadcrumbs={["Intelligence", "Analytics & Reports"]}
        description={[data?.date ? formatDisplayDate(data.date) : "", loadedAt && `updated ${loadedAt.toLocaleTimeString("en-IN")}`].filter(Boolean).join(" · ")}
        actions={
          <Button onClick={reload} loading={loading} icon={<RefreshCw className="size-4" aria-hidden />}>
            Refresh Analytics
          </Button>
        }
      />

      {status === "error" && (
        <ErrorState message="Unable to load today's analytics. Check that the backend and database are running." onRetry={reload} className="mb-4" />
      )}

      <TodayStats data={data} loading={loading} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <HourlyChart metric="revenue" data={data?.hourlySales ?? []} loading={loading && !data} />
        <HourlyChart metric="transactions" data={data?.hourlySales ?? []} loading={loading && !data} />
      </div>
      <div className="mt-4">
        <TopProducts products={data?.topProducts ?? null} loading={loading} searchable />
      </div>

      <p className="mt-4 text-xs text-faint">Weekly and monthly trends, and report exports, are planned for Phases 9 and 11.</p>
    </>
  );
}

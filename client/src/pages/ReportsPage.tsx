// Any report: choose it and a period, search it, print it or download it as CSV.
import { Download, Printer } from "lucide-react";
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getReport, periodReady, REPORTS, SNAPSHOT_REPORTS, type PeriodChoice, type Report, type ReportType } from "../api/business.ts";
import { Button } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { Field, SearchField, Select } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { PeriodPicker } from "../features/business/shared.tsx";
import { OwnerOnly } from "../features/suppliers/shared.tsx";
import { cn } from "../lib/cn.ts";
import { downloadCsv } from "../lib/csv.ts";
import { useResource } from "../lib/useResource.ts";

const PRINT_LIMIT = 500;
const LONG = new Set(["reason", "description", "item"]); // free text may wrap
const totalKeys = (report: Report, rows: Report["rows"]) =>
  Object.fromEntries(
    Object.keys(report.totals).map((key) => [key, Math.round(rows.filter((r) => r.status !== "reversed").reduce((s, r) => s + (Number(r[key]) || 0), 0) * 100) / 100])
  );

function Result({ report, type }: { report: Report; type: ReportType }) {
  const shopName = useAccount().shop!.name;
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const rows = needle ? report.rows.filter((r) => report.columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(needle))) : report.rows;
  const totals = needle ? totalKeys(report, rows) : report.totals;
  const hasTotals = Object.keys(totals).length > 0 && rows.length > 0;
  const period = report.from ? `${report.from} to ${report.to}` : "As of now";
  const text = (c: Report["columns"][number], value: string | number | undefined) => (c.money && typeof value === "number" ? formatINR(value) : String(value ?? ""));

  const csv = () =>
    downloadCsv(`bolpay-${type}${report.from ? `-${report.from}-to-${report.to}` : ""}.csv`, [
      report.columns.map((c) => c.label),
      ...rows.map((r) => report.columns.map((c) => r[c.key] ?? "")),
      ...(hasTotals ? [report.columns.map((c, i) => (c.key in totals ? totals[c.key] : i === 0 ? "Total" : ""))] : [])
    ]);

  return (
    <Card className="print:border-0 print:shadow-none">
      <CardBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <SearchField label="Search this report" placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs" />
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!rows.length} onClick={csv} icon={<Download className="size-4" aria-hidden />}>
              CSV
            </Button>
            <Button disabled={!rows.length} onClick={() => window.print()} icon={<Printer className="size-4" aria-hidden />}>
              Print
            </Button>
          </div>
        </div>
        <header className="mb-2">
          <h2 className="font-extrabold">{report.title}</h2>
          <p className="text-xs text-muted">
            {shopName} · {period}
          </p>
        </header>
        {report.truncated && <p className="mb-2 text-xs font-semibold text-warning">Only the first rows are shown. Choose a shorter period.</p>}
        {rows.length === 0 ? (
          <EmptyState title={needle ? "No matching rows." : "Nothing to report for this period."} />
        ) : (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-sm print:text-xs">
              <caption className="sr-only">{report.title}</caption>
              <thead>
                <tr className="border-b border-line-strong text-left text-xs text-faint">
                  {report.columns.map((c) => (
                    <th key={c.key} scope="col" className={cn("whitespace-nowrap py-2 pr-3 font-semibold last:pr-0", (c.money || c.number) && "text-right")}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PRINT_LIMIT).map((r, at) => (
                  <tr key={at} className="border-b border-line align-top">
                    {report.columns.map((c) => (
                      <td key={c.key} className={cn("py-1.5 pr-3 last:pr-0", LONG.has(c.key) ? "min-w-40 print:min-w-0" : "whitespace-nowrap print:whitespace-normal", (c.money || c.number) && "text-right tabular-nums")}>
                        {text(c, r[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {hasTotals && (
                <tfoot>
                  <tr className="border-t border-line-strong font-extrabold">
                    {report.columns.map((c, i) => (
                      <td key={c.key} className={cn("py-2 pr-3 last:pr-0", (c.money || c.number) && "whitespace-nowrap text-right tabular-nums")}>
                        {c.key in totals ? text(c, totals[c.key]) : i === 0 ? "Total" : ""}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        {rows.length > PRINT_LIMIT && <p className="mt-2 text-xs text-muted">Showing the first {PRINT_LIMIT} of {rows.length} rows. The CSV has all of them.</p>}
        {report.note && <p className="mt-3 text-xs text-faint">{report.note}</p>}
      </CardBody>
    </Card>
  );
}

function Loaded({ type, period }: { type: ReportType; period: PeriodChoice }) {
  const load = useCallback(() => getReport(type, period), [type, period]);
  const { status, data, reload } = useResource(load);
  if (status === "error") return <ErrorState message="Unable to load this report." onRetry={reload} />;
  if (!data || status === "loading") return <SkeletonRows rows={6} label="Loading report..." />;
  return <Result report={data} type={type} />;
}

function Reports() {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("report") ?? "";
  const type: ReportType = Object.hasOwn(REPORTS, wanted) ? (wanted as ReportType) : "sales";
  const [period, setPeriod] = useState<PeriodChoice>({ range: "30d" });
  const snapshot = SNAPSHOT_REPORTS.includes(type);

  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Reports" breadcrumbs={["Intelligence", "Reports"]} description="Search, print or download. Every figure comes from your shop's records." />
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="w-full max-w-60">
            <Field label="Report">
              {(props) => (
                <Select {...props} value={type} onChange={(e) => setParams({ report: e.target.value }, { replace: true })}>
                  {Object.entries(REPORTS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {!snapshot && <PeriodPicker value={period} onChange={setPeriod} />}
        </div>
      </div>
      {!snapshot && !periodReady(period) ? <EmptyState title="Choose both dates." /> : <Loaded key={type} type={type} period={period} />}
    </>
  );
}

export default function ReportsPage() {
  return (
    <OwnerOnly>
      <Reports />
    </OwnerOnly>
  );
}

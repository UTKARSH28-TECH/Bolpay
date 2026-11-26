import { BarChart3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatINR } from "../../analytics/helpers.js";
import { Card, CardBody, CardHeader } from "../ui/Card.tsx";
import { Skeleton } from "../ui/Skeleton.tsx";
import { EmptyState } from "../ui/States.tsx";

export interface HourlyPoint {
  hour: string;
  revenue: number;
  transactions: number;
}

const METRICS = {
  revenue: { title: "Sales by hour", subtitle: "Revenue (₹) per hour today", label: "Revenue", format: (v: number) => formatINR(v), tick: (v: number) => `₹${v}` },
  transactions: { title: "Transaction activity", subtitle: "Number of transactions per hour today", label: "Transactions", format: (v: number) => String(v), tick: (v: number) => String(v) }
};

/** One measure per chart (single series, so the title names it). A hidden table mirrors the bars. */
export function HourlyChart({ metric, data, loading }: { metric: keyof typeof METRICS; data: HourlyPoint[]; loading?: boolean }) {
  const m = METRICS[metric];
  return (
    <Card>
      <CardHeader title={m.title} description={m.subtitle} />
      <CardBody>
        <div className="h-60">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : data.length === 0 ? (
            <EmptyState icon={<BarChart3 className="size-5" aria-hidden />} title="No sales recorded today yet." className="h-full" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--bp-line)" />
                <XAxis dataKey="hour" tickLine={false} axisLine={{ stroke: "var(--bp-line-strong)" }} tick={{ fontSize: 11, fill: "var(--bp-faint)" }} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={52} tickFormatter={m.tick} tick={{ fontSize: 11, fill: "var(--bp-faint)" }} />
                <Tooltip cursor={{ fill: "var(--bp-subtle)" }} formatter={(v) => [m.format(Number(v)), m.label]} contentStyle={{ borderRadius: 12, borderColor: "var(--bp-line)", fontSize: 12 }} />
                <Bar dataKey={metric} fill="var(--bp-brand)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        {data.length > 0 && (
          <table className="sr-only">
            <caption>{m.title}</caption>
            <thead>
              <tr>
                <th scope="col">Hour</th>
                <th scope="col">{m.label}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.hour}>
                  <th scope="row">{d.hour}</th>
                  <td>{m.format(d[metric])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardBody>
    </Card>
  );
}

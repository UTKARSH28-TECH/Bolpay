// The period filter and the one-measure-per-chart bar chart used by analytics and reports.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatINR } from "../../analytics/helpers.js";
import type { PeriodChoice, Range } from "../../api/business.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { shortDate } from "../suppliers/shared.tsx";

const RANGES: Array<[Range, string]> = [
  ["today", "Today"],
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["custom", "Custom"]
];

export function PeriodPicker({ value, onChange }: { value: PeriodChoice; onChange: (value: PeriodChoice) => void }) {
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {RANGES.map(([key, label]) => (
          <Button key={key} size="sm" variant={value.range === key ? "primary" : "secondary"} aria-pressed={value.range === key} onClick={() => onChange({ ...value, range: key })}>
            {label}
          </Button>
        ))}
      </div>
      {value.range === "custom" && (
        <div className="grid max-w-md grid-cols-2 gap-2">
          <Field label="From">{(props) => <TextInput {...props} type="date" value={value.from ?? ""} onChange={(e) => onChange({ ...value, from: e.target.value })} />}</Field>
          <Field label="To" error={value.from && value.to && value.from > value.to ? "Before the start date." : undefined}>
            {(props) => <TextInput {...props} type="date" value={value.to ?? ""} onChange={(e) => onChange({ ...value, to: e.target.value })} />}
          </Field>
        </div>
      )}
    </div>
  );
}

export function DailyChart({ title, label, days, value }: { title: string; label: string; days: Array<{ date: string }>; value: (day: any) => number }) {
  const data = days.map((d) => ({ date: d.date, amount: value(d) }));
  const some = data.some((d) => d.amount > 0);
  return (
    <Card>
      <CardHeader title={title} description="Rupees per day" />
      <CardBody>
        <div className="h-56">
          {!some ? (
            <EmptyState title="Nothing recorded in this period." className="h-full" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--bp-line)" />
                <XAxis dataKey="date" tickLine={false} axisLine={{ stroke: "var(--bp-line-strong)" }} minTickGap={16} tickFormatter={(d: string) => d.slice(8)} tick={{ fontSize: 11, fill: "var(--bp-faint)" }} />
                <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => `₹${v}`} tick={{ fontSize: 11, fill: "var(--bp-faint)" }} />
                <Tooltip cursor={{ fill: "var(--bp-subtle)" }} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [formatINR(Number(v)), label]} contentStyle={{ borderRadius: 12, borderColor: "var(--bp-line)", fontSize: 12 }} />
                <Bar dataKey="amount" fill="var(--bp-brand)" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        {some && (
          <table className="sr-only">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">{label}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.date}>
                  <th scope="row">{d.date}</th>
                  <td>{formatINR(d.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardBody>
    </Card>
  );
}

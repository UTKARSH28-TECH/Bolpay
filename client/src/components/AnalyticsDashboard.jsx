import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fetchTodayAnalytics } from "../api/analytics.js";
import { formatDisplayDate, formatINR, isEmptyDay } from "../analytics/helpers.js";

function Card({ label, value }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-800">{value}</p>
    </div>
  );
}

function ChartBox({ title, subtitle, empty, children }) {
  return (
    <section className="rounded-xl bg-white p-4 shadow">
      <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
      <p className="text-xs text-slate-400">{subtitle}</p>
      <div className="mt-3 h-64">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-400">
            No sales recorded today yet.
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/** Reloads whenever `version` changes (after a sale is saved) or the tab becomes visible. */
export default function AnalyticsDashboard({ version, active }) {
  const [state, setState] = useState({ status: "loading", data: null, loadedAt: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const data = await fetchTodayAnalytics();
      setState({ status: "ready", data, loadedAt: new Date() });
    } catch {
      setState((s) => ({ ...s, status: "error" }));
    }
  }, []);

  useEffect(() => {
    if (active) load();
  }, [active, version, load]);

  const { status, data, loadedAt } = state;
  const empty = data ? isEmptyDay(data) : true;

  return (
    <div className="mx-auto w-full max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Today's Analytics</h1>
          <p className="text-sm text-slate-500">
            {data?.date ? formatDisplayDate(data.date) : ""}
            {loadedAt && ` · updated ${loadedAt.toLocaleTimeString("en-IN")}`}
          </p>
        </div>
        <button
          onClick={load}
          disabled={status === "loading"}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Refresh Analytics
        </button>
      </div>

      {status === "loading" && !data && <p className="mt-6 text-slate-500">Loading today's analytics...</p>}

      {status === "error" && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Unable to load today's analytics. Check that the backend and database are running, then press Refresh Analytics.
        </p>
      )}

      {data && (
        <>
          {status === "loading" && <p className="mt-2 text-xs text-slate-400">Loading today's analytics...</p>}

          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card label="Today's Sales" value={formatINR(data.summary.totalSales)} />
            <Card
              label="Transactions"
              value={`${data.summary.transactionCount} ${data.summary.transactionCount === 1 ? "transaction" : "transactions"}`}
            />
            <Card label="Average Sale" value={formatINR(data.summary.averageSale)} />
            <Card label="Items Sold" value={`${data.summary.itemsSold} ${data.summary.itemsSold === 1 ? "item" : "items"}`} />
          </div>

          {empty && <p className="mt-4 text-center text-slate-500">No sales recorded today yet.</p>}

          <section className="mt-4 rounded-xl bg-white p-4 shadow">
            <h2 className="text-sm font-semibold text-slate-700">Top Selling Products</h2>
            <p className="text-xs text-slate-400">Ranked by quantity sold (ties: higher revenue first)</p>
            {data.topProducts.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">
                No sales recorded today yet.
              </p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-1">Product</th>
                    <th className="py-1 text-right">Quantity</th>
                    <th className="py-1 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p) => (
                    <tr key={p.productName} className="border-b border-slate-100">
                      <td className="py-1.5 font-medium text-slate-800">{p.productName}</td>
                      <td className="py-1.5 text-right">{p.quantity}</td>
                      <td className="py-1.5 text-right">{formatINR(p.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <ChartBox title="Sales by Hour" subtitle="Revenue (₹) per hour" empty={data.hourlySales.length === 0}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourlySales}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="hour" fontSize={12} />
                  <YAxis fontSize={12} allowDecimals={false} tickFormatter={(v) => `₹${v}`} width={52} />
                  <Tooltip formatter={(v) => [formatINR(v), "Revenue"]} />
                  <Bar dataKey="revenue" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>

            <ChartBox title="Transaction Activity" subtitle="Number of transactions per hour" empty={data.hourlySales.length === 0}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.hourlySales}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="hour" fontSize={12} />
                  <YAxis fontSize={12} allowDecimals={false} width={36} />
                  <Tooltip formatter={(v) => [v, "Transactions"]} />
                  <Bar dataKey="transactions" fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>
          </div>
        </>
      )}
    </div>
  );
}

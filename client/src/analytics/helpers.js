const num = (v) => (Number.isFinite(v) ? v : 0);

/** Indian-rupee display: 450 -> "₹450", 25.5 -> "₹25.50". */
export function formatINR(value) {
  const n = num(value);
  return (n < 0 ? "−₹" : "₹") + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

/** Makes sure every field the dashboard reads exists and is a finite number (no NaN / undefined). */
export function normalizeAnalytics(raw) {
  const s = raw?.summary ?? {};
  return {
    date: typeof raw?.date === "string" ? raw.date : "",
    summary: {
      totalSales: num(s.totalSales),
      transactionCount: num(s.transactionCount),
      averageSale: num(s.averageSale),
      itemsSold: num(s.itemsSold)
    },
    topProducts: (Array.isArray(raw?.topProducts) ? raw.topProducts : []).map((p) => ({
      productName: String(p.productName ?? "Unknown"),
      ...(typeof p.unit === "string" && { unit: p.unit }),
      quantity: num(p.quantity),
      revenue: num(p.revenue)
    })),
    hourlySales: (Array.isArray(raw?.hourlySales) ? raw.hourlySales : []).map((h) => ({
      hour: String(h.hour ?? ""),
      revenue: num(h.revenue),
      transactions: num(h.transactions)
    }))
  };
}

export const isEmptyDay = (analytics) => analytics.summary.transactionCount === 0;

export function formatDisplayDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

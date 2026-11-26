import { IndianRupee, Package, ReceiptText, ShoppingBag } from "lucide-react";
import { formatINR } from "../../analytics/helpers.js";
import { StatCard } from "../../components/ui/StatCard.tsx";

export interface TodayAnalytics {
  date: string;
  summary: { totalSales: number; transactionCount: number; averageSale: number; itemsSold: number };
  topProducts: Array<{ productName: string; unit?: string; quantity: number; revenue: number }>;
  hourlySales: Array<{ hour: string; revenue: number; transactions: number }>;
}

/** Shows a dash when there is no data, never a made-up zero. */
export function TodayStats({ data, loading }: { data: TodayAnalytics | null; loading: boolean }) {
  const s = data?.summary;
  const waiting = loading && !data;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard featured label="Today's revenue" value={s ? formatINR(s.totalSales) : "—"} loading={waiting} icon={<IndianRupee className="size-4" aria-hidden />} />
      <StatCard label="Transactions" value={s ? String(s.transactionCount) : "—"} loading={waiting} icon={<ReceiptText className="size-4" aria-hidden />} />
      <StatCard label="Average bill" value={s ? formatINR(s.averageSale) : "—"} loading={waiting} icon={<ShoppingBag className="size-4" aria-hidden />} />
      <StatCard label="Items sold" value={s ? String(s.itemsSold) : "—"} loading={waiting} icon={<Package className="size-4" aria-hidden />} />
    </div>
  );
}

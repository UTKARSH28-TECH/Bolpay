import { apiFetch } from "./apiFetch.js";

export interface RecentTransaction {
  id: string;
  confirmedAt: string;
  total: number;
  saleNumber?: string;
  status?: "reversed";
  items: Array<{ productName: string; quantity: number; subtotal: number; unitLabel?: string }>;
}

export interface RecentTransactions {
  timeZone: string;
  transactions: RecentTransaction[];
}

/** GET /api/transactions. Resolves with the latest sales or throws a friendly Error. */
export async function fetchRecentTransactions(limit = 5): Promise<RecentTransactions> {
  const failure = "Unable to load recent transactions.";
  let data: any = null;
  try {
    const res = await apiFetch(`/api/transactions?limit=${limit}`);
    data = res.ok ? await res.json() : null;
  } catch {
    throw new Error(failure);
  }
  if (!data?.success || !Array.isArray(data.transactions)) throw new Error(failure);
  return { timeZone: typeof data.timeZone === "string" ? data.timeZone : "Asia/Kolkata", transactions: data.transactions };
}

export function formatSaleTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { timeZone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

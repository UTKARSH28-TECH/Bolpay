// Past sales: search, details, reversal and refunds. Checking out is in transactions.js.
import type { Method, MoneyMethod } from "../checkout/checkout.ts";
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";
import type { Movement } from "./products.ts";

export interface Refund {
  _id: string;
  method: MoneyMethod;
  amountPaise: number;
  reference: string;
  recordedAt: string;
  recordedBy?: { name: string };
}

export interface Sale {
  _id: string;
  saleNumber?: string;
  /** Absent on sales saved before checkout existed. */
  status?: "completed" | "reversed";
  confirmedAt: string;
  items: Array<{ productId: string; productName: string; quantity: number; unitPrice: number; subtotal: number; unitLabel?: string }>;
  total: number;
  subtotalPaise?: number;
  totalPaise?: number;
  discount?: { type: "amount" | "percent"; value: number; amountPaise: number };
  payments?: Array<{ method: Method; amountPaise: number; reference: string; status: "recorded" | "marked_received" | "on_credit" }>;
  customer?: { customerId: string; code: string; name: string; phone?: string };
  creditPaise?: number;
  shop?: { name: string; phone: string; address: { line1?: string; line2?: string; city?: string; state?: string; pincode?: string } };
  soldBy?: { name: string };
  reversal?: { reason: string; reversedAt: string; reversedBy?: { name: string } };
  refunds?: Refund[];
  refundedPaise?: number;
}

export interface SaleDetail {
  transaction: Sale;
  timeZone: string;
  movements: Movement[];
  reversible: boolean;
  reversalBlocked?: string;
}

export interface SaleRow {
  id: string;
  saleNumber?: string;
  confirmedAt: string;
  total: number;
  discount: number;
  payments: Array<{ method: Method; amount: number }>;
  status: "completed" | "reversed";
  beforeCheckout: boolean;
  refunded: number;
  itemCount: number;
  itemNames: string[];
  customerName?: string;
}

export interface SaleQuery {
  number?: string;
  amount?: string;
  from?: string;
  to?: string;
  method?: string;
  status?: string;
  customer?: string;
  page?: number;
  limit?: number;
}

export function searchSales(query: SaleQuery) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") search.set(key, String(value));
  return call<{ sales: SaleRow[]; total: number; page: number; limit: number; timeZone: string }>(apiFetch, "GET", `/api/transactions/history?${search}`);
}

const one = (id: string) => `/api/transactions/${encodeURIComponent(id)}`;

export const getSale = (id: string) => call<SaleDetail>(apiFetch, "GET", one(id));
export const reverseSale = (id: string, input: { requestId: string; reason: string }) => call<{ transaction: Sale; repeated?: boolean }>(apiFetch, "POST", `${one(id)}/reversal`, input);
export const recordRefund = (id: string, input: { requestId: string; method: MoneyMethod; amount: number; reference: string }) =>
  call<{ transaction: Sale; repeated?: boolean }>(apiFetch, "POST", `${one(id)}/refunds`, input);

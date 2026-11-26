// One finalized sale, for its receipt. Saving a sale is in transactions.js.
import type { Method } from "../checkout/checkout.ts";
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";

export interface Sale {
  _id: string;
  saleNumber?: string;
  confirmedAt: string;
  items: Array<{ productId: string; productName: string; quantity: number; unitPrice: number; subtotal: number; unitLabel?: string }>;
  total: number;
  subtotalPaise?: number;
  totalPaise?: number;
  discount?: { type: "amount" | "percent"; value: number; amountPaise: number };
  payments?: Array<{ method: Method; amountPaise: number; reference: string; status: "recorded" | "marked_received" }>;
  shop?: { name: string; phone: string; address: { line1?: string; line2?: string; city?: string; state?: string; pincode?: string } };
  soldBy?: { name: string };
}

export const getSale = (id: string) => call<{ transaction: Sale; timeZone: string }>(apiFetch, "GET", `/api/transactions/${encodeURIComponent(id)}`);

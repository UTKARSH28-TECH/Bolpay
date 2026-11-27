// Customers and their khata. Balances come from the server; the browser never sends one.
import type { MoneyMethod } from "../checkout/checkout.ts";
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  status: "active" | "inactive";
  /** Above 0 the customer owes the shop; below 0 the shop owes the customer. */
  balance: number;
  createdAt: string;
}

export type CustomerInput = Pick<Customer, "name" | "phone" | "address" | "notes"> & { status?: Customer["status"] };

export interface Entry {
  id: string;
  type: "credit_sale" | "repayment" | "sale_reversal" | "balance_refund" | "adjustment";
  amount: number;
  effect: number;
  balanceAfter: number;
  saleId?: string;
  saleNumber?: string;
  number?: string;
  method?: MoneyMethod;
  reference: string;
  description: string;
  recordedBy: string;
  createdAt: string;
}

export interface Statement {
  timeZone: string;
  customer: Customer;
  from: string | null;
  to: string | null;
  opening: number;
  entries: Entry[];
  totals: { creditSales: number; repayments: number; reversals: number; refunds: number; adjustments: number };
  closing: number;
  current: number;
}

const query = (params: object) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "" && value !== false) search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};
const one = (id: string) => `/api/customers/${encodeURIComponent(id)}`;

export const listCustomers = (params: { q?: string; status?: "active" | "inactive" | "all"; due?: boolean; page?: number; limit?: number }) =>
  call<{ customers: Customer[]; total: number; page: number; limit: number; outstanding: { amount: number; customers: number } }>(apiFetch, "GET", `/api/customers${query(params)}`);
export const getCustomer = (id: string) => call<{ customer: Customer; timeZone: string }>(apiFetch, "GET", one(id));
export const createCustomer = (input: CustomerInput) => call<{ customer: Customer }>(apiFetch, "POST", "/api/customers", input);
export const updateCustomer = (id: string, input: CustomerInput) => call<{ customer: Customer }>(apiFetch, "PUT", one(id), input);
export const getLedger = (id: string, params: { page?: number; type?: Entry["type"] }) =>
  call<{ entries: Entry[]; total: number; page: number; limit: number; timeZone: string }>(apiFetch, "GET", `${one(id)}/ledger${query(params)}`);
export const getEntry = (id: string, entryId: string) =>
  call<{ entry: Entry; customer: Customer; timeZone: string }>(apiFetch, "GET", `${one(id)}/ledger/${encodeURIComponent(entryId)}`);
export const getStatement = (id: string, range: { from?: string; to?: string }) => call<Statement>(apiFetch, "GET", `${one(id)}/statement${query(range)}`);

type Money = { requestId: string; method: MoneyMethod; amount: number; reference: string };
export const recordRepayment = (id: string, input: Money) => call<{ entry: Entry; customer: Customer }>(apiFetch, "POST", `${one(id)}/repayments`, input);
export const recordBalanceRefund = (id: string, input: Money) => call<{ entry: Entry; customer: Customer }>(apiFetch, "POST", `${one(id)}/balance-refunds`, input);

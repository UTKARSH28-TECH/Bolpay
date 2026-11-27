// Expenses, analytics, reports, Ask BolPay and account corrections. Every figure comes from the server.
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";

const query = (params: object) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

// ---------- periods ----------
export type Range = "today" | "7d" | "30d" | "custom";
export interface PeriodChoice {
  range: Range;
  from?: string;
  to?: string;
}
const periodParams = (p: PeriodChoice) => (p.range === "custom" ? p : { range: p.range });
/** A custom period is only asked for once both dates make sense. */
export const periodReady = (p: PeriodChoice) => p.range !== "custom" || Boolean(p.from && p.to && p.from <= p.to);

// ---------- expenses ----------
export const EXPENSE_CATEGORIES = {
  rent: "Rent",
  electricity: "Electricity & water",
  salaries: "Salaries & wages",
  transport: "Transport",
  packaging: "Packaging",
  maintenance: "Repairs & maintenance",
  phone_internet: "Phone & internet",
  fees: "Fees & taxes",
  supplies: "Shop supplies",
  other: "Other"
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;
export const EXPENSE_METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer" } as const;
export type ExpenseMethod = keyof typeof EXPENSE_METHODS;

export interface Expense {
  id: string;
  number: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  description: string;
  method: ExpenseMethod;
  supplierId: string;
  vendorName: string;
  notes: string;
  status: "active" | "cancelled";
  createdBy: string;
  revision: number;
  cancellation: { reason: string; at: string; by: string } | null;
  history: Array<{ replacedAt: string; replacedBy: string; amount: number; date: string; category: ExpenseCategory; description: string }>;
}
export type ExpenseInput = Pick<Expense, "category" | "amount" | "date" | "description" | "method" | "supplierId" | "vendorName" | "notes">;

export interface ExpenseList {
  expenses: Expense[];
  total: number;
  page: number;
  limit: number;
  filteredAmount: number;
  byCategory: Array<{ category: ExpenseCategory; amount: number }>;
  todayAmount: number;
  monthAmount: number;
  today: string;
}

export const listExpenses = (params: { q?: string; category?: string; from?: string; to?: string; status?: string; page?: number }) =>
  call<ExpenseList>(apiFetch, "GET", `/api/expenses${query(params)}`);
export const createExpense = (input: ExpenseInput & { requestId: string }) => call<{ expense: Expense }>(apiFetch, "POST", "/api/expenses", input);
export const updateExpense = (id: string, input: ExpenseInput & { revision: number }) => call<{ expense: Expense }>(apiFetch, "PUT", `/api/expenses/${encodeURIComponent(id)}`, input);
export const cancelExpense = (id: string, reason: string) => call<{ expense: Expense }>(apiFetch, "POST", `/api/expenses/${encodeURIComponent(id)}/cancel`, { reason });

// ---------- insights ----------
export interface Insights {
  from: string;
  to: string;
  sales: { revenue: number; transactions: number; averageBill: number };
  payments: { cash: number; upi: number; card: number; credit: number; notRecorded: number };
  expenses: number;
  purchases: number;
  profit: { estimatedGross: number; estimatedAfterExpenses: number; costOfGoods: number; coveragePercent: number };
  days: Array<{ date: string; revenue: number; transactions: number; expenses: number; purchases: number }>;
  topProducts: Array<{ productId: string; name: string; unit: string; quantity: number; revenue: number }>;
  notSelling: Array<{ name: string; stock: number; unit: string }>;
  inventory: { value: number; productsWithoutCost: number; lowStock: number; outOfStock: number; turnover: number | null };
  credit: { outstanding: number; customers: number };
  payables: { amount: number; suppliers: number };
  restock: Array<{ productId: string; name: string; stock: number; unit: string; daysLeft: number | null; suggested: number | null; reason: string }>;
}
export const getInsights = (period: PeriodChoice) => call<Insights>(apiFetch, "GET", `/api/insights${query(periodParams(period))}`);

// ---------- reports ----------
export const REPORTS = {
  sales: "Sales by day",
  transactions: "Transactions",
  products: "Product sales",
  inventory: "Inventory",
  movements: "Stock movements",
  purchases: "Purchases",
  payables: "Supplier payables",
  khata: "Customer khata",
  expenses: "Expenses",
  profit: "Estimated profit",
  restock: "Restock suggestions"
} as const;
export type ReportType = keyof typeof REPORTS;
/** Reports that show the present state rather than a period. */
export const SNAPSHOT_REPORTS: ReportType[] = ["inventory", "payables", "khata", "restock"];

export interface Report {
  title: string;
  columns: Array<{ key: string; label: string; money?: boolean; number?: boolean }>;
  rows: Array<Record<string, string | number>>;
  totals: Record<string, number>;
  note: string;
  truncated: boolean;
  from: string | null;
  to: string | null;
}
export const getReport = (type: ReportType, period: PeriodChoice) =>
  call<Report>(apiFetch, "GET", `/api/reports/${type}${query(SNAPSHOT_REPORTS.includes(type) ? {} : periodParams(period))}`);

// ---------- Ask BolPay ----------
export interface Answer {
  understood: boolean;
  answer: string;
  facts: Array<{ label: string; value: string }>;
  period?: { from: string; to: string };
}
export const getSuggestions = () => call<{ suggestions: string[]; mode: string }>(apiFetch, "GET", "/api/assistant");
export const ask = (question: string) => call<Answer>(apiFetch, "POST", "/api/assistant", { question });

// ---------- account corrections ----------
export interface AdjustmentInput {
  requestId: string;
  direction: "increase" | "decrease";
  amount: number;
  reason: string;
}
export const adjustBalance = (kind: "customers" | "suppliers", id: string, input: AdjustmentInput) =>
  call<{}>(apiFetch, "POST", `/api/${kind}/${encodeURIComponent(id)}/adjustments`, input);

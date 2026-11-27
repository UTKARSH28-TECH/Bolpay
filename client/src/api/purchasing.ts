// Suppliers and purchases (owner only). Totals and balances always come from the server.
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";
import type { Movement } from "./products.ts";

export type SupplierMethod = "cash" | "upi" | "bank";
export const SUPPLIER_METHODS: SupplierMethod[] = ["cash", "upi", "bank"];
export const SUPPLIER_METHOD_NAMES: Record<SupplierMethod, string> = { cash: "Cash", upi: "UPI", bank: "Bank transfer" };

export interface Supplier {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  notes: string;
  status: "active" | "inactive";
  /** Above 0 the shop owes the supplier; below 0 the supplier owes the shop. */
  balance: number;
  createdAt: string;
}
export type SupplierInput = Pick<Supplier, "name" | "phone" | "email" | "address" | "gstin" | "notes"> & { status?: Supplier["status"] };

export interface SupplierEntry {
  id: string;
  type: "purchase" | "payment" | "purchase_reversal" | "refund_received" | "adjustment";
  amount: number;
  effect: number;
  balanceAfter: number;
  purchaseId?: string;
  purchaseNumber?: string;
  number?: string;
  method?: SupplierMethod;
  reference: string;
  description: string;
  recordedBy: string;
  createdAt: string;
}

export interface PurchaseRow {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  purchaseDate: string;
  total: number;
  paid: number;
  payable: number;
  status: "received" | "reversed";
  itemCount: number;
}

export interface Purchase extends PurchaseRow {
  supplier: { id: string; code: string; name: string; phone: string; gstin: string };
  items: Array<{ productId: string; productName: string; quantity: number; unit: string; unitLabel: string; unitCost: number; subtotal: number; stockQuantity: number; stockUnitLabel: string }>;
  subtotal: number;
  discount: { type: "amount" | "percent"; value: number; amount: number } | null;
  payments: Array<{ method: SupplierMethod; amount: number; reference: string }>;
  notes: string;
  createdBy: string;
  createdAt: string;
  reversal: { reason: string; reversedAt: string; reversedBy: string } | null;
}

export interface PurchaseDetail {
  timeZone: string;
  purchase: Purchase;
  movements: Movement[];
  supplierBalance: number;
  reversible: boolean;
  reversalBlocked?: string;
}

export interface PurchaseInput {
  requestId: string;
  supplierId: string;
  purchaseDate: string;
  invoiceNumber: string;
  notes: string;
  items: Array<{ productId: string; quantity: number; unit: string; unitCost: number }>;
  discount?: { type: "amount" | "percent"; value: number };
  payments: Array<{ method: SupplierMethod; amount: number; reference?: string }>;
}

const query = (params: object) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "" && value !== false) search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};
const supplier = (id: string) => `/api/suppliers/${encodeURIComponent(id)}`;
const purchase = (id: string) => `/api/purchases/${encodeURIComponent(id)}`;

export const listSuppliers = (params: { q?: string; status?: "active" | "inactive" | "all"; due?: boolean; page?: number; limit?: number }) =>
  call<{ suppliers: Supplier[]; total: number; page: number; limit: number; payable: { amount: number; suppliers: number } }>(apiFetch, "GET", `/api/suppliers${query(params)}`);
export const getSupplier = (id: string) => call<{ supplier: Supplier; timeZone: string }>(apiFetch, "GET", supplier(id));
export const createSupplier = (input: SupplierInput) => call<{ supplier: Supplier }>(apiFetch, "POST", "/api/suppliers", input);
export const updateSupplier = (id: string, input: SupplierInput) => call<{ supplier: Supplier }>(apiFetch, "PUT", supplier(id), input);
export const getSupplierLedger = (id: string, params: { page?: number; type?: SupplierEntry["type"] }) =>
  call<{ entries: SupplierEntry[]; total: number; page: number; limit: number; timeZone: string }>(apiFetch, "GET", `${supplier(id)}/ledger${query(params)}`);
export const getSupplierEntry = (id: string, entryId: string) =>
  call<{ entry: SupplierEntry; supplier: Supplier; timeZone: string }>(apiFetch, "GET", `${supplier(id)}/ledger/${encodeURIComponent(entryId)}`);

export interface SupplierStatement {
  timeZone: string;
  supplier: Supplier;
  from: string | null;
  to: string | null;
  opening: number;
  entries: SupplierEntry[];
  totals: { purchases: number; payments: number; reversals: number; refunds: number; adjustments: number };
  closing: number;
  current: number;
}
export const getSupplierStatement = (id: string, range: { from?: string; to?: string }) => call<SupplierStatement>(apiFetch, "GET", `${supplier(id)}/statement${query(range)}`);

type Money = { requestId: string; method: SupplierMethod; amount: number; reference: string };
export const paySupplier = (id: string, input: Money) => call<{ entry: SupplierEntry; supplier: Supplier }>(apiFetch, "POST", `${supplier(id)}/payments`, input);
export const recordSupplierRefund = (id: string, input: Money) => call<{ entry: SupplierEntry; supplier: Supplier }>(apiFetch, "POST", `${supplier(id)}/refunds-received`, input);

export const listPurchases = (params: { q?: string; supplier?: string; from?: string; to?: string; status?: string; page?: number }) =>
  call<{ purchases: PurchaseRow[]; total: number; page: number; limit: number; today: string }>(apiFetch, "GET", `/api/purchases${query(params)}`);
export const createPurchase = (input: PurchaseInput) => call<{ purchase: Purchase; repeated?: boolean }>(apiFetch, "POST", "/api/purchases", input);
export const getPurchase = (id: string) => call<PurchaseDetail>(apiFetch, "GET", purchase(id));
export const reversePurchase = (id: string, input: { requestId: string; reason: string }) => call<{ purchase: Purchase }>(apiFetch, "POST", `${purchase(id)}/reversal`, input);

// Product and inventory APIs. A 401 on any of them ends the session in the UI (apiFetch).
import type { CatalogueProduct } from "../voice/types.ts";
import { call } from "./account.ts";
import { apiFetch } from "./apiFetch.js";

export type StockStatus = "in" | "low" | "out";

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  description: string;
  sellingPrice: number;
  /** Present for the shop owner only. */
  costPrice?: number | null;
  unit: string;
  customUnit: string;
  unitLabel: string;
  stock: number;
  minStock: number;
  stockStatus: StockStatus;
  aliases: string[];
  status: "active" | "inactive";
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  sku: string;
  barcode: string;
  category: string;
  description: string;
  sellingPrice: number;
  costPrice: number | null;
  unit: string;
  customUnit: string;
  minStock: number;
  aliases: string[];
  status: "active" | "inactive";
  /** Opening stock, accepted only when creating. */
  stock?: number;
}

export interface Overview {
  totalProducts: number;
  inactiveProducts: number;
  deletedProducts: number;
  lowStock: number;
  outOfStock: number;
  stockByUnit: Array<{ unit: string; quantity: number }>;
  categories: string[];
  stockValue?: number;
  productsWithoutCost?: number;
}

export interface Movement {
  id: string;
  productId: string;
  productName: string;
  unitLabel: string;
  type: "initial" | "stock_in" | "stock_out" | "correction" | "count" | "sale" | "sale_reversal" | "purchase" | "purchase_reversal";
  change: number;
  before: number;
  after: number;
  reason: string;
  userName: string;
  createdAt: string;
}

export interface Adjustment {
  productId: string;
  type: "stock_in" | "stock_out" | "correction" | "count";
  quantity?: number;
  newStock?: number;
  reason: string;
  requestId: string;
}

export interface ProductQuery {
  q?: string;
  category?: string;
  stock?: "all" | StockStatus;
  status?: "all" | "active" | "inactive";
  deleted?: boolean;
  page?: number;
  limit?: number;
}

type AliasWarnings = Array<{ alias: string; usedBy: string }>;
interface Saved {
  product: Product;
  aliasWarnings: AliasWarnings;
}

const queryString = (params: object) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== false && value !== "all") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
};

const one = (id: string) => `/api/products/${encodeURIComponent(id)}`;

export const listProducts = (query: ProductQuery) =>
  call<{ products: Product[]; total: number; page: number; limit: number }>(apiFetch, "GET", `/api/products${queryString(query)}`);
export const getProduct = (id: string) => call<{ product: Product }>(apiFetch, "GET", one(id));
export const createProduct = (input: ProductInput) => call<Saved>(apiFetch, "POST", "/api/products", input);
export const updateProduct = (id: string, input: ProductInput) => call<Saved>(apiFetch, "PUT", one(id), input);
export const deleteProduct = (id: string) => call<{ product: Product }>(apiFetch, "DELETE", one(id));
export const restoreProduct = (id: string) => call<{ product: Product }>(apiFetch, "POST", `${one(id)}/restore`);

/** Everything Voice POS needs: all active products of the shop. */
export const getCatalogue = () => call<{ products: CatalogueProduct[] }>(apiFetch, "GET", "/api/products/catalogue");

export type BarcodeMatch = CatalogueProduct & { status: "active" | "inactive" };
/** This shop's products carrying a barcode; an empty list when none does. */
export const lookupBarcode = (barcode: string) =>
  call<{ barcode: string; matches: BarcodeMatch[] }>(apiFetch, "GET", `/api/products/lookup?barcode=${encodeURIComponent(barcode)}`);

export const getOverview = () => call<{ overview: Overview }>(apiFetch, "GET", "/api/inventory");
export const getHistory = (query: { productId?: string; page?: number; limit?: number }) =>
  call<{ movements: Movement[]; total: number; page: number; limit: number }>(apiFetch, "GET", `/api/inventory/history${queryString(query)}`);
export const adjustStock = (adjustment: Adjustment) =>
  call<{ product: Product; movement: Movement; repeated: boolean }>(apiFetch, "POST", "/api/inventory/adjustments", adjustment);

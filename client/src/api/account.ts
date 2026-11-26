// Calls to the authentication and shop APIs.
import { apiFetch } from "./apiFetch.js";

export interface User {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
}

export interface Address {
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
}

export interface ShopDetails {
  name: string;
  category: string;
  phone: string;
  email: string;
  address: Address;
  /** For the payment QR code; set in Settings. */
  upiId?: string;
  upiName?: string;
  language: "en" | "hi";
  currency: string;
  timezone: string;
}

export interface Shop extends ShopDetails {
  id: string;
}

export interface Account {
  user: User;
  shop: Shop | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {}
  ) {
    super(message);
  }
}

export async function call<T>(send: typeof fetch, method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await send(url, {
      method,
      ...(method !== "GET" && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) })
    });
  } catch {
    throw new ApiError("Could not connect to the server.", 0);
  }
  const data: any = await res.json().catch(() => null);
  if (res.ok && data?.success) return data as T;
  throw new ApiError(data?.error ?? "Could not connect to the server.", res.status, data?.fields);
}

// Plain fetch where a 401 is an ordinary answer; apiFetch where it means the session has ended.
export const getAccount = () => call<Account>(fetch, "GET", "/api/auth/me");
export const register = (input: { name: string; email: string; password: string }) => call<Account>(fetch, "POST", "/api/auth/register", input);
export const login = (input: { email: string; password: string }) => call<Account>(fetch, "POST", "/api/auth/login", input);
export const logout = () => call<{}>(fetch, "POST", "/api/auth/logout");
export const saveShop = (details: ShopDetails) => call<{ shop: Shop }>(apiFetch, "PUT", "/api/shop/me", details);
export const changePassword = (input: { currentPassword: string; newPassword: string }) => call<{}>(apiFetch, "POST", "/api/auth/password", input);

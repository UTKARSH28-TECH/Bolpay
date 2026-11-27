// Saves a sale. The server prices it; the request only names products and quantities.
import { apiFetch } from "./apiFetch.js";

export class SaleError extends Error {
  constructor(message, { status = 0, code, data } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const NO_CONNECTION = "Could not connect to the server. Press save again: this bill will not be recorded twice.";

const EXPLAINED = ["PRICE_CHANGED", "INVALID_ITEMS", "IDEMPOTENCY_KEY_REUSED", "INSUFFICIENT_STOCK", "PAYMENT_MISMATCH", "INVALID_DISCOUNT", "INVALID_CUSTOMER", "TRANSACTIONS_UNAVAILABLE"];

/** Resolves with { transaction, repeated }, or throws a SaleError with a user-friendly message. */
export async function saveTransaction(payload) {
  let res;
  try {
    res = await apiFetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new SaleError(NO_CONNECTION);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body, e.g. the dev proxy could not reach the backend */
  }

  if (res.ok && data?.success) return { transaction: data.transaction, repeated: Boolean(data.repeated) };
  if (!data) throw new SaleError(NO_CONNECTION, { status: res.status });

  const fail = (message) => new SaleError(message, { status: res.status, code: data.code, data });
  if (res.status === 401) throw fail("Your sign-in has ended, so this sale was not saved. Sign in and record it again.");
  // These carry a message written for the shopkeeper.
  if (EXPLAINED.includes(data.code)) throw fail(data.error);
  if (res.status === 503) throw fail("The database is unavailable right now. Please try again shortly.");
  if (res.status === 400) throw fail("The server rejected this sale as invalid. Please review the items.");
  throw fail("Could not save the sale. Please try again.");
}

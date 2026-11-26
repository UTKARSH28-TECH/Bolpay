import { normalizeAnalytics } from "../analytics/helpers.js";
import { apiFetch } from "./apiFetch.js";

/** GET /api/analytics/today. Resolves with a safe, fully-populated object or throws a friendly Error. */
export async function fetchTodayAnalytics() {
  let res;
  try {
    res = await apiFetch("/api/analytics/today");
  } catch {
    throw new Error("Unable to load today's analytics.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty / non-JSON body (e.g. dev proxy could not reach the backend) */
  }
  if (!res.ok || !data?.success) throw new Error("Unable to load today's analytics.");
  return normalizeAnalytics(data);
}

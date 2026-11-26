// Talks to the Express API. The NLP result is only SENT here after the user has confirmed it.
import { apiFetch } from "./apiFetch.js";

/** True only when every item is identified (accepted by the parser, or confirmed/picked by the user). */
export function canSaveSale(items, total, pending) {
  return (
    items.length > 0 &&
    !pending &&
    Number.isFinite(total) &&
    total > 0 &&
    items.every(
      (it) =>
        it.productId &&
        Number.isInteger(it.quantity) &&
        it.quantity > 0 &&
        it.unitPrice != null &&
        (it.userResolved || it.decision === "accept")
    )
  );
}

// Cosine similarity can come out as 1.0000000000000002; store clean 0..1 numbers.
const cleanScore = (n) => (n == null ? null : Math.min(1, Math.max(0, Math.round(n * 1e6) / 1e6)));

/** Shapes the confirmed sale for POST /api/transactions. */
export function buildTransactionPayload(transcript, items, total) {
  return {
    transcript,
    total,
    items: items.map((it) => {
      // Scores describe the parser's best candidate; drop them if the user picked a different product.
      const sameAsParserCandidate = it.bestCandidate?.productId === it.productId;
      return {
        productId: it.productId,
        productName: it.productName,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        subtotal: it.subtotal,
        matchedAlias: sameAsParserCandidate ? it.matchedAlias : null,
        levenshteinScore: sameAsParserCandidate ? cleanScore(it.levenshteinScore) : null,
        tfidfScore: sameAsParserCandidate ? cleanScore(it.tfidfScore) : null,
        combinedScore: sameAsParserCandidate ? cleanScore(it.combinedScore) : null,
        decision: it.userResolved ? "confirmed" : it.decision
      };
    })
  };
}

/** Resolves with the saved transaction, or throws an Error with a user-friendly message. */
export async function saveTransaction(payload) {
  let res;
  try {
    res = await apiFetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error("Could not connect to the server.");
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body, e.g. the dev proxy could not reach the backend */
  }

  if (res.ok && data?.success) return data.transaction;
  if (!data) throw new Error("Could not connect to the server.");
  if (res.status === 401) throw new Error("Your sign-in has ended, so this sale was not saved. Sign in and record it again.");
  if (res.status === 503) throw new Error("The database is unavailable right now. Please try again shortly.");
  if (res.status === 400) throw new Error("The server rejected this sale as invalid. Please review the items.");
  throw new Error("Could not save the sale. Please try again.");
}

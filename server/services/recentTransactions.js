// Read-only list of the latest saved sales. Match scores and transcripts are left out on purpose.
export const DEFAULT_LIMIT = 5;
export const MAX_LIMIT = 50;

/** The requested limit, or null if it is not a whole number from 1 to MAX_LIMIT. */
export function parseLimit(raw) {
  if (raw === undefined) return DEFAULT_LIMIT;
  if (typeof raw !== "string" || !/^\d{1,3}$/.test(raw)) return null;
  const limit = Number(raw);
  return limit >= 1 && limit <= MAX_LIMIT ? limit : null;
}

export async function getRecentTransactions({ Transaction, limit }) {
  const docs = await Transaction.find({}, { items: 1, total: 1, confirmedAt: 1, saleNumber: 1, status: 1 })
    .sort({ confirmedAt: -1, _id: -1 })
    .limit(limit)
    .lean();

  return docs.map((doc) => ({
    id: String(doc._id),
    confirmedAt: doc.confirmedAt,
    total: doc.total,
    ...(doc.saleNumber && { saleNumber: doc.saleNumber }),
    ...(doc.status === "reversed" && { status: "reversed" }),
    items: doc.items.map(({ productName, quantity, subtotal, unitLabel }) => ({ productName, quantity, subtotal, ...(unitLabel && { unitLabel }) }))
  }));
}

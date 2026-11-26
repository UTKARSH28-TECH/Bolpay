import { DEFAULT_TIME_ZONE, getBusinessDate, localDayRange } from "./businessDay.js";

const TOP_PRODUCTS_LIMIT = 10;
const round2 = (n) => Math.round(n * 100) / 100;
const hourLabel = (h) => `${String(h).padStart(2, "0")}:00`;

/**
 * One MongoDB aggregation (using $facet) computes everything for the day, so transactions
 * are never loaded into Node memory. Uses the existing Transaction fields only:
 * confirmedAt, total, items[].productId/productName/unit/unitLabel/quantity/subtotal.
 *
 * Items sold: counted units add their quantity; a weighed or measured line (0.5 kg) counts as 1.
 * Older sales have no unit and are counted by quantity, as before.
 */
const MEASURED_UNITS = ["kg", "g", "l", "ml", "other"];
const itemCount = { $map: { input: "$items", as: "i", in: { $cond: [{ $in: ["$$i.unit", MEASURED_UNITS] }, 1, "$$i.quantity"] } } };

export function buildDailyPipeline(start, end, timeZone) {
  return [
    { $match: { confirmedAt: { $gte: start, $lt: end }, status: { $ne: "reversed" } } }, // older sales have no status
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalSales: { $sum: "$total" },
              transactionCount: { $sum: 1 },
              itemsSold: { $sum: { $sum: itemCount } }
            }
          }
        ],
        topProducts: [
          { $unwind: "$items" },
          {
            $group: {
              _id: { productId: "$items.productId", unit: "$items.unitLabel" }, // quantities of different units are not added
              productName: { $first: "$items.productName" },
              quantity: { $sum: "$items.quantity" },
              revenue: { $sum: "$items.subtotal" }
            }
          },
          { $sort: { revenue: -1, quantity: -1, productName: 1 } }, // money compares across units; quantities do not
          { $limit: TOP_PRODUCTS_LIMIT }
        ],
        hourly: [
          {
            $group: {
              _id: { $hour: { date: "$confirmedAt", timezone: timeZone } },
              revenue: { $sum: "$total" },
              transactions: { $sum: 1 }
            }
          },
          { $sort: { _id: 1 } }
        ]
      }
    }
  ];
}

/** Turns the raw $facet output into the API response. `Transaction` only needs an .aggregate(pipeline). */
export async function getDailyAnalytics({ Transaction, now = new Date(), timeZone = DEFAULT_TIME_ZONE }) {
  const date = getBusinessDate(now, timeZone);
  const { start, end } = localDayRange(date, timeZone);
  const [facets] = await Transaction.aggregate(buildDailyPipeline(start, end, timeZone));

  const s = facets?.summary?.[0];
  const totalSales = round2(s?.totalSales ?? 0);
  const transactionCount = s?.transactionCount ?? 0;

  const byHour = new Map((facets?.hourly ?? []).map((h) => [h._id, h]));
  const hourlySales = [];
  if (byHour.size > 0) {
    // Continuous range between the first and last active hour (quiet hours show as 0).
    const hours = [...byHour.keys()];
    for (let h = Math.min(...hours); h <= Math.max(...hours); h++) {
      const row = byHour.get(h);
      hourlySales.push({ hour: hourLabel(h), revenue: round2(row?.revenue ?? 0), transactions: row?.transactions ?? 0 });
    }
  }

  return {
    success: true,
    date,
    timeZone,
    summary: {
      totalSales,
      transactionCount,
      averageSale: transactionCount > 0 ? round2(totalSales / transactionCount) : 0,
      itemsSold: s?.itemsSold ?? 0
    },
    topProducts: (facets?.topProducts ?? []).map((p) => ({
      productId: p._id.productId,
      productName: p.productName,
      ...(p._id.unit && { unit: p._id.unit }),
      quantity: Math.round(p.quantity * 1000) / 1000,
      revenue: round2(p.revenue)
    })),
    hourlySales
  };
}

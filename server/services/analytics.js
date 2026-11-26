import { DEFAULT_TIME_ZONE, getBusinessDate, localDayRange } from "./businessDay.js";

const TOP_PRODUCTS_LIMIT = 10;
const round2 = (n) => Math.round(n * 100) / 100;
const hourLabel = (h) => `${String(h).padStart(2, "0")}:00`;

/**
 * One MongoDB aggregation (using $facet) computes everything for the day, so transactions
 * are never loaded into Node memory. Uses the existing Transaction fields only:
 * confirmedAt, total, items[].productId/productName/quantity/subtotal.
 */
export function buildDailyPipeline(start, end, timeZone) {
  return [
    { $match: { confirmedAt: { $gte: start, $lt: end } } },
    {
      $facet: {
        summary: [
          {
            $group: {
              _id: null,
              totalSales: { $sum: "$total" },
              transactionCount: { $sum: 1 },
              itemsSold: { $sum: { $sum: "$items.quantity" } }
            }
          }
        ],
        topProducts: [
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.productId",
              productName: { $first: "$items.productName" },
              quantity: { $sum: "$items.quantity" },
              revenue: { $sum: "$items.subtotal" }
            }
          },
          { $sort: { quantity: -1, revenue: -1, productName: 1 } },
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
      productId: p._id,
      productName: p.productName,
      quantity: p.quantity,
      revenue: round2(p.revenue)
    })),
    hourlySales
  };
}

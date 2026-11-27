// Business figures for one shop over a period. Every number here is computed from the shop's own
// records; analytics, reports and the assistant all read from these functions.
//
// "Estimated profit": sales (after discount) minus the cost of the goods sold, using the cost saved
// with each sale or, for older sales, the product's current cost. Lines whose cost is unknown are
// left out of profit and reported as such. It is an estimate, not an accounting result.
import { getBusinessDate, localDayRange } from "./businessDay.js";
import { addDays, daysIn } from "./period.js";
import { stockStatus } from "./inventory.js";
import { convertQuantity, fromMilli, fromPaise, linePaise, unitLabel } from "./units.js";

const rupees = fromPaise;
const MEASURE_DAYS = 30; // sales velocity is measured over this many days
const MIN_SELLING_DAYS = 3; // fewer days with a sale than this is too little to predict from

/** Sales of the shop (reversed ones excluded) confirmed on the days from..to. */
async function salesBetween(Transaction, shopId, from, to, timeZone) {
  const { start } = localDayRange(from, timeZone);
  const { end } = localDayRange(to, timeZone);
  return Transaction.find(
    { shopId, status: { $ne: "reversed" }, confirmedAt: { $gte: start, $lt: end } },
    { confirmedAt: 1, total: 1, totalPaise: 1, subtotalPaise: 1, payments: 1, items: 1, saleNumber: 1 }
  ).lean();
}

/**
 * Per line: what it brought in after its share of the discount, and what it cost (null if unknown).
 */
export function saleLines(sale, productsById) {
  const total = sale.totalPaise ?? Math.round(sale.total * 100);
  const subtotals = sale.items.map((i) => i.subtotalPaise ?? Math.round((i.subtotal ?? 0) * 100));
  const subtotal = subtotals.reduce((a, b) => a + b, 0);
  return sale.items.map((item, at) => {
    const revenue = subtotal > 0 ? Math.round((subtotals[at] * total) / subtotal) : 0;
    const product = productsById.get(item.productId);
    let cost = item.costPaise ?? null;
    if (cost === null && product?.costPricePaise !== null && product?.costPricePaise !== undefined && item.unit) {
      const milli = convertQuantity(item.quantity, item.unit, product.unit);
      if (milli > 0) cost = linePaise(milli, product.costPricePaise);
    }
    return { item, revenue, cost };
  });
}

export async function productsOf(Product, shopId) {
  const products = await Product.find({ shopId }).lean();
  return { products, byId: new Map(products.map((p) => [String(p._id), p])) };
}

/** What to reorder, from the last 30 days of sales and the stock on hand. Explains each suggestion. */
export async function restockAdvice({ Transaction, Product }, shopId, timeZone) {
  const today = getBusinessDate(new Date(), timeZone);
  const [{ products, byId }, sales] = await Promise.all([productsOf(Product, shopId), salesBetween(Transaction, shopId, addDays(today, -(MEASURE_DAYS - 1)), today, timeZone)]);
  const sold = new Map();
  for (const sale of sales) {
    const day = getBusinessDate(sale.confirmedAt, timeZone);
    for (const item of sale.items) {
      const product = byId.get(item.productId);
      const milli = product && item.unit ? convertQuantity(item.quantity, item.unit, product.unit) : null;
      if (!(milli > 0)) continue;
      const entry = sold.get(item.productId) ?? { milli: 0, days: new Set() };
      entry.milli += milli;
      entry.days.add(day);
      sold.set(item.productId, entry);
    }
  }
  const advice = [];
  for (const p of products) {
    if (p.isDeleted || p.status !== "active") continue;
    const history = sold.get(String(p._id));
    const enough = (history?.days.size ?? 0) >= MIN_SELLING_DAYS;
    const perDay = enough ? history.milli / MEASURE_DAYS : 0;
    const daysLeft = perDay > 0 ? Math.floor(p.stockMilli / perDay) : null;
    const low = stockStatus(p) !== "in";
    if (!low && !(daysLeft !== null && daysLeft <= 7)) continue;
    const unit = unitLabel(p.unit, p.customUnit);
    // Enough for two weeks at the recent rate; without a rate, twice the low-stock level.
    const target = perDay > 0 ? perDay * 14 : p.minStockMilli * 2;
    const whole = ["piece", "packet", "bottle", "box", "dozen", "g", "ml"].includes(p.unit);
    const suggestMilli = Math.max(0, whole ? Math.ceil((target - p.stockMilli) / 1000) * 1000 : Math.ceil(target - p.stockMilli));
    const reason =
      daysLeft !== null
        ? `Sold ${fromMilli(history.milli)} ${unit} in ${MEASURE_DAYS} days; about ${daysLeft} ${daysLeft === 1 ? "day" : "days"} of stock left.`
        : `${p.stockMilli <= 0 ? "Out of stock" : "At or below the low-stock level"}. Too few recent sales to estimate how long it lasts.`;
    advice.push({ productId: String(p._id), name: p.name, stock: fromMilli(p.stockMilli), unit, daysLeft, suggested: suggestMilli > 0 ? fromMilli(suggestMilli) : null, reason });
  }
  return advice.sort((a, b) => (a.daysLeft ?? (a.stock <= 0 ? -1 : 999)) - (b.daysLeft ?? (b.stock <= 0 ? -1 : 999)) || a.name.localeCompare(b.name));
}

export async function businessSummary(models, shopId, timeZone, { from, to }) {
  const { Transaction, Product, Expense, Purchase, Customer, Supplier } = models;
  const dateRange = { $gte: from, $lte: to };
  const [sales, { products, byId }, expenses, purchases, customers, suppliers, restock] = await Promise.all([
    salesBetween(Transaction, shopId, from, to, timeZone),
    productsOf(Product, shopId),
    Expense.find({ shopId, status: "active", date: dateRange }).lean(),
    Purchase.find({ shopId, status: "received", purchaseDate: dateRange }).lean(),
    Customer.find({ shopId, balancePaise: { $gt: 0 } }, { balancePaise: 1, name: 1 }).lean(),
    Supplier.find({ shopId, balancePaise: { $gt: 0 } }, { balancePaise: 1, name: 1 }).lean(),
    restockAdvice(models, shopId, timeZone)
  ]);

  const days = new Map(daysIn(from, to).map((date) => [date, { date, revenue: 0, transactions: 0, expenses: 0, purchases: 0 }]));
  const payments = { cash: 0, upi: 0, card: 0, credit: 0, notRecorded: 0 };
  const perProduct = new Map();
  let revenue = 0;
  let costedRevenue = 0;
  let cost = 0;
  for (const sale of sales) {
    const total = sale.totalPaise ?? Math.round(sale.total * 100);
    revenue += total;
    const day = days.get(getBusinessDate(sale.confirmedAt, timeZone));
    if (day) {
      day.revenue += total;
      day.transactions += 1;
    }
    if (sale.payments?.length) for (const p of sale.payments) payments[p.method] += p.amountPaise;
    else payments.notRecorded += total;
    for (const line of saleLines(sale, byId)) {
      const key = `${line.item.productId}|${line.item.unitLabel ?? ""}`;
      const entry = perProduct.get(key) ?? { productId: line.item.productId, name: line.item.productName, unit: line.item.unitLabel ?? "", quantity: 0, revenue: 0 };
      entry.quantity += line.item.quantity;
      entry.revenue += line.revenue;
      perProduct.set(key, entry);
      if (line.cost !== null) {
        costedRevenue += line.revenue;
        cost += line.cost;
      }
    }
  }
  const spent = expenses.reduce((s, e) => s + e.amountPaise, 0);
  for (const e of expenses) if (days.has(e.date)) days.get(e.date).expenses += e.amountPaise;
  const bought = purchases.reduce((s, p) => s + p.totalPaise, 0);
  for (const p of purchases) if (days.has(p.purchaseDate)) days.get(p.purchaseDate).purchases += p.totalPaise;

  const live = products.filter((p) => !p.isDeleted && p.status === "active");
  const soldIds = new Set([...perProduct.values()].map((p) => p.productId));
  let stockValue = 0;
  let withoutCost = 0;
  for (const p of live) {
    if (p.costPricePaise === null || p.costPricePaise === undefined) {
      if (p.stockMilli > 0) withoutCost++;
    } else stockValue += Math.round((p.stockMilli * p.costPricePaise) / 1000);
  }
  const grossProfit = costedRevenue - cost;
  const money = (list) => list.map((x) => ({ ...x, revenue: rupees(x.revenue), quantity: Math.round(x.quantity * 1000) / 1000 }));
  const ranked = [...perProduct.values()].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  const dayRows = [...days.values()].map((d) => ({ ...d, revenue: rupees(d.revenue), expenses: rupees(d.expenses), purchases: rupees(d.purchases) }));

  return {
    from,
    to,
    sales: { revenue: rupees(revenue), transactions: sales.length, averageBill: sales.length ? rupees(Math.round(revenue / sales.length)) : 0 },
    payments: Object.fromEntries(Object.entries(payments).map(([k, v]) => [k, rupees(v)])),
    expenses: rupees(spent),
    purchases: rupees(bought),
    profit: {
      estimatedGross: rupees(grossProfit),
      estimatedAfterExpenses: rupees(grossProfit - spent),
      costOfGoods: rupees(cost),
      // How much of the revenue the estimate covers: 100 means every sold line had a cost.
      coveragePercent: revenue > 0 ? Math.round((costedRevenue * 100) / revenue) : 0
    },
    days: dayRows,
    bestDays: dayRows.filter((d) => d.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 3),
    topProducts: money(ranked.slice(0, 10)),
    // In stock but not sold at all in this period.
    notSelling: live
      .filter((p) => p.stockMilli > 0 && !soldIds.has(String(p._id)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 20)
      .map((p) => ({ name: p.name, stock: fromMilli(p.stockMilli), unit: unitLabel(p.unit, p.customUnit) })),
    inventory: {
      value: rupees(stockValue),
      productsWithoutCost: withoutCost,
      lowStock: live.filter((p) => stockStatus(p) === "low").length,
      outOfStock: live.filter((p) => stockStatus(p) === "out").length,
      // Cost of goods sold in the period compared with the stock held now. Rough by nature.
      turnover: stockValue > 0 && cost > 0 ? Math.round((cost / stockValue) * 100) / 100 : null
    },
    credit: { outstanding: rupees(customers.reduce((s, c) => s + c.balancePaise, 0)), customers: customers.length, top: customers.sort((a, b) => b.balancePaise - a.balancePaise).slice(0, 5).map((c) => ({ name: c.name, amount: rupees(c.balancePaise) })) },
    payables: { amount: rupees(suppliers.reduce((s, c) => s + c.balancePaise, 0)), suppliers: suppliers.length, top: suppliers.sort((a, b) => b.balancePaise - a.balancePaise).slice(0, 5).map((c) => ({ name: c.name, amount: rupees(c.balancePaise) })) },
    restock: restock.slice(0, 20)
  };
}

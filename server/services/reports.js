// Tabular reports. Each answers { title, columns, rows, totals, note } so one screen can show, print
// and export any of them. Everything is limited to one shop.
import { getBusinessDate, localDayRange } from "./businessDay.js";
import { businessSummary, productsOf, restockAdvice, saleLines } from "./insights.js";
import { fromMilli, fromPaise, unitLabel } from "./units.js";

export const ROW_LIMIT = 5000;
const text = (key, label) => ({ key, label });
const money = (key, label) => ({ key, label, money: true });
const number = (key, label) => ({ key, label, number: true });
const total = (rows, key) => Math.round(rows.reduce((s, r) => s + (r[key] || 0), 0) * 100) / 100;

const when = (date, zone) => `${getBusinessDate(date, zone)} ${new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(date)}`;
const between = (zone, from, to) => ({ $gte: localDayRange(from, zone).start, $lt: localDayRange(to, zone).end });
const paidBy = (sale) => (sale.payments?.length ? sale.payments.map((p) => (p.method === "credit" ? "khata" : p.method)).join(" + ") : "not recorded");

const REPORTS = {
  sales: {
    title: "Sales by day",
    period: true,
    async build({ models, shopId, zone, from, to }) {
      const s = await businessSummary(models, shopId, zone, { from, to });
      const rows = s.days.filter((d) => d.transactions > 0).map((d) => ({ date: d.date, bills: d.transactions, sales: d.revenue }));
      return {
        columns: [text("date", "Date"), number("bills", "Bills"), money("sales", "Sales")],
        rows,
        totals: { bills: total(rows, "bills"), sales: total(rows, "sales") },
        note: "Reversed sales are left out. Credit (khata) sales are included."
      };
    }
  },
  transactions: {
    title: "Transactions",
    period: true,
    async build({ models, shopId, zone, from, to }) {
      const docs = await models.Transaction.find({ shopId, confirmedAt: between(zone, from, to) }).sort({ confirmedAt: 1 }).limit(ROW_LIMIT + 1).lean();
      const rows = docs.map((d) => ({
        date: when(d.confirmedAt, zone),
        number: d.saleNumber ?? "(older sale)",
        customer: d.customer?.name ?? "",
        paidBy: paidBy(d),
        status: d.status === "reversed" ? "reversed" : "completed",
        discount: fromPaise(d.discount?.amountPaise ?? 0),
        total: d.total
      }));
      return {
        columns: [text("date", "Date"), text("number", "Receipt"), text("customer", "Customer"), text("paidBy", "Paid by"), text("status", "Status"), money("discount", "Discount"), money("total", "Total")],
        rows,
        totals: { discount: total(rows.filter((r) => r.status !== "reversed"), "discount"), total: total(rows.filter((r) => r.status !== "reversed"), "total") },
        note: "Totals leave out reversed sales."
      };
    }
  },
  products: {
    title: "Product sales",
    period: true,
    async build({ models, shopId, zone, from, to }) {
      const [{ byId }, docs] = await Promise.all([
        productsOf(models.Product, shopId),
        models.Transaction.find({ shopId, status: { $ne: "reversed" }, confirmedAt: between(zone, from, to) }).lean()
      ]);
      const map = new Map();
      for (const sale of docs) {
        for (const line of saleLines(sale, byId)) {
          const key = `${line.item.productId}|${line.item.unitLabel ?? ""}`;
          const row = map.get(key) ?? { product: line.item.productName, unit: line.item.unitLabel ?? "", quantity: 0, sales: 0 };
          row.quantity = Math.round((row.quantity + line.item.quantity) * 1000) / 1000;
          row.sales += line.revenue;
          map.set(key, row);
        }
      }
      const rows = [...map.values()].map((r) => ({ ...r, sales: fromPaise(r.sales) })).sort((a, b) => b.sales - a.sales);
      return { columns: [text("product", "Product"), number("quantity", "Quantity"), text("unit", "Unit"), money("sales", "Sales")], rows, totals: { sales: total(rows, "sales") }, note: "Sales after each bill's discount, shared across its lines." };
    }
  },
  inventory: {
    title: "Inventory",
    async build({ models, shopId }) {
      const { products } = await productsOf(models.Product, shopId);
      const rows = products
        .filter((p) => !p.isDeleted)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({
          product: p.name,
          category: p.category,
          stock: fromMilli(p.stockMilli),
          unit: unitLabel(p.unit, p.customUnit),
          price: fromPaise(p.sellingPricePaise),
          cost: p.costPricePaise === null || p.costPricePaise === undefined ? "" : fromPaise(p.costPricePaise),
          value: p.costPricePaise === null || p.costPricePaise === undefined ? "" : fromPaise(Math.round((p.stockMilli * p.costPricePaise) / 1000))
        }));
      return {
        columns: [text("product", "Product"), text("category", "Category"), number("stock", "Stock"), text("unit", "Unit"), money("price", "Selling price"), money("cost", "Cost"), money("value", "Stock value")],
        rows,
        totals: { value: total(rows, "value") },
        note: "Value uses each product's cost price; products without one are not valued."
      };
    }
  },
  movements: {
    title: "Stock movements",
    period: true,
    async build({ models, shopId, zone, from, to }) {
      const docs = await models.StockMovement.find({ shopId, createdAt: between(zone, from, to) }).sort({ createdAt: 1, seq: 1 }).limit(ROW_LIMIT + 1).lean();
      const rows = docs.map((m) => ({ date: when(m.createdAt, zone), product: m.productName, type: m.type.replace(/_/g, " "), change: fromMilli(m.deltaMilli), after: fromMilli(m.afterMilli), unit: m.unitLabel, reason: m.reason, by: m.userName }));
      return { columns: [text("date", "Date"), text("product", "Product"), text("type", "Type"), number("change", "Change"), number("after", "Stock after"), text("unit", "Unit"), text("reason", "Reason"), text("by", "By")], rows, totals: {} };
    }
  },
  purchases: {
    title: "Purchases",
    period: true,
    async build({ models, shopId, from, to }) {
      const docs = await models.Purchase.find({ shopId, purchaseDate: { $gte: from, $lte: to } }).sort({ purchaseDate: 1 }).limit(ROW_LIMIT + 1).lean();
      const rows = docs.map((p) => ({ date: p.purchaseDate, number: p.number, supplier: p.supplier.name, invoice: p.invoiceNumber, status: p.status, total: fromPaise(p.totalPaise), paid: fromPaise(p.paidPaise) }));
      const live = rows.filter((r) => r.status === "received");
      return { columns: [text("date", "Date"), text("number", "Purchase"), text("supplier", "Supplier"), text("invoice", "Invoice"), text("status", "Status"), money("total", "Total"), money("paid", "Paid on receipt")], rows, totals: { total: total(live, "total"), paid: total(live, "paid") }, note: "Totals leave out reversed purchases." };
    }
  },
  payables: {
    title: "Supplier payables",
    async build({ models, shopId }) {
      const docs = await models.Supplier.find({ shopId, balancePaise: { $ne: 0 } }).sort({ balancePaise: -1 }).lean();
      const rows = docs.map((s) => ({ code: s.code, supplier: s.name, phone: s.phone ?? "", balance: fromPaise(s.balancePaise) }));
      return { columns: [text("code", "Code"), text("supplier", "Supplier"), text("phone", "Phone"), money("balance", "Payable")], rows, totals: { balance: total(rows, "balance") }, note: "A negative amount is owed to the shop by the supplier." };
    }
  },
  khata: {
    title: "Customer khata",
    async build({ models, shopId }) {
      const docs = await models.Customer.find({ shopId, balancePaise: { $ne: 0 } }).sort({ balancePaise: -1 }).lean();
      const rows = docs.map((c) => ({ code: c.code, customer: c.name, phone: c.phone ?? "", balance: fromPaise(c.balancePaise) }));
      return { columns: [text("code", "Code"), text("customer", "Customer"), text("phone", "Phone"), money("balance", "Owes")], rows, totals: { balance: total(rows, "balance") }, note: "A negative amount is an advance the shop owes the customer." };
    }
  },
  expenses: {
    title: "Expenses",
    period: true,
    async build({ models, shopId, from, to }) {
      const docs = await models.Expense.find({ shopId, status: "active", date: { $gte: from, $lte: to } }).sort({ date: 1 }).limit(ROW_LIMIT + 1).lean();
      const rows = docs.map((e) => ({ date: e.date, number: e.number, category: e.category.replace(/_/g, " "), description: e.description, vendor: e.vendorName ?? "", method: e.method, amount: fromPaise(e.amountPaise) }));
      return { columns: [text("date", "Date"), text("number", "No."), text("category", "Category"), text("description", "Description"), text("vendor", "Vendor"), text("method", "Paid by"), money("amount", "Amount")], rows, totals: { amount: total(rows, "amount") }, note: "Cancelled expenses are left out. Stock purchases are not expenses." };
    }
  },
  profit: {
    title: "Estimated profit",
    period: true,
    async build({ models, shopId, zone, from, to }) {
      const s = await businessSummary(models, shopId, zone, { from, to });
      const rows = [
        { item: "Sales after discounts", amount: s.sales.revenue },
        { item: "Estimated cost of goods sold", amount: s.profit.costOfGoods },
        { item: "Estimated gross profit", amount: s.profit.estimatedGross },
        { item: "Expenses", amount: s.expenses },
        { item: "Estimated profit after expenses", amount: s.profit.estimatedAfterExpenses }
      ];
      return {
        columns: [text("item", "Item"), money("amount", "Amount")],
        rows,
        totals: {},
        note: `An estimate, not an accounting profit. Cost is known for ${s.profit.coveragePercent}% of sales; the rest is left out of profit. Older sales use the product's current cost.`
      };
    }
  },
  restock: {
    title: "Restock suggestions",
    async build({ models, shopId, zone }) {
      const advice = await restockAdvice(models, shopId, zone);
      const rows = advice.map((a) => ({ product: a.name, stock: a.stock, unit: a.unit, suggested: a.suggested ?? "", reason: a.reason }));
      return { columns: [text("product", "Product"), number("stock", "In stock"), text("unit", "Unit"), number("suggested", "Suggested to buy"), text("reason", "Why")], rows, totals: {}, note: "Based on the last 30 days. Suggestions aim at about two weeks of stock; use your own judgement for seasons and offers." };
    }
  }
};

export const REPORT_TYPES = Object.keys(REPORTS);
export const reportNeedsPeriod = (type) => Boolean(REPORTS[type].period);

export async function buildReport(type, context, search = "") {
  const definition = REPORTS[type];
  const built = await definition.build(context);
  const truncated = built.rows.length > ROW_LIMIT;
  let rows = built.rows.slice(0, ROW_LIMIT);
  let { totals } = built;
  const needle = search.trim().toLowerCase();
  if (needle) {
    rows = rows.filter((r) => built.columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(needle)));
    // Totals follow what is shown.
    totals = Object.fromEntries(Object.keys(totals).map((key) => [key, total(rows.filter((r) => r.status !== "reversed"), key)]));
  }
  return { title: definition.title, columns: built.columns, rows, totals, note: built.note ?? "", truncated, period: Boolean(definition.period) };
}

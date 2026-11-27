// Ask BolPay: answers questions about the signed-in shop. It is rule-based, not an AI model: the
// question only chooses one of a fixed set of calculations. Nothing in it reaches the database as a
// query or code, and every figure comes from the shop's own records.
import { getBusinessDate } from "./businessDay.js";
import { businessSummary } from "./insights.js";
import { resolvePeriod } from "./period.js";

const rupees = (n) => `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const SUGGESTIONS = [
  "How much did I sell today?",
  "What were my expenses this month?",
  "Which products sell the most?",
  "Which products need restocking?",
  "How much customer credit is outstanding?",
  "How much do I owe suppliers?",
  "What were my best sales days?",
  "What is my estimated profit this month?",
  "Which products are not selling?",
  "Give me a summary of my shop this week"
];

// First match wins, so the more specific questions come first. English, Hinglish and Hindi words.
const INTENTS = [
  ["notSelling", /not (selling|sold)|slow|dead stock|nahi bik|नहीं बिक/],
  ["restock", /restock|re-?order|running (out|low)|low stock|need(s)? (buying|stock)|khatam|mangwa|खत्म|मंगवा/],
  ["payables", /supplier|owe (to )?(my )?(vendor|distributor)|i owe|payable|dena hai|देना/],
  ["credit", /credit|khata|udhaar|udhar|owes? me|outstanding|lena hai|उधार|खाता/],
  ["profit", /profit|margin|earn(ed|ing)?\b|munafa|kamai|कमाई|मुनाफ/],
  ["expenses", /expense|spend|spent|kharch|खर्च/],
  ["bestDays", /best (sales )?days?|busiest|highest sales day/],
  ["topProducts", /(top|best)[ -]?(selling|seller)|sells? the most|most sold|popular|zyada bik|ज़्यादा बिक|ज्यादा बिक/],
  ["summary", /summary|overview|how (is|was) (my )?(shop|business)|report|haal|हाल/],
  ["payments", /cash|upi|card|payment/],
  ["sales", /sale|sell|sold|revenue|business|income|bills?\b|bikri|becha|बिक्री|बेचा/]
];

const PERIODS = [
  ["yesterday", /yesterday|kal\b|कल/],
  ["today", /today|aaj\b|आज/],
  ["lastmonth", /last month|pichhle mahine|पिछले महीने/],
  ["month", /this month|month|mahine|महीन/],
  ["30d", /30 days|thirty days/],
  ["week", /this week/],
  ["7d", /week|7 days|seven days|hafte|हफ्त/]
];

export function understand(question) {
  const q = question.toLowerCase();
  return { intent: INTENTS.find(([, re]) => re.test(q))?.[0] ?? null, range: PERIODS.find(([, re]) => re.test(q))?.[0] ?? null };
}

const list = (items, line, empty) => (items.length ? items.map(line).join("; ") : empty);

export async function answerQuestion(models, shopId, timeZone, question) {
  const { intent, range } = understand(question);
  if (!intent) {
    return {
      understood: false,
      answer: "I can answer questions about sales, profit estimates, expenses, best and slow products, restocking, customer credit and supplier dues. Try one of the suggestions.",
      facts: []
    };
  }
  const today = getBusinessDate(new Date(), timeZone);
  // Without a period named: today for plain sales questions, the last 30 days for patterns.
  const defaults = { sales: "today", payments: "today", expenses: "month", profit: "month", summary: "7d" };
  const period = resolvePeriod({ range: range ?? defaults[intent] ?? "30d" }, today);
  const s = await businessSummary(models, shopId, timeZone, period);
  const label = period.label;
  const fact = (name, value) => ({ label: name, value });
  const respond = (answer, facts = []) => ({ understood: true, answer, facts, period: { from: period.from, to: period.to } });

  switch (intent) {
    case "sales":
      return respond(
        s.sales.transactions ? `You sold ${rupees(s.sales.revenue)} ${label}, in ${plural(s.sales.transactions, "bill")}.` : `No sales are recorded ${label}.`,
        [fact("Sales", rupees(s.sales.revenue)), fact("Bills", String(s.sales.transactions)), fact("Average bill", rupees(s.sales.averageBill))]
      );
    case "payments":
      return respond(
        `Of ${rupees(s.sales.revenue)} sold ${label}:`,
        [fact("Cash", rupees(s.payments.cash)), fact("UPI", rupees(s.payments.upi)), fact("Card", rupees(s.payments.card)), fact("On khata", rupees(s.payments.credit))]
      );
    case "expenses":
      return respond(`Your recorded expenses ${label} are ${rupees(s.expenses)}.`, [fact("Expenses", rupees(s.expenses)), fact("Sales", rupees(s.sales.revenue))]);
    case "profit":
      return respond(
        s.sales.transactions === 0
          ? `No sales are recorded ${label}, so there is no profit to estimate. Expenses were ${rupees(s.expenses)}.`
          : s.profit.coveragePercent === 0
            ? "I cannot estimate profit: the products sold have no cost price. Add cost prices in Inventory."
            : `Estimated profit ${label} is ${rupees(s.profit.estimatedAfterExpenses)} after expenses. It covers ${s.profit.coveragePercent}% of sales, the part with a known cost, and is not an accounting profit.`,
        [fact("Sales", rupees(s.sales.revenue)), fact("Cost of goods (estimate)", rupees(s.profit.costOfGoods)), fact("Gross (estimate)", rupees(s.profit.estimatedGross)), fact("Expenses", rupees(s.expenses))]
      );
    case "topProducts":
      return respond(
        s.topProducts.length ? `Your best sellers by value ${label}:` : `Nothing was sold ${label}.`,
        s.topProducts.slice(0, 5).map((p) => fact(p.name, `${rupees(p.revenue)} (${p.quantity} ${p.unit})`.trim()))
      );
    case "notSelling":
      return respond(
        s.notSelling.length ? `${plural(s.notSelling.length, "product")} in stock had no sale ${label}:` : `Every product in stock sold at least once ${label}.`,
        s.notSelling.slice(0, 10).map((p) => fact(p.name, `${p.stock} ${p.unit} in stock`))
      );
    case "restock":
      return respond(
        s.restock.length ? `${plural(s.restock.length, "product")} to look at:` : "Nothing looks low right now.",
        s.restock.slice(0, 8).map((p) => fact(p.name, p.reason))
      );
    case "credit":
      return respond(
        s.credit.outstanding ? `${plural(s.credit.customers, "customer")} owe you ${rupees(s.credit.outstanding)} in total.` : "No customer owes you money.",
        s.credit.top.map((c) => fact(c.name, rupees(c.amount)))
      );
    case "payables":
      return respond(
        s.payables.amount ? `You owe ${rupees(s.payables.amount)} to ${plural(s.payables.suppliers, "supplier")}.` : "You owe no supplier money.",
        s.payables.top.map((c) => fact(c.name, rupees(c.amount)))
      );
    case "bestDays":
      return respond(list(s.bestDays, (d) => `${d.date}: ${rupees(d.revenue)}`, `No sales are recorded ${label}.`).replace(/^(?=\d)/, `Best days ${label}. `), s.bestDays.map((d) => fact(d.date, rupees(d.revenue))));
    default:
      return respond(`Your shop ${label}: ${rupees(s.sales.revenue)} sales in ${plural(s.sales.transactions, "bill")}, ${rupees(s.expenses)} expenses, ${rupees(s.purchases)} purchases.`, [
        fact("Estimated profit after expenses", s.profit.coveragePercent ? `${rupees(s.profit.estimatedAfterExpenses)} (${s.profit.coveragePercent}% of sales costed)` : "not available"),
        fact("Best seller", s.topProducts[0]?.name ?? "none"),
        fact("To restock", plural(s.restock.length, "product")),
        fact("Customers owe", rupees(s.credit.outstanding)),
        fact("You owe suppliers", rupees(s.payables.amount))
      ]);
  }
}

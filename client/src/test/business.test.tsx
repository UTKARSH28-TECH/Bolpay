// Expenses, analytics, reports, Ask BolPay, corrections and the offline notice. The network is stubbed.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

let App: typeof import("../App.tsx").default;
beforeAll(async () => {
  App = (await import("../App.tsx")).default;
  // Load the lazy pages up front so the first test does not time out compiling them.
  await Promise.all([
    import("../pages/ExpensesPage.tsx"),
    import("../pages/AnalyticsPage.tsx"),
    import("../pages/ReportsPage.tsx"),
    import("../pages/AskPage.tsx"),
    import("../pages/SupplierDetailPage.tsx"),
    import("../pages/StatementPage.tsx")
  ]);
});

const shop = {
  id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "",
  address: { line1: "", line2: "", city: "", state: "", pincode: "" },
  language: "en", currency: "INR", timezone: "Asia/Kolkata"
};
const supplier = { id: "sup1", code: "SUP-0001", name: "Gupta Traders", phone: "", email: "", address: "", gstin: "", notes: "", status: "active", balance: 400, createdAt: "2026-11-01T00:00:00Z" };
const insights = {
  success: true, from: "2026-11-21", to: "2026-11-27",
  sales: { revenue: 210, transactions: 2, averageBill: 105 },
  payments: { cash: 150, upi: 0, card: 0, credit: 60, notRecorded: 0 },
  expenses: 25, purchases: 0,
  profit: { estimatedGross: 60, estimatedAfterExpenses: 35, costOfGoods: 120, coveragePercent: 86 },
  days: [{ date: "2026-11-27", revenue: 210, transactions: 2, expenses: 25, purchases: 0 }],
  bestDays: [], topProducts: [{ productId: "p1", name: "Rice", unit: "kg", quantity: 3, revenue: 180 }], notSelling: [],
  inventory: { value: 280, productsWithoutCost: 1, lowStock: 0, outOfStock: 1, turnover: null },
  credit: { outstanding: 60, customers: 1, top: [] }, payables: { amount: 0, suppliers: 0, top: [] },
  restock: [{ productId: "p2", name: "Soap", stock: 0, unit: "piece", daysLeft: null, suggested: 10, reason: "Out of stock. Too few recent sales to estimate how long it lasts." }]
};

let role: "owner" | "staff";
let sent: Array<{ url: string; method: string; body: any }>;
let expenses: any[];

beforeEach(() => {
  role = "owner";
  sent = [];
  expenses = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, ...(body as object) }) });
    const method = init?.method ?? "GET";
    if (url === "/api/auth/me") return reply({ user: { id: "u1", name: "Asha", email: "a@example.test", role }, shop });
    if (method !== "GET") {
      sent.push({ url, method, body: JSON.parse(String(init!.body)) });
      if (url === "/api/assistant") return reply({ understood: true, answer: "You sold ₹210 today, in 2 bills.", facts: [{ label: "Average bill", value: "₹105" }] });
      return reply({ expense: {}, entry: {} }, 201);
    }
    if (url.startsWith("/api/expenses")) {
      return reply({ expenses, total: expenses.length, page: 1, limit: 20, filteredAmount: 0, byCategory: [], todayAmount: 0, monthAmount: 0, today: "2026-11-27" });
    }
    if (url.startsWith("/api/insights")) return reply(insights);
    if (url.startsWith("/api/reports/")) {
      return reply({
        title: "Sales by day", from: "2026-10-29", to: "2026-11-27", truncated: false, note: "Reversed sales are left out.",
        columns: [{ key: "date", label: "Date" }, { key: "sales", label: "Sales", money: true }],
        rows: [{ date: "2026-11-26", sales: 100 }, { date: "2026-11-27", sales: 210 }],
        totals: { sales: 310 }
      });
    }
    if (url === "/api/assistant") return reply({ mode: "rules", suggestions: ["How much did I sell today?"] });
    if (url.startsWith("/api/suppliers/sup1/statement")) {
      return reply({
        timeZone: "Asia/Kolkata", supplier, from: null, to: null, opening: 0, closing: 400, current: 400,
        totals: { purchases: 200, payments: 50, reversals: 0, refunds: 0, adjustments: 250 },
        entries: [{ id: "e1", type: "adjustment", amount: 250, effect: 250, balanceAfter: 250, reference: "", description: "Opening balance", recordedBy: "Asha", createdAt: "2026-11-27T06:00:00Z" }]
      });
    }
    if (url.startsWith("/api/suppliers/sup1/ledger")) return reply({ entries: [], total: 0, page: 1, limit: 20, timeZone: "Asia/Kolkata" });
    if (url === "/api/suppliers/sup1") return reply({ supplier, timeZone: "Asia/Kolkata" });
    if (url.startsWith("/api/suppliers")) return reply({ suppliers: [supplier], total: 1, page: 1, limit: 50, payable: { amount: 400, suppliers: 1 } });
    return reply({ date: "2026-11-27", summary: { totalSales: 0, transactionCount: 0, averageSale: 0, itemsSold: 0 }, topProducts: [], hourlySales: [], transactions: [] });
  });
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("expenses", () => {
  test("an expense is checked, then sent once with a request id", async () => {
    open("/expenses");
    expect(await screen.findByText("No expenses recorded yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    const save = () => screen.getByRole("button", { name: "Save expense", hidden: true });
    await act(async () => void fireEvent.click(save()));
    expect(screen.getByText("Say what it was for.")).toBeTruthy();
    expect(sent).toHaveLength(0);

    change("Amount (₹)", "120.50");
    change("What was it for", "Tempo hire");
    await act(async () => {
      fireEvent.click(save());
      fireEvent.click(save());
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: "/api/expenses", method: "POST", body: { amount: 120.5, description: "Tempo hire", date: "2026-11-27", method: "cash", category: "other" } });
    expect(sent[0].body.requestId.length).toBeGreaterThan(7);
  });

  test("staff are told it is for the owner", async () => {
    role = "staff";
    open("/expenses");
    expect(await screen.findByText("For the shop owner")).toBeTruthy();
  });
});

describe("analytics and reports", () => {
  test("shows period figures and says the profit is an estimate", async () => {
    open("/analytics");
    expect(await screen.findByText(/It is not an accounting profit/)).toBeTruthy();
    expect(screen.getByText(/A cost is known for 86% of sales/)).toBeTruthy();
    expect(screen.getByText("Not enough data")).toBeTruthy();
  });

  test("staff see today only, not cost or profit", async () => {
    role = "staff";
    open("/analytics");
    expect(await screen.findByText("Today's revenue")).toBeTruthy();
    expect(screen.queryByText(/Estimated profit/)).toBeNull();
  });

  test("a report is searched and its totals follow the search", async () => {
    open("/reports");
    const table = await screen.findByRole("table", { name: "Sales by day" });
    expect(within(table).getByText("₹310")).toBeTruthy();
    change("Search this report", "11-27");
    expect(within(table).queryByText("2026-11-26")).toBeNull();
    expect(within(table).getAllByText("₹210")).toHaveLength(2);
  });
});

describe("Ask BolPay", () => {
  test("says how it answers, and shows the answer to a suggested question", async () => {
    open("/ask");
    expect(await screen.findByText(/No outside AI service is used/)).toBeTruthy();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "How much did I sell today?" })));
    expect(await screen.findByText("You sold ₹210 today, in 2 bills.")).toBeTruthy();
    expect(sent[0].body).toEqual({ question: "How much did I sell today?" });
  });
});

describe("supplier accounts", () => {
  test("a correction needs an amount and a reason, and is sent once", async () => {
    open("/suppliers/sup1");
    fireEvent.click(await screen.findByRole("button", { name: "Correct balance" }));
    const add = () => screen.getByRole("button", { name: "Add correction", hidden: true }) as HTMLButtonElement;
    expect(add().disabled).toBe(true);
    change("Amount (₹)", "50");
    change("Reason", "Paid twice by mistake");
    change("Change", "decrease");
    await act(async () => {
      fireEvent.click(add());
      fireEvent.click(add());
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: "/api/suppliers/sup1/adjustments", body: { direction: "decrease", amount: 50, reason: "Paid twice by mistake" } });
  });

  test("the statement shows corrections with their reason", async () => {
    open("/suppliers/sup1/statement");
    const sheet = within(await screen.findByRole("article", { name: "Statement" }));
    expect(sheet.getByText("Supplier account statement")).toBeTruthy();
    expect(sheet.getByText("Opening balance")).toBeTruthy();
    expect(sheet.getAllByText("To pay ₹400")).toHaveLength(2); // for the period, and today
  });
});

describe("offline", () => {
  test("a notice appears without a network and nothing is queued", async () => {
    open("/expenses");
    await screen.findByText("No expenses recorded yet");
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(screen.getByText(/You are offline/)).toBeTruthy();
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByText(/You are offline/)).toBeNull();
    online.mockRestore();
  });
});

// Customer, khata, statement and credit checkout screens against a faked server.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";
import { checkoutView, emptyCheckout } from "../checkout/checkout.ts";
import { toCsv } from "../lib/csv.ts";

const ravi = () => ({ id: "c1", code: "C-0001", name: "Ravi Kumar", phone: "9876543210", address: "Gali 3", notes: "", status: "active", balance: 500, createdAt: "2026-11-01T00:00:00.000Z" });
const entry = (over: object) => ({
  id: "e1", type: "credit_sale", amount: 500, effect: 500, balanceAfter: 500, reference: "", description: "", recordedBy: "Asha", createdAt: "2026-11-26T10:00:00.000Z", saleId: "s1", saleNumber: "S-000001", ...over
});
const product = { id: "p1", name: "Rice", aliases: ["rice"], sku: "", barcode: "", unit: "packet", customUnit: "", unitLabel: "packet", sellingPrice: 100, stock: 50 };

let role: string;
let customer: ReturnType<typeof ravi>;
let entries: any[];
let calls: string[];
let posts: Array<{ url: string; method: string; body: any }>;
let postReply: { status: number; body: any } | null;

beforeAll(async () => {
  await Promise.all([
    import("../pages/CustomersPage.tsx"),
    import("../pages/CustomerDetailPage.tsx"),
    import("../pages/StatementPage.tsx"),
    import("../pages/PaymentSlipPage.tsx"),
    import("../pages/VoicePosPage.tsx")
  ]);
});

beforeEach(() => {
  role = "owner";
  customer = ravi();
  entries = [entry({})];
  calls = [];
  posts = [];
  postReply = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    const method = init?.method ?? "GET";
    if (url === "/api/auth/me") {
      return reply(200, {
        success: true,
        user: { id: "u1", name: "Asha", email: "a@example.test", role },
        shop: { id: "sh1", name: "Sharma Store", category: "kirana", phone: "", email: "", address: { line1: "", line2: "", city: "", state: "", pincode: "" }, language: "en", currency: "INR", timezone: "Asia/Kolkata" }
      });
    }
    if (method !== "GET") {
      const body = JSON.parse(String(init!.body));
      posts.push({ url, method, body });
      if (postReply) return reply(postReply.status, postReply.body);
      if (url === "/api/customers") return reply(201, { success: true, customer: { ...ravi(), id: "c2", code: "C-0002", name: body.name, phone: body.phone, balance: 0 } });
      if (url.endsWith("/repayments") || url.endsWith("/balance-refunds")) {
        const back = url.endsWith("/balance-refunds");
        customer = { ...customer, balance: customer.balance + (back ? body.amount : -body.amount) };
        const made = entry({ id: "e9", type: back ? "balance_refund" : "repayment", saleId: undefined, number: "P-000001", method: body.method, amount: body.amount, effect: back ? body.amount : -body.amount, balanceAfter: customer.balance });
        entries = [made, ...entries];
        return reply(201, { success: true, entry: made, customer });
      }
      if (url === "/api/transactions") return reply(201, { success: true, transaction: { _id: "s2", saleNumber: "S-000002", total: body.payments.reduce((s: number, p: any) => s + p.amount, 0) } });
      customer = { ...customer, ...body };
      return reply(200, { success: true, customer });
    }
    calls.push(url);
    if (url === "/api/products/catalogue") return reply(200, { success: true, products: [product] });
    if (url.startsWith("/api/customers?") || url === "/api/customers") {
      const q = new URLSearchParams(url.split("?")[1]).get("q") ?? "";
      const found = customer.name.toLowerCase().includes(q.toLowerCase()) ? [customer] : [];
      return reply(200, { success: true, customers: found, total: found.length, page: 1, limit: 20, outstanding: { amount: 500, customers: 1 } });
    }
    if (url.startsWith("/api/customers/c1/statement")) {
      return reply(200, {
        success: true,
        timeZone: "Asia/Kolkata",
        customer,
        from: null,
        to: null,
        opening: 100,
        entries: [entry({ balanceAfter: 600 }), entry({ id: "e2", type: "repayment", saleId: undefined, saleNumber: undefined, number: "P-000003", effect: -100, amount: 100, balanceAfter: 500 })],
        totals: { creditSales: 500, repayments: 100, reversals: 0, refunds: 0 },
        closing: 500,
        current: 500
      });
    }
    if (url.startsWith("/api/customers/c1/ledger/")) return reply(200, { success: true, timeZone: "Asia/Kolkata", customer, entry: entry({ type: "repayment", number: "P-000001", method: "upi", reference: "txn-9", amount: 200, effect: -200, balanceAfter: 300, saleId: undefined }) });
    if (url.startsWith("/api/customers/c1/ledger")) {
      const type = new URLSearchParams(url.split("?")[1]).get("type");
      const shown = entries.filter((e) => !type || e.type === type);
      return reply(200, { success: true, entries: shown, total: shown.length, page: 1, limit: 20, timeZone: "Asia/Kolkata" });
    }
    if (url === "/api/customers/c1") return reply(200, { success: true, timeZone: "Asia/Kolkata", customer });
    if (url.startsWith("/api/transactions/history")) {
      return reply(200, { success: true, timeZone: "Asia/Kolkata", total: 1, page: 1, limit: 20, sales: [{ id: "s1", saleNumber: "S-000001", confirmedAt: "2026-11-26T10:00:00.000Z", total: 500, discount: 0, payments: [{ method: "credit", amount: 500 }], status: "completed", beforeCheckout: false, refunded: 0, itemCount: 1, itemNames: ["Rice"] }] });
    }
    return reply(200, { success: true, transactions: [], timeZone: "Asia/Kolkata" });
  });
});

const open = async (path: string) => {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
  await screen.findByRole("heading", { level: 1 });
  return view;
};
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const dialog = () => within(screen.getByRole("dialog", { name: /payment from|return money|add customer|edit|deactivate/i }));
const bill = async (text = "3 rice") => {
  await open("/pos");
  const box = await screen.findByLabelText("Type instead");
  fireEvent.change(box, { target: { value: text } });
  await act(async () => void fireEvent.submit(box.closest("form")!));
};
const chooseRavi = async () => {
  type("Customer (optional)", "ravi");
  const list = await screen.findByRole("list", { name: "Matching customers" });
  await act(async () => void fireEvent.click(within(list).getByRole("button")));
};
const saveButton = () => screen.getByRole("button", { name: "Confirm & Save Sale" }) as HTMLButtonElement;
const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));

describe("arithmetic and files", () => {
  test("credit needs a chosen customer and is sent as its own payment", () => {
    const view = (over: object) => checkoutView(100_000, { ...emptyCheckout(), ...over });
    expect(view({ mode: "credit" }).paymentProblem).toBe("Choose a customer to put this on the khata.");
    const customer = { id: "c1", name: "Ravi", code: "C-0001", balance: 0 };
    const split = view({ mode: "split", customer, split: { cash: "300", upi: "200", card: "", credit: "500" }, upiReceivedPaise: 20_000 });
    expect([split.paymentProblem, split.creditPaise]).toEqual(["", 50_000]);
    expect(split.payments).toEqual([{ method: "cash", amount: 300 }, { method: "upi", amount: 200, received: true }, { method: "credit", amount: 500 }]);
  });

  test("CSV cells cannot start a spreadsheet formula", () => {
    expect(toCsv([["=1+1", "+91", "-2", "@x", 'a "b", c', -500]])).toBe(`'=1+1,'+91,'-2,'@x,"a ""b"", c",-500`);
  });
});

describe("credit at checkout", () => {
  test("an ordinary cash sale needs no customer", async () => {
    await bill();
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts[0].body).not.toHaveProperty("customerId");
  });

  test("selling on khata needs a customer and shows the new balance", async () => {
    await bill();
    choose("Khata");
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByText("Choose a customer to put this on the khata.")).toBeTruthy();
    await chooseRavi();
    expect(calls.some((c) => c.startsWith("/api/customers?q=ravi"))).toBe(true);
    expect(screen.getByText("₹300 goes on the khata. After this sale: Owes ₹800")).toBeTruthy();
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts[0].body).toMatchObject({ customerId: "c1", payments: [{ method: "credit", amount: 300 }] });
  });

  test("part can be paid now and the rest put on the khata", async () => {
    await bill("10 rice");
    await chooseRavi();
    choose("Split");
    type("Cash (₹)", "300");
    type("Card (₹)", "200");
    type("Khata (₹)", "500");
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts[0].body.payments).toEqual([{ method: "cash", amount: 300 }, { method: "card", amount: 200 }, { method: "credit", amount: 500 }]);
  });

  test("a customer can be added while billing; the next bill starts without one", async () => {
    await bill();
    await press("New customer");
    type("Name", "Meena");
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add customer" })));
    expect(await screen.findByRole("button", { name: "Remove customer Meena" })).toBeTruthy();
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts.at(-1)!.body.customerId).toBe("c2");
    await press("New Sale");
    const box = screen.getByLabelText("Type instead");
    fireEvent.change(box, { target: { value: "1 rice" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect((screen.getByLabelText("Customer (optional)") as HTMLInputElement).value).toBe("");
  });
});

describe("customers", () => {
  test("the list shows balances and the total outstanding, and filters", async () => {
    await open("/customers");
    expect(await screen.findByRole("link", { name: "Ravi Kumar, Owes ₹500" })).toBeTruthy();
    expect(screen.getByText("Customers who owe")).toBeTruthy();
    await press("Owing money");
    expect(calls.at(-1)).toContain("due=true");
    await act(async () => type("Search customers", "zzz"));
    expect(await screen.findByText("No customer found")).toBeTruthy();
  });

  test("a customer needs a name; a duplicate phone is explained", async () => {
    await open("/customers");
    await press("Add customer");
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add customer" })));
    expect(screen.getByText("Enter the customer's name (at least 2 characters).")).toBeTruthy();
    expect(posts).toHaveLength(0);
    type("Name", "Meena");
    postReply = { status: 409, body: { success: false, error: "Ravi Kumar (C-0001) already has this phone number.", fields: { phone: "Already used by another customer." } } };
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add customer" })));
    expect(await screen.findByText("Already used by another customer.")).toBeTruthy();
  });

  test("shows the khata ledger, purchases and payments", async () => {
    await open("/customers/c1");
    const ledger = within(await screen.findByRole("table", { name: "Khata ledger" }));
    expect(ledger.getByText("Credit sale")).toBeTruthy();
    expect(ledger.getByText("+₹500")).toBeTruthy();
    expect(screen.getByText("Owes ₹500")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Statement" }).getAttribute("href")).toBe("/customers/c1/statement");
    await press("Purchases");
    expect(await screen.findByRole("list", { name: "Purchases" })).toBeTruthy();
    expect(calls.at(-1)).toContain("customer=c1");
    await press("Payments received");
    expect(await screen.findByText("No payments recorded")).toBeTruthy();
  });

  test("a payment is limited to what is owed, confirmed, and offers a printout", async () => {
    await open("/customers/c1");
    await press("Record payment");
    expect((screen.getByLabelText("Amount received (₹)") as HTMLInputElement).value).toBe("500");
    const record = () => dialog().getByRole("button", { name: "Record payment" }) as HTMLButtonElement;
    expect(record().disabled).toBe(true);
    fireEvent.click(dialog().getByRole("checkbox"));
    type("Amount received (₹)", "500.01");
    expect(screen.getByText("At most ₹500.")).toBeTruthy();
    expect(record().disabled).toBe(true);
    type("Amount received (₹)", "200");
    type("How", "upi");
    await act(async () => {
      fireEvent.click(record());
      fireEvent.click(record());
    });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ url: "/api/customers/c1/repayments", body: { method: "upi", amount: 200, reference: "" } });
    expect(await screen.findByText("P-000001: ₹200 recorded.")).toBeTruthy();
    expect(await screen.findByText("Owes ₹300")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Print confirmation" }).getAttribute("href")).toBe("/customers/c1/payments/e9");
  });

  test("a failed payment can be retried with the same request id", async () => {
    await open("/customers/c1");
    await press("Record payment");
    fireEvent.click(dialog().getByRole("checkbox"));
    postReply = { status: 503, body: { success: false, error: "Database is unavailable. Please try again shortly." } };
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Record payment" })));
    expect(await screen.findByText("Database is unavailable. Please try again shortly.")).toBeTruthy();
    postReply = null;
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Record payment" })));
    expect(posts[1].body.requestId).toBe(posts[0].body.requestId);
  });

  test("an advance is shown, and only the owner can return it", async () => {
    customer = { ...ravi(), balance: -150 };
    await open("/customers/c1");
    expect(await screen.findByText("Advance ₹150")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Record payment" })).toBeNull();
    await press("Return money");
    fireEvent.click(dialog().getByRole("checkbox"));
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Record return" })));
    expect(posts[0]).toMatchObject({ url: "/api/customers/c1/balance-refunds", body: { amount: 150 } });
  });

  test("staff cannot deactivate or return money", async () => {
    role = "staff";
    customer = { ...ravi(), balance: -150 };
    await open("/customers/c1");
    await screen.findByText("Advance ₹150");
    expect(screen.queryByRole("button", { name: "Return money" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Deactivate" })).toBeNull();
  });

  test("deactivating asks first", async () => {
    await open("/customers/c1");
    await screen.findByRole("table", { name: "Khata ledger" });
    await press("Deactivate");
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Deactivate" })));
    expect(posts[0]).toMatchObject({ method: "PUT", body: { status: "inactive", name: "Ravi Kumar" } });
  });
});

describe("statement and confirmation", () => {
  test("shows previous balance, entries, running balance and totals; asks for a period", async () => {
    window.print = vi.fn();
    await open("/customers/c1/statement");
    const sheet = within(await screen.findByRole("article", { name: "Statement" }));
    for (const text of ["Previous balance", "₹100", "Credit sale", "S-000001", "Payment received", "P-000003", "−₹100", "₹600", "Balance today", "Owes ₹500"]) {
      expect(sheet.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    }
    await press("Print");
    expect(window.print).toHaveBeenCalled();
    await act(async () => type("From", "2026-11-01"));
    expect(calls.at(-1)).toBe("/api/customers/c1/statement?from=2026-11-01");
    await act(async () => type("To", "2026-10-01"));
    expect(screen.getByText("The end date is before the start date.")).toBeTruthy();
  });

  test("a payment confirmation does not claim verification", async () => {
    await open("/customers/c1/payments/e1");
    const slip = within(await screen.findByRole("article", { name: "Payment confirmation" }));
    for (const text of ["P-000001", "₹200", "UPI", "txn-9", "Owes ₹300"]) expect(slip.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    expect(slip.getByText(/has not checked this with a bank/)).toBeTruthy();
  });
});

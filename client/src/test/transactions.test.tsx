// Transactions, Recall, sale details, reversal and refund screens against a faked server.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";

const row = (n: number, over: object = {}) => ({
  id: `s${n}`,
  saleNumber: `S-00000${n}`,
  confirmedAt: "2026-11-26T10:00:00.000Z",
  total: 42,
  discount: 0,
  payments: [{ method: "cash", amount: 42 }],
  status: "completed",
  beforeCheckout: false,
  refunded: 0,
  itemCount: 1,
  itemNames: ["Maggi"],
  ...over
});

const baseSale = () => ({
  _id: "s1",
  saleNumber: "S-000001",
  status: "completed" as string | undefined,
  confirmedAt: "2026-11-26T10:00:00.000Z",
  items: [{ productId: "p1", productName: "Maggi", quantity: 3, unitPrice: 14, subtotal: 42, unitLabel: "packet" }],
  subtotalPaise: 4200,
  discount: { type: "amount", value: 2, amountPaise: 200 },
  totalPaise: 4000,
  total: 40,
  payments: [{ method: "upi", amountPaise: 4000, reference: "txn-1", status: "marked_received" }],
  soldBy: { name: "Asha" },
  shop: { name: "Sharma Store", phone: "", address: {} }
});
const movement = (type: string, change: number, after: number) => ({
  id: `${type}-1`, productId: "p1", productName: "Maggi", unitLabel: "packet", type, change, before: after - change, after, reason: "", userName: "Asha", createdAt: "2026-11-26T10:00:00.000Z"
});

let role: string;
let rows: any[];
let total: number;
let queries: URLSearchParams[];
let sale: any;
let movements: any[];
let posts: Array<{ url: string; body: any }>;
let listFails: boolean;
let actionReply: { status: number; body: any } | null;

beforeAll(async () => {
  await Promise.all([import("../pages/TransactionsPage.tsx"), import("../pages/TransactionDetailPage.tsx"), import("../pages/ReceiptPage.tsx")]);
});

beforeEach(() => {
  role = "owner";
  rows = [row(2, { payments: [{ method: "cash", amount: 20 }, { method: "upi", amount: 22 }], discount: 3 }), row(1, { status: "reversed", refunded: 10 })];
  total = 2;
  queries = [];
  sale = baseSale();
  movements = [movement("sale", -3, 7)];
  posts = [];
  listFails = false;
  actionReply = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (url === "/api/auth/me") {
      return reply(200, {
        success: true,
        user: { id: "u1", name: "Asha", email: "a@example.test", role },
        shop: { id: "sh1", name: "Sharma Store", category: "kirana", phone: "", email: "", address: { line1: "", line2: "", city: "", state: "", pincode: "" }, language: "en", currency: "INR", timezone: "Asia/Kolkata" }
      });
    }
    if (url.startsWith("/api/transactions/history")) {
      queries.push(new URLSearchParams(url.split("?")[1]));
      if (listFails) return reply(503, { success: false, error: "down" });
      return reply(200, { success: true, sales: rows, total, page: Number(queries.at(-1)!.get("page")), limit: Number(queries.at(-1)!.get("limit")), timeZone: "Asia/Kolkata" });
    }
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      posts.push({ url, body });
      if (actionReply) return reply(actionReply.status, actionReply.body);
      if (url.endsWith("/reversal")) {
        sale = { ...sale, status: "reversed", reversal: { reason: body.reason, reversedAt: "2026-11-27T09:00:00.000Z", reversedBy: { name: "Asha" } } };
        movements = [...movements, movement("sale_reversal", 3, 10)];
      } else {
        sale = {
          ...sale,
          refundedPaise: (sale.refundedPaise ?? 0) + body.amount * 100,
          refunds: [...(sale.refunds ?? []), { _id: `r${posts.length}`, method: body.method, amountPaise: body.amount * 100, reference: body.reference, recordedAt: "2026-11-27T09:05:00.000Z", recordedBy: { name: "Asha" } }]
        };
      }
      return reply(201, { success: true, transaction: sale });
    }
    if (url === "/api/transactions/s1") {
      return reply(200, { success: true, timeZone: "Asia/Kolkata", transaction: sale, movements, reversible: sale.status === "completed", ...(!sale.status && { reversalBlocked: "This sale was recorded before checkout existed." }) });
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
const press = (name: string | RegExp, within_ = screen as Pick<typeof screen, "getByRole">) => act(async () => void fireEvent.click(within_.getByRole("button", { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const last = () => Object.fromEntries(queries.at(-1)!);
const sales = async () => within(await screen.findByRole("list", { name: "Sales" }));
const dialog = () => within(screen.getByRole("dialog", { name: /sale|refund/i }));

describe("transactions list", () => {
  test("shows number, amount, discount, payment and status", async () => {
    await open("/transactions");
    const list = await sales();
    expect(list.getByRole("link", { name: "S-000002, ₹42" }).getAttribute("href")).toBe("/transactions/s2");
    for (const text of [/Split: Cash \+ UPI/, "Discount ₹3", "Completed", "Reversed", "Refunded ₹10"]) expect(list.getByText(text)).toBeTruthy();
    expect(last()).toEqual({ page: "1", limit: "20" });
  });

  test("filters are sent to the server", async () => {
    await open("/transactions");
    await sales();
    type("Receipt number", "12");
    type("Bill amount (₹)", "58.50");
    await press("Find");
    expect(last()).toEqual({ number: "12", amount: "58.50", page: "1", limit: "20" });
    await act(async () => type("Payment method", "split"));
    await act(async () => type("Status", "reversed"));
    await act(async () => type("From date", "2026-11-01"));
    await act(async () => type("To date", "2026-11-26"));
    expect(last()).toMatchObject({ method: "split", status: "reversed", from: "2026-11-01", to: "2026-11-26", number: "12" });
    await press("Clear filters");
    expect(last()).toEqual({ page: "1", limit: "20" });
  });

  test("a badly typed number or amount is explained and not sent", async () => {
    await open("/transactions");
    await sales();
    const asked = queries.length;
    type("Receipt number", "abc");
    type("Bill amount (₹)", "1.234");
    await press("Find");
    expect(screen.getByText("Like S-000012 or 12.")).toBeTruthy();
    expect(screen.getByText("Like 58.50.")).toBeTruthy();
    expect(queries.length).toBe(asked);
  });

  test("pages through results", async () => {
    total = 45;
    await open("/transactions");
    expect(await screen.findByText("Showing 1–20 of 45")).toBeTruthy();
    await press("Next");
    expect(last().page).toBe("2");
    expect(await screen.findByText("Showing 21–40 of 45")).toBeTruthy();
  });

  test("empty, no match and failure are different messages", async () => {
    rows = [];
    total = 0;
    await open("/transactions");
    expect(await screen.findByText("No sales saved yet")).toBeTruthy();
    await press("Today");
    expect(await screen.findByText("No bills match")).toBeTruthy();
    expect(last().from).toBe(last().to);
    listFails = true;
    await press("Yesterday");
    expect(await screen.findByText("Unable to load transactions.")).toBeTruthy();
  });
});

describe("BolPay Recall", () => {
  test("offers the quick ways to find a bill, with the latest ones ready", async () => {
    await open("/recall");
    await sales();
    expect(screen.getByRole("heading", { name: "BolPay Recall" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recent bills" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Receipt number"));
    expect(screen.queryByLabelText("Payment method")).toBeNull();
    expect(last()).toEqual({ page: "1", limit: "10" });
    type("Bill amount (₹)", "42");
    await act(async () => void fireEvent.submit(screen.getByLabelText("Bill amount (₹)").closest("form")!));
    expect(last()).toMatchObject({ amount: "42" });
  });
});

describe("sale details", () => {
  test("shows items, amounts, payment, stock records and the receipt link", async () => {
    await open("/transactions/s1");
    expect(await screen.findByRole("heading", { name: "S-000001" })).toBeTruthy();
    for (const text of ["3 packet", "₹14", "Subtotal", "− ₹2", "Final amount", "UPI · marked received", "Ref: txn-1", "-3 packet"]) {
      expect(screen.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByRole("link", { name: "Print receipt" }).getAttribute("href")).toBe("/receipts/s1");
    expect(screen.queryByRole("button", { name: "Record refund" })).toBeNull();
  });

  test("reversing needs a reason and a confirmation, and says money is not refunded", async () => {
    await open("/transactions/s1");
    await press("Reverse sale");
    expect(dialog().getByText("This does not refund any money.")).toBeTruthy();
    const confirm = () => dialog().getByRole("button", { name: "Reverse sale" }) as HTMLButtonElement;
    expect(confirm().disabled).toBe(true);
    type("Reason", "Wrong item");
    expect(confirm().disabled).toBe(true);
    fireEvent.click(dialog().getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(confirm());
    });
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("/api/transactions/s1/reversal");
    expect(posts[0].body).toMatchObject({ reason: "Wrong item" });
    expect(posts[0].body.requestId.length).toBeGreaterThanOrEqual(8);
    const banner = within(await screen.findByRole("region", { name: "Reversal" }));
    expect(banner.getByText("Reason: Wrong item")).toBeTruthy();
    expect(banner.getByText("₹40 has not been recorded as refunded.")).toBeTruthy();
    expect(screen.getByText("+3 packet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reverse sale" })).toBeNull();
  });

  test("a failed reversal keeps the dialog and sends the same request id again", async () => {
    await open("/transactions/s1");
    await press("Reverse sale");
    type("Reason", "Wrong item");
    fireEvent.click(dialog().getByRole("checkbox"));
    actionReply = { status: 503, body: { success: false, error: "Database is unavailable. Please try again shortly." } };
    await press("Reverse sale", dialog());
    expect(await screen.findByText("Database is unavailable. Please try again shortly.")).toBeTruthy();
    actionReply = null;
    await press("Reverse sale", dialog());
    expect(posts.map((p) => p.body.requestId)).toEqual([posts[0].body.requestId, posts[0].body.requestId]);
  });

  test("a refund is limited to what is left, confirmed, and shown as recorded only", async () => {
    sale = { ...sale, status: "reversed", reversal: { reason: "x y z", reversedAt: "2026-11-27T09:00:00.000Z" } };
    await open("/transactions/s1");
    await press("Record refund");
    expect((screen.getByLabelText("Refunded by") as HTMLSelectElement).value).toBe("upi");
    expect((screen.getByLabelText("Refund amount (₹)") as HTMLInputElement).value).toBe("40");
    const confirm = () => dialog().getByRole("button", { name: "Record refund" }) as HTMLButtonElement;
    fireEvent.click(dialog().getByRole("checkbox"));
    type("Refund amount (₹)", "40.01");
    expect(screen.getByText("At most ₹40 is left to refund.")).toBeTruthy();
    expect(confirm().disabled).toBe(true);
    type("Refund amount (₹)", "15");
    type("Refunded by", "cash");
    await act(async () => void fireEvent.click(confirm()));
    expect(posts[0].body).toMatchObject({ method: "cash", amount: 15, reference: "" });
    const recorded = within(await screen.findByRole("list", { name: "Refunds recorded" }));
    expect(recorded.getByText("₹15")).toBeTruthy();
    expect(screen.getByText("₹25 has not been recorded as refunded.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/refund(ed)? verified|verified refund/i);
  });

  test("staff can look but not reverse or refund", async () => {
    role = "staff";
    await open("/transactions/s1");
    expect(await screen.findByText("Only the owner can reverse a sale.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reverse sale" })).toBeNull();
  });

  test("an older record is shown as such and cannot be reversed", async () => {
    sale = { _id: "s1", confirmedAt: "2026-01-05T10:00:00.000Z", total: 10, items: [{ productId: "tea", productName: "Tea", quantity: 1, unitPrice: 10, subtotal: 10 }] };
    movements = [];
    await open("/transactions/s1");
    expect(await screen.findByText("This sale was recorded before checkout existed.")).toBeTruthy();
    expect(screen.getByText("Older record")).toBeTruthy();
    expect(screen.getByText("No payment was recorded for this older sale.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reverse sale" })).toBeNull();
  });

  test("the reprinted receipt of a reversed sale says so", async () => {
    sale = { ...sale, status: "reversed", reversal: { reason: "Returned", reversedAt: "2026-11-27T09:00:00.000Z" } };
    await open("/receipts/s1");
    const note = within(await screen.findByRole("note"));
    expect(note.getByText("SALE REVERSED")).toBeTruthy();
    expect(note.getByText("No refund recorded.")).toBeTruthy();
  });
});

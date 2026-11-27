// Supplier and purchase screens against a faked server.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";
import { purchaseUnits, purchaseView, type DraftLine } from "../purchasing/calc.ts";

const gupta = () => ({ id: "s1", code: "SUP-0001", name: "Gupta Traders", phone: "9876500000", email: "", address: "", gstin: "", notes: "", status: "active", balance: 600, createdAt: "2026-11-01T00:00:00.000Z" });
const product = (id: string, name: string, unit: string) => ({ id, name, aliases: [], sku: "", barcode: "", unit, customUnit: "", unitLabel: unit, sellingPrice: 60, stock: 10 });
const entry = (over: object) => ({ id: "e1", type: "purchase", amount: 1100, effect: 1100, balanceAfter: 1100, purchaseId: "p1", purchaseNumber: "PUR-000001", reference: "", description: "", recordedBy: "Asha", createdAt: "2026-11-26T10:00:00.000Z", ...over });
const row = { id: "p1", number: "PUR-000001", supplierId: "s1", supplierName: "Gupta Traders", invoiceNumber: "INV-7", purchaseDate: "2026-11-20", total: 1100, paid: 500, payable: 600, status: "received", itemCount: 2 };
const full = () => ({
  ...row,
  supplier: { id: "s1", code: "SUP-0001", name: "Gupta Traders", phone: "", gstin: "10ABCDE1234F1Z5" },
  items: [{ productId: "r", productName: "Rice", quantity: 25, unit: "kg", unitLabel: "kg", unitCost: 42.5, subtotal: 1062.5, stockQuantity: 25, stockUnitLabel: "kg" }],
  subtotal: 1116.5,
  discount: { type: "amount", value: 16.5, amount: 16.5 },
  payments: [{ method: "cash", amount: 500, reference: "" }],
  notes: "",
  createdBy: "Asha",
  createdAt: "2026-11-20T10:00:00.000Z",
  reversal: null as null | object
});

let role: string;
let supplier: ReturnType<typeof gupta>;
let purchase: ReturnType<typeof full>;
let blocked: string;
let calls: string[];
let posts: Array<{ url: string; method: string; body: any }>;
let postReply: { status: number; body: any } | null;

beforeAll(async () => {
  await Promise.all([
    import("../pages/SuppliersPage.tsx"),
    import("../pages/SupplierDetailPage.tsx"),
    import("../pages/PurchasesPage.tsx"),
    import("../pages/NewPurchasePage.tsx"),
    import("../pages/PurchaseDetailPage.tsx"),
    import("../pages/PurchaseSlipPages.tsx")
  ]);
});

beforeEach(() => {
  role = "owner";
  supplier = gupta();
  purchase = full();
  blocked = "";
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
      if (url === "/api/purchases") return reply(201, { success: true, purchase: purchase });
      if (url.endsWith("/reversal")) {
        purchase = { ...purchase, status: "reversed", reversal: { reason: body.reason, reversedAt: "2026-11-27T09:00:00.000Z", reversedBy: "Asha" } };
        return reply(201, { success: true, purchase });
      }
      if (url === "/api/suppliers") return reply(201, { success: true, supplier: { ...gupta(), id: "s2", code: "SUP-0002", name: body.name, balance: 0 } });
      if (url.endsWith("/payments") || url.endsWith("/refunds-received")) {
        const back = url.endsWith("/refunds-received");
        supplier = { ...supplier, balance: supplier.balance + (back ? body.amount : -body.amount) };
        return reply(201, { success: true, entry: entry({ id: "e9", type: back ? "refund_received" : "payment", number: "SP-000001", amount: body.amount }), supplier });
      }
      supplier = { ...supplier, ...body };
      return reply(200, { success: true, supplier });
    }
    calls.push(url);
    if (url === "/api/products/catalogue") return reply(200, { success: true, products: [product("r", "Rice", "kg"), product("o", "Soap", "piece")] });
    if (url.startsWith("/api/suppliers/s1/ledger/")) return reply(200, { success: true, timeZone: "Asia/Kolkata", supplier, entry: entry({ type: "payment", number: "SP-000001", method: "bank", reference: "neft-9", amount: 200, balanceAfter: 400 }) });
    if (url.startsWith("/api/suppliers/s1/ledger")) return reply(200, { success: true, timeZone: "Asia/Kolkata", entries: [entry({})], total: 1, page: 1, limit: 20 });
    if (url === "/api/suppliers/s1") return reply(200, { success: true, timeZone: "Asia/Kolkata", supplier });
    if (url.startsWith("/api/suppliers")) return reply(200, { success: true, suppliers: [supplier], total: 1, page: 1, limit: 20, payable: { amount: 600, suppliers: 1 } });
    if (url === "/api/purchases/p1") {
      const done = purchase.status === "reversed";
      return reply(200, {
        success: true,
        timeZone: "Asia/Kolkata",
        purchase,
        supplierBalance: supplier.balance,
        reversible: !done && !blocked,
        ...(blocked && { reversalBlocked: blocked }),
        movements: [{ id: "m1", productId: "r", productName: "Rice", unitLabel: "kg", type: "purchase", change: 25, before: 10, after: 35, reason: "", userName: "Asha", createdAt: "2026-11-20T10:00:00.000Z" }]
      });
    }
    if (url.startsWith("/api/purchases")) return reply(200, { success: true, purchases: [row], total: 1, page: 1, limit: 20, today: "2026-11-27" });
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
const dialog = () => within(screen.getByRole("dialog", { name: /pay |money back|add supplier|reverse purchase|edit|deactivate/i }));
const confirmButton = () => screen.getByRole("button", { name: "Confirm & add stock" }) as HTMLButtonElement;
const addProduct = async (name: string) => {
  await press("Add product");
  type("Search a product to add", name);
  await act(async () => void fireEvent.click(within(screen.getByRole("list", { name: "Search results" })).getByRole("button")));
};
const lineOf = (name: string) => within(screen.getByRole("listitem", { name }));
const fill = (name: string, quantity: string, price: string) => {
  fireEvent.change(lineOf(name).getByLabelText("Quantity"), { target: { value: quantity } });
  fireEvent.change(lineOf(name).getByLabelText("Price per unit (₹)"), { target: { value: price } });
};
const newPurchase = async (path = "/purchases/new?supplier=s1") => {
  await open(path);
  await screen.findByLabelText("Supplier");
};

describe("purchase arithmetic", () => {
  const draft = (over: Partial<DraftLine>): DraftLine => ({ productId: "r", name: "Rice", stockUnit: "kg", stockUnitLabel: "kg", quantity: "25", unit: "kg", cost: "42.5", ...over });
  const empty = { cash: "", upi: "", bank: "" };

  test("totals, discount and what is left", () => {
    const view = purchaseView([draft({}), draft({ productId: "o", quantity: "3", cost: "18", unit: "piece", stockUnit: "piece" })], "amount", "16.5", { cash: "300", upi: "", bank: "200" });
    expect([view.subtotalPaise, view.discountPaise, view.totalPaise, view.paidPaise, view.payablePaise, view.problem]).toEqual([111650, 1650, 110000, 50000, 60000, ""]);
    expect(view.payments).toEqual([{ method: "cash", amount: 300 }, { method: "bank", amount: 200 }]);
  });

  test("problems stop confirmation", () => {
    const check = (lines: DraftLine[], paid = empty, discount = "") => purchaseView(lines, discount ? "amount" : "none", discount, paid).problem;
    expect(check([])).toMatch(/Add the products/);
    expect(check([draft({ cost: "" })])).toMatch(/Complete/);
    expect(check([draft({ unit: "g", quantity: "0.5" })])).toMatch(/Complete/);
    expect(check([draft({ cost: "0" })])).toMatch(/zero/);
    expect(check([draft({})], { ...empty, cash: "1100" })).toMatch(/more than/);
    expect(check([draft({})], empty, "5000")).toMatch(/less than/);
    expect(purchaseUnits("piece")).toEqual(["piece", "dozen"]);
    expect(purchaseUnits("packet")).toEqual(["packet"]);
  });
});

describe("new purchase", () => {
  test("adds products, shows totals and sends only quantities, prices and payments", async () => {
    await newPurchase();
    expect(confirmButton().disabled).toBe(true);
    await addProduct("rice");
    fill("Rice", "25", "42.5");
    await addProduct("soap");
    fill("Soap", "2", "200");
    fireEvent.change(lineOf("Soap").getByLabelText("Unit"), { target: { value: "dozen" } });
    type("Supplier's invoice number (optional)", "INV-7");
    type("Discount", "percent");
    type("Discount in %", "10");
    type("Cash (₹)", "500");
    expect(screen.getByText("₹1,316.25")).toBeTruthy();
    expect(screen.getByText("₹816.25")).toBeTruthy();
    await act(async () => {
      fireEvent.click(confirmButton());
      fireEvent.click(confirmButton());
    });
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({
      supplierId: "s1",
      invoiceNumber: "INV-7",
      items: [{ productId: "r", quantity: 25, unit: "kg", unitCost: 42.5 }, { productId: "o", quantity: 2, unit: "dozen", unitCost: 200 }],
      discount: { type: "percent", value: 10 },
      payments: [{ method: "cash", amount: 500 }]
    });
    expect(posts[0].body).not.toHaveProperty("total");
    expect(await screen.findByRole("heading", { name: "PUR-000001" })).toBeTruthy();
  });

  test("a supplier is required, and a refusal keeps the form with the same request id", async () => {
    await newPurchase("/purchases/new");
    await addProduct("rice");
    fill("Rice", "1", "40");
    expect(screen.getByText("Choose a supplier.")).toBeTruthy();
    type("Supplier", "s1");
    postReply = { status: 409, body: { success: false, error: "Invoice 7 from this supplier is already recorded as PUR-000001." } };
    await act(async () => void fireEvent.click(confirmButton()));
    expect(await screen.findByText(/already recorded as PUR-000001/)).toBeTruthy();
    expect((lineOf("Rice").getByLabelText("Quantity") as HTMLInputElement).value).toBe("1");
    postReply = null;
    await act(async () => void fireEvent.click(confirmButton()));
    expect(posts[1].body.requestId).toBe(posts[0].body.requestId);
  });

  test("a future date is refused; a line can be removed; a supplier can be added here", async () => {
    await newPurchase();
    await addProduct("rice");
    fill("Rice", "1", "40");
    type("Purchase date", "2999-01-01");
    expect(screen.getAllByText("The date cannot be in the future.").length).toBeGreaterThan(0);
    expect(confirmButton().disabled).toBe(true);
    await press("Remove Rice");
    expect(screen.queryByRole("listitem", { name: "Rice" })).toBeNull();
    await press("New supplier");
    type("Supplier name", "Mehta");
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add supplier" })));
    expect((screen.getByLabelText("Supplier") as HTMLSelectElement).value).toBe("s2");
  });
});

describe("purchases", () => {
  test("are listed and filtered by supplier, date and search", async () => {
    await open("/purchases");
    expect(await screen.findByRole("link", { name: "PUR-000001, ₹1,100" })).toBeTruthy();
    await act(async () => type("Search purchases", "inv"));
    await act(async () => type("Supplier", "s1"));
    await act(async () => type("From date", "2026-11-01"));
    const sent = new URLSearchParams(calls.filter((c) => c.startsWith("/api/purchases?")).at(-1)!.split("?")[1]);
    expect(Object.fromEntries(sent)).toEqual({ q: "inv", supplier: "s1", from: "2026-11-01" });
  });

  test("details show items, totals, payments and stock records", async () => {
    await open("/purchases/p1");
    expect(await screen.findByRole("heading", { name: "PUR-000001" })).toBeTruthy();
    for (const text of ["25 kg", "₹42.50", "₹1,116.50", "₹16.50", "₹1,100", "Left to pay then", "To pay ₹600", "+25 kg", "Invoice INV-7"]) {
      expect(screen.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    }
    expect(screen.getByRole("link", { name: "Print summary" }).getAttribute("href")).toBe("/purchases/p1/print");
  });

  test("reversal needs a reason and confirmation and assumes no refund", async () => {
    await open("/purchases/p1");
    await press("Reverse purchase");
    expect(dialog().getByText("No refund from the supplier is assumed.")).toBeTruthy();
    const confirm = () => dialog().getByRole("button", { name: "Reverse purchase" }) as HTMLButtonElement;
    expect(confirm().disabled).toBe(true);
    type("Reason", "Damaged on arrival");
    fireEvent.click(dialog().getByRole("checkbox"));
    await act(async () => void fireEvent.click(confirm()));
    expect(posts[0]).toMatchObject({ url: "/api/purchases/p1/reversal", body: { reason: "Damaged on arrival" } });
    expect(await screen.findByRole("region", { name: "Reversal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reverse purchase" })).toBeNull();
  });

  test("when goods are gone the reason is shown instead of the button", async () => {
    blocked = "Rice: 25 kg were received but only 3 are left.";
    await open("/purchases/p1");
    expect(await screen.findByText(/only 3 are left/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reverse purchase" })).toBeNull();
  });

  test("the summary and payment confirmation print without claiming verification", async () => {
    window.print = vi.fn();
    const first = await open("/purchases/p1/print");
    const sheet = within(await screen.findByRole("article", { name: "Purchase summary" }));
    for (const text of ["PUR-000001", "Gupta Traders", "10ABCDE1234F1Z5", "INV-7", "not a tax invoice"]) expect(sheet.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    await press("Print");
    expect(window.print).toHaveBeenCalled();
    first.unmount();
    render(
      <MemoryRouter initialEntries={["/suppliers/s1/payments/e1"]}>
        <App />
      </MemoryRouter>
    );
    const slip = within(await screen.findByRole("article", { name: "Supplier payment confirmation" }));
    for (const text of ["SP-000001", "₹200", "Bank transfer", "neft-9"]) expect(await slip.findAllByText(text, { exact: false })).toBeTruthy();
    expect(slip.getByText(/has not checked this with a bank/)).toBeTruthy();
  });
});

describe("suppliers", () => {
  test("list balances and the total payable", async () => {
    await open("/suppliers");
    expect(await screen.findByRole("link", { name: "Gupta Traders, To pay ₹600" })).toBeTruthy();
    expect(screen.getByText("Total payable")).toBeTruthy();
    await press("To be paid");
    expect(calls.at(-1)).toContain("due=true");
  });

  test("a supplier needs a name, and a GSTIN is shape-checked", async () => {
    await open("/suppliers");
    await press("Add supplier");
    type("GSTIN (optional)", "123");
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add supplier" })));
    expect(screen.getByText("Enter the supplier's name (at least 2 characters).")).toBeTruthy();
    expect(screen.getByText("A GSTIN has 15 letters and digits.")).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  test("a payment is limited to what is payable, confirmed and sent once", async () => {
    await open("/suppliers/s1");
    expect(await screen.findByRole("table", { name: "Supplier ledger" })).toBeTruthy();
    await press("Pay supplier");
    const record = () => dialog().getByRole("button", { name: "Record payment" }) as HTMLButtonElement;
    fireEvent.click(dialog().getByRole("checkbox"));
    type("Amount paid (₹)", "600.01");
    expect(screen.getByText("At most ₹600.")).toBeTruthy();
    expect(record().disabled).toBe(true);
    type("Amount paid (₹)", "200");
    type("How", "bank");
    await act(async () => {
      fireEvent.click(record());
      fireEvent.click(record());
    });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ url: "/api/suppliers/s1/payments", body: { method: "bank", amount: 200 } });
    expect(await screen.findByText("SP-000001: ₹200 recorded.")).toBeTruthy();
    expect(await screen.findByText("To pay ₹400")).toBeTruthy();
  });

  test("when the supplier owes the shop, money received back can be recorded", async () => {
    supplier = { ...gupta(), balance: -100 };
    await open("/suppliers/s1");
    expect(await screen.findByText("Supplier owes ₹100")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pay supplier" })).toBeNull();
    await press("Money received back");
    fireEvent.click(dialog().getByRole("checkbox"));
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Record money received" })));
    expect(posts[0]).toMatchObject({ url: "/api/suppliers/s1/refunds-received", body: { amount: 100 } });
  });

  test("staff see that these pages are for the owner, and nothing is requested", async () => {
    role = "staff";
    for (const path of ["/suppliers", "/purchases", "/purchases/new"]) {
      const view = render(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      );
      expect(await screen.findByText("For the shop owner")).toBeTruthy();
      view.unmount();
    }
    expect(calls.some((c) => c.startsWith("/api/suppliers") || c.startsWith("/api/purchases"))).toBe(false);
  });
});

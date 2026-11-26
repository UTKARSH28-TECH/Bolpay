// Checkout screens against a faked server: payments, discount, UPI QR, stock blocking, receipt and
// customer screen. No real payment, printer or second monitor is involved.
import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from "@zxing/library";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";
import { checkoutView, emptyCheckout, textPaise } from "../checkout/checkout.ts";
import { qrModules } from "../checkout/qr.ts";
import { upiLink } from "../checkout/upi.ts";

const product = (id: string, name: string, sellingPrice: number, stock = 10) => ({
  id, name, aliases: [name.toLowerCase()], sku: "", barcode: "", unit: "packet", customUnit: "", unitLabel: "packet", sellingPrice, stock
});

const receipt = {
  _id: "sale-1",
  saleNumber: "S-000007",
  confirmedAt: "2026-11-26T10:00:00.000Z",
  items: [{ productId: "p1", productName: "Maggi", quantity: 3, unitPrice: 14, subtotal: 42, unitLabel: "packet" }],
  subtotalPaise: 4200,
  discount: { type: "percent", value: 10, amountPaise: 420 },
  totalPaise: 3780,
  total: 37.8,
  payments: [
    { method: "cash", amountPaise: 2000, reference: "", status: "recorded" },
    { method: "upi", amountPaise: 1780, reference: "ref-9", status: "marked_received" }
  ],
  shop: { name: "Sharma Store", phone: "9876543210", address: { line1: "12 Market Road", city: "Patna" } },
  soldBy: { name: "Asha" }
};

let upiId: string;
let shop: any[];
let posts: any[];
let saveReply: { status: number; body: any } | null;

beforeAll(async () => {
  await Promise.all([import("../pages/VoicePosPage.tsx"), import("../pages/ReceiptPage.tsx"), import("../pages/CustomerDisplayPage.tsx")]);
});

beforeEach(() => {
  upiId = "sharma@okbank";
  shop = [product("p1", "Maggi", 14), product("p2", "Chips", 20, 1)];
  posts = [];
  saveReply = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (url === "/api/auth/me") {
      return reply(200, {
        success: true,
        user: { id: "u1", name: "Asha", email: "a@example.test", role: "owner" },
        shop: { id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "", address: { line1: "", line2: "", city: "", state: "", pincode: "" }, upiId, upiName: "", language: "en", currency: "INR", timezone: "Asia/Kolkata" }
      });
    }
    if (url === "/api/products/catalogue") return reply(200, { success: true, products: shop });
    if (url === "/api/transactions/sale-1") return reply(200, { success: true, timeZone: "Asia/Kolkata", transaction: receipt });
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      posts.push(body);
      if (saveReply) return reply(saveReply.status, saveReply.body);
      return reply(201, { success: true, transaction: { _id: "sale-1", saleNumber: "S-000007", total: body.payments.reduce((s: number, p: any) => s + p.amount, 0) } });
    }
    return reply(200, { success: true, transactions: [], timeZone: "Asia/Kolkata" });
  });
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
const sell = async (text = "3 maggi") => {
  open("/pos");
  const box = await screen.findByLabelText("Type instead");
  fireEvent.change(box, { target: { value: text } });
  await act(async () => void fireEvent.submit(box.closest("form")!));
};
const saveButton = () => screen.getByRole("button", { name: "Confirm & Save Sale" }) as HTMLButtonElement;
const complete = () => act(async () => void fireEvent.click(saveButton()));
const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const received = () => screen.getByRole("checkbox", { name: /I have received/ }) as HTMLInputElement;

describe("arithmetic", () => {
  test("discounts round like the server and leave something to pay", () => {
    const view = (over: object, subtotal = 1005) => checkoutView(subtotal, { ...emptyCheckout(), ...over });
    expect(view({ discountType: "percent", discountValue: "10" }).discountPaise).toBe(101);
    expect(view({ discountType: "amount", discountValue: "0.05" }).payablePaise).toBe(1000);
    expect(view({ discountType: "amount", discountValue: "10.05" }).discountProblem).toMatch(/less than/);
    expect(view({ discountType: "percent", discountValue: "100" }).discountProblem).toMatch(/less than/);
    expect(view({ discountType: "amount", discountValue: "1.005" }).discountProblem).toMatch(/2 decimals/);
    expect([textPaise("12.5"), textPaise(""), textPaise("-1"), textPaise("1e3")]).toEqual([1250, 0, null, null]);
  });

  test("the UPI link carries the exact amount and cannot be broken by the shop name", () => {
    expect(upiLink({ upiId: "a.b@bank", name: "A & B?am=1", amountPaise: 3780 })).toBe("upi://pay?pa=a.b@bank&pn=A%20%26%20B%3Fam%3D1&am=37.80&cu=INR");
  });

  test("the drawn QR decodes back to the same link", () => {
    const text = upiLink({ upiId: "sharma@okbank", name: "Sharma Store", amountPaise: 123456 });
    const rows = qrModules(text);
    const scale = 6;
    const quiet = 4;
    const size = (rows.length + quiet * 2) * scale;
    const pixels = new Uint8ClampedArray(size * size).fill(255);
    rows.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!dark) return;
        for (let dy = 0; dy < scale; dy++) pixels.fill(0, ((y + quiet) * scale + dy) * size + (x + quiet) * scale, ((y + quiet) * scale + dy) * size + (x + quiet + 1) * scale);
      })
    );
    const decoded = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, size, size))));
    expect(decoded.getText()).toBe(text);
  });
});

describe("checkout", () => {
  test("cash is chosen already and pays the whole bill", async () => {
    await sell();
    expect((screen.getByRole("radio", { name: "Cash" }) as HTMLInputElement).checked).toBe(true);
    await complete();
    expect(posts[0].payments).toEqual([{ method: "cash", amount: 42 }]);
    expect(posts[0]).not.toHaveProperty("discount");
    expect(await screen.findByText("Sale saved successfully")).toBeTruthy();
    expect(screen.getByText("S-000007")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toBe("/receipts/sale-1");
  });

  test("a discount changes the amount to pay and is sent to the server", async () => {
    await sell();
    set("Discount", "percent");
    set("Discount in %", "10");
    expect(screen.getByText("₹37.80")).toBeTruthy();
    await complete();
    expect([posts[0].discount, posts[0].payments]).toEqual([{ type: "percent", value: 10 }, [{ method: "cash", amount: 37.8 }]]);
  });

  test("a discount as large as the bill blocks the sale", async () => {
    await sell();
    set("Discount", "amount");
    set("Discount in ₹", "42");
    expect(screen.getByText("The discount must be less than the bill amount.")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  test("card is recorded with its slip number", async () => {
    await sell();
    choose("Card");
    set("Card slip number (optional)", "1234");
    await complete();
    expect(posts[0].payments).toEqual([{ method: "card", amount: 42, reference: "1234" }]);
  });

  test("UPI shows a QR for the exact amount and waits to be marked received", async () => {
    await sell();
    choose("UPI");
    const qr = screen.getByRole("img", { name: "UPI QR code for ₹42.00" });
    await vi.waitFor(() => expect(qr.getAttribute("data-upi")).toBe("upi://pay?pa=sharma@okbank&pn=Sharma%20Store&am=42.00&cu=INR"));
    expect(screen.getByText(/BolPay cannot check UPI payments/)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(received());
    await complete();
    expect(posts[0].payments).toEqual([{ method: "upi", amount: 42, received: true }]);
    expect(document.body.textContent).not.toMatch(/payment verified|verified payment/i);
  });

  test("changing the amount withdraws the received mark", async () => {
    await sell();
    choose("UPI");
    fireEvent.click(received());
    expect(saveButton().disabled).toBe(false);
    set("Discount", "amount");
    set("Discount in ₹", "2");
    expect(received().checked).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  test("without a UPI ID no QR is invented", async () => {
    upiId = "";
    await sell();
    choose("UPI");
    expect(screen.queryByRole("img", { name: /UPI QR/ })).toBeNull();
    expect(screen.getByText(/add your shop's UPI ID/)).toBeTruthy();
    fireEvent.click(received());
    expect(saveButton().disabled).toBe(false);
  });

  test("split payments must add up exactly", async () => {
    await sell();
    choose("Split");
    expect(screen.getByText("₹42 is still to be paid.")).toBeTruthy();
    set("Cash (₹)", "20");
    set("Card (₹)", "30");
    expect(screen.getByText("That is ₹8 more than the amount to pay.")).toBeTruthy();
    set("Card (₹)", "7");
    set("UPI (₹)", "15");
    expect(screen.getByRole("img", { name: "UPI QR code for ₹15.00" })).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(received());
    await complete();
    expect(posts[0].payments).toEqual([
      { method: "cash", amount: 20 },
      { method: "upi", amount: 15, received: true },
      { method: "card", amount: 7 }
    ]);
  });

  test("short stock blocks checkout and points to the correction", async () => {
    await sell("2 chips");
    expect(screen.getByText(/Not enough stock. Recorded stock: 1 packet./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Correct the stock" }).getAttribute("href")).toBe("/inventory/p2");
    expect(saveButton().disabled).toBe(true);
  });

  test("stock that ran out on the server is reported and the figures are reloaded", async () => {
    await sell();
    saveReply = { status: 409, body: { success: false, code: "INSUFFICIENT_STOCK", error: "Not enough stock: Maggi (1 packet in stock).", items: [] } };
    shop = [product("p1", "Maggi", 14, 1)];
    await complete();
    expect((await screen.findAllByText("Not enough stock: Maggi (1 packet in stock).")).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Not enough stock. Recorded stock: 1 packet./)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
  });

  test("the next bill starts with cash and no discount again", async () => {
    await sell();
    set("Discount", "amount");
    set("Discount in ₹", "2");
    choose("Card");
    await complete();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "New Sale" })));
    const box = screen.getByLabelText("Type instead");
    fireEvent.change(box, { target: { value: "1 maggi" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect((screen.getByLabelText("Discount") as HTMLSelectElement).value).toBe("none");
    expect((screen.getByRole("radio", { name: "Cash" }) as HTMLInputElement).checked).toBe(true);
  });
});

describe("receipt and customer screen", () => {
  test("the receipt lists items, discount, total and payments without claiming verification", async () => {
    window.print = vi.fn();
    open("/receipts/sale-1");
    const slip = within(await screen.findByRole("article", { name: "Receipt" }));
    for (const text of ["Sharma Store", "12 Market Road, Patna", "S-000007", "Maggi", "₹42", "Discount (10%)", "− ₹4.20", "₹37.80", "Cash · recorded by the shop", "UPI · marked received by the shop", "Ref: ref-9", "This is not a tax invoice."]) {
      expect(slip.getAllByText(text, { exact: false }).length, text).toBeGreaterThan(0);
    }
    expect(document.body.textContent).not.toMatch(/\bverified\b/i);
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(window.print).toHaveBeenCalled();
  });

  test("the customer screen follows the bill, then says it was recorded", async () => {
    const sellingWindow = open("/pos");
    const customer = render(
      <MemoryRouter initialEntries={["/display"]}>
        <App />
      </MemoryRouter>
    );
    const screenFor = within(customer.container);
    expect(await screenFor.findByText("Welcome! Your bill will appear here.")).toBeTruthy();
    const box = await within(sellingWindow.container).findByLabelText("Type instead");
    fireEvent.change(box, { target: { value: "3 maggi" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(await screenFor.findByText("Payment not yet recorded")).toBeTruthy();
    expect(screenFor.getByText("Maggi")).toBeTruthy();
    await act(async () => void fireEvent.click(within(sellingWindow.container).getByRole("button", { name: "Confirm & Save Sale" })));
    expect(await screenFor.findByText("Sale complete. Payment recorded by the shop. Thank you!")).toBeTruthy();
  });
});

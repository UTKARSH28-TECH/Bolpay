// Inventory screens with a faked server. The server rules are tested in server/test/inventory.test.js.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";

const shop = {
  id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "",
  address: { line1: "", line2: "", city: "", state: "", pincode: "" }, language: "en", currency: "INR", timezone: "Asia/Kolkata"
};
const parle = {
  id: "p1", name: "Parle-G", sku: "PG-1", barcode: "8901719100000", category: "Snacks", description: "", sellingPrice: 10, costPrice: 8,
  unit: "packet", customUnit: "", unitLabel: "packet", stock: 4, minStock: 5, stockStatus: "low", aliases: ["parle ji"],
  status: "active", isDeleted: false, createdAt: "2026-11-26T05:00:00Z", updatedAt: "2026-11-26T05:00:00Z"
};
const overview = { totalProducts: 1, inactiveProducts: 0, deletedProducts: 0, lowStock: 1, outOfStock: 0, stockByUnit: [{ unit: "packet", quantity: 4 }], categories: ["Snacks"], stockValue: 32, productsWithoutCost: 0 };
const movement = { id: "m1", productId: "p1", productName: "Parle-G", unitLabel: "packet", type: "initial", change: 4, before: 0, after: 4, reason: "Opening stock", userName: "Asha", createdAt: "2026-11-26T05:00:00Z" };

let role: "owner" | "staff";
let products: any[];
let calls: Array<{ method: string; url: string; body: any }>;
let failList: boolean;
let adjustFails: number;
let saveError: { status: number; body: any } | null;

beforeAll(async () => {
  await Promise.all([import("../pages/InventoryPage.tsx"), import("../pages/ProductFormPage.tsx"), import("../pages/ProductDetailPage.tsx")]);
});

beforeEach(() => {
  role = "owner";
  products = [parle];
  calls = [];
  failList = false;
  adjustFails = 0;
  saveError = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => data });
    if (url === "/api/auth/me") return reply(200, { success: true, user: { id: "u1", name: "Asha", email: "a@example.test", role }, shop });
    if (url === "/api/inventory") return reply(200, { success: true, overview });
    if (url.startsWith("/api/inventory/history")) return reply(200, { success: true, movements: [movement], total: 1, page: 1, limit: 15 });
    if (url === "/api/inventory/adjustments") {
      if (adjustFails-- > 0) throw new TypeError("network");
      return reply(201, { success: true, repeated: false, product: { ...parle, stock: 14 }, movement });
    }
    if (url.startsWith("/api/products")) {
      if (method === "GET" && url.startsWith("/api/products/")) return reply(200, { success: true, product: products[0] });
      if (method === "GET") {
        if (failList) return reply(500, { success: false, error: "x" });
        return reply(200, { success: true, products, total: products.length, page: 1, limit: 25 });
      }
      if (saveError) return reply(saveError.status, saveError.body);
      if (method === "DELETE") products = [{ ...parle, isDeleted: true }];
      return reply(method === "POST" ? 201 : 200, { success: true, product: products[0] ?? parle, aliasWarnings: [] });
    }
    return reply(404, { success: false, error: "Not found." });
  });
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
const heading = (name: string) => screen.findByRole("heading", { name, level: 1 });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const table = async () => within(await screen.findByRole("table", { name: "Products" }));
const sent = (method: string, url: string) => calls.filter((c) => c.method === method && c.url === url);

describe("inventory list", () => {
  test("shows overview figures, product details and stock status", async () => {
    open("/inventory");
    const rows = await table();
    expect(rows.getByRole("link", { name: "Parle-G" })).toBeTruthy();
    expect(rows.getByText("4 packet")).toBeTruthy();
    expect(rows.getByText("Low stock")).toBeTruthy();
    expect(rows.getByText("SKU PG-1 · Barcode 8901719100000")).toBeTruthy();
    expect(rows.getByText("₹8")).toBeTruthy();
    expect(screen.getByText("₹32")).toBeTruthy();
    expect(screen.getByText(/Voice POS still uses its built-in price list/)).toBeTruthy();
  });

  test("search and filters are sent to the server", async () => {
    open("/inventory");
    await table();
    fill("Search products", "parle");
    await act(() => new Promise((r) => setTimeout(r, 320)));
    fill("Category", "Snacks");
    await click("Show low stock (1)");
    const last = calls.filter((c) => c.url.startsWith("/api/products?")).at(-1)!;
    expect(last.url).toContain("q=parle");
    expect(last.url).toContain("category=Snacks");
    expect(last.url).toContain("stock=low");
  });

  test("empty shop and no-match have different messages", async () => {
    products = [];
    open("/inventory");
    expect(await screen.findByText("No products yet")).toBeTruthy();
    fill("Show", "out");
    expect(await screen.findByText("No products match")).toBeTruthy();
    await click("Clear filters");
    expect(await screen.findByText("No products yet")).toBeTruthy();
  });

  test("a failed load offers a retry", async () => {
    failList = true;
    open("/inventory");
    expect(await screen.findByText("Unable to load products.")).toBeTruthy();
    failList = false;
    await click("Try again");
    expect(await table()).toBeTruthy();
  });

  test("staff see products without cost or editing controls", async () => {
    role = "staff";
    products = [{ ...parle, costPrice: undefined }];
    open("/inventory");
    const rows = await table();
    expect(rows.queryByText("Cost")).toBeNull();
    expect(screen.queryByRole("link", { name: "Add product" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Adjust stock of/ })).toBeNull();
  });

  test("staff cannot open the add form", async () => {
    role = "staff";
    open("/inventory/new");
    expect(await heading("Inventory")).toBeTruthy();
  });
});

describe("product form", () => {
  test("missing and invalid values are not sent", async () => {
    open("/inventory/new");
    fireEvent.change(await screen.findByLabelText(/Current stock/), { target: { value: "2.5" } });
    await click("Add product");
    expect(screen.getByText("Enter the product name.")).toBeTruthy();
    expect(screen.getByText("Enter the selling price.")).toBeTruthy();
    expect(screen.getByText("Enter a whole number.")).toBeTruthy();
    expect(sent("POST", "/api/products")).toHaveLength(0);
  });

  test("a new product is sent with its aliases and opening stock", async () => {
    open("/inventory/new");
    await screen.findByLabelText("Product name");
    fill("Product name", "Sugar");
    fill("Unit", "kg");
    fill("Selling price (₹)", "45.50");
    fill(/Current stock/, "12.25");
    fill(/Minimum stock threshold/, "5");
    fill("Voice aliases (optional)", "Cheeni, shakkar");
    fireEvent.keyDown(screen.getByLabelText("Voice aliases (optional)"), { key: "Enter" });
    expect(within(screen.getByRole("list", { name: "Aliases" })).getAllByRole("listitem")).toHaveLength(2);
    expect(sent("POST", "/api/products")).toHaveLength(0); // Enter added aliases, not submitted
    await click("Add product");
    expect(sent("POST", "/api/products")[0].body).toMatchObject({
      name: "Sugar", unit: "kg", sellingPrice: 45.5, costPrice: null, stock: 12.25, minStock: 5, aliases: ["cheeni", "shakkar"]
    });
  });

  test("a duplicate barcode from the server is shown on the field", async () => {
    saveError = { status: 409, body: { success: false, error: "Another product in your shop already uses this barcode.", fields: { barcode: "This barcode is already in use." } } };
    open("/inventory/new");
    await screen.findByLabelText("Product name");
    fill("Product name", "Sugar");
    fill("Selling price (₹)", "45");
    await click("Add product");
    expect(await screen.findByText("This barcode is already in use.")).toBeTruthy();
  });

  test("editing shows stock read-only and never sends it", async () => {
    open("/inventory/p1/edit");
    expect(((await screen.findByLabelText("Product name")) as HTMLInputElement).value).toBe("Parle-G");
    expect(screen.queryByLabelText(/Current stock/)).toBeNull();
    fill("Selling price (₹)", "11");
    await click("Save changes");
    const body = sent("PUT", "/api/products/p1")[0].body;
    expect(body.sellingPrice).toBe(11);
    expect("stock" in body).toBe(false);
  });
});

describe("product details and stock", () => {
  test("shows details and history; delete asks first, then offers restore", async () => {
    open("/inventory/p1");
    expect(await heading("Parle-G")).toBeTruthy();
    expect(await screen.findByText("Opening stock", { selector: "span.font-semibold" })).toBeTruthy();
    await click("Delete");
    expect(sent("DELETE", "/api/products/p1")).toHaveLength(0);
    await click("Delete product");
    expect(sent("DELETE", "/api/products/p1")).toHaveLength(1);
    expect(await screen.findByRole("button", { name: "Restore" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Adjust stock" })).toBeNull();
  });

  test("an adjustment previews the result and requires a reason to remove stock", async () => {
    open("/inventory");
    await table();
    fireEvent.click(screen.getAllByRole("button", { name: "Adjust stock of Parle-G" })[0]);
    fill("What happened?", "stock_out");
    fill("Quantity (packet)", "9");
    await click("Record change");
    expect(screen.getByText("Only 4 packet in stock.")).toBeTruthy();
    fill("Quantity (packet)", "1");
    await click("Record change");
    expect(screen.getByText("Give a reason for this change.")).toBeTruthy();
    expect(screen.getByText(/Stock will change from 4 to/)).toBeTruthy();
    expect(sent("POST", "/api/inventory/adjustments")).toHaveLength(0);
    fill("Reason", "Damaged");
    await click("Record change");
    expect(sent("POST", "/api/inventory/adjustments")[0].body).toMatchObject({ productId: "p1", type: "stock_out", quantity: 1, reason: "Damaged" });
  });

  test("retrying after a lost connection re-sends the same request id; changing the amount does not", async () => {
    adjustFails = 2;
    open("/inventory");
    await table();
    fireEvent.click(screen.getAllByRole("button", { name: "Adjust stock of Parle-G" })[0]);
    fill("Quantity (packet)", "10");
    await click("Record change");
    expect(screen.getByText("Could not connect to the server.")).toBeTruthy();
    await click("Record change");
    fill("Quantity (packet)", "11");
    await click("Record change");
    const ids = sent("POST", "/api/inventory/adjustments").map((c) => c.body.requestId);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[1]);
  });
});

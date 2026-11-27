// Component tests for the app shell and the Voice POS flow. The network and the browser's speech API are stubbed.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

// Must exist before the speech hook is imported, because it reads the constructor once.
class FakeRecognition {
  static last: FakeRecognition;
  stopped = false;
  onstart?: () => void;
  onresult?: (e: unknown) => void;
  onend?: () => void;
  start() {
    FakeRecognition.last = this;
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  abort() {}
  say(text: string, isFinal = true) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });
  }
}

let App: typeof import("../App.tsx").default;
beforeAll(async () => {
  (window as any).SpeechRecognition = FakeRecognition;
  App = (await import("../App.tsx")).default;
  // Load the lazy pages up front so the first test does not time out compiling them.
  await Promise.all([import("../pages/DashboardPage.tsx"), import("../pages/VoicePosPage.tsx"), import("../pages/AnalyticsPage.tsx")]);
});

const analytics = {
  success: true,
  date: "2026-11-26",
  summary: { totalSales: 105, transactionCount: 3, averageSale: 35, itemsSold: 9 },
  topProducts: [{ productName: "Tea", quantity: 3, revenue: 30 }],
  hourlySales: []
};

const product = (id: string, name: string, unit: string, sellingPrice: number, aliases: string[], stock = 100) => ({
  id, name, aliases, sku: "", barcode: "", unit, customUnit: "", unitLabel: unit, sellingPrice, stock
});
const SHOP_PRODUCTS = [
  product("p1", "Parle-G", "packet", 10, ["parle ji"]),
  product("p2", "Tea", "piece", 10, ["chai"]),
  product("p3", "Samosa", "piece", 15, [], 2),
  product("p4", "Sugar", "kg", 46, ["cheeni"])
];

let posts: any[];
let saveStatus: number; // 0 = the connection drops
let saveBody: any;
let catalogue: any[];
let catalogueOk: boolean;
let analyticsOk: boolean;
const account = {
  success: true,
  user: { id: "u1", name: "Asha", email: "asha@example.test", role: "owner" },
  shop: {
    id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "",
    address: { line1: "", line2: "", city: "", state: "", pincode: "" },
    language: "en", currency: "INR", timezone: "Asia/Kolkata"
  }
};

beforeEach(() => {
  posts = [];
  saveStatus = 201;
  saveBody = null;
  catalogue = SHOP_PRODUCTS;
  catalogueOk = true;
  analyticsOk = true;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (url === "/api/auth/me") return reply(200, account); // signed in
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      if (saveStatus === 0) throw new TypeError("network");
      return saveStatus === 201 ? reply(201, { success: true, transaction: { _id: "tx-1", total: 30 } }) : reply(saveStatus, saveBody ?? { success: false });
    }
    if (url === "/api/products/catalogue") return catalogueOk ? reply(200, { success: true, products: catalogue }) : reply(500, { success: false });
    if (url.startsWith("/api/analytics")) return analyticsOk ? reply(200, analytics) : reply(503, { success: false });
    return reply(200, { success: true, timeZone: "Asia/Kolkata", transactions: [] });
  });
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

const mainNav = () => within(screen.getAllByRole("navigation", { name: "Main" })[0]);
const type = async (text: string) => {
  const box = await screen.findByLabelText("Type instead");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.submit(box.closest("form")!);
};
const saveButton = () => screen.getByRole("button", { name: "Confirm & Save Sale" }) as HTMLButtonElement;
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const bill = () => within(screen.getByRole("list", { name: "Bill items" }));
const quantityOf = (name: string) => (screen.getByLabelText(`Quantity of ${name}`) as HTMLInputElement).value;

describe("dashboard", () => {
  test("shows figures from the API and an empty state for recent sales", async () => {
    open("/");
    expect(await screen.findByText("₹105")).toBeTruthy();
    expect(await screen.findByText("No sales saved yet")).toBeTruthy();
  });

  test("shows an error and no invented figures when the API fails", async () => {
    analyticsOk = false;
    open("/");
    expect(await screen.findByText(/Unable to load today's figures/)).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(4);
  });
});

describe("navigation", () => {
  test("every module in the menu is built", async () => {
    open("/");
    await screen.findByRole("heading", { name: "Dashboard" }); // after the session check
    fireEvent.click(mainNav().getByRole("link", { name: /Expenses/ }));
    expect(await screen.findByRole("heading", { name: "Expenses" })).toBeTruthy();
    expect(screen.queryByText(/Not built yet/)).toBeNull();
  });

  test("unknown address shows a not-found page", async () => {
    open("/nope");
    expect(await screen.findByText("Page not found")).toBeTruthy();
  });

  test("page search jumps to a page", async () => {
    open("/");
    await screen.findByRole("heading", { name: "Dashboard" }); // after the session check
    const search = screen.getByRole("combobox", { name: "Jump to a page" });
    fireEvent.change(search, { target: { value: "voice" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(await screen.findByRole("heading", { name: "Voice POS" })).toBeTruthy();
  });
});

describe("building a bill", () => {
  test("matched items are added and saved once, naming products and quantities only", async () => {
    open("/pos");
    await type("do parle ji aur ek chai add kar do");
    expect([quantityOf("Parle-G"), quantityOf("Tea")]).toEqual(["2", "1"]);
    expect(screen.queryByText(/Needs your review/)).toBeNull();
    const button = saveButton();
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(await screen.findByText("Sale saved successfully")).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0].items.map((i: any) => [i.productId, i.quantity, i.unit, i.decision])).toEqual([
      ["p1", 2, "packet", "accept"],
      ["p2", 1, "piece", "accept"]
    ]);
    expect(posts[0]).not.toHaveProperty("total");
    expect(posts[0].items[0]).not.toHaveProperty("unitPrice");
  });

  test("commands add to the bill; quantities can be edited and items removed", async () => {
    open("/pos");
    await type("2 chai");
    await type("1 chai aur aadha kilo cheeni");
    expect([quantityOf("Tea"), quantityOf("Sugar")]).toEqual(["3", "0.5"]);
    expect(bill().getByText("₹23")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Quantity of Tea"), { target: { value: "1.5" } });
    expect(screen.getByText("Enter a valid quantity of piece.")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quantity of Tea"), { target: { value: "4" } });
    await press("Remove Sugar");
    expect(screen.queryByLabelText("Quantity of Sugar")).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });

  test("a near spelling waits for review and is not in the bill until chosen", async () => {
    open("/pos");
    await type("3 samosse");
    expect(screen.queryByLabelText("Quantity of Samosa")).toBeNull();
    const card = within(screen.getByRole("listitem", { name: "Review samosse" }));
    expect(card.getByText("Sounds similar, but is not an exact name or alias.")).toBeTruthy();
    await press("Add to bill");
    expect(quantityOf("Samosa")).toBe("3");
    expect(screen.getByText(/Not enough stock. Recorded stock: 2 piece./)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quantity of Samosa"), { target: { value: "2" } });
    expect(saveButton().disabled).toBe(false);
  });

  test("an unknown item blocks saving; it can be searched for or dismissed", async () => {
    open("/pos");
    await type("2 chai aur 5 laptop");
    expect(saveButton().disabled).toBe(true);
    const card = within(screen.getByRole("listitem", { name: "Review laptop" }));
    expect(card.getByText("Unknown product")).toBeTruthy();
    await press("Search products");
    fireEvent.change(card.getByLabelText("Search a product for laptop"), { target: { value: "sam" } });
    await act(async () => void fireEvent.click(within(card.getByRole("list", { name: "Search results" })).getByRole("button")));
    expect((card.getByLabelText("Quantity (piece)") as HTMLInputElement).value).toBe("5");
    await press("Dismiss");
    expect(saveButton().disabled).toBe(false);
  });

  test("an item can be added by manual search", async () => {
    open("/pos");
    await screen.findByLabelText("Type instead");
    await press("Add item manually");
    fireEvent.change(screen.getByLabelText("Search a product to add"), { target: { value: "cheeni" } });
    await act(async () => void fireEvent.click(within(screen.getByRole("list", { name: "Search results" })).getByRole("button")));
    expect(quantityOf("Sugar")).toBe("1");
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts[0].transcript).toBe("");
  });

  test("after a lost connection, saving again sends the same key", async () => {
    saveStatus = 0;
    open("/pos");
    await type("2 chai");
    await act(async () => void fireEvent.click(saveButton()));
    expect((await screen.findAllByText(/not be recorded twice/)).length).toBeGreaterThan(0);
    saveStatus = 201;
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts).toHaveLength(2);
    expect(posts[1].idempotencyKey).toBe(posts[0].idempotencyKey);
  });

  test("a changed price is shown and must be saved again", async () => {
    saveStatus = 409;
    saveBody = { success: false, code: "PRICE_CHANGED", error: "A price has changed since the item was added. Check the bill and save again." };
    open("/pos");
    await type("2 chai");
    catalogue = SHOP_PRODUCTS.map((p) => (p.id === "p2" ? { ...p, sellingPrice: 12 } : p));
    await act(async () => void fireEvent.click(saveButton()));
    expect((await screen.findAllByText(/price has changed/)).length).toBeGreaterThan(0);
    expect(bill().getByText("₹24")).toBeTruthy();
    saveStatus = 201;
    await act(async () => void fireEvent.click(saveButton()));
    expect(posts[1].items[0].expectedUnitPrice).toBe(12);
  });

  test("an earlier saved version of the bill is reported", async () => {
    saveStatus = 409;
    saveBody = { success: false, code: "IDEMPOTENCY_KEY_REUSED", error: "An earlier version of this bill was already saved." };
    open("/pos");
    await type("2 chai");
    await act(async () => void fireEvent.click(saveButton()));
    expect((await screen.findAllByText(/already saved/)).length).toBeGreaterThan(0);
    await press("Start a new bill");
    expect(screen.getByText("No items yet")).toBeTruthy();
  });

  test("the bill survives visiting another page; clearing asks first", async () => {
    open("/pos");
    await type("2 chai");
    fireEvent.click(mainNav().getByRole("link", { name: "Dashboard" }));
    await screen.findByText("Quick actions");
    fireEvent.click(mainNav().getByRole("link", { name: "Voice POS" }));
    await screen.findByLabelText("Quantity of Tea");
    await press("Clear bill");
    expect(screen.getByText("Clear this bill?")).toBeTruthy();
    await press("Keep editing");
    expect(quantityOf("Tea")).toBe("2");
    await press("Clear bill");
    await press("Discard bill");
    expect(screen.getByText("No items yet")).toBeTruthy();
  });

  test("the same command after a saved sale starts a fresh bill", async () => {
    open("/pos");
    await type("3 chai");
    await act(async () => void fireEvent.click(saveButton()));
    await screen.findByText("Sale saved successfully");
    await type("3 chai");
    expect(quantityOf("Tea")).toBe("3");
    expect(screen.queryByText("Sale saved successfully")).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });
});

describe("catalogue states", () => {
  test("a shop without products is told to add them and gets no sample items", async () => {
    catalogue = [];
    open("/pos");
    expect(await screen.findByText("Add products before billing")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add a product" })).toBeTruthy();
    expect(screen.queryByLabelText("Type instead")).toBeNull();
    expect(screen.queryByText(/Parle-G|Samosa|Kachori/)).toBeNull();
  });

  test("if products cannot be loaded, nothing can be billed and a retry is offered", async () => {
    catalogueOk = false;
    open("/pos");
    expect(await screen.findByText(/Unable to load your products/)).toBeTruthy();
    expect(screen.queryByLabelText("Type instead")).toBeNull();
    catalogueOk = true;
    await press("Try again");
    expect(await screen.findByLabelText("Type instead")).toBeTruthy();
  });
});

describe("voice sale (stubbed speech API)", () => {
  test("live text is not added; stopping adds the utterance once", async () => {
    open("/pos");
    fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
    expect(screen.getByText("Status: Listening...")).toBeTruthy();
    act(() => FakeRecognition.last.say("do chai"));
    expect(screen.getByText("No items yet")).toBeTruthy();
    await press("Stop Recording");
    expect(screen.getByText("Status: Ready")).toBeTruthy();
    expect(quantityOf("Tea")).toBe("2");

    await press("Start Recording");
    act(() => FakeRecognition.last.say("ek chai"));
    await press("Stop Recording");
    expect(quantityOf("Tea")).toBe("3");
  });

  test("leaving the page stops the microphone and keeps the words", async () => {
    open("/pos");
    fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
    const recognition = FakeRecognition.last;
    act(() => recognition.say("ek chai", false));
    await act(async () => void fireEvent.click(mainNav().getByRole("link", { name: "Dashboard" })));
    await screen.findByText("Quick actions");
    expect(recognition.stopped).toBe(true);
    fireEvent.click(mainNav().getByRole("link", { name: "Voice POS" }));
    expect(await screen.findByLabelText("Quantity of Tea")).toBeTruthy();
  });
});

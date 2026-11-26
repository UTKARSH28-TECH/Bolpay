// The Scan & Sell screen with a MOCKED camera and a faked server. It does not prove a real camera works.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";

const camera = vi.hoisted(() => ({ onCode: (_: string) => {}, opened: 0, stopped: 0, problem: null as null | string }));
vi.mock("../scan/camera.ts", async (original) => {
  const real = await original<typeof import("../scan/camera.ts")>();
  return {
    ...real,
    openCamera: async ({ onCode }: { onCode: (code: string) => void }) => {
      if (camera.problem) throw new real.CameraError(camera.problem as any);
      camera.onCode = onCode;
      camera.opened++;
      return { cameras: [{ deviceId: "a", label: "Back" }], deviceId: "a", stop: () => camera.stopped++ };
    }
  };
});

const product = (id: string, name: string, barcode: string, over: object = {}) => ({
  id, name, aliases: [name.toLowerCase()], sku: "", barcode, unit: "packet", customUnit: "", unitLabel: "packet", sellingPrice: 10, stock: 2, ...over
});
const maggi = product("p1", "Maggi", "8901000000011", { sellingPrice: 14 });
const parle = product("p2", "Parle-G", "8901000000028");
const sugar = product("p3", "Sugar", "8901000000035", { unit: "kg", unitLabel: "kg", sellingPrice: 46, stock: 20 });
const old = { ...product("p4", "Old soap", "8901000000042"), status: "inactive" };

const account = (role: string) => ({
  success: true,
  user: { id: "u1", name: "Asha", email: "a@example.test", role },
  shop: { id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "", address: { line1: "", line2: "", city: "", state: "", pincode: "" }, language: "en", currency: "INR", timezone: "Asia/Kolkata" }
});

let role: string;
let shop: any[];
let lookups: string[];
let posts: Array<{ url: string; body: any }>;
let lookupFails: boolean;
let lookupHeld: Array<() => void> | null;
let clock: number;

beforeAll(async () => {
  await import("../pages/ScanPage.tsx");
  await import("../pages/VoicePosPage.tsx");
});

beforeEach(() => {
  Object.assign(camera, { opened: 0, stopped: 0, problem: null });
  role = "owner";
  shop = [maggi, parle, sugar];
  lookups = [];
  posts = [];
  lookupFails = false;
  lookupHeld = null;
  clock = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => data });
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === "/api/auth/me") return reply(200, account(role));
    if (url === "/api/products/catalogue") return reply(200, { success: true, products: shop });
    if (url.startsWith("/api/products/lookup")) {
      const code = decodeURIComponent(url.split("barcode=")[1]);
      lookups.push(code);
      if (lookupHeld) await new Promise<void>((resolve) => lookupHeld!.push(resolve));
      if (lookupFails) return reply(503, { success: false, error: "Database is unavailable. Please try again shortly." });
      const matches = [...shop.map((p) => ({ ...p, status: "active" })), old].filter((p) => p.barcode === code);
      return reply(200, { success: true, barcode: code, matches });
    }
    if (url === "/api/inventory") return reply(200, { success: true, overview: { categories: ["Snacks"] } });
    if (init?.method === "POST") {
      posts.push({ url, body });
      if (url === "/api/products") {
        const created = { ...product("p9", body.name, body.barcode, { sellingPrice: body.sellingPrice, stock: body.stock }), status: "active" };
        shop = [...shop, created];
        return reply(201, { success: true, product: created, aliasWarnings: [] });
      }
      return reply(201, { success: true, transaction: { _id: "tx", total: 28 } });
    }
    return reply(200, { success: true, transactions: [], timeZone: "Asia/Kolkata" });
  });
});

const open = async (path = "/scan") => {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
  await screen.findByRole("heading", { level: 1 });
  await screen.findByLabelText(path === "/scan" ? "Enter barcode by hand" : "Type instead");
  return view;
};
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const startCamera = () => press("Start scanning");
/** One camera read, `later` milliseconds after the previous one. */
const scan = (code: string, later = 2000) =>
  act(async () => {
    clock += later;
    camera.onCode(code);
  });
const enter = async (code: string) => {
  const box = screen.getByLabelText("Enter barcode by hand");
  fireEvent.change(box, { target: { value: code } });
  await act(async () => void fireEvent.submit(box.closest("form")!));
};
const result = () => within(screen.getByRole("region", { name: "Scan result" }));
const quantityOf = (name: string) => (screen.queryByLabelText(`Quantity of ${name}`) as HTMLInputElement | null)?.value ?? null;

describe("camera on the screen", () => {
  test("nothing is opened until Start; Stop closes it; leaving closes it", async () => {
    const view = await open();
    expect(camera.opened).toBe(0);
    expect(screen.getByText("Camera is off")).toBeTruthy();
    await startCamera();
    expect(camera.opened).toBe(1);
    await press("Stop scanning");
    expect(camera.stopped).toBe(1);
    await startCamera();
    view.unmount();
    expect(camera.stopped).toBe(2);
  });

  test.each([
    ["denied", /permission was denied/],
    ["no-camera", /No camera was found/],
    ["insecure", /secure address/]
  ])("a %s camera is explained and typing still works", async (problem, message) => {
    camera.problem = problem;
    await open();
    await startCamera();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try the camera again" })).toBeTruthy();
    await enter(maggi.barcode);
    expect(result().getByText("Maggi")).toBeTruthy();
  });
});

describe("scanning into the bill", () => {
  test("a scan adds the product and shows price, unit and stock", async () => {
    await open();
    await startCamera();
    await scan(maggi.barcode);
    expect(result().getByText("Added to the bill")).toBeTruthy();
    expect(result().getByText("₹14 per packet · Stock: 2 packet")).toBeTruthy();
    expect(quantityOf("Maggi")).toBe("1");
    expect(camera.stopped).toBe(0); // stays on for the next product
  });

  test("a packet held in view is added once; scanning it again later adds one more", async () => {
    await open();
    await startCamera();
    await scan(maggi.barcode);
    for (let i = 0; i < 20; i++) await scan(maggi.barcode, 120);
    expect(quantityOf("Maggi")).toBe("1");
    expect(lookups).toHaveLength(1);
    await scan(maggi.barcode, 1600);
    await scan(parle.barcode, 100);
    await scan(maggi.barcode, 1600);
    expect([quantityOf("Maggi"), quantityOf("Parle-G")]).toEqual(["3", "1"]);
    expect(result().getByText(/More than in stock. Recorded stock: 2 packet./)).toBeTruthy();
  });

  test("while a lookup is pending, the same code is not looked up or added twice", async () => {
    await open();
    await startCamera();
    lookupHeld = [];
    await scan(maggi.barcode);
    expect(result().getByText(/Looking up/)).toBeTruthy();
    await scan(maggi.barcode, 5000);
    await enter(maggi.barcode);
    expect(lookups).toHaveLength(1);
    await act(async () => lookupHeld!.splice(0).forEach((resolve) => resolve()));
    expect(quantityOf("Maggi")).toBe("1");
  });

  test("goods sold by weight ask for the amount instead of adding 1", async () => {
    await open();
    await startCamera();
    await scan(sugar.barcode);
    expect(quantityOf("Sugar")).toBeNull();
    await scan(maggi.barcode); // ignored while the question is open
    expect(quantityOf("Maggi")).toBeNull();
    fireEvent.change(result().getByLabelText("How much? (kg)"), { target: { value: "0.5" } });
    await press("Add to bill");
    expect(quantityOf("Sugar")).toBe("0.5");
  });

  test("an inactive product is reported and not added", async () => {
    await open();
    await startCamera();
    await scan(old.barcode);
    expect(result().getByText("Old soap is inactive, so it cannot be sold.")).toBeTruthy();
    expect(screen.getByText("No items yet")).toBeTruthy();
  });

  test("a failed lookup shows the error and can be retried", async () => {
    lookupFails = true;
    await open();
    await startCamera();
    await scan(maggi.barcode);
    expect(result().getByText(/Database is unavailable/)).toBeTruthy();
    lookupFails = false;
    await press("Try again");
    expect(result().getByText("Maggi")).toBeTruthy();
  });

  test("the saved sale uses the shared bill", async () => {
    await open();
    await startCamera();
    await scan(maggi.barcode);
    await scan(maggi.barcode);
    await press("Confirm & Save Sale");
    const sale = posts.find((p) => p.url === "/api/transactions")!.body;
    expect(sale.items).toEqual([expect.objectContaining({ productId: "p1", quantity: 2, unit: "packet", expectedUnitPrice: 14, decision: "confirmed" })]);
    await scan(parle.barcode);
    expect([quantityOf("Maggi"), quantityOf("Parle-G")]).toEqual([null, "1"]); // a new bill
  });
});

describe("one bill for voice and scanning", () => {
  test("a scanned product merges with the voice line; other voice items stay", async () => {
    await open("/pos");
    const box = screen.getByLabelText("Type instead");
    fireEvent.change(box, { target: { value: "2 maggi aur 3 parle-g" } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    await act(async () => void fireEvent.click(screen.getAllByRole("link", { name: "Scan & Sell" })[0]));
    await screen.findByLabelText("Enter barcode by hand");
    await startCamera();
    await scan(maggi.barcode);
    expect([quantityOf("Maggi"), quantityOf("Parle-G")]).toEqual(["3", "3"]);
    expect(within(screen.getByRole("list", { name: "Bill items" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Add item manually" })).toBeTruthy();
  });
});

describe("typing a barcode", () => {
  test("empty and invalid input is not searched", async () => {
    await open();
    await enter("   ");
    expect(screen.getByText("Enter a barcode.")).toBeTruthy();
    await enter("12");
    expect(screen.getByText("Use 3 to 64 letters, numbers or symbols.")).toBeTruthy();
    expect(lookups).toEqual([]);
  });

  test("Enter finds the product; it is added only on request, once", async () => {
    await open();
    await enter("8901 0000 00011");
    expect(lookups).toEqual([maggi.barcode]);
    expect(screen.getByText("No items yet")).toBeTruthy();
    await press("Add to bill");
    expect(quantityOf("Maggi")).toBe("1");
    expect(result().queryByRole("button", { name: "Add to bill" })).toBeNull();
  });
});

describe("unknown barcode", () => {
  test("nothing is added; the code and the choices are shown", async () => {
    await open();
    await startCamera();
    await scan("9999999999999");
    expect(result().getByText("Product not found in your inventory.")).toBeTruthy();
    expect(result().getByText("9999999999999")).toBeTruthy();
    for (const name of ["Register product", "Search catalogue", "Enter barcode by hand", "Scan again", "Cancel"]) {
      expect(result().getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.getByText("No items yet")).toBeTruthy();
    await scan(maggi.barcode); // paused until answered
    expect(quantityOf("Maggi")).toBeNull();
    await press("Scan again");
    await scan(maggi.barcode);
    expect(quantityOf("Maggi")).toBe("1");
  });

  test("searching the catalogue still needs an explicit add", async () => {
    await open();
    await enter("9999999999999");
    await press("Search catalogue");
    fireEvent.change(result().getByLabelText("Search your catalogue"), { target: { value: "parle" } });
    await act(async () => void fireEvent.click(within(result().getByRole("list", { name: "Search results" })).getByRole("button")));
    expect(screen.getByText("No items yet")).toBeTruthy();
    await press("Add to bill");
    expect(quantityOf("Parle-G")).toBe("1");
  });

  test("registering prefills the barcode, stops the camera and does not add by itself", async () => {
    await open();
    await startCamera();
    await scan("9999999999999");
    await press("Register product");
    expect(camera.stopped).toBe(1);
    expect((screen.getByLabelText("Barcode (optional)") as HTMLInputElement).value).toBe("9999999999999");
    fireEvent.change(screen.getByLabelText("Product name"), { target: { value: "Namkeen" } });
    fireEvent.change(screen.getByLabelText("Selling price (₹)"), { target: { value: "20" } });
    await press("Add product");
    expect(posts[0].body).toMatchObject({ name: "Namkeen", barcode: "9999999999999", sellingPrice: 20 });
    expect(await screen.findByText("Product registered. It is not in the bill yet.")).toBeTruthy();
    expect(screen.getByText("No items yet")).toBeTruthy();
    await press("Add to bill");
    expect(quantityOf("Namkeen")).toBe("1");
  });

  test("staff are not offered registration", async () => {
    role = "staff";
    await open();
    await enter("9999999999999");
    expect(result().queryByRole("button", { name: "Register product" })).toBeNull();
    expect(result().getByText("Only the shop owner can register products.")).toBeTruthy();
  });
});

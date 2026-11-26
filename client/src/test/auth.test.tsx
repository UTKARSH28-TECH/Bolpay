// Sign-in, onboarding, protected routes and sign-out in the UI. The server is faked here;
// its real behaviour is tested in server/test/auth.test.js.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../App.tsx";

const PASSWORD = "a-long-test-password";
const emptyAddress = { line1: "", line2: "", city: "", state: "", pincode: "" };
const today = { success: true, date: "2026-11-26", summary: { totalSales: 0, transactionCount: 0, averageSale: 0, itemsSold: 0 }, topProducts: [], hourlySales: [] };

/** A small stand-in for the server: one session, set by login and cleared by logout. */
let server: { user: any; shop: any; down: boolean; expired: boolean; logoutFails: boolean; calls: Array<{ method: string; url: string; body: any }> };

const asha = { id: "u1", name: "Asha", email: "asha@example.test", role: "owner" };
const shop = { id: "s1", name: "Sharma Store", category: "kirana", phone: "", email: "", address: emptyAddress, language: "en", currency: "INR", timezone: "Asia/Kolkata" };

const samosa = { id: "650000000000000000000001", name: "Samosa", aliases: [], sku: "", barcode: "", unit: "piece", customUnit: "", unitLabel: "piece", sellingPrice: 15, stock: 50 };

beforeAll(async () => {
  await Promise.all([import("../pages/DashboardPage.tsx"), import("../pages/VoicePosPage.tsx"), import("../pages/SettingsPage.tsx")]);
});

beforeEach(() => {
  localStorage.clear();
  server = { user: null, shop: null, down: false, expired: false, logoutFails: false, calls: [] };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    server.calls.push({ method, url, body });
    const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => data });
    if (server.down) throw new TypeError("network");

    if (url === "/api/auth/login") {
      if (body.password !== PASSWORD) return reply(401, { success: false, error: "Email or password is incorrect." });
      server.user = asha;
      server.shop = shop;
      server.expired = false;
      return reply(200, { success: true, user: server.user, shop: server.shop });
    }
    if (url === "/api/auth/register") {
      if (body.email === "taken@example.test") return reply(409, { success: false, error: "An account may already exist for this email. Try signing in." });
      server.user = { ...asha, name: body.name, email: body.email };
      return reply(201, { success: true, user: server.user, shop: null });
    }
    if (url === "/api/auth/logout") {
      if (server.logoutFails) return reply(503, { success: false, error: "Database is unavailable. Please try again shortly." });
      server.user = server.shop = null;
      return reply(200, { success: true });
    }
    if (!server.user || server.expired) return reply(401, { success: false, code: "UNAUTHENTICATED", error: "Please sign in to continue." });
    if (url === "/api/auth/me") return reply(200, { success: true, user: server.user, shop: server.shop });
    if (url === "/api/shop/me") {
      server.shop = { id: "s1", ...body };
      return reply(201, { success: true, shop: server.shop });
    }
    if (url.startsWith("/api/analytics")) return reply(200, today);
    if (url === "/api/products/catalogue") return reply(200, { success: true, products: [samosa] });
    if (method === "POST") return reply(201, { success: true, transaction: { _id: "tx" } });
    return reply(200, { success: true, timeZone: "Asia/Kolkata", transactions: [] });
  });
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const heading = (name: string) => screen.findByRole("heading", { name, level: 1 });
const signedInAs = () => {
  server.user = asha;
  server.shop = shop;
};

async function signIn(password = PASSWORD) {
  fill("Email", "asha@example.test");
  fill("Password", password);
  await click("Sign in");
}

describe("protected routes", () => {
  test.each(["/", "/pos", "/analytics", "/settings", "/inventory", "/onboarding"])("signed out, %s shows the sign-in page", async (path) => {
    open(path);
    expect(await heading("Sign in")).toBeTruthy();
    expect(server.calls.some((c) => c.url.startsWith("/api/analytics") || c.url.startsWith("/api/transactions"))).toBe(false);
  });

  test("after signing in, you return to the page you asked for", async () => {
    open("/pos");
    await heading("Sign in");
    await signIn();
    expect(await heading("Voice POS")).toBeTruthy();
  });

  test("a stored session opens the app directly, without anything in localStorage", async () => {
    signedInAs();
    open("/");
    expect(await heading("Dashboard")).toBeTruthy();
    expect(screen.getByText("Sharma Store")).toBeTruthy();
    expect(localStorage.length).toBe(0);
  });

  test("an unreachable server shows a retry screen, not the app or a fake sign-in", async () => {
    server.down = true;
    open("/");
    expect(await screen.findByText(/Cannot reach the BolPay server/)).toBeTruthy();
    server.down = false;
    await click("Try again");
    expect(await heading("Sign in")).toBeTruthy();
  });
});

describe("sign in", () => {
  test("wrong password shows the server's message and stays on the page", async () => {
    open("/login");
    await heading("Sign in");
    await signIn("wrong-password");
    expect(await screen.findByText("Email or password is incorrect.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sign in", level: 1 })).toBeTruthy();
  });

  test("empty fields are not sent", async () => {
    open("/login");
    await heading("Sign in");
    await click("Sign in");
    expect(screen.getByText("Enter your email and password.")).toBeTruthy();
    expect(server.calls.some((c) => c.url === "/api/auth/login")).toBe(false);
  });
});

describe("registration and onboarding", () => {
  test("field errors block submission", async () => {
    open("/register");
    await heading("Create your account");
    fill("Email", "bad");
    fill("Password", "short");
    await click("Continue");
    expect(screen.getByText("Enter your name.")).toBeTruthy();
    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
    expect(screen.getByText("Use at least 8 characters.", { selector: "p" })).toBeTruthy();
    expect(server.calls.some((c) => c.url === "/api/auth/register")).toBe(false);
  });

  test("a duplicate account is reported", async () => {
    open("/register");
    await heading("Create your account");
    fill("Your name", "Asha");
    fill("Email", "taken@example.test");
    fill("Password", PASSWORD);
    await click("Continue");
    expect(await screen.findByText(/may already exist/)).toBeTruthy();
  });

  test("register, set up the shop in steps, then land on the dashboard", async () => {
    open("/register");
    await heading("Create your account");
    fill("Your name", "Asha");
    fill("Email", "asha@example.test");
    fill("Password", PASSWORD);
    await click("Continue");

    expect(await heading("Set up your shop")).toBeTruthy();
    await click("Continue");
    expect(screen.getByText("Choose a shop category.")).toBeTruthy();
    fill("Shop name", "Sharma Store");
    fill("Shop category", "kirana");
    await click("Continue");
    fill("Shop phone (optional)", "123");
    await click("Continue");
    expect(screen.getByText("Enter a phone number with 8 to 15 digits.")).toBeTruthy();
    await click("Skip"); // contact
    await click("Skip"); // address
    expect(screen.getByRole("heading", { name: "Review and finish" })).toBeTruthy();
    await click("Finish setup");

    expect(await heading("Dashboard")).toBeTruthy();
    const put = server.calls.find((c) => c.method === "PUT")!;
    expect(put.body).toMatchObject({ name: "Sharma Store", category: "kirana", phone: "", currency: "INR", timezone: "Asia/Kolkata" });
  });
});

describe("sign out and session expiry", () => {
  test("signing out returns to sign-in and discards the unsaved sale", async () => {
    signedInAs();
    open("/pos");
    await heading("Voice POS");
    await screen.findByLabelText("Type instead");
    fill("Type instead", "teen samosa");
    await click("Add");
    expect(screen.getByRole("button", { name: "Confirm & Save Sale" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Shop profile" }));
    await click("Sign out");
    expect(await heading("Sign in")).toBeTruthy();
    expect(screen.getByText("You have signed out.")).toBeTruthy();

    await signIn();
    expect(await heading("Dashboard")).toBeTruthy(); // not the page the last person was on
    fireEvent.click(screen.getAllByRole("link", { name: "Voice POS" })[0]);
    expect(await screen.findByText("No items yet")).toBeTruthy();
  });

  test("if sign-out fails on the server, the app does not pretend to be signed out", async () => {
    signedInAs();
    server.logoutFails = true;
    open("/");
    await heading("Dashboard");
    fireEvent.click(screen.getByRole("button", { name: "Shop profile" }));
    await click("Sign out");
    expect(await screen.findByText(/Database is unavailable/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dashboard", level: 1 })).toBeTruthy();
  });

  test("an ended session during a save returns to sign-in and says the sale was not saved", async () => {
    signedInAs();
    open("/pos");
    await heading("Voice POS");
    await screen.findByLabelText("Type instead");
    fill("Type instead", "teen samosa");
    await click("Add");
    server.expired = true;
    await click("Confirm & Save Sale");
    expect(await heading("Sign in")).toBeTruthy();
    expect(screen.getByText("Your session has ended. Please sign in again.")).toBeTruthy();
    expect(screen.getByText(/this sale was not saved/)).toBeTruthy();
  });
});

describe("settings", () => {
  test("the owner can change the shop; Hindi becomes the default voice language", async () => {
    signedInAs();
    open("/settings");
    await heading("Settings");
    fill("Shop name", "Sharma General Store");
    fill("Preferred language", "hi");
    await click("Save shop profile");
    expect(await screen.findByText("Shop profile saved.")).toBeTruthy();
    expect(screen.getAllByText("Sharma General Store").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("link", { name: "Voice POS" })[0]);
    expect(((await screen.findByLabelText("Speech language")) as HTMLSelectElement).value).toBe("hi-IN");
  });

  test("staff see the shop profile read-only", async () => {
    signedInAs();
    server.user = { ...asha, role: "staff" };
    open("/settings");
    await heading("Settings");
    expect((screen.getByLabelText("Shop name") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save shop profile" })).toBeNull();
  });
});

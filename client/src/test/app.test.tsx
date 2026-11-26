// Component tests for the app shell and the sale flow. The network and the browser's speech API are stubbed.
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

let posts: any[];
let saveStatus: number;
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
  analyticsOk = true;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    if (url === "/api/auth/me") return reply(200, account); // signed in
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return saveStatus === 201 ? reply(201, { success: true, transaction: { _id: "tx-1" } }) : reply(saveStatus, { success: false });
    }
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
  fireEvent.click(screen.getByRole("button", { name: "Use text" }));
};
const saveButton = () => screen.getByRole("button", { name: "Confirm & Save Sale" }) as HTMLButtonElement;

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
  test("planned modules say they are not built", async () => {
    open("/");
    await screen.findByRole("heading", { name: "Dashboard" }); // after the session check
    fireEvent.click(mainNav().getByRole("link", { name: /Inventory/ }));
    expect(await screen.findByText(/Not built yet · planned for Phase 3/)).toBeTruthy();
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

describe("typed sale", () => {
  test("accepted items are saved once, with the same payload as before", async () => {
    open("/pos");
    await type("do parle ji aur ek chai");
    const button = saveButton();
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(await screen.findByText("Sale saved successfully")).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0].total).toBe(30);
    expect(posts[0].items.map((i: any) => [i.productName, i.quantity, i.decision])).toEqual([
      ["Parle-G", 2, "accept"],
      ["Tea", 1, "accept"]
    ]);
  });

  test("an uncertain item blocks saving until confirmed", async () => {
    open("/pos");
    await type("ek samosse");
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(saveButton().disabled).toBe(false);
  });

  test("an unknown item can be given a product", async () => {
    open("/pos");
    await type("paanch rupay wali chocolate");
    fireEvent.change(screen.getByRole("combobox", { name: 'Product for "chocolate"' }), { target: { value: "chips" } });
    expect(saveButton().disabled).toBe(false);
  });

  test("a failed save shows the error and allows another attempt", async () => {
    saveStatus = 503;
    open("/pos");
    await type("teen samosa");
    await act(async () => void fireEvent.click(saveButton()));
    expect((await screen.findAllByText(/database is unavailable/i)).length).toBeGreaterThan(0);
    expect(saveButton().disabled).toBe(false);
  });

  test("the sale and its confirmations survive visiting another page", async () => {
    open("/pos");
    await type("ek samosse");
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(mainNav().getByRole("link", { name: "Dashboard" }));
    await screen.findByText("Quick actions");
    fireEvent.click(mainNav().getByRole("link", { name: "Voice POS" }));
    await screen.findByText("confirmed");
    expect(saveButton().disabled).toBe(false);
  });

  test("clearing hand-confirmed work asks first", async () => {
    open("/pos");
    await type("ek samosse");
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Discard this sale?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard sale" }));
    expect(screen.getByText("No sale yet")).toBeTruthy();
  });

  test("the same phrase after clearing is a fresh, unsaved sale", async () => {
    open("/pos");
    await type("teen samosa");
    await act(async () => void fireEvent.click(saveButton()));
    fireEvent.click(await screen.findByRole("button", { name: "New Sale" }));
    await type("teen samosa");
    expect(saveButton().disabled).toBe(false);
    expect(screen.queryByText("Sale saved successfully")).toBeNull();
  });
});

describe("voice sale (stubbed speech API)", () => {
  test("listening, live text, stop, then the parsed sale", async () => {
    open("/pos");
    fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
    expect(screen.getByText("Status: Listening...")).toBeTruthy();
    act(() => FakeRecognition.last.say("do chai"));
    expect(saveButton().disabled).toBe(true); // locked while listening
    fireEvent.click(screen.getByRole("button", { name: "Stop Recording" }));
    expect(screen.getByText("Status: Ready")).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  test("leaving the page stops the microphone and keeps the words", async () => {
    open("/pos");
    fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
    const recognition = FakeRecognition.last;
    act(() => recognition.say("ek chai", false));
    fireEvent.click(mainNav().getByRole("link", { name: "Dashboard" }));
    await screen.findByText("Quick actions");
    expect(recognition.stopped).toBe(true);
    fireEvent.click(mainNav().getByRole("link", { name: "Voice POS" }));
    expect(await screen.findByText("Tea")).toBeTruthy();
  });
});

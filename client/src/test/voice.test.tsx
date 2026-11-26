// Shop matching, units and the bill: the acceptance phrases from transcript to cart.
import { describe, expect, test } from "vitest";
import { billView, cartReducer, emptyCart, salePayload, type Cart } from "../voice/cart.ts";
import { interpret } from "../voice/interpret.ts";
import type { CatalogueProduct } from "../voice/types.ts";
import { linePaise, toProductUnit } from "../voice/units.ts";

const product = (name: string, unit: string, sellingPrice: number, aliases: string[], stock = 100): CatalogueProduct => ({
  id: name, name, aliases, sku: "", barcode: "", unit, customUnit: "", unitLabel: unit === "l" ? "L" : unit, sellingPrice, stock
});

const SHOP: CatalogueProduct[] = [
  product("Parle-G", "packet", 10, ["parle g", "parle ji", "पारले जी"]),
  product("Maggi", "packet", 14, ["maggie", "मैगी"], 4),
  product("Biscuit", "packet", 5, ["biskut", "बिस्कुट"]),
  product("Sugar", "kg", 46, ["cheeni", "चीनी"]),
  product("Rice", "kg", 60, ["chawal", "चावल"]),
  product("Potato", "kg", 30, ["aloo", "आलू"]),
  product("Paneer", "kg", 400, ["पनीर"]),
  product("Flour", "kg", 45, ["aata", "atta", "आटा"]),
  product("Tomato", "kg", 40, ["tamatar", "टमाटर"]),
  product("Milk", "l", 56, ["doodh", "दूध"]),
  product("Eggs", "piece", 7, ["anda", "अंडा"]),
  product("Water", "bottle", 20, ["paani", "pani", "पानी"])
];

const say = (...utterances: string[]) => (products = SHOP): Cart =>
  utterances.reduce((cart, t) => cartReducer(cart, { type: "heard", transcript: t, mentions: interpret(t, products) }), emptyCart("key-12345678"));
const lines = (cart: Cart) => cart.lines.map((l) => `${l.productId} ${l.quantity}`);
const waiting = (cart: Cart) => cart.pending.map((m) => `${m.status}:${m.item.productPhrase}:${m.item.quantity}`);

const CASES: Array<[string, string[], string[]?]> = [
  ["10 Parle-G aur 5 Maggi add kar do", ["Parle-G 10", "Maggi 5"]],
  ["2 Maggi add karo", ["Maggi 2"]],
  ["3 packet Maggi de do", ["Maggi 3"]],
  ["Aadha kilo cheeni", ["Sugar 0.5"]],
  ["Ek kilo chawal", ["Rice 1"]],
  ["Do kilo aloo add kar do", ["Potato 2"]],
  ["250 gram paneer", ["Paneer 0.25"]],
  ["Dedh litre doodh", ["Milk 1.5"]],
  ["Dhai kilo aata", ["Flour 2.5"]],
  ["Pone kilo tamatar", ["Tomato 0.75"]],
  ["Ek dozen anda", ["Eggs 12"]],
  ["Gyarah biscuit packet", ["Biscuit 11"]],
  ["Bees bottle paani", ["Water 20"]],
  ["Maggi aur Parle G add kar do", [], ["review:maggi:1", "review:parle g:1"]],
  ["5 parle g aur 2 parle g", ["Parle-G 7"]],
  ["2 kilo cheeni aur aadha kilo cheeni", ["Sugar 2.5"]],
  ["1.5 litre milk aur 500 ml milk", ["Milk 2"]],
  ["5 unknown product add karo", [], ["unknown:unknown product:5"]],
  ["10 Maggi add kar do", ["Maggi 10"]],
  ["5 packet Maggi, 2 kilo cheeni, aur 3 bottle paani bill bana do", ["Maggi 5", "Sugar 2", "Water 3"]],
  ["दस पारले जी और पांच मैगी ऐड कर दो", ["Parle-G 10", "Maggi 5"]],
  ["आधा किलो चीनी और डेढ़ लीटर दूध", ["Sugar 0.5", "Milk 1.5"]],
  ["२५० ग्राम पनीर", ["Paneer 0.25"]],
  ["एक दर्जन अंडा", ["Eggs 12"]],
  ["बीस बोतल पानी", ["Water 20"]]
];

describe("from speech to bill", () => {
  test.each(CASES)("%s", (text, expected, pending = []) => {
    const cart = say(text)();
    expect(lines(cart)).toEqual(expected);
    expect(waiting(cart)).toEqual(pending);
  });

  test("each utterance adds to the bill instead of replacing it", () => {
    expect(lines(say("2 maggi", "aadha kilo cheeni", "1 maggi")())).toEqual(["Maggi 3", "Sugar 0.5"]);
  });

  test("a bill quantity above the recorded stock warns but can still be saved", () => {
    const view = billView(say("10 Maggi add kar do")(), SHOP);
    expect(view.lines[0].stockWarning).toBe("Recorded stock: 4 packet.");
    expect(view.canSave).toBe(true);
  });
});

describe("nothing doubtful is added silently", () => {
  const teas = [product("Masala Tea", "piece", 15, ["chai"]), product("Plain Tea", "piece", 10, ["chai"])];

  test("a name shared by two products asks which one, whatever their order", () => {
    for (const shop of [teas, [...teas].reverse()]) {
      const [m] = interpret("ek chai", shop);
      expect([m.status, m.how, [...m.candidates].sort()]).toEqual(["review", "shared", ["Masala Tea", "Plain Tea"]]);
    }
  });

  test("part of a name offers the candidates", () => {
    const sizes = [product("Maggi Masala 70g", "packet", 14, []), product("Maggi Masala 140g", "packet", 28, [])];
    const [m] = interpret("2 maggi masala", sizes);
    expect([m.status, m.how, m.candidates.length]).toEqual(["review", "partial", 2]);
  });

  test("a near spelling is only a suggestion, however close", () => {
    const [m] = interpret("2 parle jii", SHOP);
    expect([m.status, m.how, m.candidates[0]]).toEqual(["review", "similar", "Parle-G"]);
  });

  test("a typed SKU or barcode is an exact match", () => {
    const coded = [{ ...product("Soap", "piece", 30, []), sku: "SP-9", barcode: "8901234567890" }];
    expect(interpret("2 8901234567890", coded)[0].status).toBe("ready");
    expect(interpret("2 sp 9", coded)[0].candidates).toEqual(["Soap"]);
  });

  test("units that do not fit, or are missing for loose goods, go to review", () => {
    const reason = (t: string) => interpret(t, SHOP)[0].reason;
    expect(reason("2 cheeni")).toBe("Sold per kg. Enter how much.");
    expect(reason("2 bottle maggi")).toBe("Sold per packet, but you said bottle.");
    expect(reason("aadha maggi")).toBe("Sold only in whole packet.");
    expect(reason("2 litre cheeni")).toBe("Sold per kg, but you said L.");
  });

  test("Hindi words match only through the shop's aliases", () => {
    const [m] = interpret("दो चीनी", [product("Sugar", "kg", 46, ["cheeni"])]);
    expect(m.status).toBe("unknown");
  });

  test("an empty shop matches nothing and the built-in sample products never appear", () => {
    for (const text of ["do chai", "ek samosa aur 2 parle g"]) {
      for (const m of interpret(text, [])) expect([m.status, m.candidates]).toEqual(["unknown", []]);
    }
  });
});

describe("units and money", () => {
  test("conversions are exact and limited", () => {
    const sugar = { unit: "kg", unitLabel: "kg" };
    const eggs = { unit: "dozen", unitLabel: "dozen" };
    expect(toProductUnit(500, "g", sugar)).toEqual({ quantity: 0.5 });
    expect(toProductUnit(24, "piece", eggs)).toEqual({ quantity: 2 });
    expect(toProductUnit(10, "piece", eggs)).toHaveProperty("problem");
    expect(toProductUnit(1, "packet", { unit: "box", unitLabel: "box" })).toHaveProperty("problem");
    expect(toProductUnit(0.0001, "kg", sugar)).toHaveProperty("problem");
  });

  test("line amounts round half up like the server", () => {
    expect(linePaise(0.25, 45.5)).toBe(1138);
    expect(linePaise(3, 0.1)).toBe(30);
    expect(billView(say("aadha kilo cheeni aur 3 maggi")(), SHOP).total).toBe(65);
  });
});

describe("the bill", () => {
  test("resolve, edit, remove and manual add", () => {
    let cart = say("maggi aur 2 unknown thing")();
    expect(billView(cart, SHOP).canSave).toBe(false);
    cart = cartReducer(cart, { type: "resolve", id: cart.pending[0].id, productId: "Maggi", quantity: 2 });
    expect(billView(cart, SHOP).canSave).toBe(false); // one item still waiting
    cart = cartReducer(cart, { type: "dismiss", id: cart.pending[0].id });
    cart = cartReducer(cart, { type: "add", productId: "Milk", quantity: 1 });
    cart = cartReducer(cart, { type: "quantity", productId: "Maggi", quantity: "4" });
    expect(lines(cart)).toEqual(["Maggi 4", "Milk 1"]);
    expect(billView(cart, SHOP).canSave).toBe(true);
    cart = cartReducer(cart, { type: "quantity", productId: "Maggi", quantity: "2.5" });
    expect(billView(cart, SHOP).canSave).toBe(false);
    cart = cartReducer(cart, { type: "remove", productId: "Maggi" });
    expect(lines(cart)).toEqual(["Milk 1"]);
  });

  test("payload carries ids, quantities and the same key; the price only for comparison", () => {
    const cart = say("250 gram paneer")();
    const payload = salePayload(cart, SHOP);
    expect(payload.idempotencyKey).toBe(cart.saleKey);
    expect(payload.items).toEqual([expect.objectContaining({ productId: "Paneer", quantity: 0.25, unit: "kg", expectedUnitPrice: 400, decision: "accept" })]);
    expect(payload.items[0]).not.toHaveProperty("subtotal");
    expect(payload).not.toHaveProperty("total");
  });

  test("locked while saving; after saving, the next item starts a new bill with a new key", () => {
    let cart = say("2 maggi")();
    cart = cartReducer(cart, { type: "save", save: { status: "saving" } });
    expect(cartReducer(cart, { type: "remove", productId: "Maggi" })).toBe(cart);
    cart = cartReducer(cart, { type: "save", save: { status: "saved", transactionId: "t1", total: 28, repeated: false } });
    const next = cartReducer(cart, { type: "add", productId: "Milk", quantity: 1 });
    expect(lines(next)).toEqual(["Milk 1"]);
    expect(next.saleKey).not.toBe(cart.saleKey);
  });

  test("a product that disappears blocks saving", () => {
    const view = billView(say("2 maggi")(), SHOP.filter((p) => p.name !== "Maggi"));
    expect(view.canSave).toBe(false);
    expect(view.lines[0].problem).toMatch(/no longer available/);
  });
});

// Tests the pure save-gating / payload logic (no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSaleTranscript, applyUserChoices } from "../nlp/parser.js";
import { buildTransactionPayload, canSaveSale } from "./transactions.js";

const resolve = (text, choices = {}) => {
  const parsed = parseSaleTranscript(text);
  return { parsed, ...applyUserChoices(parsed.items, choices) };
};

test('"do parle ji aur ek chai" can be saved immediately', () => {
  const { items, total, pending } = resolve("do parle ji aur ek chai");
  assert.equal(canSaveSale(items, total, pending), true);
  const payload = buildTransactionPayload("do parle ji aur ek chai", items, total);
  assert.equal(payload.total, 30);
  assert.deepEqual(payload.items.map((i) => i.decision), ["accept", "accept"]);
});

test("review item cannot be saved until the user confirms it, then is sent as 'confirmed'", () => {
  let r = resolve("ek samosse");
  assert.equal(canSaveSale(r.items, r.total, r.pending), false);
  r = resolve("ek samosse", { 0: "samosa" });
  assert.equal(canSaveSale(r.items, r.total, r.pending), true);
  const [item] = buildTransactionPayload("ek samosse", r.items, r.total).items;
  assert.equal(item.decision, "confirmed");
  assert.equal(item.matchedAlias, "samose"); // user confirmed the parser's own candidate: scores kept
  assert.ok(item.combinedScore > 0.6 && item.combinedScore < 0.85);
});

test("unresolved item cannot be saved until a product is picked; picked product drops the parser's scores", () => {
  let r = resolve("paanch rupay wali chocolate");
  assert.equal(canSaveSale(r.items, r.total, r.pending), false);
  r = resolve("paanch rupay wali chocolate", { 0: "chips" });
  assert.equal(canSaveSale(r.items, r.total, r.pending), true);
  const [item] = buildTransactionPayload("paanch rupay wali chocolate", r.items, r.total).items;
  assert.equal(item.productName, "Chips");
  assert.equal(item.decision, "confirmed");
  assert.equal(item.matchedAlias, null);
  assert.equal(item.combinedScore, null);
});

test("a sale with one unresolved item among accepted ones is blocked", () => {
  const r = resolve("Char Samosa do chai Ek Kachori Papad chai");
  assert.equal(canSaveSale(r.items, r.total, r.pending), false);
});

test("empty sale cannot be saved", () => {
  const r = resolve("de do");
  assert.equal(canSaveSale(r.items, r.total, r.pending), false);
});

test("payload scores are clean numbers within 0..1 (no 1.0000000000000002)", () => {
  const r = resolve("teen samosa");
  for (const it of buildTransactionPayload("teen samosa", r.items, r.total).items) {
    for (const k of ["levenshteinScore", "tfidfScore", "combinedScore"]) assert.ok(it[k] >= 0 && it[k] <= 1, k);
  }
});

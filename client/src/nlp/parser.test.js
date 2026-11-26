// Run with: npm test   (Node's built-in test runner, no extra dependencies)
// These tests check parsing correctness. Scores are computed by the real implementation, never hard-coded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSaleTranscript } from "./parser.js";
import { normalizeText } from "./normalize.js";
import { segmentTranscript } from "./segmentation.js";
import { levenshteinDistance, levenshteinSimilarity } from "./similarity.js";
import { buildTfidfModel, vectorize, cosineSimilarity } from "./tfidf.js";

const summary = (text) => parseSaleTranscript(text).items.map((i) => `${i.productName} x${i.quantity}`);

const CASES = [
  ["one chai", ["Tea x1"]],
  ["do parle ji aur ek chai", ["Parle-G x2", "Tea x1"]],
  ["teen samosa", ["Samosa x3"]],
  ["ek packet maggi", ["Maggi x1"]],
  ["do parle g and one chai", ["Parle-G x2", "Tea x1"]],
  ["do parle g aur ek chai", ["Parle-G x2", "Tea x1"]],
  ["2 kachori and 1 samosa", ["Kachori x2", "Samosa x1"]],
  ["दो कचौरी एक समोसा", ["Kachori x2", "Samosa x1"]],
  ["दो चाय और तीन समोसा", ["Tea x2", "Samosa x3"]],
  ["chai", ["Tea x1"]],
  ["ek chai", ["Tea x1"]],
  ["do chai", ["Tea x2"]],
  ["2 samosa", ["Samosa x2"]],
  ["paanch biscuit", ["Biscuit x5"]],
  ["ek chai plus do samosa", ["Tea x1", "Samosa x2"]],
  ["one tea plus two samosa", ["Tea x1", "Samosa x2"]],
  ["do chai, ek coffee", ["Tea x2", "Coffee x1"]],
  ["२ चाय १ समोसा", ["Tea x2", "Samosa x1"]],
  ["ek chai de do", ["Tea x1"]],
  ["chai de do bhai", ["Tea x1"]]
];

for (const [input, expected] of CASES) {
  test(`parses "${input}"`, () => {
    assert.deepEqual(summary(input), expected);
  });
}

test('"teen samsa" -> Samosa x3 (accepted or needs review, never unresolved)', () => {
  const [item] = parseSaleTranscript("teen samsa").items;
  assert.equal(item.productId, "samosa");
  assert.equal(item.quantity, 3);
  assert.notEqual(item.decision, "unresolved");
});

test('"de do" must NOT produce quantity 2 (no sale item at all)', () => {
  assert.deepEqual(parseSaleTranscript("de do").items, []);
  assert.deepEqual(parseSaleTranscript("de do bhai").items, []);
});

test("a price is not a quantity: 'paanch rupay wali chocolate'", () => {
  const [item] = parseSaleTranscript("paanch rupay wali chocolate").items;
  assert.equal(item.quantity, 1);
  assert.equal(item.productPhrase, "chocolate");
});

test("unknown product is not silently invented", () => {
  const [item] = parseSaleTranscript("ek laptop").items;
  assert.equal(item.decision, "unresolved");
  assert.equal(item.productId, null);
});

test("noisy spelling lands on the right product (review or accept)", () => {
  const [item] = parseSaleTranscript("ek samosse").items;
  assert.equal(item.bestCandidate.productId, "samosa");
});

test("total is the sum of subtotals", () => {
  const sale = parseSaleTranscript("do parle ji aur ek chai");
  assert.equal(sale.total, 30);
  assert.equal(sale.requiresConfirmation, false);
});

test("result exposes intermediate values for explainability", () => {
  const [item] = parseSaleTranscript("do parle ji aur ek chai").items;
  for (const key of ["levenshteinScore", "tfidfScore", "combinedScore", "matchedAlias", "productPhrase", "alternatives"]) {
    assert.ok(key in item, `missing ${key}`);
  }
});

test("empty / non-string input is safe", () => {
  assert.deepEqual(parseSaleTranscript("").items, []);
  assert.deepEqual(parseSaleTranscript(undefined).items, []);
});

// --- building blocks ---
test("normalizeText", () => {
  assert.equal(normalizeText("Parle-G"), "parle g");
  assert.equal(normalizeText("PARLE JI"), "parle ji");
  assert.equal(normalizeText("  DO   CHAI  "), "do chai");
  assert.equal(normalizeText("२ चाय"), "2 chai");
});

test("segmentTranscript", () => {
  assert.deepEqual(segmentTranscript("do parle ji aur ek chai"), ["do parle ji", "ek chai"]);
  assert.deepEqual(segmentTranscript("2 samosa and 1 chai"), ["2 samosa", "1 chai"]);
  assert.deepEqual(segmentTranscript("one tea plus two samosa"), ["one tea", "two samosa"]);
});

test("levenshtein", () => {
  assert.equal(levenshteinDistance("kitten", "sitting"), 3);
  assert.equal(levenshteinSimilarity("chai", "chai"), 1);
  assert.equal(levenshteinSimilarity("", "chai"), 0);
  assert.equal(levenshteinSimilarity("", ""), 0);
});

test("tf-idf cosine: identical text = 1, similar > unrelated", () => {
  const model = buildTfidfModel(["samosa", "kachori", "chai"], { minN: 2, maxN: 4 });
  const v = (t) => vectorize(t, model);
  assert.ok(Math.abs(cosineSimilarity(v("samosa"), v("samosa")) - 1) < 1e-9);
  assert.ok(cosineSimilarity(v("samsa"), v("samosa")) > cosineSimilarity(v("samsa"), v("chai")));
});

// --- product-aware segmentation (regression: real speech transcript) ---
test("real transcript: unknown word 'papad' is NOT absorbed into Kachori", () => {
  const items = parseSaleTranscript("Char Samosa do chai Ek Kachori Papad chai").items;
  assert.deepEqual(
    items.map((i) => [i.productName, i.quantity, i.decision]),
    [
      ["Samosa", 4, "accept"],
      ["Tea", 2, "accept"],
      ["Kachori", 1, "accept"],
      [null, 1, "unresolved"],
      ["Tea", 1, "accept"]
    ]
  );
  assert.equal(items[3].productPhrase, "papad");
  assert.equal(parseSaleTranscript("Char Samosa do chai Ek Kachori Papad chai").requiresConfirmation, true);
});

test("'kachori papad chai' keeps Kachori, flags papad, finds chai separately", () => {
  assert.deepEqual(summary("kachori papad chai"), ["Kachori x1", "null x1", "Tea x1"]);
});

test("items without separators are split by product", () => {
  assert.deepEqual(summary("char samosa do chai ek kachori"), ["Samosa x4", "Tea x2", "Kachori x1"]);
});

test("quantity binds to the nearest FOLLOWING product", () => {
  assert.deepEqual(summary("ek chai do samosa"), ["Tea x1", "Samosa x2"]);
  assert.deepEqual(summary("chai do samosa"), ["Tea x1", "Samosa x2"]);
});

test("trailing quantity still binds backwards: 'samosa 2'", () => {
  assert.deepEqual(summary("samosa 2"), ["Samosa x2"]);
});

test("multi-word aliases stay whole (longest match first)", () => {
  assert.deepEqual(summary("do coca cola ek good day"), ["Coke x2", "Good Day x1"]);
  assert.deepEqual(summary("do parle ji ek parle g"), ["Parle-G x2", "Parle-G x1"]);
});

test("two noisy products in a row are judged separately", () => {
  assert.deepEqual(summary("samosse chaii"), ["Samosa x1", "Tea x1"]);
});

test("segmentTranscript is product-aware", () => {
  assert.deepEqual(segmentTranscript("char samosa do chai ek kachori papad chai"), [
    "char samosa", "do chai", "ek kachori", "papad", "chai"
  ]);
});

// --- fields exposed for the explanation panel ---
test("explainability fields: segments, segmentIndex, quantityToken, matchConfig", () => {
  const sale = parseSaleTranscript("do parle ji aur ek chai");
  assert.deepEqual(sale.segments, ["do parle ji", "ek chai"]);
  assert.deepEqual(sale.matchConfig, { alpha: 0.6, acceptThreshold: 0.85, reviewThreshold: 0.6 });
  assert.deepEqual(sale.items.map((i) => [i.segmentIndex, i.quantityToken]), [[0, "do"], [1, "ek"]]);
});

test("quantityToken is null when the default quantity is used", () => {
  assert.equal(parseSaleTranscript("chai").items[0].quantityToken, null);
});

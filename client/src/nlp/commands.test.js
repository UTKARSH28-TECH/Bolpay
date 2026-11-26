// Phase 4 parser behaviour with a shop-style catalogue: commands, numbers, fractions, units.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NLP_CONFIG } from "./config.js";
import { normalizeText } from "./normalize.js";
import { parseSaleTranscript } from "./parser.js";

const config = { ...NLP_CONFIG, transliterateProducts: false };
const p = (id, name, ...aliases) => ({ id, name, price: 10, aliases });
const shop = [
  p("pg", "Parle-G", "parle g", "parle ji", "पारले जी"), p("mg", "Maggi", "maggie", "मैगी"), p("su", "Sugar", "cheeni", "chini", "चीनी"),
  p("ri", "Rice", "chawal", "चावल"), p("po", "Potato", "aloo", "आलू"), p("pa", "Paneer", "पनीर"), p("mi", "Milk", "doodh", "दूध"),
  p("fl", "Flour", "aata", "atta", "आटा"), p("to", "Tomato", "tamatar", "टमाटर"), p("eg", "Eggs", "anda", "अंडा"),
  p("bi", "Biscuit", "biskut", "बिस्कुट"), p("wa", "Water", "paani", "pani", "पानी")
];

/** "Maggi:5", "Sugar:0.5kg", "?kar:1"; a trailing "~" means no quantity was heard. */
const read = (text, catalogue = shop) =>
  parseSaleTranscript(text, { catalogue, config }).items.map(
    (i) => `${i.decision === "unresolved" ? "?" + i.productPhrase : i.productName}:${i.quantity}${i.unit ?? ""}${i.quantityHeard ? "" : "~"}`
  );

// The acceptance phrases, as the parser reads them (unit conversion and merging happen in src/voice).
const ACCEPTANCE = [
  ["10 Parle-G aur 5 Maggi add kar do", ["Parle-G:10", "Maggi:5"]],
  ["2 Maggi add karo", ["Maggi:2"]],
  ["3 packet Maggi de do", ["Maggi:3packet"]],
  ["Aadha kilo cheeni", ["Sugar:0.5kg"]],
  ["Ek kilo chawal", ["Rice:1kg"]],
  ["Do kilo aloo add kar do", ["Potato:2kg"]],
  ["250 gram paneer", ["Paneer:250g"]],
  ["Dedh litre doodh", ["Milk:1.5l"]],
  ["Dhai kilo aata", ["Flour:2.5kg"]],
  ["Pone kilo tamatar", ["Tomato:0.75kg"]],
  ["Ek dozen anda", ["Eggs:1dozen"]],
  ["Gyarah biscuit packet", ["Biscuit:11packet"]],
  ["Bees bottle paani", ["Water:20bottle"]],
  ["Maggi aur Parle G add kar do", ["Maggi:1~", "Parle-G:1~"]],
  ["5 parle g aur 2 parle g", ["Parle-G:5", "Parle-G:2"]],
  ["2 kilo cheeni aur aadha kilo cheeni", ["Sugar:2kg", "Sugar:0.5kg"]],
  ["1.5 litre milk aur 500 ml milk", ["Milk:1.5l", "Milk:500ml"]],
  ["5 unknown product add karo", ["?unknown product:5"]],
  ["10 Maggi add kar do", ["Maggi:10"]],
  ["5 packet Maggi, 2 kilo cheeni, aur 3 bottle paani bill bana do", ["Maggi:5packet", "Sugar:2kg", "Water:3bottle"]]
];
ACCEPTANCE.forEach(([text, expected], index) => {
  test(`acceptance ${index + 1}: "${text}"`, () => assert.deepEqual(read(text), expected));
});

const DEVANAGARI = [
  ["दस पारले जी और पांच मैगी ऐड कर दो", ["Parle-G:10", "Maggi:5"]],
  ["दो मैगी ऐड करो", ["Maggi:2"]],
  ["तीन पैकेट मैगी दे दो", ["Maggi:3packet"]],
  ["आधा किलो चीनी", ["Sugar:0.5kg"]],
  ["एक किलो चावल", ["Rice:1kg"]],
  ["दो किलो आलू ऐड कर दो", ["Potato:2kg"]],
  ["२५० ग्राम पनीर", ["Paneer:250g"]],
  ["डेढ़ लीटर दूध", ["Milk:1.5l"]],
  ["ढाई किलो आटा", ["Flour:2.5kg"]],
  ["पौने किलो टमाटर", ["Tomato:0.75kg"]],
  ["एक दर्जन अंडा", ["Eggs:1dozen"]],
  ["ग्यारह बिस्कुट पैकेट", ["Biscuit:11packet"]],
  ["बीस बोतल पानी", ["Water:20bottle"]],
  ["पांच पैकेट मैगी, दो किलो चीनी, और तीन बोतल पानी बिल बना दो", ["Maggi:5packet", "Sugar:2kg", "Water:3bottle"]],
  ["do kilo चीनी aur 2 maggi", ["Sugar:2kg", "Maggi:2"]]
];
for (const [text, expected] of DEVANAGARI) {
  test(`Devanagari / mixed: "${text}"`, () => assert.deepEqual(read(text), expected));
}

test("Hindi words match only through the shop's own aliases", () => {
  const latinOnly = [p("su", "Sugar", "cheeni")];
  assert.deepEqual(read("दो चीनी", latinOnly), ["?चीनी:2"]);
});

test("fractions and larger numbers", () => {
  const cases = [
    ["sawa kilo cheeni", "Sugar:1.25kg"], ["sawa do kilo cheeni", "Sugar:2.25kg"], ["saade teen kilo aloo", "Potato:3.5kg"],
    ["paune do kilo aloo", "Potato:1.75kg"], ["half kg sugar", "Sugar:0.5kg"], ["paav kilo paneer", "Paneer:0.25kg"],
    ["1/2 kg cheeni", "Sugar:0.5kg"], ["1/4 kg cheeni", "Sugar:0.25kg"], ["0.75 kg chawal", "Rice:0.75kg"], ["½ kg cheeni", "Sugar:0.5kg"],
    ["do sau gram paneer", "Paneer:200g"], ["dhai sau gram paneer", "Paneer:250g"], ["500 ml doodh", "Milk:500ml"],
    ["twenty five biscuit", "Biscuit:25"], ["pachees biscuit", "Biscuit:25"], ["150 biscuit", "Biscuit:150"], ["saath bottle paani", "Water:60bottle"],
    ["cheeni 2 kilo", "Sugar:2kg"], ["maggi 4", "Maggi:4"], ["darjan anda", "Eggs:1dozen~"]
  ];
  for (const [text, expected] of cases) assert.deepEqual(read(text), [expected], text);
});

test("decimals are no longer split apart", () => {
  assert.equal(normalizeText("1.5 litre milk."), "1.5 litre milk");
  assert.equal(normalizeText("1/2 kg, 0.25 kg"), "1/2 kg , 0.25 kg");
  assert.equal(normalizeText("Rs. 10 wali"), "10 rupay wali");
});

test("command words never become products", () => {
  for (const text of ["add kar do", "daal do", "bill bana do", "please", "de do bhai", "ऐड कर दो"]) assert.deepEqual(read(text), [], text);
  for (const tail of ["add kar do", "daal do", "jod do", "laga do", "chahiye", "de do", "bhej do", "please", "bill bana do"]) {
    assert.deepEqual(read(`2 maggi ${tail}`), ["Maggi:2"], tail);
  }
  assert.deepEqual(read("put 2 maggi"), ["Maggi:2"]);
  assert.deepEqual(read("sell 3 maggi please"), ["Maggi:3"]);
});

test("a product named like a command word is still a product", () => {
  const dal = [p("dl", "Daal", "dal"), p("mg", "Maggi")];
  assert.deepEqual(read("ek kilo daal", dal), ["Daal:1kg"]);
  assert.deepEqual(read("2 daal", dal), ["Daal:2"]);
  assert.deepEqual(read("maggi daal do", dal), ["Maggi:1~"], '"daal do" after a product means "put it in"');
  assert.deepEqual(read("2 daal daal do", dal), ["Daal:2"]);
  assert.deepEqual(read("ek kilo daal de do", dal), ["Daal:1kg"]);
});

test("names that contain numbers or units stay whole", () => {
  const sized = [p("up", "7up"), p("at", "Atta 5 kg"), p("co", "Cola 750 ml")];
  assert.deepEqual(read("do 7up", sized), ["7up:2"]);
  assert.deepEqual(read("7up", sized), ["7up:1~"]);
  assert.deepEqual(read("2 atta 5 kg", sized), ["Atta 5 kg:2"]);
  assert.deepEqual(read("ek cola 750 ml", sized), ["Cola 750 ml:1"]);
});

test("'g' is grams only after a number", () => {
  assert.deepEqual(read("ek parle g", []), ["?parle g:1"]);
  assert.deepEqual(read("100 g paneer"), ["Paneer:100g"]);
});

test("an empty catalogue yields unknown items instead of crashing", () => {
  assert.deepEqual(read("do chai aur 5 maggi", []), ["?chai:2", "?maggi:5"]);
  const [item] = parseSaleTranscript("chai", { catalogue: [], config }).items;
  assert.equal(item.bestCandidate, null);
  assert.deepEqual(item.alternatives, []);
});

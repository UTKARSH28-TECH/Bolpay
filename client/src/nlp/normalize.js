import { DEVANAGARI_PRODUCT_TERMS } from "./devanagari.js";

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

// Small, editable table of common spelling variants (token -> canonical token).
export const SPELLING_VARIANTS = { ik: "ek", chay: "chai", chaay: "chai", chaai: "chai" };

// Connectors are language, not products, so they are mapped for every catalogue.
const CONNECTORS = { और: "aur", प्लस: "plus" };

const phraseMap = (entries) => {
  const map = new Map(entries.map(([from, to]) => [from.normalize("NFC"), to]));
  return { map, maxWords: Math.max(...[...map.keys()].map((k) => k.split(" ").length)) };
};
// With product terms: the built-in sample catalogue, whose aliases are written in Latin script.
const WITH_PRODUCTS = phraseMap([...Object.entries(DEVANAGARI_PRODUCT_TERMS), ...Object.entries(SPELLING_VARIANTS)]);
// Without: a shop's own catalogue, where its product aliases decide what a Hindi word means.
const LANGUAGE_ONLY = phraseMap([...Object.entries(CONNECTORS), ...Object.entries(SPELLING_VARIANTS)]);

function replaceKnownPhrases(tokens, { map, maxWords }) {
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    let replaced = false;
    for (let len = Math.min(maxWords, tokens.length - i); len >= 1; len--) {
      const replacement = map.get(tokens.slice(i, i + len).join(" "));
      if (replacement !== undefined) {
        out.push(replacement);
        i += len;
        replaced = true;
        break;
      }
    }
    if (!replaced) out.push(tokens[i++]);
  }
  return out;
}

/**
 * Cleans a raw transcript. Product words and numbers are kept; only punctuation/spacing/case are changed.
 * "Parle-G" -> "parle g",  "  DO   CHAI " -> "do chai",  "₹10 wali chai" -> "10 rupay wali chai"
 * Decimals and simple fractions survive: "1.5 litre" and "1/2 kg" keep their "." and "/".
 */
export function normalizeText(raw, { productTerms = true } = {}) {
  if (typeof raw !== "string") return "";
  let text = raw.normalize("NFC").toLowerCase();

  text = text.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  text = text.replace(/₹\s*(\d+)/g, "$1 rupay ").replace(/\brs\.?\s*(\d+)/g, "$1 rupay ");
  text = text.replace(/&/g, " and ");
  text = text.replace(/½/g, " 1/2 ").replace(/¼/g, " 1/4 ").replace(/¾/g, " 3/4 ");
  text = text.replace(/(\d)(\p{L})/gu, "$1 $2").replace(/(\p{L})(\d)/gu, "$1 $2"); // "2samosa" -> "2 samosa"
  text = text.replace(/(?<!\d)[./]|[./](?!\d)/g, " "); // "." and "/" matter only between digits
  text = text.replace(/[^\p{L}\p{M}\p{N}\s,+./]/gu, " "); // hyphens, quotes, etc. -> space; keep , and +
  text = text.replace(/([,+])/g, " $1 ");

  const tokens = text.split(/\s+/).filter(Boolean);
  return replaceKnownPhrases(tokens, productTerms ? WITH_PRODUCTS : LANGUAGE_ONLY).join(" ");
}

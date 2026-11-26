import { DEVANAGARI_PRODUCT_TERMS } from "./devanagari.js";

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

// Small, editable table of common spelling variants (token -> canonical token).
export const SPELLING_VARIANTS = { ik: "ek", chay: "chai", chaay: "chai", chaai: "chai" };

const PHRASE_MAP = new Map([...Object.entries(DEVANAGARI_PRODUCT_TERMS), ...Object.entries(SPELLING_VARIANTS)]);
const MAX_PHRASE_WORDS = Math.max(...[...PHRASE_MAP.keys()].map((k) => k.split(" ").length));

function replaceKnownPhrases(tokens) {
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    let replaced = false;
    for (let len = Math.min(MAX_PHRASE_WORDS, tokens.length - i); len >= 1; len--) {
      const replacement = PHRASE_MAP.get(tokens.slice(i, i + len).join(" "));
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
 */
export function normalizeText(raw) {
  if (typeof raw !== "string") return "";
  let text = raw.normalize("NFC").toLowerCase();

  text = text.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  text = text.replace(/₹\s*(\d+)/g, "$1 rupay ").replace(/\brs\.?\s*(\d+)/g, "$1 rupay ");
  text = text.replace(/&/g, " and ");
  text = text.replace(/(\d)(\p{L})/gu, "$1 $2").replace(/(\p{L})(\d)/gu, "$1 $2"); // "2samosa" -> "2 samosa"
  text = text.replace(/[^\p{L}\p{M}\p{N}\s,+]/gu, " "); // hyphens, quotes, etc. -> space; keep , and +
  text = text.replace(/([,+])/g, " $1 ");

  const tokens = text.split(/\s+/).filter(Boolean);
  return replaceKnownPhrases(tokens).join(" ");
}

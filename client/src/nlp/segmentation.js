import { CATALOGUE } from "./catalogue.js";
import { NLP_CONFIG } from "./config.js";
import { SEPARATORS, AMBIGUOUS_QUANTITY_WORDS, isNoiseWord } from "./lexicon.js";
import { findQuantityTokens } from "./quantities.js";
import { getProductMatcher } from "./similarity.js";

/**
 * Product-aware segmentation. Turns normalized text into one segment per sold item, e.g.
 *   "char samosa do chai ek kachori papad chai"
 *   -> ["char samosa", "do chai", "ek kachori", "papad", "chai"]
 *
 * Steps for each chunk between explicit separators (aur / and / plus / + / ,):
 *  1. mark quantity tokens (context rules in quantities.js) and drop price numbers / filler words
 *  2. find KNOWN product aliases by exact match, longest alias first ("parle ji" beats "parle")
 *  3. leftover words are never glued onto a neighbouring product; they become their own candidates.
 *     A run of several leftover words stays together only if the whole run is a strong fuzzy match;
 *     otherwise each word is judged on its own, so unknown words (e.g. "papad") stay unresolved.
 *  4. each quantity binds to the nearest FOLLOWING item; a trailing quantity ("samosa 2") binds backwards.
 */
export function segmentTokens(normalizedText, { catalogue = CATALOGUE, config = NLP_CONFIG } = {}) {
  const matcher = getProductMatcher(catalogue, config);
  const chunks = [[]];
  for (const token of normalizedText.split(" ").filter(Boolean)) {
    if (SEPARATORS.has(token)) chunks.push([]);
    else chunks[chunks.length - 1].push(token);
  }

  const segments = [];
  const ignored = []; // chunks that held no product words at all, e.g. "de do"
  for (const chunk of chunks.filter((c) => c.length > 0)) {
    const found = segmentChunk(chunk, matcher, config);
    if (found.length === 0) ignored.push(chunk.join(" "));
    else segments.push(...found);
  }
  return { segments, ignored };
}

/** Segments as plain strings. */
export function segmentTranscript(normalizedText, options) {
  return segmentTokens(normalizedText, options).segments;
}

function segmentChunk(tokens, matcher, config) {
  const { quantities, priceIndexes } = findQuantityTokens(tokens);
  const quantityAt = new Set(quantities.map((q) => q.index));
  const priceAt = new Set(priceIndexes);

  // Step 1-2: classify tokens left to right.
  const units = [];
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i];
    if (quantityAt.has(i)) {
      units.push({ type: "quantity", text: token });
      i++;
      continue;
    }
    if (priceAt.has(i)) {
      i++;
      continue;
    }
    const exact = matcher.findExactAlias(tokens, i);
    if (exact) {
      units.push({ type: "item", text: tokens.slice(i, i + exact.length).join(" ") });
      i += exact.length;
      continue;
    }
    if (!isNoiseWord(token) && !AMBIGUOUS_QUANTITY_WORDS.has(token)) units.push({ type: "word", text: token });
    i++;
  }

  // Step 3: decide how runs of leftover (unknown) words are kept.
  const items = [];
  let run = [];
  const flushRun = () => {
    const wholeRunIsStrong = run.length > 1 && matcher.rank(run.join(" "))[0].combinedScore >= config.acceptThreshold;
    if (wholeRunIsStrong) items.push({ type: "item", text: run.join(" ") });
    else run.forEach((word) => items.push({ type: "item", text: word }));
    run = [];
  };
  for (const unit of units) {
    if (unit.type === "word") {
      run.push(unit.text);
    } else {
      flushRun();
      items.push(unit);
    }
  }
  flushRun();

  // Step 4: attach quantities.
  const segments = [];
  let pendingQuantity = null;
  for (const unit of items) {
    if (unit.type === "quantity") {
      pendingQuantity = unit.text; // the nearest quantity before an item wins
    } else {
      segments.push({ text: unit.text, before: pendingQuantity, after: null });
      pendingQuantity = null;
    }
  }
  const last = segments.at(-1);
  if (pendingQuantity !== null && last && last.before === null) last.after = pendingQuantity;

  return segments.map((s) => [s.before, s.text, s.after].filter(Boolean).join(" "));
}

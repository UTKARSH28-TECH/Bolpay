import { CATALOGUE } from "./catalogue.js";
import { NLP_CONFIG } from "./config.js";
import { SEPARATORS, AMBIGUOUS_QUANTITY_WORDS, PRICE_WORDS, isNoiseWord } from "./lexicon.js";
import { commandLength, readQuantity, readUnit } from "./quantities.js";
import { getProductMatcher } from "./similarity.js";

/**
 * Product-aware segmentation. Turns normalized text into one segment per sold item, e.g.
 *   "char samosa do chai ek kachori papad chai"
 *   -> ["char samosa", "do chai", "ek kachori", "papad", "chai"]
 *
 * Steps for each chunk between explicit separators (aur / and / plus / + / ,):
 *  1. read left to right. A KNOWN product alias (exact, longest first) wins over numbers, units and
 *     commands, except a command that follows a finished product ("maggi daal do" in a shop selling daal)
 *  2. command phrases, price numbers and filler words are dropped; quantities and units are noted
 *  3. leftover words are never glued onto a known product. A run of unknown words stays together if the
 *     whole run is a strong fuzzy match; otherwise words that resemble a product stand alone and the
 *     remaining neighbours form one unknown item
 *  4. each quantity binds to the nearest FOLLOWING item; a trailing quantity ("samosa 2") binds backwards
 */
export function segmentTokens(normalizedText, { catalogue = CATALOGUE, config = NLP_CONFIG } = {}) {
  const matcher = getProductMatcher(catalogue, config);
  const chunks = [[]];
  for (const token of normalizedText.split(" ").filter(Boolean)) {
    if (SEPARATORS.has(token)) chunks.push([]);
    else chunks[chunks.length - 1].push(token);
  }

  const parts = [];
  const ignored = []; // chunks that held no product words at all, e.g. "de do"
  for (const chunk of chunks.filter((c) => c.length > 0)) {
    const found = segmentChunk(chunk, matcher, config);
    if (found.length === 0) ignored.push(chunk.join(" "));
    else parts.push(...found);
  }
  return { parts, segments: parts.map((p) => p.text), ignored };
}

/** Segments as plain strings. */
export function segmentTranscript(normalizedText, options) {
  return segmentTokens(normalizedText, options).segments;
}

/** True when only commands and filler words remain from position i. */
function onlyNoiseAfter(tokens, i) {
  while (i < tokens.length) {
    const command = commandLength(tokens, i);
    if (command) i += command;
    else if (isNoiseWord(tokens[i])) i++;
    else return false;
  }
  return true;
}

function readChunk(tokens, matcher) {
  const found = [];
  for (let i = 0; i < tokens.length; ) {
    const token = tokens[i];
    const previous = found.at(-1);
    const command = commandLength(tokens, i);
    const alias = matcher.findExactAlias(tokens, i);
    const quantity = readQuantity(tokens, i);

    const commandAfterProduct = command && (previous?.type === "item" || previous?.type === "word") && onlyNoiseAfter(tokens, i + command);
    // A one-word alias that is also a number stays a number; a longer one ("7 up") is the product.
    if (alias && (alias.length > 1 || !quantity) && !commandAfterProduct) {
      found.push({ type: "item", text: tokens.slice(i, i + alias.length).join(" ") });
      i += alias.length;
    } else if (command) {
      i += command;
    } else if (quantity && PRICE_WORDS.has(tokens[i + quantity.length])) {
      i += quantity.length + 1; // "paanch rupay": a price, not a quantity
    } else if (quantity) {
      found.push({ type: "quantity", ...quantity });
      i += quantity.length;
    } else {
      const unit = readUnit(tokens, i, previous?.type === "quantity");
      if (unit) found.push({ type: "unit", ...unit });
      else if (!isNoiseWord(token) && !AMBIGUOUS_QUANTITY_WORDS.has(token)) found.push({ type: "word", text: token });
      i++;
    }
  }
  return found;
}

/** Step 3: turns runs of unknown words into items. */
function groupWords(found, matcher, config) {
  const out = [];
  let run = [];
  const score = (text) => matcher.rank(text)[0]?.combinedScore ?? 0;
  const flush = () => {
    if (run.length > 1 && score(run.join(" ")) >= config.acceptThreshold) {
      out.push({ type: "item", text: run.join(" ") });
    } else {
      let unknown = [];
      const flushUnknown = () => {
        if (unknown.length) out.push({ type: "item", text: unknown.join(" ") });
        unknown = [];
      };
      for (const word of run) {
        if (score(word) >= config.reviewThreshold) {
          flushUnknown();
          out.push({ type: "item", text: word });
        } else {
          unknown.push(word);
        }
      }
      flushUnknown();
    }
    run = [];
  };
  for (const element of found) {
    if (element.type === "word") {
      run.push(element.text);
    } else {
      flush();
      out.push(element);
    }
  }
  flush();
  return out;
}

function segmentChunk(tokens, matcher, config) {
  const elements = groupWords(readChunk(tokens, matcher), matcher, config);

  // Step 4: attach quantities and units to items.
  const parts = [];
  let quantity = null; // waiting for the next item
  let unit = null;
  for (const element of elements) {
    if (element.type === "quantity") {
      quantity = element; // the nearest quantity before an item wins
    } else if (element.type === "unit") {
      const last = parts.at(-1);
      // "gyarah biscuit packet": a unit right after an item, with no number waiting, belongs to it.
      if (!quantity && last && !last.unit) {
        last.unit = element;
        last.unitAfter = true;
      } else {
        unit = element;
      }
    } else {
      parts.push({ product: element.text, quantity, unit, after: null, unitAfter: false });
      quantity = unit = null;
    }
  }
  const last = parts.at(-1);
  if (quantity && last && !last.quantity) {
    last.quantity = quantity;
    last.after = quantity;
    last.unit = last.unit ?? unit;
  }

  return parts.map((p) => ({
    ...p,
    text: [
      !p.after && p.quantity?.text,
      !p.unitAfter && !p.after && p.unit?.text,
      p.product,
      p.after?.text,
      (p.unitAfter || p.after) && p.unit?.text
    ]
      .filter(Boolean)
      .join(" ")
  }));
}

import { QUANTITY_WORDS, AMBIGUOUS_QUANTITY_WORDS, GIVE_VERBS, POLITE_FILLERS, PRICE_WORDS, isNoiseWord } from "./lexicon.js";

const MAX_DIGIT_QUANTITY = 100;

function numberValue(token) {
  if (Object.hasOwn(QUANTITY_WORDS, token)) return QUANTITY_WORDS[token];
  if (/^\d{1,3}$/.test(token)) {
    const n = Number(token);
    if (n >= 1 && n <= MAX_DIGIT_QUANTITY) return n;
  }
  return undefined;
}

/**
 * Finds which tokens act as quantities, using context:
 *  - a number followed by a price word ("5 rupay wali") is a PRICE, not a quantity
 *  - ambiguous "do" is a quantity only when a product word follows it and no "give" verb precedes it,
 *    so "do chai" -> 2 but "de do" / "de do bhai" / "chai de do" -> not a quantity
 */
export function findQuantityTokens(tokens) {
  const quantities = [];
  const priceIndexes = [];

  tokens.forEach((token, i) => {
    const value = numberValue(token);
    if (value === undefined) return;

    if (PRICE_WORDS.has(tokens[i + 1])) {
      priceIndexes.push(i);
      return;
    }
    if (AMBIGUOUS_QUANTITY_WORDS.has(token)) {
      const prev = tokens[i - 1];
      const next = tokens[i + 1];
      if (GIVE_VERBS.has(prev)) return;
      if (next === undefined || POLITE_FILLERS.has(next) || GIVE_VERBS.has(next)) return;
    }
    quantities.push({ index: i, value });
  });

  return { quantities, priceIndexes };
}

/**
 * Returns the quantity (default 1) and the product phrase tokens left over
 * after removing the quantity, price numbers and filler words.
 */
export function extractQuantity(tokens) {
  const { quantities, priceIndexes } = findQuantityTokens(tokens);
  const chosen = quantities[0];
  const dropped = new Set(priceIndexes);
  if (chosen) dropped.add(chosen.index);

  // An ambiguous word ("do") that was NOT accepted as a quantity is the verb "give": drop it too.
  const productTokens = tokens.filter((t, i) => !dropped.has(i) && !isNoiseWord(t) && !AMBIGUOUS_QUANTITY_WORDS.has(t));
  return {
    quantity: chosen ? chosen.value : 1,
    quantityToken: chosen ? tokens[chosen.index] : null,
    quantitySource: chosen ? `token "${tokens[chosen.index]}"` : "default (no quantity heard)",
    productTokens
  };
}

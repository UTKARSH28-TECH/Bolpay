// Reading quantities, units and command phrases at a position in the token list.
import {
  AMBIGUOUS_QUANTITY_WORDS,
  COMMAND_PHRASES,
  CONTEXT_NUMBERS,
  ENGLISH_ONES,
  ENGLISH_TENS,
  FRACTION_WORDS,
  GIVE_VERBS,
  HUNDRED_WORDS,
  MODIFIERS,
  POLITE_FILLERS,
  QUANTITY_WORDS,
  QUARTER_WORDS,
  SHORT_UNITS,
  UNIT_ALIASES
} from "./lexicon.js";

const MAX_DIGIT_QUANTITY = 100000;
const has = (object, key) => Object.hasOwn(object, key);

/** A plain number written as digits, a decimal, a fraction or a word. */
function simpleNumber(token) {
  if (token === undefined) return undefined;
  if (has(QUANTITY_WORDS, token)) return QUANTITY_WORDS[token];
  let value;
  if (/^\d+(\.\d+)?$/.test(token)) value = Number(token);
  else if (/^\d+\/\d+$/.test(token)) {
    const [a, b] = token.split("/").map(Number);
    value = a / b;
  }
  return value > 0 && value <= MAX_DIGIT_QUANTITY ? value : undefined;
}

const result = (value, tokens, i, length) => ({ value, length, text: tokens.slice(i, i + length).join(" ") });

/**
 * The quantity starting at tokens[i], or null: { value, length, text }.
 * Handles "do", "gyarah", "1.5", "1/2", "aadha", "sawa do", "do sau", "dhai sau", "twenty five".
 */
export function readQuantity(tokens, i) {
  const token = tokens[i];
  const next = tokens[i + 1];

  if (AMBIGUOUS_QUANTITY_WORDS.has(token)) {
    // "do chai" -> 2, but "de do" / "chai de do" -> the verb "give".
    if (GIVE_VERBS.has(tokens[i - 1])) return null;
    if (next === undefined || POLITE_FILLERS.has(next) || GIVE_VERBS.has(next)) return null;
  }

  let found = null;
  if (has(MODIFIERS.add, token) && simpleNumber(next) !== undefined) {
    found = result(simpleNumber(next) + MODIFIERS.add[token], tokens, i, 2);
  } else if (has(MODIFIERS.alone, token)) {
    found = result(MODIFIERS.alone[token], tokens, i, 1);
  } else if (has(FRACTION_WORDS, token)) {
    found = result(FRACTION_WORDS[token], tokens, i, 1);
  } else if (QUARTER_WORDS.has(token) && has(UNIT_ALIASES, next)) {
    found = result(0.25, tokens, i, 1);
  } else if (has(CONTEXT_NUMBERS, token) && has(UNIT_ALIASES, next)) {
    found = result(CONTEXT_NUMBERS[token], tokens, i, 1);
  } else if (simpleNumber(token) !== undefined) {
    found = result(simpleNumber(token), tokens, i, 1);
    if (ENGLISH_TENS.has(token) && ENGLISH_ONES.has(next)) found = result(found.value + QUANTITY_WORDS[next], tokens, i, 2);
  }
  if (!found) return null;

  // "do sau", "dhai sau", "do sau pachas"
  const after = i + found.length;
  if (HUNDRED_WORDS.has(tokens[after]) && found.value < 100) {
    let value = found.value * 100;
    let length = found.length + 1;
    const rest = has(QUANTITY_WORDS, tokens[after + 1]) ? QUANTITY_WORDS[tokens[after + 1]] : 0;
    if (rest >= 20 && rest < 100 && has(UNIT_ALIASES, tokens[after + 2])) {
      value += rest;
      length++;
    }
    return result(value, tokens, i, length);
  }
  return found;
}

/** The unit named at tokens[i], or null. One-letter units need a number before them. */
export function readUnit(tokens, i, afterQuantity) {
  const token = tokens[i];
  if (!has(UNIT_ALIASES, token) || (SHORT_UNITS.has(token) && !afterQuantity)) return null;
  return { unit: UNIT_ALIASES[token], text: token };
}

/** Number of tokens of the command phrase starting at i ("add kar do" -> 3), or 0. */
export function commandLength(tokens, i) {
  const phrase = COMMAND_PHRASES.find((words) => words.every((word, k) => tokens[i + k] === word));
  return phrase ? phrase.length : 0;
}

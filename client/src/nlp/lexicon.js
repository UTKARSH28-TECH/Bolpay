// Word lists used for quantity extraction and for removing words that are not part of a product name.
// All lowercase / already normalized. Edit freely.

export const QUANTITY_WORDS = {
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  // Roman Hindi / Hinglish
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, che: 6, chhah: 6, chah: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10,
  // Devanagari
  एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, छे: 6, सात: 7, आठ: 8, नौ: 9, दस: 10
};

// Number words that are ALSO common non-number words. "do" = "give" in "de do".
export const AMBIGUOUS_QUANTITY_WORDS = new Set(["do", "दो"]);

// Verbs meaning "give / bring". A number word right after one of these is not a quantity.
export const GIVE_VERBS = new Set([
  "de", "dena", "dedo", "dijiye", "dijie", "diji", "deejiye", "lao", "la", "lagao", "give", "get", "add",
  "दे", "देना", "दीजिए", "दीजिये", "लाओ", "ला"
]);

// Politeness / address words that carry no product information.
export const POLITE_FILLERS = new Set([
  "bhai", "bhaiya", "bhaiyya", "bro", "sir", "uncle", "aunty", "didi", "yaar", "please", "plz", "pls",
  "zara", "jara", "mujhe", "mereko", "mujhko", "humko", "hume", "chahiye", "chahie", "me", "i", "want", "need",
  "भाई", "भैया", "यार", "मुझे", "चाहिए"
]);

// Unit / container words ("ek packet maggi"): kept out of the product phrase.
export const UNIT_WORDS = new Set([
  "packet", "packets", "pack", "plate", "plates", "glass", "cup", "cups", "bottle", "bottles",
  "piece", "pieces", "pcs", "pc", "पैकेट", "प्लेट", "गिलास", "कप"
]);

// A number followed by one of these is a PRICE ("paanch rupay wali chocolate"), not a quantity.
export const PRICE_WORDS = new Set(["rupay", "rupaye", "rupees", "rupee", "rupiya", "rs", "रुपये", "रुपए", "रुपया"]);

// Grammar glue words.
export const STOP_WORDS = new Set(["wali", "wala", "wale", "ka", "ki", "ke", "the", "of", "kuch", "वाली", "वाला", "वाले", "का", "की", "के"]);

export const SEPARATORS = new Set(["aur", "and", "plus", "+", ","]);

export function isNoiseWord(token) {
  return (
    GIVE_VERBS.has(token) ||
    POLITE_FILLERS.has(token) ||
    UNIT_WORDS.has(token) ||
    PRICE_WORDS.has(token) ||
    STOP_WORDS.has(token)
  );
}

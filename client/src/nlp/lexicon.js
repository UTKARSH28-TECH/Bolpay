// Word lists used for quantities, units and for removing words that are not part of a product name.
// All lowercase / already normalized. Edit freely.

// Keys are compared after Unicode NFC normalisation, like the transcript.
const table = (object) => Object.fromEntries(Object.entries(object).map(([k, v]) => [k.normalize("NFC"), v]));
const words = (text) => new Set(text.normalize("NFC").split(" "));
const phrases = (list) => list.map((p) => p.normalize("NFC").split(" ")).sort((a, b) => b.length - a.length);

export const QUANTITY_WORDS = table({
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  // Roman Hindi / Hinglish
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, che: 6, chhah: 6, chah: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10,
  gyarah: 11, gyara: 11, barah: 12, baarah: 12, bara: 12, terah: 13, tera: 13, chaudah: 14, chauda: 14,
  pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17, atharah: 18, athaarah: 18, athara: 18,
  unnis: 19, unees: 19, bees: 20, bis: 20, pachees: 25, pachis: 25, pacchis: 25, tees: 30, chalis: 40, chaalis: 40,
  pachas: 50, pachaas: 50, sattar: 70, assi: 80, nabbe: 90, nabbay: 90, sau: 100,
  // Devanagari
  एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, छे: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14, पंद्रह: 15, पन्द्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19,
  बीस: 20, पच्चीस: 25, तीस: 30, चालीस: 40, पचास: 50, साठ: 60, सत्तर: 70, अस्सी: 80, नब्बे: 90, सौ: 100,
  // English numbers as Hindi recognition may write them
  वन: 1, टू: 2, थ्री: 3, फोर: 4, फाइव: 5, सिक्स: 6, सेवन: 7, एट: 8, नाइन: 9, टेन: 10
});

// "saath" means 60 or "with": it counts as 60 only when a unit follows.
export const CONTEXT_NUMBERS = table({ saath: 60 });

export const HUNDRED_WORDS = words("sau hundred सौ");
export const ENGLISH_TENS = words("twenty thirty forty fifty sixty seventy eighty ninety");
export const ENGLISH_ONES = words("one two three four five six seven eight nine");

// Fractions that are a quantity by themselves: "aadha kilo", "dedh litre".
export const FRACTION_WORDS = table({
  aadha: 0.5, adha: 0.5, aadhaa: 0.5, adhaa: 0.5, half: 0.5, आधा: 0.5,
  dedh: 1.5, derh: 1.5, डेढ़: 1.5, डेढ: 1.5,
  dhai: 2.5, dhaai: 2.5, adhai: 2.5, ढाई: 2.5
});
// A quarter, but also ordinary words ("pav" bread), so only before a unit.
export const QUARTER_WORDS = words("paav pav quarter पाव");
// Modifiers: "sawa do" = 2.25, "saade teen" = 3.5, "paune do" = 1.75; alone: sawa 1.25, paune 0.75.
export const MODIFIERS = {
  add: table({ sawa: 0.25, sava: 0.25, सवा: 0.25, saade: 0.5, sade: 0.5, saadhe: 0.5, साढ़े: 0.5, साढे: 0.5, paune: -0.25, pone: -0.25, pauna: -0.25, पौने: -0.25, पौना: -0.25 }),
  alone: table({ sawa: 1.25, sava: 1.25, सवा: 1.25, paune: 0.75, pone: 0.75, pauna: 0.75, पौने: 0.75, पौना: 0.75 })
};

// Spoken unit -> canonical unit (the same names the product model uses).
export const UNIT_ALIASES = table({
  piece: "piece", pieces: "piece", pcs: "piece", pc: "piece", पीस: "piece", नग: "piece",
  packet: "packet", packets: "packet", pack: "packet", pkt: "packet", पैकेट: "packet",
  box: "box", boxes: "box", dabba: "box", डिब्बा: "box", डब्बा: "box", बॉक्स: "box",
  bottle: "bottle", bottles: "bottle", botal: "bottle", बोतल: "bottle", बॉटल: "bottle",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg", किलो: "kg", किलोग्राम: "kg",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", graam: "g", ग्राम: "g",
  l: "l", litre: "l", litres: "l", liter: "l", liters: "l", ltr: "l", लीटर: "l", लिटर: "l",
  ml: "ml", millilitre: "ml", milliliter: "ml", मिली: "ml", एमएल: "ml",
  dozen: "dozen", darjan: "dozen", darzan: "dozen", दर्जन: "dozen"
});
// One-letter units count only right after a number, so "parle g" is not read as grams.
export const SHORT_UNITS = words("g l");

// Serving words with no matching product unit ("do cup chai"): ignored.
export const SERVING_WORDS = words("plate plates glass cup cups प्लेट गिलास कप");

// Number words that are ALSO common non-number words. "do" = "give" in "de do".
export const AMBIGUOUS_QUANTITY_WORDS = new Set(["do", "दो"]);

// Verbs meaning "give / bring". A number word right after one of these is not a quantity.
export const GIVE_VERBS = words("de dena dedo dijiye dijie diji deejiye lao la lagao give get add दे देना दीजिए दीजिये लाओ ला");

// Politeness / address words that carry no product information.
export const POLITE_FILLERS = words(
  "bhai bhaiya bhaiyya bro sir uncle aunty didi yaar please plz pls zara jara mujhe mereko mujhko humko hume " +
    "chahiye chahie me i want need भाई भैया यार मुझे चाहिए प्लीज़"
);

// Whole command phrases. A shop product with the same words wins (see segmentation.js).
export const COMMAND_PHRASES = phrases([
  "add kar do", "add kardo", "add karo", "add kar dijiye", "add kar", "add",
  "daal do", "dal do", "daal dijiye", "dal dijiye", "jod do", "jodo", "jod dijiye", "laga do", "lagao", "likh do", "rakh do",
  "de do", "de dijiye", "dedo", "bhej do", "kar do", "kardo", "karo", "kar dijiye",
  "bill bana do", "bill banao", "bill bana", "bill kar do", "bana do", "put", "sell", "chahiye",
  "ऐड कर दो", "एड कर दो", "ऐड करो", "एड करो", "ऐड", "एड", "कर दो", "कर दीजिए", "करो", "डाल दो", "जोड़ दो", "लगा दो", "दे दो",
  "भेज दो", "बिल बना दो", "बिल बनाओ", "बना दो"
]);

// A number followed by one of these is a PRICE ("paanch rupay wali chocolate"), not a quantity.
export const PRICE_WORDS = words("rupay rupaye rupees rupee rupiya rs रुपये रुपए रुपया");

// Grammar glue words.
export const STOP_WORDS = words("wali wala wale ka ki ke the of kuch वाली वाला वाले का की के");

export const SEPARATORS = new Set(["aur", "and", "plus", "+", ","]);

export function isNoiseWord(token) {
  return GIVE_VERBS.has(token) || POLITE_FILLERS.has(token) || SERVING_WORDS.has(token) || PRICE_WORDS.has(token) || STOP_WORDS.has(token);
}

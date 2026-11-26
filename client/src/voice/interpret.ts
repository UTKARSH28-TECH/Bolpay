// Transcript + the shop's products -> mentions. Only an exact name, alias or code, with a clear quantity,
// is "ready"; everything else is shown to the shopkeeper. The built-in sample catalogue is never used here.
import { NLP_CONFIG } from "../nlp/config.js";
import { normalizeText } from "../nlp/normalize.js";
import { parseSaleTranscript } from "../nlp/parser.js";
import { toProductUnit } from "./units.ts";
import type { CatalogueProduct, MatchKind, Mention, ParsedMeta, ParserItem } from "./types.ts";

// Product words come only from the shop's aliases; see nlp/normalize.js.
export const SHOP_NLP_CONFIG = { ...NLP_CONFIG, transliterateProducts: false };

const MAX_PARTIAL = 5;
const MAX_SIMILAR = 3;
const normalize = (text: string): string => normalizeText(text, { productTerms: false });

const parserCatalogues = new WeakMap<CatalogueProduct[], Array<{ id: string; name: string; price: number; aliases: string[] }>>();
function forParser(products: CatalogueProduct[]) {
  let list = parserCatalogues.get(products);
  if (!list) {
    // SKUs are included so that one containing digits ("SP-9") is read as a whole, not as a quantity.
    list = products.map((p) => ({ id: p.id, name: p.name, price: p.sellingPrice, aliases: p.sku ? [...p.aliases, p.sku] : p.aliases }));
    parserCatalogues.set(products, list);
  }
  return list;
}

/** Which products a spoken phrase could mean, from the most certain rule that finds any. */
export function matchPhrase(phrase: string, products: CatalogueProduct[], item: ParserItem): { how: MatchKind; candidates: string[] } {
  const names = products.map((p) => ({ id: p.id, product: p, forms: [p.name, ...p.aliases].map(normalize) }));
  const ids = (list: Array<{ id: string }>) => list.map((n) => n.id);

  const exact = names.filter((n) => n.forms.includes(phrase));
  if (exact.length === 1) return { how: "name", candidates: ids(exact) };
  if (exact.length > 1) return { how: "shared", candidates: ids(exact) };

  const coded = names.filter((n) => [n.product.sku, n.product.barcode].some((code) => code && normalize(code) === phrase));
  if (coded.length === 1) return { how: "code", candidates: ids(coded) };

  const words = phrase.split(" ");
  const partial = names.filter((n) => n.forms.some((form) => words.every((w) => form.split(" ").includes(w))));
  if (partial.length) return { how: "partial", candidates: ids(partial).slice(0, MAX_PARTIAL) };

  // Similar spelling only suggests. The 0.60 threshold is an initial value, not tuned on real data.
  const similar = item.alternatives.filter((a) => a.combinedScore >= NLP_CONFIG.reviewThreshold).slice(0, MAX_SIMILAR);
  if (similar.length) return { how: "similar", candidates: similar.map((a) => a.productId) };
  return { how: "none", candidates: [] };
}

export function interpret(transcript: string, products: CatalogueProduct[]): Mention[] {
  const parsed = parseSaleTranscript(transcript, { catalogue: forParser(products), config: SHOP_NLP_CONFIG }) as unknown as ParsedMeta & {
    items: ParserItem[];
  };
  const meta: ParsedMeta = {
    transcript: parsed.transcript,
    normalizedText: parsed.normalizedText,
    segments: parsed.segments,
    matchConfig: parsed.matchConfig
  };
  const byId = new Map(products.map((p) => [p.id, p]));

  return parsed.items.map((item): Mention => {
    const { how, candidates } = matchPhrase(item.productPhrase, products, item);
    const base = { how, candidates, item, meta };
    if (how === "none") {
      return { ...base, status: "unknown", quantity: null, reason: "No product in your shop matches this." };
    }

    const single = candidates.length === 1 ? byId.get(candidates[0])! : null;
    const converted = single ? toProductUnit(item.quantity, item.unit, single) : null;
    // A quantity that was not heard is only pre-filled where a bare "1" makes sense.
    const quantity = converted && "quantity" in converted ? converted.quantity : null;

    let reason = "";
    if (how === "shared") reason = "Several products use this name. Choose one.";
    else if (how === "partial") reason = "Only part of a product name was heard.";
    else if (how === "similar") reason = "Sounds similar, but is not an exact name or alias.";
    else if (converted && "problem" in converted) reason = converted.problem;
    else if (!item.quantityHeard) reason = "No quantity heard.";

    return { ...base, status: reason ? "review" : "ready", reason, quantity };
  });
}

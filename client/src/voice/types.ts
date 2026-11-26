/** A product as Voice POS needs it (GET /api/products/catalogue). */
export interface CatalogueProduct {
  id: string;
  name: string;
  aliases: string[];
  sku: string;
  barcode: string;
  unit: string;
  customUnit: string;
  unitLabel: string;
  sellingPrice: number;
  stock: number;
}

/** The parser's own output for one spoken item (src/nlp/parser.js). */
export interface ParserItem {
  segment: string;
  segmentIndex: number;
  productPhrase: string;
  quantity: number;
  quantityHeard: boolean;
  unit: string | null;
  quantityToken: string | null;
  unitToken: string | null;
  decision: "accept" | "review" | "unresolved";
  levenshteinScore: number;
  tfidfScore: number;
  combinedScore: number;
  matchedAlias: string | null;
  bestCandidate: { productId: string; productName: string } | null;
  alternatives: Array<{ productId: string; productName: string; combinedScore: number }>;
}

export interface ParsedMeta {
  transcript: string;
  normalizedText: string;
  segments: string[];
  matchConfig: { alpha: number; acceptThreshold: number; reviewThreshold: number };
}

export type MatchKind = "name" | "code" | "shared" | "partial" | "similar" | "none";

/** One spoken item after matching against the shop's products. */
export interface Mention {
  status: "ready" | "review" | "unknown";
  /** Why it needs attention (empty when ready). */
  reason: string;
  how: MatchKind;
  candidates: string[];
  /** Quantity in the product's unit, when it could be worked out for a single candidate. */
  quantity: number | null;
  item: ParserItem;
  meta: ParsedMeta;
}

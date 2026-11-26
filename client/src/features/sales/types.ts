// Shapes returned by the JavaScript parser (src/nlp/parser.js), described for TypeScript callers.
export type Decision = "accept" | "review" | "unresolved";

export interface SaleItem {
  productId: string | null;
  productName: string | null;
  quantity: number;
  unitPrice: number | null;
  subtotal: number;
  levenshteinScore: number;
  tfidfScore: number;
  combinedScore: number;
  decision: Decision;
  segment: string;
  segmentIndex: number;
  productPhrase: string;
  quantityToken: string | null;
  matchedAlias: string;
  bestCandidate: { productId: string; productName: string };
  alternatives: Array<{ productId: string; productName: string; combinedScore: number }>;
  userResolved: boolean;
}

export interface ParsedSale {
  transcript: string;
  normalizedText: string;
  segments: string[];
  items: SaleItem[];
  matchConfig: { alpha: number; acceptThreshold: number; reviewThreshold: number };
}

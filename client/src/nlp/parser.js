import { CATALOGUE } from "./catalogue.js";
import { NLP_CONFIG } from "./config.js";
import { normalizeText } from "./normalize.js";
import { segmentTokens } from "./segmentation.js";
import { getProductMatcher, decide } from "./similarity.js";

export { decide };

/**
 * Transcript string -> structured sale.
 * Pipeline: normalize -> segment (quantity, unit, product phrase) -> match (Levenshtein + TF-IDF) -> decision.
 * Intermediate values are returned on each item so a UI can explain the result.
 * `quantity` is 1 when none was heard; `quantityHeard` tells the two apart.
 */
export function parseSaleTranscript(transcript, { catalogue = CATALOGUE, config = NLP_CONFIG } = {}) {
  const normalizedText = normalizeText(transcript, { productTerms: config.transliterateProducts !== false });
  const matcher = getProductMatcher(catalogue, config);
  const items = [];
  const { parts, segments, ignored: ignoredSegments } = segmentTokens(normalizedText, { catalogue, config });

  for (const [segmentIndex, part] of parts.entries()) {
    const productPhrase = part.product;
    const quantity = part.quantity?.value ?? 1;
    const ranked = matcher.rank(productPhrase);
    const best = ranked[0]; // undefined when the catalogue is empty
    const decision = best ? decide(best.combinedScore, config) : "unresolved";
    const hasProduct = decision !== "unresolved";
    const unitPrice = hasProduct ? best.product.price : null;

    items.push({
      productId: hasProduct ? best.product.id : null,
      productName: hasProduct ? best.product.name : null,
      quantity,
      quantityHeard: Boolean(part.quantity),
      unit: part.unit?.unit ?? null,
      unitPrice,
      subtotal: hasProduct ? quantity * unitPrice : 0,
      levenshteinScore: best?.levenshteinScore ?? 0,
      tfidfScore: best?.tfidfScore ?? 0,
      combinedScore: best?.combinedScore ?? 0,
      decision,
      // explainability
      segment: part.text,
      segmentIndex,
      productPhrase,
      quantityToken: part.quantity?.text ?? null,
      unitToken: part.unit?.text ?? null,
      quantitySource: part.quantity ? `token "${part.quantity.text}"` : "default (no quantity heard)",
      matchedAlias: best?.matchedAlias ?? null,
      bestCandidate: best ? { productId: best.product.id, productName: best.product.name } : null,
      alternatives: ranked.slice(0, 3).map((r) => ({
        productId: r.product.id,
        productName: r.product.name,
        combinedScore: r.combinedScore
      }))
    });
  }

  return {
    transcript,
    normalizedText,
    segments,
    items,
    ignoredSegments,
    // thresholds/weight actually used, so a UI can show them without importing config
    matchConfig: { alpha: config.alpha, acceptThreshold: config.acceptThreshold, reviewThreshold: config.reviewThreshold },
    total: items.reduce((sum, it) => sum + it.subtotal, 0), // accepted + review-proposed items
    requiresConfirmation: items.some((it) => it.decision !== "accept")
  };
}

/**
 * Applies the user's manual product choices (item index -> productId) on top of a parse result.
 */
export function applyUserChoices(items, choices, catalogue = CATALOGUE) {
  const resolved = items.map((item, i) => {
    const product = choices[i] && catalogue.find((p) => p.id === choices[i]);
    if (!product) return { ...item, userResolved: false };
    return {
      ...item,
      productId: product.id,
      productName: product.name,
      unitPrice: product.price,
      subtotal: item.quantity * product.price,
      userResolved: true
    };
  });
  return {
    items: resolved,
    total: resolved.reduce((sum, it) => sum + it.subtotal, 0),
    pending: resolved.some((it) => !it.userResolved && it.decision !== "accept")
  };
}

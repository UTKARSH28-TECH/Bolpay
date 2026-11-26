import { CATALOGUE } from "./catalogue.js";
import { NLP_CONFIG } from "./config.js";
import { normalizeText } from "./normalize.js";
import { segmentTokens } from "./segmentation.js";
import { extractQuantity } from "./quantities.js";
import { getProductMatcher, decide } from "./similarity.js";

export { decide };

/**
 * Transcript string -> structured sale.
 * Pipeline: normalize -> segment -> quantity -> product phrase -> match (Levenshtein + TF-IDF) -> decision.
 * Intermediate values are returned on each item so a UI can explain the result.
 */
export function parseSaleTranscript(transcript, { catalogue = CATALOGUE, config = NLP_CONFIG } = {}) {
  const normalizedText = normalizeText(transcript);
  const matcher = getProductMatcher(catalogue, config);
  const items = [];
  const { segments, ignored: ignoredSegments } = segmentTokens(normalizedText, { catalogue, config });

  for (const [segmentIndex, segment] of segments.entries()) {
    const { quantity, quantityToken, quantitySource, productTokens } = extractQuantity(segment.split(" "));
    const productPhrase = productTokens.join(" ");
    if (!productPhrase) continue;

    const ranked = matcher.rank(productPhrase);
    const best = ranked[0];
    const decision = decide(best.combinedScore, config);
    const hasProduct = decision !== "unresolved";
    const unitPrice = hasProduct ? best.product.price : null;

    items.push({
      productId: hasProduct ? best.product.id : null,
      productName: hasProduct ? best.product.name : null,
      quantity,
      unitPrice,
      subtotal: hasProduct ? quantity * unitPrice : 0,
      levenshteinScore: best.levenshteinScore,
      tfidfScore: best.tfidfScore,
      combinedScore: best.combinedScore,
      decision,
      // explainability
      segment,
      segmentIndex,
      productPhrase,
      quantityToken,
      quantitySource,
      matchedAlias: best.matchedAlias,
      bestCandidate: { productId: best.product.id, productName: best.product.name },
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
 * Used by the preview UI for the Confirm / Change buttons.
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

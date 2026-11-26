import { normalizeText } from "./normalize.js";
import { NLP_CONFIG } from "./config.js";
import { buildTfidfModel, vectorize, cosineSimilarity } from "./tfidf.js";

/** Edit distance: minimum single-character insertions, deletions or substitutions. */
export function levenshteinDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** 1 - distance / longer length. Returns 0 if either string is empty. */
export function levenshteinSimilarity(a, b) {
  if (!a || !b) return 0;
  return 1 - levenshteinDistance(a, b) / Math.max(a.length, b.length);
}

export function combineScores(levenshtein, tfidf, alpha) {
  return alpha * levenshtein + (1 - alpha) * tfidf;
}

/**
 * Builds a matcher for a catalogue. Each product is represented by all its aliases;
 * a product's score is the best combined score over its aliases.
 */
export function createProductMatcher(catalogue, config) {
  const entries = [];
  for (const product of catalogue) {
    const options = { productTerms: config.transliterateProducts !== false };
    const aliases = new Set([product.name, ...product.aliases].map((text) => normalizeText(text, options)).filter(Boolean));
    for (const alias of aliases) entries.push({ product, alias });
  }
  const model = buildTfidfModel(
    entries.map((e) => e.alias),
    { minN: config.ngramMin, maxN: config.ngramMax }
  );
  const vectors = entries.map((e) => vectorize(e.alias, model));

  // Exact alias lookup (token level) used by product-aware segmentation.
  const aliasToProduct = new Map(entries.map((e) => [e.alias, e.product]));
  const maxAliasWords = Math.max(...entries.map((e) => e.alias.split(" ").length));

  return {
    /** Longest exact alias starting at tokens[start], or null. Longest-match-first keeps "parle ji" whole. */
    findExactAlias(tokens, start) {
      for (let len = Math.min(maxAliasWords, tokens.length - start); len >= 1; len--) {
        const alias = tokens.slice(start, start + len).join(" ");
        const product = aliasToProduct.get(alias);
        if (product) return { length: len, alias, product };
      }
      return null;
    },

    /** Returns all products ranked best-first, each with the scores of its best-matching alias. */
    rank(phrase) {
      const query = vectorize(phrase, model);
      const bestPerProduct = new Map();

      entries.forEach((entry, i) => {
        const levenshteinScore = levenshteinSimilarity(phrase, entry.alias);
        const tfidfScore = cosineSimilarity(query, vectors[i]);
        const combinedScore = combineScores(levenshteinScore, tfidfScore, config.alpha);
        const current = bestPerProduct.get(entry.product.id);
        if (!current || combinedScore > current.combinedScore) {
          bestPerProduct.set(entry.product.id, {
            product: entry.product,
            matchedAlias: entry.alias,
            levenshteinScore,
            tfidfScore,
            combinedScore
          });
        }
      });
      return [...bestPerProduct.values()].sort((a, b) => b.combinedScore - a.combinedScore);
    }
  };
}

const matcherCache = new WeakMap();
/** Builds (and caches) a matcher per catalogue + config object. */
export function getProductMatcher(catalogue, config = NLP_CONFIG) {
  let cached = matcherCache.get(catalogue);
  if (!cached || cached.config !== config) {
    cached = { config, matcher: createProductMatcher(catalogue, config) };
    matcherCache.set(catalogue, cached);
  }
  return cached.matcher;
}

/** Initial-design decision rule. The score is a similarity measure, NOT a probability. */
export function decide(score, config = NLP_CONFIG) {
  if (score >= config.acceptThreshold) return "accept";
  if (score >= config.reviewThreshold) return "review";
  return "unresolved";
}

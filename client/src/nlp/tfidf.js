// Character n-gram TF-IDF with cosine similarity (no library).
// Product names are short and spellings are noisy, so character n-grams are used instead of words.

export function charNgrams(text, minN, maxN) {
  const padded = ` ${text} `; // padding lets word starts/ends form their own n-grams
  const grams = [];
  for (let n = minN; n <= maxN; n++) {
    for (let i = 0; i + n <= padded.length; i++) grams.push(padded.slice(i, i + n));
  }
  return grams;
}

/** Learns document frequencies from the alias list (the "corpus"). */
export function buildTfidfModel(documents, { minN, maxN }) {
  const docFreq = new Map();
  for (const doc of documents) {
    for (const gram of new Set(charNgrams(doc, minN, maxN))) {
      docFreq.set(gram, (docFreq.get(gram) || 0) + 1);
    }
  }
  return { docFreq, docCount: documents.length, minN, maxN };
}

// Smoothed IDF: rare n-grams weigh more; unseen n-grams get the largest weight.
function idf(model, gram) {
  return Math.log((1 + model.docCount) / (1 + (model.docFreq.get(gram) || 0))) + 1;
}

/** Sparse vector: n-gram -> (term count * idf), plus its length for normalization. */
export function vectorize(text, model) {
  const counts = new Map();
  for (const gram of charNgrams(text, model.minN, model.maxN)) counts.set(gram, (counts.get(gram) || 0) + 1);

  const weights = new Map();
  let sumSquares = 0;
  for (const [gram, count] of counts) {
    const w = count * idf(model, gram);
    weights.set(gram, w);
    sumSquares += w * w;
  }
  return { weights, norm: Math.sqrt(sumSquares) };
}

export function cosineSimilarity(a, b) {
  if (a.norm === 0 || b.norm === 0) return 0;
  const [small, large] = a.weights.size <= b.weights.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [gram, w] of small.weights) {
    const other = large.weights.get(gram);
    if (other !== undefined) dot += w * other;
  }
  return dot / (a.norm * b.norm);
}

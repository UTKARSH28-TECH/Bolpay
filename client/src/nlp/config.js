// INITIAL DESIGN VALUES from the project specification.
// They have NOT been tuned or experimentally validated; adjust them after collecting real test data.
export const NLP_CONFIG = {
  alpha: 0.6, // weight of Levenshtein in: combined = alpha * lev + (1 - alpha) * tfidf
  acceptThreshold: 0.85, // combined >= this  -> "accept"
  reviewThreshold: 0.6, // combined >= this  -> "review", otherwise "unresolved"
  ngramMin: 2, // character n-gram range for TF-IDF
  ngramMax: 4
};

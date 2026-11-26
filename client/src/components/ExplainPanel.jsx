// Displays the parser's own output. No NLP or scoring is computed here.
const f3 = (n) => n.toFixed(3);
const f2 = (n) => n.toFixed(2);

const VERDICT = {
  accept: {
    label: "✓ ACCEPT",
    style: "text-green-700",
    reason: "The combined matching score is at or above the accept threshold."
  },
  review: {
    label: "⚠ REVIEW",
    style: "text-amber-700",
    reason: "The score is below the accept threshold but at or above the review threshold, so the system asks for human confirmation."
  },
  unresolved: {
    label: "✗ UNRESOLVED",
    style: "text-red-700",
    reason: "The matching score is below the review threshold, so no product is proposed."
  }
};

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-mono text-slate-800">{children}</span>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="mt-3 first:mt-0">
      <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      <div className="mt-1">{children}</div>
    </div>
  );
}

export default function ExplainPanel({ item, parsed }) {
  const { alpha, acceptThreshold, reviewThreshold } = parsed.matchConfig;
  const verdict = VERDICT[item.decision];
  const unresolved = item.decision === "unresolved";
  const others = item.alternatives.slice(1); // alternatives[0] is the primary candidate

  return (
    <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 text-xs">
      <h3 className="text-sm font-bold text-indigo-800">WHY THIS MATCH?</h3>

      <Section title="1. Normalization and segmentation">
        <Row label="Raw transcript">"{parsed.transcript}"</Row>
        <Row label="Normalized">"{parsed.normalizedText}"</Row>
        <p className="mt-1 text-slate-500">Segments (one per item):</p>
        <ol className="ml-4 list-decimal font-mono text-slate-800">
          {parsed.segments.map((s, k) => (
            <li key={k} className={k === item.segmentIndex ? "font-bold text-indigo-700" : ""}>
              "{s}"{k === item.segmentIndex && "  ← this item"}
            </li>
          ))}
        </ol>
      </Section>

      <Section title="2. Quantity extraction (separate from product matching)">
        <Row label="Detected token">{item.quantityToken ? `"${item.quantityToken}"` : "none"}</Row>
        <Row label="Normalized quantity">{item.quantity}</Row>
        {!item.quantityToken && <p className="text-slate-500">No quantity was heard, so the default of 1 is used.</p>}
      </Section>

      <Section title="3. Product matching">
        <Row label="Heard (product phrase)">"{item.productPhrase}"</Row>
        <Row label={unresolved ? "Best candidate" : "Candidate"}>{item.bestCandidate.productName}</Row>
        {unresolved && <p className="text-red-700">Best candidate, not a confirmed match.</p>}
        <Row label="Closest catalogue alias">"{item.matchedAlias}"</Row>
        {item.userResolved && (
          <p className="mt-1 text-slate-600">
            You set this item to {item.productName}. The parser's own decision is shown below.
          </p>
        )}
      </Section>

      <Section title="4. Similarity analysis">
        <Row label="Levenshtein similarity">{f3(item.levenshteinScore)}</Row>
        <Row label="Character n-gram TF-IDF (cosine)">{f3(item.tfidfScore)}</Row>
        <Row label="Combined matching score">{f3(item.combinedScore)}</Row>
        <div className="mt-2 rounded bg-white p-2 font-mono text-slate-700">
          <div>Score = α × Levenshtein + (1 − α) × TF-IDF</div>
          <div>α = {f2(alpha)}</div>
          <div>
            {f2(alpha)} × {f3(item.levenshteinScore)} + {f2(1 - alpha)} × {f3(item.tfidfScore)} = {f3(item.combinedScore)}
          </div>
        </div>
      </Section>

      <Section title="5. Threshold decision">
        <Row label="Accept threshold">{f2(acceptThreshold)}</Row>
        <Row label="Review threshold">{f2(reviewThreshold)}</Row>
        <p className="mt-1 font-mono text-slate-600">
          score ≥ {f2(acceptThreshold)} → ACCEPT · {f2(reviewThreshold)} ≤ score &lt; {f2(acceptThreshold)} → REVIEW · score &lt;{" "}
          {f2(reviewThreshold)} → UNRESOLVED
        </p>
        <p className={`mt-2 text-sm font-bold ${verdict.style}`}>Decision: {verdict.label}</p>
        <p className="text-slate-600">Reason: {verdict.reason}</p>
        {item.decision === "review" && !item.userResolved && (
          <p className="mt-1 text-amber-800">Did you mean {item.bestCandidate.productName}? Use Confirm or Change above.</p>
        )}
      </Section>

      {others.length > 0 && (
        <Section title="Other candidate matches">
          {others.map((a) => (
            <Row key={a.productId} label={a.productName}>
              {f3(a.combinedScore)}
            </Row>
          ))}
        </Section>
      )}

      <p className="mt-3 border-t border-indigo-100 pt-2 text-slate-500">
        Matching score is a text-similarity measure, not a probability. α and the thresholds are initial design values and have not been
        experimentally tuned.
      </p>
    </div>
  );
}

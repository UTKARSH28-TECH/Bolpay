// Shows the parser's own output and the rule that was applied. Nothing is computed here.
import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import type { MatchKind, ParsedMeta, ParserItem } from "../../voice/types.ts";

const f3 = (n: number) => n.toFixed(3);
const f2 = (n: number) => n.toFixed(2);

const RULES: Record<MatchKind, string> = {
  name: "The words are exactly one product's name or alias.",
  code: "The words are exactly one product's SKU or barcode.",
  shared: "More than one product has this exact name or alias, so you must choose.",
  partial: "The words are only part of a product name, so you must confirm.",
  similar: "No name is exact. Similar spellings are suggestions only and are never added automatically.",
  none: "Nothing matches exactly, partly or closely enough."
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-muted">{label}</span>
      <span className="break-all text-right font-mono text-ink">{children}</span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <h4 className="text-[11px] font-bold uppercase tracking-wide text-faint">{title}</h4>
      <div className="mt-1">{children}</div>
    </div>
  );
}

export function ExplainPanel({ item, meta, how }: { item: ParserItem; meta: ParsedMeta; how: MatchKind }) {
  const { alpha, reviewThreshold } = meta.matchConfig;
  const best = item.bestCandidate;

  return (
    <div className="mt-2 rounded-xl border border-line bg-canvas p-3 text-xs">
      <h3 className="text-sm font-extrabold text-brand-strong">Why this match?</h3>

      <Section title="1. Normalization and segmentation">
        <Row label="Heard">"{meta.transcript}"</Row>
        <Row label="Normalized">"{meta.normalizedText}"</Row>
        <p className="mt-1 text-muted">Segments (one per item):</p>
        <ol className="ml-4 list-decimal font-mono">
          {meta.segments.map((s, k) => (
            <li key={k} className={cn(k === item.segmentIndex && "font-bold text-brand-strong")}>
              "{s}"{k === item.segmentIndex && "  ← this item"}
            </li>
          ))}
        </ol>
      </Section>

      <Section title="2. Quantity and unit (separate from product matching)">
        <Row label="Quantity words">{item.quantityToken ? `"${item.quantityToken}"` : "none heard"}</Row>
        <Row label="Quantity">{item.quantity}</Row>
        <Row label="Unit">{item.unitToken ? `"${item.unitToken}" → ${item.unit}` : "none heard"}</Row>
      </Section>

      <Section title="3. Matching rule">
        <Row label="Product words">"{item.productPhrase}"</Row>
        <p className="mt-1 font-semibold text-ink">{RULES[how]}</p>
      </Section>

      {best && (
        <Section title="4. Spelling similarity">
          <Row label="Closest product">{best.productName}</Row>
          <Row label="Closest name or alias">"{item.matchedAlias}"</Row>
          <Row label="Levenshtein similarity">{f3(item.levenshteinScore)}</Row>
          <Row label="Character n-gram TF-IDF (cosine)">{f3(item.tfidfScore)}</Row>
          <Row label="Combined score">{f3(item.combinedScore)}</Row>
          <p className="mt-1 font-mono text-muted">
            {f2(alpha)} × {f3(item.levenshteinScore)} + {f2(1 - alpha)} × {f3(item.tfidfScore)} = {f3(item.combinedScore)}
          </p>
          <p className="mt-1 text-muted">Suggested only from {f2(reviewThreshold)} upwards.</p>
        </Section>
      )}

      <p className="mt-3 border-t border-line pt-2 text-faint">
        The score is a text-similarity measure, not a probability. The weight and threshold are initial values and have not been tuned on real
        speech.
      </p>
    </div>
  );
}

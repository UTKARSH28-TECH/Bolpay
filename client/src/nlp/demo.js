// Prints real parser output (including scores) for sample phrases.  Run: npm run nlp:demo
import { parseSaleTranscript } from "./parser.js";

const phrases = process.argv.slice(2);
const samples = phrases.length
  ? phrases
  : [
      "one chai", "do parle ji aur ek chai", "teen samosa", "ek packet maggi", "do parle g and one chai",
      "teen samsa", "दो कचौरी एक समोसा", "दो चाय और तीन समोसा", "chai", "paanch biscuit", "de do",
      "ek chai plus do samosa", "paanch rupay wali chocolate", "ek samosse", "do coca cola"
    ];

for (const text of samples) {
  const r = parseSaleTranscript(text);
  console.log(`\n"${text}"  ->  normalized: "${r.normalizedText}"`);
  if (r.items.length === 0) console.log("  (no sale items)", r.ignoredSegments.length ? `ignored: ${JSON.stringify(r.ignoredSegments)}` : "");
  for (const i of r.items) {
    const name = i.productName ?? `? (closest: ${i.bestCandidate.productName})`;
    console.log(
      `  ${name} x${i.quantity}  [${i.decision}]  phrase="${i.productPhrase}" alias="${i.matchedAlias}"  ` +
        `lev=${i.levenshteinScore.toFixed(3)} tfidf=${i.tfidfScore.toFixed(3)} combined=${i.combinedScore.toFixed(3)}  subtotal=${i.subtotal}`
    );
  }
  if (r.items.length) console.log(`  total=${r.total}  requiresConfirmation=${r.requiresConfirmation}`);
}

import { useMemo, useState } from "react";
import { CATALOGUE } from "../nlp/catalogue.js";
import ExplainPanel from "./ExplainPanel.jsx";
import { applyUserChoices, parseSaleTranscript } from "../nlp/parser.js";
import { buildTransactionPayload, canSaveSale, saveTransaction } from "../api/transactions.js";

const BADGE = {
  accept: "bg-green-100 text-green-700",
  review: "bg-amber-100 text-amber-700",
  unresolved: "bg-red-100 text-red-700"
};

/** Interpreted-sale preview. Nothing is saved until the user presses Confirm & Save Sale.
 *  Remount with a new `key` when the transcript changes. */
export default function InterpretedSale({ transcript, locked = false, onNewSale, onSaved }) {
  const parsed = useMemo(() => parseSaleTranscript(transcript), [transcript]);
  const [choices, setChoices] = useState({}); // item index -> productId chosen/confirmed by the user
  const [changing, setChanging] = useState({}); // item index -> true while the product picker is open
  const [explaining, setExplaining] = useState({}); // item index -> true while the explanation is open
  const [save, setSave] = useState({ status: "idle", transactionId: null, error: "" });

  const { items, total, pending } = useMemo(() => applyUserChoices(parsed.items, choices), [parsed, choices]);

  const choose = (i, productId) => {
    setChoices((c) => ({ ...c, [i]: productId }));
    setChanging((c) => ({ ...c, [i]: false }));
  };

  const readyToSave = canSaveSale(items, total, pending);
  const saved = save.status === "saved";

  async function handleSave() {
    setSave({ status: "saving", transactionId: null, error: "" });
    try {
      const tx = await saveTransaction(buildTransactionPayload(transcript, items, total));
      setSave({ status: "saved", transactionId: tx._id ?? tx.id, error: "" });
      onSaved?.(); // lets the analytics dashboard refresh
    } catch (e) {
      setSave({ status: "error", transactionId: null, error: e.message });
    }
  }

  return (
    <section className="mt-6 text-left">
      <h2 className="text-sm font-semibold text-slate-600">INTERPRETED SALE</h2>
      <div className="mt-1 rounded-lg border border-slate-200 p-3">
        {!transcript ? (
          <p className="text-slate-400">Speak or type a sale to see the interpreted items.</p>
        ) : items.length === 0 ? (
          <p className="text-slate-500">No sale items found in this phrase.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item, i) => (
              <li key={i} className="py-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-800">
                      {item.productName ?? "Unknown product"}
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${BADGE[item.userResolved ? "accept" : item.decision]}`}>
                        {item.userResolved ? "confirmed" : item.decision}
                      </span>
                    </p>
                    <p className="text-sm text-slate-500">
                      Qty: {item.quantity}
                      {item.unitPrice != null && ` · ₹${item.unitPrice} each`}
                    </p>
                    <p className="text-xs text-slate-400">
                      Heard "{item.productPhrase}" · matching score {item.combinedScore.toFixed(2)}
                    </p>
                  </div>
                  <p className="font-semibold text-slate-800">{item.userResolved || item.decision !== "unresolved" ? `₹${item.subtotal}` : "—"}</p>
                </div>

                <button
                  onClick={() => setExplaining((e) => ({ ...e, [i]: !e[i] }))}
                  aria-expanded={Boolean(explaining[i])}
                  className="mt-2 text-xs font-medium text-indigo-600 hover:underline"
                >
                  Why this match? {explaining[i] ? "▲" : "▼"}
                </button>
                {explaining[i] && <ExplainPanel item={item} parsed={parsed} />}

                {!saved && !item.userResolved && item.decision === "review" && !changing[i] && (
                  <div className="mt-2 rounded-md bg-amber-50 p-2 text-sm text-amber-800">
                    Did you mean {item.productName} × {item.quantity}?
                    <span className="ml-2 inline-flex gap-2">
                      <button onClick={() => choose(i, item.productId)} className="rounded bg-amber-600 px-2 py-0.5 text-white">
                        Confirm
                      </button>
                      <button onClick={() => setChanging((c) => ({ ...c, [i]: true }))} className="rounded border border-amber-600 px-2 py-0.5">
                        Change
                      </button>
                    </span>
                  </div>
                )}

                {!item.userResolved && item.decision === "unresolved" && (
                  <div className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-700">
                    <p className="font-medium">⚠ Product could not be identified.</p>
                    <p>
                      Best candidate: {item.bestCandidate.productName} (matching score {item.combinedScore.toFixed(2)})
                    </p>
                    <p className="text-xs">Best candidate, not a confirmed match. Select the correct product below.</p>
                  </div>
                )}

                {!saved && !item.userResolved && (item.decision === "unresolved" || changing[i]) && (
                  <select
                    defaultValue=""
                    onChange={(e) => e.target.value && choose(i, e.target.value)}
                    className="mt-2 rounded border border-slate-300 bg-white px-2 py-1 text-sm"
                  >
                    <option value="">Choose product...</option>
                    {CATALOGUE.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price})
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <div className="mt-2 border-t border-slate-300 pt-2 flex justify-between font-semibold text-slate-800">
            <span>Total{pending ? " (pending confirmation)" : ""}</span>
            <span>₹{total}</span>
          </div>
        )}
      </div>

      {items.length > 0 && !saved && (
        <div className="mt-3">
          <button
            onClick={handleSave}
            disabled={!readyToSave || locked || save.status === "saving"}
            className="w-full rounded-lg bg-green-600 px-4 py-2 font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {save.status === "saving" ? "Saving..." : "Confirm & Save Sale"}
          </button>
          {!readyToSave && (
            <p className="mt-1 text-xs text-slate-500">Confirm or resolve every item above to enable saving.</p>
          )}
          {save.status === "error" && (
            <p role="alert" className="mt-2 rounded-md bg-red-50 p-2 text-sm text-red-700">
              {save.error}
            </p>
          )}
        </div>
      )}

      {saved && (
        <div role="status" className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          <p className="font-semibold">✓ Sale saved successfully</p>
          <p className="mt-1 text-xs">Transaction ID:</p>
          <p className="break-all font-mono text-xs">{save.transactionId}</p>
          <button onClick={onNewSale} className="mt-2 rounded-lg bg-green-700 px-3 py-1 text-white hover:bg-green-800">
            New Sale
          </button>
        </div>
      )}

      <p className="mt-1 text-xs text-slate-400">
        {saved ? "" : "Nothing is saved until you press Confirm & Save Sale. "}Matching score is a text-similarity measure, not a probability.
      </p>
    </section>
  );
}

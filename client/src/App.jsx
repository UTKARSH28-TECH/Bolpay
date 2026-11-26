import { useState } from "react";
import { useSpeechRecognition } from "./speech/useSpeechRecognition.js";
import InterpretedSale from "./components/InterpretedSale.jsx";
import AnalyticsDashboard from "./components/AnalyticsDashboard.jsx";

// UI-test samples only. They populate the transcript box and trigger no processing.
const DEMO_PHRASES = [
  { text: "do parle ji aur ek chai", hint: "alias match, two items" },
  { text: "teen samsa", hint: "alias match (spelling variant)" },
  { text: "ek samosse", hint: "fuzzy match, needs review" },
  { text: "दो कचौरी एक समोसा", hint: "Hindi / Devanagari input" },
  { text: "paanch rupay wali chocolate", hint: "unresolved: not in catalogue" }
];
const LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (India)" }
];

export default function App() {
  const [view, setView] = useState("voice"); // "voice" | "analytics"
  const [analyticsVersion, setAnalyticsVersion] = useState(0); // bumped after each saved sale
  const [lang, setLang] = useState("en-IN");
  const [manualText, setManualText] = useState("");
  const { supported, status, transcript, interim, error, start, stop, reset, setManualTranscript } =
    useSpeechRecognition(lang);

  const isListening = status === "listening";
  const isFinalizing = status === "finalizing";
  const busy = isListening || isFinalizing;
  const statusLabel = isListening ? "Listening..." : isFinalizing ? "Finalizing..." : "Ready";
  const dot = isListening ? "bg-red-500 animate-pulse" : isFinalizing ? "bg-amber-500 animate-pulse" : "bg-green-500";
  const hasText = Boolean(transcript || interim);

  function handleMicClick() {
    if (isFinalizing) return;
    if (isListening) stop();
    else start();
  }

  function handleClear() {
    reset();
    setManualText("");
  }

  function useManualText() {
    const text = manualText.trim();
    if (text) setManualTranscript(text);
  }

  return (
    <div className="min-h-screen bg-slate-100 p-4">
      <nav className="mx-auto mb-4 flex w-full max-w-lg justify-center gap-2 md:max-w-4xl">
        {[
          ["voice", "Voice Sale"],
          ["analytics", "Analytics"]
        ].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            aria-current={view === id ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              view === id ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Both views stay mounted so a sale in progress is not lost when switching tabs. */}
      <div className={view === "analytics" ? "" : "hidden"}>
        <AnalyticsDashboard version={analyticsVersion} active={view === "analytics"} />
      </div>

      <main className={`mx-auto w-full max-w-lg bg-white rounded-2xl shadow-lg p-8 text-center ${view === "voice" ? "" : "hidden"}`}>
        <h1 className="text-xl font-bold tracking-wide text-slate-800">VOICE SALES INPUT</h1>
        <p className="text-sm text-slate-500 mt-1">Speak a sale in English or Hinglish</p>

        <div className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-600">
          <label htmlFor="lang">Language:</label>
          <select
            id="lang"
            value={lang}
            disabled={busy}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 disabled:opacity-50"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        {supported ? (
          <>
            <div className="relative mt-6 flex justify-center">
              {isListening && <span className="absolute h-28 w-28 rounded-full bg-red-400 opacity-40 animate-ping" />}
              <button
                onClick={handleMicClick}
                disabled={isFinalizing}
                aria-label={isListening ? "Stop Recording" : "Start Recording"}
                className={`relative h-28 w-28 rounded-full text-5xl text-white shadow-lg transition ${
                  isListening ? "bg-red-600 hover:bg-red-700" : "bg-indigo-600 hover:bg-indigo-700"
                } ${isFinalizing ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
              >
                {isListening ? "⏹" : "🎤"}
              </button>
            </div>
            <p className="mt-4 font-semibold text-slate-700">{isListening ? "Stop Recording" : "Start Recording"}</p>
          </>
        ) : (
          <div role="alert" className="mt-6 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
            Voice recognition is not supported in this browser. You can enter the sales phrase manually.
          </div>
        )}

        <div className="mt-2 inline-flex items-center gap-2 text-sm text-slate-600">
          <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          Status: {statusLabel}
        </div>

        <section className="mt-6 text-left">
          <h2 className="text-sm font-semibold text-slate-600">RAW SPEECH (transcript):</h2>
          <div className="mt-1 min-h-16 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800">
            {hasText ? (
              <span>
                "{transcript}
                {transcript && interim ? " " : ""}
                <span className="text-slate-400 italic">{interim}</span>"
              </span>
            ) : (
              <span className="text-slate-400">"Your transcript will appear here..."</span>
            )}
          </div>
        </section>

        <InterpretedSale key={transcript} transcript={transcript} locked={busy} onNewSale={handleClear} onSaved={() => setAnalyticsVersion((v) => v + 1)} />

        {error && (
          <div role="alert" className="mt-4 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700 text-left">
            {error}
          </div>
        )}

        <button
          onClick={handleClear}
          disabled={isFinalizing}
          className="mt-4 rounded-lg border border-slate-300 px-4 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50"
        >
          Clear
        </button>

        <section className="mt-6 text-left">
          <h2 className="text-sm font-semibold text-slate-600">Type instead:</h2>
          <div className="mt-1 flex gap-2">
            <input
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && useManualText()}
              disabled={busy}
              placeholder="e.g. do parle ji aur ek chai"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50"
            />
            <button
              onClick={useManualText}
              disabled={busy || !manualText.trim()}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
            >
              Use text
            </button>
          </div>
        </section>

        <p className="mt-6 text-xs text-slate-400">Speech recognition is provided by your browser.</p>

        <section className="mt-4 border-t border-slate-200 pt-4">
          <h2 className="text-xs font-semibold uppercase text-slate-500">Demo Phrases (UI test only)</h2>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {DEMO_PHRASES.map(({ text, hint }) => (
              <button
                key={text}
                title={hint}
                disabled={busy}
                onClick={() => setManualTranscript(text)}
                className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >
                {text}
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

import { motion } from "framer-motion";
import { Keyboard, Loader2, Mic, Square } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody } from "../../components/ui/Card.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { cn } from "../../lib/cn.ts";
import { useSaleSession } from "./SaleSession.tsx";

const LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (India)" }
];

export function VoiceCapture({ example }: { example: string }) {
  const { speech, lang, setLang, manualText, setManualText, submitTyped, busy } = useSaleSession();
  const { supported, status, transcript, interim, error, start, stop } = speech;

  const listening = status === "listening";
  const finalizing = status === "finalizing";
  const statusLabel = listening ? "Listening..." : finalizing ? "Finalizing..." : "Ready";
  const hasText = Boolean(transcript || interim);

  function submit(e: FormEvent) {
    e.preventDefault();
    submitTyped();
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col items-center bg-nav px-5 py-7 text-nav-ink">
        {supported ? (
          <>
            <div className="relative flex size-32 items-center justify-center">
              {listening &&
                [0, 0.6].map((delay) => (
                  <motion.span
                    key={delay}
                    aria-hidden
                    className="absolute inset-4 rounded-full border-2 border-accent"
                    initial={{ scale: 1, opacity: 0.8 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{ duration: 1.4, delay, repeat: Infinity, ease: "easeOut" }}
                  />
                ))}
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => (listening ? stop() : start())}
                disabled={finalizing}
                aria-label={listening ? "Stop Recording" : "Start Recording"}
                className={cn(
                  "relative flex size-24 items-center justify-center rounded-full shadow-pop transition-colors disabled:opacity-60",
                  listening ? "bg-accent text-ink" : "bg-brand text-white hover:bg-brand-strong"
                )}
              >
                {finalizing ? (
                  <Loader2 className="size-9 animate-spin" aria-hidden />
                ) : listening ? (
                  <Square className="size-8 fill-current" aria-hidden />
                ) : (
                  <Mic className="size-10" aria-hidden />
                )}
              </motion.button>
            </div>
            <p className="mt-2 font-bold">{listening ? "Tap to stop and add" : "Tap to speak a sale"}</p>
          </>
        ) : (
          <p role="alert" className="rounded-xl bg-warning-soft p-3 text-center text-sm text-warning">
            Voice recognition is not supported in this browser. You can enter the sales phrase manually.
          </p>
        )}
        <p role="status" className="mt-2 flex items-center gap-2 text-xs text-nav-muted">
          <span aria-hidden className={cn("size-2 rounded-full", listening ? "animate-pulse bg-accent" : finalizing ? "bg-accent" : "bg-emerald-400")} />
          Status: {statusLabel}
        </p>
      </div>

      <CardBody className="space-y-4">
        <Field label="Speech language" hint="Speech recognition is provided by your browser.">
          {(props) => (
            <Select {...props} value={lang} disabled={busy} onChange={(e) => setLang(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div>
          <h2 className="text-xs font-semibold text-muted">Last heard</h2>
          <div aria-live="polite" className="mt-1.5 min-h-20 break-words rounded-xl border border-line bg-canvas p-3 text-lg font-semibold">
            {hasText ? (
              <span>
                "{transcript}
                {transcript && interim ? " " : ""}
                <span className="font-medium italic text-faint">{interim}</span>"
              </span>
            ) : (
              <span className="text-sm font-medium text-faint">What you say appears here...</span>
            )}
          </div>
        </div>

        {error && <ErrorState message={error} />}

        <form onSubmit={submit}>
          <label htmlFor="sale-command" className="mb-1.5 block text-xs font-semibold text-muted">
            Type instead
          </label>
          <div className="flex gap-2">
            <TextInput id="sale-command" value={manualText} maxLength={200} onChange={(e) => setManualText(e.target.value)} disabled={busy} placeholder={`e.g. ${example}`} />
            <Button type="submit" variant="secondary" disabled={busy || !manualText.trim()} icon={<Keyboard className="size-4" aria-hidden />}>
              Add
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

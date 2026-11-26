import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { buildTransactionPayload, canSaveSale, saveTransaction } from "../../api/transactions.js";
import { applyUserChoices, parseSaleTranscript } from "../../nlp/parser.js";
import { useSpeechRecognition } from "../../speech/useSpeechRecognition.js";
import { useToast } from "../../components/ui/Toast.tsx";
import type { ParsedSale, SaleItem } from "./types.ts";

export type SaveState =
  | { status: "idle" | "saving" }
  | { status: "saved"; transactionId: string }
  | { status: "error"; error: string };

/** Everything the user has done to the sale for one particular transcript. */
interface Draft {
  id: number;
  transcript: string;
  choices: Record<number, string>; // item index -> productId chosen or confirmed by the user
  changing: Record<number, boolean>; // item index -> product picker open
  explaining: Record<number, boolean>; // item index -> explanation open
  save: SaveState;
}

const freshDraft = (id: number, transcript: string): Draft => ({ id, transcript, choices: {}, changing: {}, explaining: {}, save: { status: "idle" } });

function useSaleState(defaultLang: string) {
  const [lang, setLang] = useState(defaultLang);
  // Follow the shop preference when it is changed in Settings.
  const [preferred, setPreferred] = useState(defaultLang);
  if (preferred !== defaultLang) {
    setPreferred(defaultLang);
    setLang(defaultLang);
  }
  const [manualText, setManualText] = useState("");
  const [savedVersion, setSavedVersion] = useState(0); // bumped after each saved sale so figures reload
  const speech = useSpeechRecognition(lang);
  const toast = useToast();
  const transcript: string = speech.transcript;

  // A different transcript is a different sale: confirmations and save status start again.
  const [stored, setStored] = useState(() => freshDraft(0, transcript));
  let draft = stored;
  if (stored.transcript !== transcript) {
    draft = freshDraft(stored.id + 1, transcript);
    setStored(draft);
  }

  const parsed = useMemo(() => parseSaleTranscript(transcript) as unknown as ParsedSale, [transcript]);
  const { items, total, pending } = useMemo(
    () => applyUserChoices(parsed.items, draft.choices) as unknown as { items: SaleItem[]; total: number; pending: boolean },
    [parsed, draft.choices]
  );

  const busy = speech.status !== "idle";
  const saved = draft.save.status === "saved";
  const readyToSave: boolean = canSaveSale(items, total, pending);

  const update = (change: (d: Draft) => Partial<Draft>) => setStored((d) => ({ ...d, ...change(d) }));

  const choose = (i: number, productId: string) =>
    update((d) => ({ choices: { ...d.choices, [i]: productId }, changing: { ...d.changing, [i]: false } }));
  const startChanging = (i: number) => update((d) => ({ changing: { ...d.changing, [i]: true } }));
  const toggleExplain = (i: number) => update((d) => ({ explaining: { ...d.explaining, [i]: !d.explaining[i] } }));

  const saving = useRef(new Set<number>()); // blocks a second click before the button re-renders as disabled

  async function save() {
    const id = draft.id;
    if (!readyToSave || busy || saved || saving.current.has(id)) return;
    saving.current.add(id);
    // The result is applied only if the user is still on the sale that was saved.
    const setSave = (state: SaveState) => setStored((d) => (d.id === id ? { ...d, save: state } : d));
    setSave({ status: "saving" });
    try {
      const tx = await saveTransaction(buildTransactionPayload(transcript, items, total));
      setSave({ status: "saved", transactionId: tx._id ?? tx.id });
      setSavedVersion((v) => v + 1);
      toast("success", "Sale saved.");
    } catch (e) {
      const error = (e as Error).message;
      setSave({ status: "error", error });
      toast("error", error);
    } finally {
      saving.current.delete(id);
    }
  }

  const { reset, setManualTranscript } = speech;
  const clear = useCallback(() => {
    reset();
    setManualText("");
  }, [reset]);

  const applyManualText = () => {
    const text = manualText.trim();
    if (text) setManualTranscript(text);
  };

  return {
    speech,
    lang,
    setLang,
    manualText,
    setManualText,
    applyManualText,
    clear,
    busy,
    transcript,
    parsed,
    items,
    total,
    pending,
    readyToSave,
    saved,
    draft,
    choose,
    startChanging,
    toggleExplain,
    save,
    savedVersion
  };
}

const SaleContext = createContext<ReturnType<typeof useSaleState> | null>(null);

export function SaleSessionProvider({ children, defaultLang = "en-IN" }: { children: ReactNode; defaultLang?: string }) {
  return <SaleContext.Provider value={useSaleState(defaultLang)}>{children}</SaleContext.Provider>;
}

export function useSaleSession() {
  const session = useContext(SaleContext);
  if (!session) throw new Error("useSaleSession must be used inside SaleSessionProvider");
  return session;
}

// Ask BolPay: questions about the shop, answered from its own records by fixed calculations.
import { Send, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/account.ts";
import { ask, getSuggestions, type Answer } from "../api/business.ts";
import { Button } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { OwnerOnly } from "../features/suppliers/shared.tsx";
import { useResource } from "../lib/useResource.ts";

type Turn = { id: number; question: string; answer?: Answer; error?: string };

function Chat() {
  const load = useCallback(() => getSuggestions(), []);
  const suggestions = useResource(load);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const next = useRef(0);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [turns]);

  async function put(text: string) {
    const asked = text.trim();
    if (!asked || sending.current) return;
    sending.current = true;
    setBusy(true);
    const id = ++next.current;
    setTurns((t) => [...t, { id, question: asked }]);
    setQuestion("");
    const settle = (change: Partial<Turn>) => setTurns((t) => t.map((turn) => (turn.id === id ? { ...turn, ...change } : turn)));
    try {
      settle({ answer: await ask(asked) });
    } catch (err) {
      settle({ error: (err as ApiError).message });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void put(question);
  };

  return (
    <>
      <PageHeader
        title="Ask BolPay"
        breadcrumbs={["Intelligence", "Ask BolPay AI"]}
        description="Rule-based answers from your shop's records. No outside AI service is used, and your data stays on your server."
      />
      <Card>
        <CardBody className="space-y-4">
          <div role="log" aria-label="Conversation" aria-live="polite" className="space-y-4">
            {turns.length === 0 && (
              <div className="flex flex-col items-center py-4 text-center">
                <span className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                  <Sparkles className="size-5" aria-hidden />
                </span>
                <p className="text-sm font-bold">Ask about sales, stock, khata or expenses</p>
                <p className="text-sm text-muted">English or Hinglish. Pick a question below or type your own.</p>
              </div>
            )}
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-2">
                <p className="ml-auto w-fit max-w-[85%] break-words rounded-2xl rounded-br-sm bg-brand px-3 py-2 text-sm font-semibold text-white">{turn.question}</p>
                <div className="w-fit max-w-[95%] rounded-2xl rounded-bl-sm bg-subtle px-3 py-2 text-sm">
                  {turn.error ? (
                    <p className="font-semibold text-danger">{turn.error}</p>
                  ) : !turn.answer ? (
                    <p className="text-muted">Looking at your records...</p>
                  ) : (
                    <>
                      <p className="break-words font-semibold">{turn.answer.answer}</p>
                      {turn.answer.facts.length > 0 && (
                        <dl className="mt-2 space-y-1">
                          {turn.answer.facts.map((f) => (
                            <div key={f.label} className="flex flex-wrap justify-between gap-x-4">
                              <dt className="text-muted">{f.label}</dt>
                              <dd className="font-bold">{f.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
            <div ref={end} />
          </div>

          {suggestions.data && (
            <ul aria-label="Suggested questions" className="flex flex-wrap gap-2">
              {suggestions.data.suggestions.map((s) => (
                <li key={s}>
                  <button type="button" disabled={busy} onClick={() => void put(s)} className="rounded-full border border-line-strong px-3 py-1.5 text-left text-xs font-semibold text-muted hover:bg-subtle hover:text-ink disabled:opacity-50">
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submit} className="flex gap-2">
            <TextInput aria-label="Your question" placeholder="Aaj ki bikri kitni hai?" maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} />
            <Button type="submit" loading={busy} disabled={!question.trim()} icon={<Send className="size-4" aria-hidden />}>
              Ask
            </Button>
          </form>
        </CardBody>
      </Card>
    </>
  );
}

export default function AskPage() {
  return (
    <OwnerOnly>
      <Chat />
    </OwnerOnly>
  );
}

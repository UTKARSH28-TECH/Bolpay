import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/Button.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";

const MAX_ALIASES = 20;

/** Other names for the product. Several can be typed at once, separated by commas. */
export function AliasEditor({ value, onChange, error }: { value: string[]; onChange: (aliases: string[]) => void; error?: string }) {
  const [draft, setDraft] = useState("");

  function add() {
    const added = draft
      .split(",")
      .map((a) => a.toLowerCase().replace(/\s+/g, " ").trim())
      .filter(Boolean);
    onChange([...new Set([...value, ...added])].slice(0, MAX_ALIASES));
    setDraft("");
  }

  return (
    <div>
      <Field label="Voice aliases (optional)" error={error} hint="What you say for it, e.g. cheeni, chini. For Hindi voice mode, add the Hindi spelling too, e.g. चीनी.">
        {(field) => (
          <div className="flex gap-2">
            <TextInput
              {...field}
              maxLength={200}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault(); // add the alias instead of submitting the form
                  add();
                }
              }}
            />
            <Button variant="secondary" onClick={add} disabled={!draft.trim()} icon={<Plus className="size-4" aria-hidden />}>
              Add
            </Button>
          </div>
        )}
      </Field>
      {value.length > 0 && (
        <ul aria-label="Aliases" className="mt-2 flex flex-wrap gap-2">
          {value.map((alias) => (
            <li key={alias} className="flex items-center gap-1 rounded-full bg-brand-soft py-1 pl-3 pr-1 text-sm font-medium text-brand-strong">
              {alias}
              <button type="button" aria-label={`Remove alias ${alias}`} onClick={() => onChange(value.filter((a) => a !== alias))} className="rounded-full p-1 hover:bg-surface">
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

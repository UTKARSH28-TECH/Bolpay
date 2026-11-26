import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Field, TextInput } from "../../components/ui/Form.tsx";

export function PasswordField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={props.label} error={props.error} hint={props.hint}>
      {(field) => (
        <div className="relative">
          <TextInput
            {...field}
            type={shown ? "text" : "password"}
            autoComplete={props.autoComplete}
            maxLength={128}
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            className="pr-11"
          />
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={`${shown ? "Hide" : "Show"} ${props.label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-xl text-faint hover:text-ink"
          >
            {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      )}
    </Field>
  );
}

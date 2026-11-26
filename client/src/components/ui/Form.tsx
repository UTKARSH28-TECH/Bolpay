import { Search } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { cn } from "../../lib/cn.ts";

const CONTROL =
  "h-10 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-faint " +
  "transition focus:border-brand disabled:opacity-50 aria-[invalid=true]:border-danger";

/** Label, control and optional hint, wired together for screen readers. */
export function Field({
  label,
  hint,
  hideLabel,
  error,
  children
}: {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  error?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
}) {
  const id = useId();
  const message = error ?? hint;
  const hintId = message ? `${id}-hint` : undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={cn("mb-1.5 block text-xs font-semibold text-muted", hideLabel && "sr-only")}>
        {label}
      </label>
      {children({ id, "aria-describedby": hintId, "aria-invalid": error ? true : undefined })}
      {message && (
        <p id={hintId} className={cn("mt-1 text-xs", error ? "font-semibold text-danger" : "text-faint")}>
          {message}
        </p>
      )}
    </div>
  );
}

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" className={cn(CONTROL, className)} {...rest} />;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(CONTROL, "pr-8", className)} {...rest} />;
}

export function SearchField({
  label,
  className,
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
      <input ref={ref} type="search" aria-label={label} className={cn(CONTROL, "pl-9")} {...rest} />
    </div>
  );
}

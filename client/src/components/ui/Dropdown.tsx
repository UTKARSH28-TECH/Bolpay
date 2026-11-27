import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router";

/** A button that shows a panel. Closes on Escape, outside click or navigation. */
export function Dropdown({ label, trigger, children }: { label: string; trigger: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { pathname } = useLocation();

  // Close when the page changes. Done while rendering, not in an effect: an effect also runs when
  // the menu first appears, and could run late enough to close a menu that had just been opened.
  const [shownAt, setShownAt] = useState(pathname);
  if (shownAt !== pathname) {
    setShownAt(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl px-1.5 text-muted transition hover:bg-subtle hover:text-ink"
      >
        {trigger}
      </button>
      {open && (
        <div id={panelId} className="absolute right-0 z-30 mt-2 w-72 max-w-[85vw] rounded-2xl border border-line bg-surface p-2 shadow-pop">
          {children}
        </div>
      )}
    </div>
  );
}

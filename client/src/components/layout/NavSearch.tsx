import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { searchNav, type NavItem } from "../../config/navigation.ts";
import { cn } from "../../lib/cn.ts";
import { SearchField } from "../ui/Form.tsx";

/** "Jump to a page" search (Ctrl/Cmd + K). It searches pages only, not shop data. */
export function NavSearch() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const navigate = useNavigate();
  const results = searchNav(query);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function go(item: NavItem | undefined) {
    if (!item) return;
    navigate(item.path);
    setQuery("");
    setOpen(false);
    input.current?.blur();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (results.length ? (i + step + results.length) % results.length : 0));
    } else if (e.key === "Enter" && open) {
      go(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="relative w-full max-w-sm">
      <SearchField
        ref={input}
        label="Jump to a page"
        placeholder="Search pages"
        title="Jump to a page (Ctrl+K)"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Pages"
        hidden={!open}
        className="absolute inset-x-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-pop"
      >
        {results.map((item, i) => (
          <li
            key={item.path}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault(); // keep focus until the choice is made
              go(item);
            }}
            onMouseEnter={() => setActive(i)}
            className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm", i === active && "bg-brand-soft")}
          >
            <item.icon className="size-4 text-brand" aria-hidden />
            <span className="flex-1 font-semibold">{item.label}</span>
            <span className="text-xs text-faint">{item.planned ? "Coming soon" : item.group}</span>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-2 text-sm text-faint">No page matches "{query}".</li>}
      </ul>
    </div>
  );
}

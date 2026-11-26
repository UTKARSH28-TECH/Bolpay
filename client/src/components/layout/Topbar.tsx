import { Bell, Menu, Settings, Store } from "lucide-react";
import { Link } from "react-router";
import { Dropdown } from "../ui/Dropdown.tsx";
import { EmptyState } from "../ui/States.tsx";
import { NavSearch } from "./NavSearch.tsx";

// There is no shop profile until Phase 2, so nothing here pretends to be real shop data.
export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-surface/90 px-4 backdrop-blur lg:px-8">
      <button type="button" onClick={onOpenMenu} aria-label="Open menu" className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-subtle lg:hidden">
        <Menu className="size-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <NavSearch />
      </div>

      <Dropdown label="Notifications" trigger={<Bell className="size-5" aria-hidden />}>
        <EmptyState icon={<Bell className="size-5" aria-hidden />} title="No notifications" description="Low-stock and due-payment alerts arrive in later phases." />
      </Dropdown>

      <Dropdown
        label="Shop profile"
        trigger={
          <>
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Store className="size-4" aria-hidden />
            </span>
            <span className="hidden pr-1 text-left leading-tight md:block">
              <span className="block text-sm font-bold text-ink">Your shop</span>
              <span className="block text-[11px] text-faint">Profile not set up</span>
            </span>
          </>
        }
      >
        <p className="px-3 py-2 text-sm text-muted">Shop name, UPI details and sign-in arrive in Phase 2.</p>
        <Link to="/settings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink hover:bg-subtle">
          <Settings className="size-4" aria-hidden /> Settings
        </Link>
      </Dropdown>
    </header>
  );
}

import { Bell, LogOut, Menu, Settings, Store } from "lucide-react";
import { Link } from "react-router";
import { useAccount } from "../../features/auth/AuthProvider.tsx";
import { Dropdown } from "../ui/Dropdown.tsx";
import { EmptyState } from "../ui/States.tsx";
import { useToast } from "../ui/Toast.tsx";
import { NavSearch } from "./NavSearch.tsx";

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user, shop, logout } = useAccount();
  const toast = useToast();
  const role = user.role === "owner" ? "Owner" : "Staff";

  return (
    <header className="flex h-16 items-center gap-2 border-b border-line bg-surface/90 px-4 backdrop-blur lg:px-8">
      <button type="button" onClick={onOpenMenu} aria-label="Open menu" className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-subtle lg:hidden">
        <Menu className="size-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <NavSearch />
      </div>

      <Dropdown label="Notifications" trigger={<Bell className="size-5" aria-hidden />}>
        <EmptyState icon={<Bell className="size-5" aria-hidden />} title="No notifications" description="BolPay sends no notifications. See Restock Intelligence for low stock, and Customers or Suppliers for dues." />
      </Dropdown>

      <Dropdown
        label="Shop profile"
        trigger={
          <>
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Store className="size-4" aria-hidden />
            </span>
            <span className="hidden max-w-40 pr-1 text-left leading-tight md:block">
              <span className="block truncate text-sm font-bold text-ink">{shop?.name}</span>
              <span className="block truncate text-[11px] text-faint">{user.name}</span>
            </span>
          </>
        }
      >
        <div className="border-b border-line px-3 pb-2 pt-1">
          <p className="break-words text-sm font-bold text-ink">{shop?.name}</p>
          <p className="break-all text-xs text-muted">
            {user.name} · {role}
          </p>
          <p className="break-all text-xs text-faint">{user.email}</p>
        </div>
        <Link to="/settings" className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-ink hover:bg-subtle">
          <Settings className="size-4" aria-hidden /> Settings
        </Link>
        <button
          type="button"
          onClick={() => logout().catch((e: Error) => toast("error", e.message))}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-danger hover:bg-danger-soft"
        >
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </Dropdown>
    </header>
  );
}

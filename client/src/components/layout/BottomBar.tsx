// The four everyday screens, within thumb reach on phones. Everything else is in the menu.
import { LayoutDashboard, Mic, ReceiptText, ScanLine } from "lucide-react";
import { NavLink } from "react-router";
import { cn } from "../../lib/cn.ts";

const ITEMS = [
  { to: "/", label: "Home", icon: LayoutDashboard },
  { to: "/pos", label: "Speak", icon: Mic },
  { to: "/scan", label: "Scan", icon: ScanLine },
  { to: "/transactions", label: "Bills", icon: ReceiptText }
];

export function BottomBar() {
  return (
    <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      {ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === "/"}
          className={({ isActive }) => cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold", isActive ? "text-brand" : "text-muted")}
        >
          <item.icon className="size-5" aria-hidden />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

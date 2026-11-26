import { AudioLines } from "lucide-react";
import { NavLink } from "react-router";
import { NAV_GROUPS, NAV_ITEMS } from "../../config/navigation.ts";
import { cn } from "../../lib/cn.ts";

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-brand text-white">
        <AudioLines className="size-5" aria-hidden />
      </span>
      <div className="leading-tight">
        <p className="text-base font-extrabold tracking-tight text-nav-ink">BolPay</p>
        <p className="text-[11px] font-medium text-nav-muted">Speak. Scan. Sell. Grow.</p>
      </div>
    </div>
  );
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
      {NAV_GROUPS.map((group) => (
        <div key={group} className="mt-5 first:mt-1">
          <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-nav-muted">{group}</p>
          <ul className="space-y-0.5">
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={item.path === "/"}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition",
                      isActive ? "bg-nav-hover text-nav-ink" : "text-nav-muted hover:bg-nav-hover hover:text-nav-ink"
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-accent" aria-hidden />}
                      <item.icon className="size-[18px] shrink-0" aria-hidden />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.planned && <span className="rounded-md border border-white/15 px-1.5 text-[10px] font-bold">Soon</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

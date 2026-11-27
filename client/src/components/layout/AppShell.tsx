import { motion } from "framer-motion";
import { X } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { NAV_ITEMS } from "../../config/navigation.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { SkeletonRows } from "../ui/Skeleton.tsx";
import { BottomBar } from "./BottomBar.tsx";
import { OfflineNotice } from "./OfflineNotice.tsx";
import { Brand, SidebarNav } from "./Sidebar.tsx";
import { Topbar } from "./Topbar.tsx";

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
    // Sub-pages such as /inventory/new take the title of their section.
    const label = NAV_ITEMS.find((item) => item.path === pathname || (item.path !== "/" && pathname.startsWith(item.path + "/")))?.label ?? "Page not found";
    document.title = `${label} · BolPay`;
  }, [pathname]);

  return (
    <div className="min-h-screen pb-16 lg:pb-0 lg:pl-72 print:pb-0 print:pl-0">
      <a href="#content" className="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold shadow-pop focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-72 flex-col bg-nav lg:flex print:!hidden">
        <div className="px-5 py-5">
          <Brand />
        </div>
        <SidebarNav />
      </aside>

      <Dialog
        open={menuOpen}
        onClose={closeMenu}
        title="Menu"
        hideTitle
        className="!m-0 !h-dvh !max-h-dvh !w-72 !max-w-[85vw] !rounded-none !border-0 !bg-nav"
      >
        <div className="flex h-dvh flex-col">
          <div className="flex items-center justify-between px-5 py-4">
            <Brand />
            <button type="button" onClick={closeMenu} aria-label="Close menu" className="rounded-lg p-2 text-nav-muted hover:text-nav-ink">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <SidebarNav onNavigate={closeMenu} />
        </div>
      </Dialog>

      <div className="sticky top-0 z-20 print:hidden">
        <Topbar onOpenMenu={() => setMenuOpen(true)} />
        <OfflineNotice />
      </div>

      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl p-4 outline-none sm:p-6 lg:p-8">
        <Suspense fallback={<SkeletonRows rows={5} label="Loading page..." />}>
          <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
            <Outlet />
          </motion.div>
        </Suspense>
      </main>
      <BottomBar />
    </div>
  );
}

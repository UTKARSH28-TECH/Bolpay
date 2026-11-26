import { MotionConfig } from "framer-motion";
import { lazy } from "react";
import { Route, Routes } from "react-router";
import { AppShell } from "./components/layout/AppShell.tsx";
import { ToastProvider } from "./components/ui/Toast.tsx";
import { NAV_ITEMS } from "./config/navigation.ts";
import { SaleSessionProvider } from "./features/sales/SaleSession.tsx";
import ComingSoonPage from "./pages/ComingSoonPage.tsx";
import NotFoundPage from "./pages/NotFoundPage.tsx";

// Split by route so the charting library only loads on pages that draw charts.
const DashboardPage = lazy(() => import("./pages/DashboardPage.tsx"));
const VoicePosPage = lazy(() => import("./pages/VoicePosPage.tsx"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage.tsx"));

/** Needs a router around it (see main.tsx). */
export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        {/* Above the routes, so a sale in progress survives moving between pages. */}
        <SaleSessionProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="pos" element={<VoicePosPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              {NAV_ITEMS.filter((item) => item.planned).map((item) => (
                <Route key={item.path} path={item.path} element={<ComingSoonPage item={item} />} />
              ))}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </SaleSessionProvider>
      </ToastProvider>
    </MotionConfig>
  );
}

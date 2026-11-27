import { MotionConfig } from "framer-motion";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppShell } from "./components/layout/AppShell.tsx";
import { ToastProvider } from "./components/ui/Toast.tsx";
import { AuthProvider } from "./features/auth/AuthProvider.tsx";
import { OnboardingOnly, PublicOnly, RequireAuth, RequireShop } from "./features/auth/guards.tsx";
import LoginPage from "./pages/LoginPage.tsx";
import NotFoundPage from "./pages/NotFoundPage.tsx";
import OnboardingPage from "./pages/OnboardingPage.tsx";
import RegisterPage from "./pages/RegisterPage.tsx";

// Split by route so the charting library only loads on pages that draw charts.
const DashboardPage = lazy(() => import("./pages/DashboardPage.tsx"));
const VoicePosPage = lazy(() => import("./pages/VoicePosPage.tsx"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage.tsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.tsx"));
const InventoryPage = lazy(() => import("./pages/InventoryPage.tsx"));
const ProductFormPage = lazy(() => import("./pages/ProductFormPage.tsx"));
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage.tsx"));
const ScanPage = lazy(() => import("./pages/ScanPage.tsx"));
const TransactionsPage = lazy(() => import("./pages/TransactionsPage.tsx"));
const TransactionDetailPage = lazy(() => import("./pages/TransactionDetailPage.tsx"));
const CustomersPage = lazy(() => import("./pages/CustomersPage.tsx"));
const CustomerDetailPage = lazy(() => import("./pages/CustomerDetailPage.tsx"));
const StatementPage = lazy(() => import("./pages/StatementPage.tsx"));
const SupplierStatementPage = lazy(() => import("./pages/StatementPage.tsx").then((m) => ({ default: m.SupplierStatementPage })));
const ExpensesPage = lazy(() => import("./pages/ExpensesPage.tsx"));
const ReportsPage = lazy(() => import("./pages/ReportsPage.tsx"));
const RestockPage = lazy(() => import("./pages/RestockPage.tsx"));
const AskPage = lazy(() => import("./pages/AskPage.tsx"));
const PaymentSlipPage = lazy(() => import("./pages/PaymentSlipPage.tsx"));
const SuppliersPage = lazy(() => import("./pages/SuppliersPage.tsx"));
const SupplierDetailPage = lazy(() => import("./pages/SupplierDetailPage.tsx"));
const PurchasesPage = lazy(() => import("./pages/PurchasesPage.tsx"));
const NewPurchasePage = lazy(() => import("./pages/NewPurchasePage.tsx"));
const PurchaseDetailPage = lazy(() => import("./pages/PurchaseDetailPage.tsx"));
const PurchasePrintPage = lazy(() => import("./pages/PurchaseSlipPages.tsx").then((m) => ({ default: m.PurchasePrintPage })));
const SupplierPaymentPage = lazy(() => import("./pages/PurchaseSlipPages.tsx").then((m) => ({ default: m.SupplierPaymentPage })));
const ReceiptPage = lazy(() => import("./pages/ReceiptPage.tsx"));
const CustomerDisplayPage = lazy(() => import("./pages/CustomerDisplayPage.tsx"));

/** Needs a router around it (see main.tsx). */
export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route element={<PublicOnly />}>
              <Route path="login" element={<LoginPage />} />
              <Route path="register" element={<RegisterPage />} />
            </Route>

            <Route element={<RequireAuth />}>
              <Route element={<OnboardingOnly />}>
                <Route path="onboarding" element={<OnboardingPage />} />
              </Route>

              <Route element={<RequireShop />}>
                {/* Without the application frame: for printing and for the customer. */}
                <Route path="receipts/:saleId" element={<Suspense fallback={null}><ReceiptPage /></Suspense>} />
                <Route path="customers/:customerId/statement" element={<Suspense fallback={null}><StatementPage /></Suspense>} />
                <Route path="customers/:customerId/payments/:entryId" element={<Suspense fallback={null}><PaymentSlipPage /></Suspense>} />
                <Route path="purchases/:purchaseId/print" element={<Suspense fallback={null}><PurchasePrintPage /></Suspense>} />
                <Route path="suppliers/:supplierId/payments/:entryId" element={<Suspense fallback={null}><SupplierPaymentPage /></Suspense>} />
                <Route path="suppliers/:supplierId/statement" element={<Suspense fallback={null}><SupplierStatementPage /></Suspense>} />
                <Route path="display" element={<Suspense fallback={null}><CustomerDisplayPage /></Suspense>} />
                <Route element={<AppShell />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="pos" element={<VoicePosPage />} />
                  <Route path="scan" element={<ScanPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="expenses" element={<ExpensesPage />} />
                  <Route path="restock" element={<RestockPage />} />
                  <Route path="ask" element={<AskPage />} />
                  <Route path="transactions" element={<TransactionsPage />} />
                  <Route path="transactions/:saleId" element={<TransactionDetailPage />} />
                  <Route path="recall" element={<TransactionsPage recall />} />
                  <Route path="customers" element={<CustomersPage />} />
                  <Route path="suppliers" element={<SuppliersPage />} />
                  <Route path="suppliers/:supplierId" element={<SupplierDetailPage />} />
                  <Route path="purchases" element={<PurchasesPage />} />
                  <Route path="purchases/new" element={<NewPurchasePage />} />
                  <Route path="purchases/:purchaseId" element={<PurchaseDetailPage />} />
                  <Route path="customers/:customerId" element={<CustomerDetailPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="inventory" element={<InventoryPage />} />
                  <Route path="inventory/new" element={<ProductFormPage />} />
                  <Route path="inventory/:productId" element={<ProductDetailPage />} />
                  <Route path="inventory/:productId/edit" element={<ProductFormPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}

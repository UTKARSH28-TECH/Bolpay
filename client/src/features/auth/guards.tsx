// Route protection for the UI. The API enforces the same rules on its own.
import { Loader2 } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router";
import { ErrorState } from "../../components/ui/States.tsx";
import { SaleSessionProvider } from "../sales/SaleSession.tsx";
import { useAuth } from "./AuthProvider.tsx";

function Splash() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-2 text-sm font-semibold text-muted">
      <Loader2 className="size-5 animate-spin text-brand" aria-hidden /> Loading BolPay...
    </div>
  );
}

function Unavailable() {
  const { retry } = useAuth();
  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center p-4">
      <ErrorState message="Cannot reach the BolPay server. Check that the backend and database are running." onRetry={retry} />
    </div>
  );
}

/** Login and registration: signed-in visitors are sent on to where they were going. */
export function PublicOnly() {
  const { auth } = useAuth();
  const location = useLocation();
  if (auth.status === "loading") return <Splash />;
  if (auth.status === "unavailable") return <Unavailable />;
  if (auth.status === "authenticated") {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? "/"} replace />;
  }
  return <Outlet />;
}

export function RequireAuth() {
  const { auth } = useAuth();
  const location = useLocation();
  if (auth.status === "loading") return <Splash />;
  if (auth.status === "unavailable") return <Unavailable />;
  if (auth.status === "anonymous") {
    // Return to this page after signing in, except after a deliberate sign-out (it may be someone else next).
    return <Navigate to="/login" replace state={auth.signedOut ? null : { from: location.pathname }} />;
  }
  return <Outlet />;
}

export function OnboardingOnly() {
  const { auth } = useAuth();
  return auth.status === "authenticated" && auth.shop ? <Navigate to="/" replace /> : <Outlet />;
}

/**
 * The application itself. The sale in progress lives here, keyed by user, so it is discarded on
 * sign-out and can never be shown to the next person who signs in.
 */
export function RequireShop() {
  const { auth } = useAuth();
  if (auth.status !== "authenticated" || !auth.shop) return <Navigate to="/onboarding" replace />;
  return (
    <SaleSessionProvider key={auth.user.id} shopId={auth.shop.id} defaultLang={auth.shop.language === "hi" ? "hi-IN" : "en-IN"}>
      <Outlet />
    </SaleSessionProvider>
  );
}

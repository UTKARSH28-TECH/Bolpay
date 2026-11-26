// Who is signed in. The server is the authority: this only mirrors /api/auth/me for the UI.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import * as api from "../../api/account.ts";
import { onUnauthorized } from "../../api/apiFetch.js";

export type AuthState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "anonymous"; notice?: string; signedOut?: boolean }
  | { status: "authenticated"; user: api.User; shop: api.Shop | null };

interface AuthActions {
  retry: () => void;
  login: (input: { email: string; password: string }) => Promise<void>;
  register: (input: { name: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  saveShop: (details: api.ShopDetails) => Promise<void>;
}

const AuthContext = createContext<(AuthActions & { auth: AuthState }) | null>(null);

const signedIn = ({ user, shop }: api.Account): AuthState => ({ status: "authenticated", user, shop });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: "loading" });
  const started = useRef(false);

  const retry = useCallback(() => {
    setAuth({ status: "loading" });
    api.getAccount().then(
      (account) => setAuth(signedIn(account)),
      (e: api.ApiError) => setAuth(e.status === 401 ? { status: "anonymous" } : { status: "unavailable" })
    );
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    retry();
  }, [retry]);

  useEffect(
    () =>
      onUnauthorized(() =>
        setAuth((current) =>
          current.status === "authenticated" ? { status: "anonymous", notice: "Your session has ended. Please sign in again." } : current
        )
      ),
    []
  );

  const actions: AuthActions = {
    retry,
    login: async (input) => setAuth(signedIn(await api.login(input))),
    register: async (input) => setAuth(signedIn(await api.register(input))),
    // If the server cannot be reached this throws and we stay signed in: the cookie is still valid.
    logout: async () => {
      await api.logout();
      setAuth({ status: "anonymous", notice: "You have signed out.", signedOut: true });
    },
    saveShop: async (details) => {
      const { shop } = await api.saveShop(details);
      setAuth((current) => (current.status === "authenticated" ? { ...current, shop } : current));
    }
  };

  return <AuthContext.Provider value={{ auth, ...actions }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

/** For pages that only render when signed in. */
export function useAccount() {
  const { auth, ...actions } = useAuth();
  if (auth.status !== "authenticated") throw new Error("useAccount needs a signed-in user");
  return { user: auth.user, shop: auth.shop, ...actions };
}

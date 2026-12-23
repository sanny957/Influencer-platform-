import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { PageSkeleton } from "./components/ui";
import { usePathRoute } from "./hooks/usePathRoute";
import { useTheme } from "./hooks/useTheme";
import { api, getToken, setToken, setUnauthorizedHandler } from "./lib/api";
import { AdminLogin, type AdminAuthView } from "./pages/AdminLogin";
import type { UserRole } from "./types";

const AdminApp = lazy(() => import("./pages/AdminApp"));

const ADMIN_AUTH_ROUTES: Record<AdminAuthView, string> = {
  login: "/",
  forgot: "/forgot",
};

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authNotice, setAuthNotice] = useState("");
  const { theme, toggleTheme } = useTheme();
  const [authView, setAuthView] = usePathRoute<AdminAuthView>({
    routes: ADMIN_AUTH_ROUTES,
    defaultValue: "login",
    enabled: !checking && !authenticated,
  });

  const hydrateSession = useCallback(async () => {
    if (!getToken()) {
      setAuthenticated(false);
      setChecking(false);
      return;
    }
    try {
      const me = await api<{ user: { role: UserRole } }>("/api/auth/me");
      if (me.user.role !== "admin") {
        setToken(null);
        setAuthenticated(false);
        setAuthNotice("Administrator account required for this portal.");
        return;
      }
      setAuthNotice("");
      setAuthenticated(true);
    } catch {
      setToken(null);
      setAuthenticated(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setAuthenticated(false);
      setAuthView("login", { replace: true });
    });
    void hydrateSession();
    return () => setUnauthorizedHandler(null);
  }, [hydrateSession, setAuthView]);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setAuthenticated(false);
    setAuthView("login", { replace: true });
  }, [setAuthView]);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        Loading Admin CRM...
      </div>
    );
  }

  if (authenticated) {
    return (
      <Suspense
        fallback={
          <PageSkeleton
            cards={10}
            columns="sm:grid-cols-2 lg:grid-cols-5"
            bgClass="bg-slate-100"
            withCharts
          />
        }
      >
        <AdminApp onLogout={logout} theme={theme} onToggleTheme={toggleTheme} />
      </Suspense>
    );
  }

  return (
    <AdminLogin
      view={authView}
      setView={setAuthView}
      onAuthSuccess={hydrateSession}
      theme={theme}
      onToggleTheme={toggleTheme}
      authNotice={authNotice}
    />
  );
}

import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { PageSkeleton } from "./components/ui";
import { useTheme } from "./hooks/useTheme";
import { api, getToken, setToken, setUnauthorizedHandler } from "./lib/api";
import { PublicPages, type PublicView } from "./pages/PublicPages";
import type { UserRole } from "./types";

// Code-split heavy authenticated workspaces (keeps Recharts out of the public landing bundle)
const AdminApp = lazy(() => import("./pages/AdminApp"));
const InfluencerApp = lazy(() => import("./pages/InfluencerApp"));

export default function App() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [checking, setChecking] = useState(true);
  const { theme, toggleTheme } = useTheme();
  const [publicView, setPublicView] = useState<PublicView>(() =>
    new URLSearchParams(window.location.search).get("ref")
      ? "register"
      : "landing",
  );

  const hydrateSession = useCallback(async () => {
    if (!getToken()) {
      setRole(null);
      setChecking(false);
      return;
    }
    try {
      const me = await api<{ user: { role: UserRole } }>("/api/auth/me");
      setRole(me.user.role);
      if (window.location.search.includes("ref=")) {
        const url = new URL(window.location.href);
        url.searchParams.delete("ref");
        window.history.replaceState(
          {},
          "",
          url.pathname + url.search + url.hash,
        );
      }
    } catch {
      setToken(null);
      setRole(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setRole(null);
      setPublicView("login");
    });
    void hydrateSession();
    return () => setUnauthorizedHandler(null);
  }, [hydrateSession]);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setRole(null);
    setPublicView("landing");
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        Loading platform...
      </div>
    );
  }

  if (role === "admin") {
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

  if (role === "influencer") {
    return (
      <Suspense fallback={<PageSkeleton cards={8} />}>
        <InfluencerApp
          onLogout={logout}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      </Suspense>
    );
  }

  return (
    <PublicPages
      view={publicView}
      setView={setPublicView}
      onAuthSuccess={hydrateSession}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}

import { useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";
import { AdminApp } from "./pages/AdminApp";
import { InfluencerApp } from "./pages/InfluencerApp";
import { PublicPages, PublicView } from "./pages/PublicPages";

const THEME_KEY = "iop_theme";

export default function App() {
  const [role, setRole] = useState<"admin" | "influencer" | null>(null);
  const [checking, setChecking] = useState(true);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"
  );
  const [publicView, setPublicView] = useState<PublicView>(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    return ref ? "register" : "landing";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const hydrateSession = async () => {
    const token = getToken();
    if (!token) {
      setRole(null);
      setChecking(false);
      return;
    }
    try {
      const me = await api<{ user: { role: "admin" | "influencer" } }>("/api/auth/me");
      setRole(me.user.role);
    } catch {
      setToken(null);
      setRole(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    hydrateSession();
  }, []);

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setRole(null);
    setPublicView("landing");
  };

  if (checking) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading platform...</div>;
  }

  if (role === "admin") return <AdminApp onLogout={logout} theme={theme} onToggleTheme={toggleTheme} />;
  if (role === "influencer") return <InfluencerApp onLogout={logout} theme={theme} onToggleTheme={toggleTheme} />;
  return <PublicPages view={publicView} setView={setPublicView} onAuthSuccess={hydrateSession} theme={theme} onToggleTheme={toggleTheme} />;
}

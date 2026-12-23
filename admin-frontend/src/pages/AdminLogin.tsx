import { useState } from "react";
import { Moon, ShieldCheck, Sun } from "lucide-react";
import { api, getErrorMessage, setToken } from "../lib/api";
import type { Theme } from "../types";

export type AdminAuthView = "login" | "forgot";

interface AdminLoginProps {
  view: AdminAuthView;
  setView: (v: AdminAuthView) => void;
  onAuthSuccess: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  authNotice?: string;
}

export function AdminLogin({
  view,
  setView,
  onAuthSuccess,
  theme,
  onToggleTheme,
  authNotice = "",
}: AdminLoginProps) {
  const [email, setEmail] = useState("admin@influencerhub.in");
  const [password, setPassword] = useState("Admin@123");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [forgotStep, setForgotStep] = useState<1 | 2 | 3>(1);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState(authNotice);
  const [loading, setLoading] = useState(false);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api<{ token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, role: "admin" }),
      });
      setToken(data.token);
      onAuthSuccess();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const requestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");
    setLoading(true);
    try {
      const res = await api<{ message: string; resetToken?: string }>(
        "/api/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email }),
        },
      );
      if (res.resetToken) setResetToken(res.resetToken);
      setMsg(res.message);
      setForgotStep(2);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");
    setLoading(true);
    try {
      const res = await api<{ message: string }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      setMsg(res.message);
      setForgotStep(3);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-slate-900 flex items-center justify-center text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">
                {view === "forgot" ? "Admin Password Reset" : "Admin CRM Portal"}
              </h1>
              <p className="text-xs text-slate-500">
                Restricted operations workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="menu-route cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {view === "login" ? (
          <>
            <form onSubmit={submitLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Admin Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Password
                </label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {error && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
              <button
                disabled={loading}
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Signing in..." : "Sign In to Admin CRM"}
              </button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500 flex items-center justify-between">
              <span>Demo: admin@influencerhub.in / Admin@123</span>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setForgotStep(1);
                  setView("forgot");
                }}
                className="text-indigo-600 hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          </>
        ) : (
          <div className="mt-6 space-y-4">
            {forgotStep === 1 && (
              <form onSubmit={requestReset} className="space-y-4">
                <input
                  required
                  type="email"
                  placeholder="Admin email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  disabled={loading}
                  className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Generating..." : "Generate Reset Token"}
                </button>
              </form>
            )}
            {forgotStep === 2 && (
              <form onSubmit={confirmReset} className="space-y-4">
                <input
                  required
                  placeholder="Reset Token"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  minLength={6}
                  type="password"
                  placeholder="New Password (6+ chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  disabled={loading}
                  className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Updating..." : "Update Password"}
                </button>
              </form>
            )}
            {forgotStep === 3 && (
              <button
                type="button"
                onClick={() => setView("login")}
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                Proceed to Admin Login
              </button>
            )}
            {error && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
            {msg && (
              <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
                {msg}
              </div>
            )}
            <div className="text-right">
              <button
                type="button"
                onClick={() => setView("login")}
                className="text-xs text-indigo-600 hover:underline cursor-pointer"
              >
                Back to Admin Login
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

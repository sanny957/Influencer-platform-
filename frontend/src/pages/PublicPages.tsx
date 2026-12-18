import { useEffect, useState } from "react";
import {
  Award,
  Briefcase,
  LayoutDashboard,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { api, apiCached, getErrorMessage, setToken } from "../lib/api";
import type { PublicSummary, Theme } from "../types";

export type PublicView =
  | "landing"
  | "register"
  | "login"
  | "admin-login"
  | "forgot";

interface PublicPagesProps {
  view: PublicView;
  setView: (v: PublicView) => void;
  onAuthSuccess: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}

export function PublicPages({
  view,
  setView,
  onAuthSuccess,
  theme,
  onToggleTheme,
}: PublicPagesProps) {
  const [summary, setSummary] = useState<PublicSummary>({
    publishedOpportunities: 0,
    registeredInfluencers: 0,
    activeBrands: 0,
    subscriptionPriceRs: 99,
    referralRewardRs: 100,
  });
  const [previewUnlocked, setPreviewUnlocked] = useState(true);

  useEffect(() => {
    apiCached<PublicSummary>("/api/public/summary", 30_000)
      .then(setSummary)
      .catch(() => {});
  }, []);

  if (view === "landing") {
    const isDark = theme === "dark";
    return (
      <div
        className="min-h-screen relative overflow-hidden"
        style={{
          backgroundColor: "var(--bg)",
          color: "var(--ink)",
          backgroundImage: isDark
            ? "radial-gradient(45% 35% at 50% 0%, rgba(212, 162, 76, 0.08), transparent 70%)"
            : "radial-gradient(50% 40% at 50% 0%, rgba(37, 99, 235, 0.09), transparent 70%)",
        }}
      >
        {/* Subtle live backdrop: vector arcs, faint grid, and slow-drifting particles */}
        <img
          src="/hero-bg.svg"
          alt=""
          aria-hidden="true"
          className={`pointer-events-none select-none fixed inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            isDark ? "opacity-45" : "opacity-20"
          }`}
        />
        <div className="pointer-events-none fixed inset-0 bg-grid-pattern opacity-45" />
        <div
          className="pointer-events-none fixed inset-0 overflow-hidden"
          aria-hidden="true"
        >
          {[
            { l: "12%", t: "18%", s: 3, d: "0s" },
            { l: "28%", t: "62%", s: 2, d: "-4s" },
            { l: "44%", t: "24%", s: 2.5, d: "-8s" },
            { l: "66%", t: "14%", s: 3, d: "-2s" },
            { l: "78%", t: "52%", s: 2, d: "-11s" },
            { l: "88%", t: "28%", s: 3, d: "-6s" },
            { l: "20%", t: "82%", s: 2.5, d: "-9s" },
            { l: "58%", t: "76%", s: 2, d: "-14s" },
          ].map((p, idx) => (
            <span
              key={idx}
              className="live-dot"
              style={{
                left: p.l,
                top: p.t,
                width: p.s,
                height: p.s,
                animationDelay: p.d,
                backgroundColor: isDark
                  ? idx % 2 === 0
                    ? "#e2b659"
                    : "#f8fafc"
                  : "#2563eb",
              }}
            />
          ))}
        </div>

        <header
          className="w-full sticky top-0 z-40 border-b backdrop-blur-md"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--line)",
          }}
        >
          <nav className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex justify-between items-center gap-3">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white text-xs tracking-tight">
                IP
              </div>
              <span
                className="font-bold text-sm sm:text-base tracking-tight whitespace-nowrap"
                style={{ color: "var(--ink)" }}
              >
                Influencer Platform
              </span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm shrink-0">
              <button
                onClick={() => setView("login")}
                className="hidden sm:inline px-2.5 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                style={{ color: "var(--ink-soft)" }}
              >
                Sign In
              </button>
              <button
                onClick={() => setView("admin-login")}
                className="px-2 py-1.5 font-semibold whitespace-nowrap cursor-pointer"
                style={{ color: "var(--ink-soft)" }}
              >
                Admin CRM
              </button>
              <button
                onClick={onToggleTheme}
                aria-label="Toggle theme"
                className="menu-route whitespace-nowrap cursor-pointer"
                style={{ color: "var(--ink)" }}
              >
                {isDark ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isDark ? "Light" : "Dark"}
                </span>
              </button>
              <button
                onClick={() => setView("register")}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold whitespace-nowrap cursor-pointer"
              >
                Get Started
              </button>
            </div>
          </nav>
        </header>

        {/* Centered Editorial Hero (ContentMint style) */}
        <section className="relative z-10 pt-16 pb-14 px-6 max-w-5xl mx-auto flex flex-col items-center text-center">
          <h1
            className="text-4xl md:text-6xl font-extrabold tracking-tight mb-5 leading-[1.15]"
            style={{ color: "var(--ink)" }}
          >
            Turn Brand Briefs into
            <br />
            <span className="gradient-text">Paid Collaborations</span> for{" "}
            <span style={{ color: isDark ? "#E8B04A" : "#D98E32" }}>
              ₹{summary.subscriptionPriceRs}
            </span>
          </h1>

          <p
            className="text-base md:text-lg mb-8 max-w-2xl leading-relaxed"
            style={{ color: "var(--ink-soft)" }}
          >
            Register free to preview {summary.publishedOpportunities} open
            campaigns. Activate your ₹{summary.subscriptionPriceRs} Creator Pass
            to unlock briefs, accept or pass opportunities, earn performance
            medals, and collect ₹{summary.referralRewardRs} per paid referral.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <button
              onClick={() => setView("login")}
              className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LayoutDashboard size={18} />
              Open Workspace
            </button>
            <button
              onClick={() => setView("register")}
              className="px-6 py-3 rounded-lg border font-semibold flex items-center justify-center cursor-pointer"
              style={{
                borderColor: "var(--line)",
                backgroundColor: "var(--panel)",
                color: "var(--ink)",
              }}
            >
              Create Free Account
            </button>
          </div>

          {/* Centered Interactive Mockup Window (ContentMint style) */}
          <div className="w-full max-w-4xl mx-auto mt-12 text-left">
            <div className="glass-panel rounded-xl overflow-hidden">
              <div
                className="border-b px-4 py-3 flex items-center justify-between"
                style={{
                  backgroundColor: "var(--panel-muted)",
                  borderColor: "var(--line)",
                }}
              >
                <div className="flex gap-2">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: "var(--line)" }}
                  />
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: "var(--line)" }}
                  />
                  <div className="w-3 h-3 rounded-full bg-blue-500" />
                </div>
                <div
                  className="text-xs font-semibold tracking-wider uppercase"
                  style={{ color: "var(--muted)" }}
                >
                  Live Opportunity Preview
                </div>
                <div className="flex gap-1 text-[11px]">
                  <button
                    onClick={() => setPreviewUnlocked(true)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${previewUnlocked ? "bg-blue-600 text-white" : ""}`}
                    style={
                      !previewUnlocked ? { color: "var(--muted)" } : undefined
                    }
                  >
                    ₹{summary.subscriptionPriceRs} Pass
                  </button>
                  <button
                    onClick={() => setPreviewUnlocked(false)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${!previewUnlocked ? "bg-blue-600 text-white" : ""}`}
                    style={
                      previewUnlocked ? { color: "var(--muted)" } : undefined
                    }
                  >
                    Free Tier
                  </button>
                </div>
              </div>

              <div className="p-6 md:p-8 flex flex-col gap-5">
                <div className="flex gap-3 items-start">
                  <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-500 flex items-center justify-center shrink-0 text-xs font-bold">
                    {summary.publishedOpportunities}
                  </div>
                  <div
                    className="border rounded-lg p-3.5 text-sm max-w-xl"
                    style={{
                      backgroundColor: "var(--panel-muted)",
                      borderColor: "var(--line)",
                      color: "var(--ink)",
                    }}
                  >
                    <strong>
                      {summary.publishedOpportunities} live brand opportunities
                    </strong>{" "}
                    available for {summary.registeredInfluencers} creators ·
                    Instagram Reels, YouTube Shorts &amp; Lifestyle.
                  </div>
                </div>

                {previewUnlocked ? (
                  <div className="flex gap-3 items-start">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: "rgba(217,142,50,0.18)",
                        color: "var(--gold)",
                      }}
                    >
                      <Briefcase size={16} />
                    </div>
                    <div className="flex-1 space-y-3">
                      <div
                        className="p-4 rounded-lg border border-l-2"
                        style={{
                          backgroundColor: "var(--panel)",
                          borderColor: "var(--line)",
                          borderLeftColor: "var(--accent)",
                        }}
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <span
                            className="font-semibold text-sm"
                            style={{ color: "var(--ink)" }}
                          >
                            boAt Airdopes ANC Launch Reel · boAt Audio Labs
                          </span>
                          <span
                            className="text-xs font-bold"
                            style={{ color: isDark ? "#E8B04A" : "#8C5A2B" }}
                          >
                            ₹18,000 + Free Product
                          </span>
                        </div>
                        <p
                          className="text-xs mt-1.5 leading-relaxed"
                          style={{ color: "var(--muted)" }}
                        >
                          Deliver 1 Instagram Reel + 2 Story frames testing
                          street noise cancellation. Completing earns +50 points
                          toward Silver/Gold medals.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setView("register")}
                          className="px-3.5 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          TAKE OPPORTUNITY (+5 pts)
                        </button>
                        <button
                          onClick={() => setView("login")}
                          className="px-3.5 py-1.5 border rounded-lg text-xs font-semibold cursor-pointer"
                          style={{
                            borderColor: "var(--line)",
                            color: "var(--ink-soft)",
                          }}
                        >
                          PASS
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-3 items-start">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: "rgba(217,142,50,0.18)",
                        color: "var(--gold)",
                      }}
                    >
                      <Lock size={16} />
                    </div>
                    <div className="flex-1 space-y-3">
                      <div
                        className="p-4 rounded-lg border select-none blur-[3px]"
                        style={{
                          backgroundColor: "var(--panel)",
                          borderColor: "var(--line)",
                        }}
                      >
                        <div className="font-semibold text-sm">
                          Confidential Brand Campaign — ₹25,000 + PR Kit
                        </div>
                        <div className="text-xs mt-1">
                          Brand names, deliverables, and compensation stay
                          locked until ₹{summary.subscriptionPriceRs} Creator
                          Pass activation.
                        </div>
                      </div>
                      <button
                        onClick={() => setView("register")}
                        className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Subscribe for ₹{summary.subscriptionPriceRs} to Unlock
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Clean 3-Card Architecture Row (ContentMint style) */}
        <section className="relative z-10 pb-16 px-6 max-w-5xl mx-auto">
          <div className="grid md:grid-cols-3 gap-5">
            {[
              {
                icon: Lock,
                color: "#2563EB",
                title: `₹${summary.subscriptionPriceRs} Opportunity Gate`,
                desc: `Free accounts preview counts; paid ₹${summary.subscriptionPriceRs} passes unlock full brand briefs and enrollment.`,
              },
              {
                icon: ShieldCheck,
                color: "#D98E32",
                title: "Full-Lifecycle Admin CRM",
                desc: "Manage brands, 8-stage Kanban pipelines, deliverables, and CSV revenue exports.",
              },
              {
                icon: Award,
                color: "#18B46B",
                title: `Medals & ₹${summary.referralRewardRs} Referrals`,
                desc: `Earn Bronze, Silver, and Gold points on verified completions plus ₹${summary.referralRewardRs} per paid referral.`,
              },
            ].map((item) => (
              <div
                key={item.title}
                className="glass-panel p-6 rounded-xl flex flex-col items-start"
              >
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center mb-4 border"
                  style={{
                    backgroundColor: `${item.color}18`,
                    borderColor: `${item.color}40`,
                    color: item.color,
                  }}
                >
                  <item.icon size={20} />
                </div>
                <h3
                  className="text-base font-bold mb-1.5"
                  style={{ color: "var(--ink)" }}
                >
                  {item.title}
                </h3>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--muted)" }}
                >
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        <footer
          className="relative z-10 border-t py-6 px-6 text-center text-xs"
          style={{ borderColor: "var(--line)", color: "var(--muted)" }}
        >
          © {new Date().getFullYear()} Influencer Opportunity Platform ·
          CreatorPass &amp; Brand CRM
        </footer>
      </div>
    );
  }

  if (view === "register") {
    return <RegisterForm setView={setView} onAuthSuccess={onAuthSuccess} />;
  }

  if (view === "forgot") {
    return <ForgotPasswordForm setView={setView} />;
  }

  const role = view === "admin-login" ? "admin" : "influencer";
  return (
    <LoginForm
      key={role}
      role={role}
      setView={setView}
      onAuthSuccess={onAuthSuccess}
    />
  );
}

function RegisterForm({
  setView,
  onAuthSuccess,
}: {
  setView: (v: PublicView) => void;
  onAuthSuccess: () => void;
}) {
  const initialRef =
    new URLSearchParams(window.location.search).get("ref") || "";
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    instagramUsername: "",
    youtubeChannel: "",
    otherSocials: "",
    totalFollowers: "15000",
    niche: "Tech & Gadgets",
    city: "",
    portfolioUrl: "",
    referralCode: initialRef,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api<{ token: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          totalFollowers: Number(form.totalFollowers),
        }),
      });
      setToken(data.token);
      onAuthSuccess();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const set =
    (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="min-h-screen bg-slate-100 py-10 px-4">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              Influencer Registration
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Registration is free. Subscribe for ₹99 inside your dashboard to
              unlock campaigns.
            </p>
          </div>
          <button
            onClick={() => setView("landing")}
            className="text-sm text-indigo-600 hover:underline cursor-pointer"
          >
            Back
          </button>
        </div>

        <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Full Name *
            </label>
            <input
              required
              value={form.fullName}
              onChange={set("fullName")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Kavya Nair"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Email *
            </label>
            <input
              required
              type="email"
              value={form.email}
              onChange={set("email")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="kavya@creator.in"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Phone Number *
            </label>
            <input
              required
              value={form.phone}
              onChange={set("phone")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="+91 9876543210"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Password (6+ chars) *
            </label>
            <input
              required
              minLength={6}
              type="password"
              value={form.password}
              onChange={set("password")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Instagram Username
            </label>
            <input
              value={form.instagramUsername}
              onChange={set("instagramUsername")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="@kavyacreates"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              YouTube Channel
            </label>
            <input
              value={form.youtubeChannel}
              onChange={set("youtubeChannel")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="KavyaVlogs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Other Social Accounts
            </label>
            <input
              value={form.otherSocials}
              onChange={set("otherSocials")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="X / LinkedIn / Moj"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Total Followers *
            </label>
            <input
              required
              type="number"
              min={0}
              value={form.totalFollowers}
              onChange={set("totalFollowers")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Content Niche *
            </label>
            <select
              value={form.niche}
              onChange={set("niche")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option>Tech &amp; Gadgets</option>
              <option>Beauty &amp; Fashion</option>
              <option>Fitness &amp; Wellness</option>
              <option>Food &amp; Lifestyle</option>
              <option>Finance</option>
              <option>Gaming</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              City *
            </label>
            <input
              required
              value={form.city}
              onChange={set("city")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Bengaluru"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Portfolio URL
            </label>
            <input
              value={form.portfolioUrl}
              onChange={set("portfolioUrl")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="https://..."
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Referral Code (Optional)
            </label>
            <input
              value={form.referralCode}
              onChange={set("referralCode")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              placeholder="AARAV99"
            />
          </div>

          {error && (
            <div className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="sm:col-span-2 flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setView("login")}
              className="text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Already registered? Sign in
            </button>
            <button
              disabled={loading}
              className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Creating account..." : "Register & Go to Dashboard"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LoginForm({
  role,
  setView,
  onAuthSuccess,
}: {
  role: "admin" | "influencer";
  setView: (v: PublicView) => void;
  onAuthSuccess: () => void;
}) {
  const [email, setEmail] = useState(
    role === "admin" ? "admin@influencerhub.in" : "rohan@creator.in",
  );
  const [password, setPassword] = useState(
    role === "admin" ? "Admin@123" : "Creator@123",
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api<{ token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, role }),
      });
      setToken(data.token);
      onAuthSuccess();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">
            {role === "admin" ? "Admin CRM Login" : "Influencer Login"}
          </h2>
          <button
            onClick={() => setView("landing")}
            className="text-sm text-indigo-600 hover:underline cursor-pointer"
          >
            Home
          </button>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Email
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
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 cursor-pointer"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-2">
          {role === "influencer" ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEmail("rohan@creator.in");
                  setPassword("Creator@123");
                }}
                className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 cursor-pointer"
              >
                Demo Free Creator (rohan@creator.in)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail("aarav@creator.in");
                  setPassword("Creator@123");
                }}
                className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 cursor-pointer"
              >
                Demo Subscribed Creator (aarav@creator.in)
              </button>
            </div>
          ) : (
            <div>Demo Admin: admin@influencerhub.in / Admin@123</div>
          )}
          <div className="flex justify-between pt-2">
            <button
              onClick={() => setView("forgot")}
              className="text-indigo-600 hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
            <button
              onClick={() =>
                setView(role === "admin" ? "login" : "admin-login")
              }
              className="text-slate-600 hover:underline cursor-pointer"
            >
              Switch to {role === "admin" ? "Influencer" : "Admin"} Login
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ForgotPasswordForm({ setView }: { setView: (v: PublicView) => void }) {
  const [email, setEmail] = useState("");
  const [token, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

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
      setStep(2);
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
        body: JSON.stringify({ token, newPassword }),
      });
      setMsg(res.message);
      setStep(3);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-slate-200">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Reset Password</h2>
          <button
            onClick={() => setView("login")}
            className="text-sm text-indigo-600 hover:underline cursor-pointer"
          >
            Back to Login
          </button>
        </div>
        {step === 1 && (
          <form onSubmit={requestReset} className="mt-5 space-y-4">
            <input
              required
              type="email"
              placeholder="Registered email"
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
        {step === 2 && (
          <form onSubmit={confirmReset} className="mt-5 space-y-4">
            <input
              required
              placeholder="Reset Token"
              value={token}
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
        {step === 3 && (
          <div className="mt-5">
            <button
              onClick={() => setView("login")}
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Proceed to Login
            </button>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        {msg && (
          <div className="mt-4 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            {msg}
          </div>
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Sun,
  Trophy,
} from "lucide-react";
import { ErrorCard, PageSkeleton, ToastBanner } from "../components/ui";
import { usePathRoute } from "../hooks/usePathRoute";
import { useToast } from "../hooks/useToast";
import { api, getErrorMessage, loadRazorpayScript } from "../lib/api";
import type {
  InfluencerDashboardData,
  InfluencerOpportunitiesData,
  InfluencerReferralsData,
  SubscriptionStatusData,
  Theme,
} from "../types";

type Tab =
  | "overview"
  | "opportunities"
  | "campaigns"
  | "subscription"
  | "referrals"
  | "notifications";

const CREATOR_ROUTES: Record<Tab, string> = {
  overview: "/creator",
  opportunities: "/creator/opportunities",
  campaigns: "/creator/campaigns",
  subscription: "/creator/subscription",
  referrals: "/creator/referrals",
  notifications: "/creator/notifications",
};

const MEDAL_COLORS: Record<string, string> = {
  BRONZE: "medal-bronze",
  SILVER: "bg-slate-200 text-slate-800 border-slate-400/40",
  GOLD: "bg-[#D98E32]/20 text-[#E8B04A] border-[#E8B04A]/50",
};

export function InfluencerApp({
  onLogout,
  theme,
  onToggleTheme,
}: {
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [tab, setTab] = usePathRoute<Tab>({
    routes: CREATOR_ROUTES,
    defaultValue: "overview",
  });
  const [dash, setDash] = useState<InfluencerDashboardData | null>(null);
  const [oppsData, setOppsData] = useState<InfluencerOpportunitiesData | null>(
    null,
  );
  const [subData, setSubData] = useState<SubscriptionStatusData | null>(null);
  const [refData, setRefData] = useState<InfluencerReferralsData | null>(null);
  const [loadError, setLoadError] = useState("");
  const { toast, flash } = useToast();
  const [busy, setBusy] = useState(false);
  const [syncForm, setSyncForm] = useState({
    platform: "Instagram" as "Instagram" | "YouTube",
    handle: "",
    followers: "25000",
    avgLikes: "900",
    avgComments: "45",
  });

  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoadError("");
    const [d, o, s, r] = await Promise.all([
      api<InfluencerDashboardData>("/api/influencer/dashboard"),
      api<InfluencerOpportunitiesData>("/api/influencer/opportunities"),
      api<SubscriptionStatusData>("/api/subscriptions/me"),
      api<InfluencerReferralsData>("/api/influencer/referrals"),
    ]);
    if (!mountedRef.current) return;
    setDash(d);
    setOppsData(o);
    setSubData(s);
    setRefData(r);
  }, []);

  useEffect(() => {
    loadAll().catch((e) => {
      if (mountedRef.current) setLoadError(getErrorMessage(e));
    });
  }, [loadAll]);

  const runBusy = useCallback(
    async (fn: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await fn();
      } catch (e) {
        if (mountedRef.current) flash(getErrorMessage(e), "error");
      } finally {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    },
    [flash],
  );

  const handleSubscribe = () =>
    runBusy(async () => {
      const order = await api<{
        isSimulated: boolean;
        razorpayKeyId?: string;
        amountPaise?: number;
        orderId: string;
      }>("/api/subscriptions/create-order", { method: "POST" });
      if (!order.isSimulated && order.razorpayKeyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay)
          throw new Error("Failed to load Razorpay SDK");
        const rzp = new window.Razorpay({
          key: order.razorpayKeyId,
          amount: order.amountPaise ?? 9900,
          currency: "INR",
          name: "Influencer Opportunity Platform",
          description: "Creator Pass ₹99 (30 Days)",
          order_id: order.orderId,
          handler: async (resp) => {
            try {
              await api("/api/subscriptions/verify", {
                method: "POST",
                body: JSON.stringify({
                  orderId: order.orderId,
                  paymentId: resp.razorpay_payment_id,
                  signature: resp.razorpay_signature,
                }),
              });
              flash("Verified ₹99 Razorpay subscription activated!");
              await loadAll();
            } catch (e) {
              flash(getErrorMessage(e), "error");
            }
          },
        });
        rzp.open();
        return;
      }

      // Demo mode payment verification
      await api("/api/subscriptions/verify", {
        method: "POST",
        body: JSON.stringify({ orderId: order.orderId }),
      });
      flash("Simulated Demo ₹99 payment complete! Opportunities unlocked.");
      await loadAll();
    });

  const respondOpp = (id: number, decision: "accepted" | "passed") =>
    runBusy(async () => {
      await api(`/api/influencer/opportunities/${id}/respond`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      flash(
        decision === "accepted"
          ? "Opportunity accepted! +5 points awarded & admin notified."
          : "Opportunity passed.",
      );
      await loadAll();
    });

  const requestCompletion = (appId: number) => {
    const note = window.prompt(
      "Enter deliverable link or completion note:",
      "Deliverables published and live.",
    );
    if (!note) return;
    void runBusy(async () => {
      await api(`/api/influencer/applications/${appId}/request-completion`, {
        method: "POST",
        body: JSON.stringify({ note }),
      });
      flash("Completion review requested. Admin notified.");
      await loadAll();
    });
  };

  const markAllRead = () =>
    runBusy(async () => {
      await api("/api/influencer/notifications/read-all", { method: "POST" });
      await loadAll();
    });

  const unreadCount = (dash?.notifications || []).filter(
    (n) => !n.is_read,
  ).length;

  if (!dash) {
    if (loadError) {
      return (
        <ErrorCard
          title="Unable to load dashboard"
          message={loadError}
          onRetry={() =>
            loadAll().catch((e) => setLoadError(getErrorMessage(e)))
          }
          onLogout={onLogout}
        />
      );
    }
    return <PageSkeleton cards={8} />;
  }

  const navItems: {
    id: Tab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: "overview", label: "Dashboard", icon: LayoutDashboard },
    {
      id: "opportunities",
      label: "Opportunities",
      icon: Briefcase,
      badge: oppsData?.totalAvailable || 0,
    },
    { id: "campaigns", label: "Campaigns & Medals", icon: Trophy },
    { id: "subscription", label: "Subscription ₹99", icon: CreditCard },
    { id: "referrals", label: "Referrals ₹100", icon: Gift },
    {
      id: "notifications",
      label: "Notifications",
      icon: Bell,
      badge: unreadCount || undefined,
    },
  ];

  const referralUrl = `${window.location.origin}/?ref=${refData?.referralCode || ""}`;
  const progressPct = Math.min(100, Math.max(0, dash.kpis.progressPct));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      <aside className="w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-2 font-bold text-slate-900">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm leading-tight">Creator Studio</div>
              <div className="text-xs font-normal text-slate-500">
                {dash.profile?.full_name}
              </div>
            </div>
          </div>

          <div className="mt-3 px-2">
            {dash.isSubscribed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Creator Pass Active
              </span>
            ) : (
              <button
                onClick={() => setTab("subscription")}
                className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
              >
                Unlock All Campaigns — ₹99
              </button>
            )}
          </div>

          <nav className="mt-5 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium border cursor-pointer ${
                  tab === item.id
                    ? "bg-indigo-50 text-indigo-700 border-blue-500/35"
                    : "border-transparent text-slate-600 hover:bg-slate-100"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-6 space-y-1 border-t border-slate-100 pt-3">
          <button
            onClick={onToggleTheme}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
            <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 max-w-6xl">
        <ToastBanner toast={toast} />

        {tab === "overview" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Welcome back, {dash.profile?.full_name}
                </h1>
                <p className="text-sm text-slate-500">
                  {dash.profile?.niche} · {dash.profile?.city} ·{" "}
                  {dash.profile?.total_followers?.toLocaleString("en-IN")}{" "}
                  followers
                </p>
              </div>
              {!dash.isSubscribed && (
                <button
                  disabled={busy}
                  onClick={handleSubscribe}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  Subscribe for ₹99 to Unlock {dash.kpis.availableOpportunities}{" "}
                  Opportunities
                </button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Available Opportunities",
                  val: dash.kpis.availableOpportunities,
                },
                {
                  label: "Accepted Opportunities",
                  val: dash.kpis.acceptedOpportunities,
                },
                {
                  label: "Completed Campaigns",
                  val: dash.kpis.completedCampaigns,
                },
                {
                  label: "Pending Applications",
                  val: dash.kpis.pendingApplications,
                },
                { label: "Current Points", val: dash.kpis.currentPoints },
                { label: "Current Medal", val: dash.kpis.currentMedal },
                {
                  label: "Referral Earnings",
                  val: `₹${dash.kpis.referralEarningsRs}`,
                },
                {
                  label: "Subscription",
                  val: dash.isSubscribed ? "Active (₹99)" : "Free Tier",
                },
              ].map((k) => (
                <div
                  key={k.label}
                  className="rounded-xl bg-white p-4 border border-slate-200 shadow-xs"
                >
                  <div className="text-xs font-medium text-slate-500">
                    {k.label}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-slate-900">
                    {k.val}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white p-5 border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Award className="h-8 w-8 text-amber-500" />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {dash.kpis.currentMedal} ({dash.kpis.currentPoints} pts)
                    </div>
                    <div className="text-xs text-slate-500">
                      {dash.kpis.nextMedal
                        ? `${dash.kpis.nextMedal.pointsNeeded} more points to reach ${dash.kpis.nextMedal.name}`
                        : "Highest medal tier achieved!"}
                    </div>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${MEDAL_COLORS[dash.kpis.currentMedalCode] || ""}`}
                >
                  {dash.kpis.currentMedalCode}
                </span>
              </div>
              <div className="mt-4 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setTab("opportunities")}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white cursor-pointer"
              >
                Browse Opportunities ({dash.kpis.availableOpportunities})
              </button>
              <button
                onClick={() => setTab("referrals")}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Share Referral Link (Earn ₹100)
              </button>
            </div>

            <div className="rounded-xl bg-white p-5 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    Social Media API Sync &amp; Authenticity Check
                  </h3>
                  <p className="text-xs text-slate-500">
                    Connect YouTube/Instagram handles to sync verified reach and
                    organic engagement scores for brand rankings.
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runBusy(async () => {
                    const res = await api<{
                      authenticityScore: number;
                      engagementRate: number;
                      syncMode: string;
                    }>("/api/influencer/social-sync", {
                      method: "POST",
                      body: JSON.stringify({
                        ...syncForm,
                        followers: Number(syncForm.followers),
                        avgLikes: Number(syncForm.avgLikes),
                        avgComments: Number(syncForm.avgComments),
                      }),
                    });
                    await loadAll();
                    flash(
                      `Synced (${res.syncMode}): ER ${res.engagementRate}% · ${res.authenticityScore}% authenticity`,
                    );
                  });
                }}
                className="grid gap-2 sm:grid-cols-6"
              >
                <select
                  value={syncForm.platform}
                  onChange={(e) =>
                    setSyncForm((f) => ({
                      ...f,
                      platform: e.target.value as "Instagram" | "YouTube",
                    }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="YouTube">YouTube</option>
                </select>
                <input
                  required
                  placeholder="@handle or channel"
                  value={syncForm.handle}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, handle: e.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Followers"
                  value={syncForm.followers}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, followers: e.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Avg Likes"
                  value={syncForm.avgLikes}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, avgLikes: e.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Avg Comments"
                  value={syncForm.avgComments}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, avgComments: e.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  disabled={busy}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  Sync Handle
                </button>
              </form>
              {(dash.socialAccounts?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {dash.socialAccounts?.map((sa) => (
                    <span
                      key={sa.id}
                      className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs text-slate-700"
                    >
                      <strong>{sa.platform}:</strong> {sa.handle} ·{" "}
                      {sa.followers.toLocaleString()} · ER {sa.engagement_rate}%
                      · Auth {sa.authenticity_score}% ({sa.sync_mode})
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "opportunities" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Brand Opportunities ({oppsData?.totalAvailable || 0})
                </h1>
                <p className="text-sm text-slate-500">
                  {oppsData?.isSubscribed
                    ? "Your ₹99 Creator Pass is active. Accept or pass on campaigns below."
                    : "Preview mode: Subscribe for ₹99 to reveal brand names, briefs, and payouts."}
                </p>
              </div>
              {!oppsData?.isSubscribed && (
                <button
                  disabled={busy}
                  onClick={handleSubscribe}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  Subscribe for ₹99
                </button>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {(oppsData?.opportunities || []).map((o) =>
                o.locked ? (
                  <div
                    key={o.id}
                    className="relative rounded-2xl bg-white border border-slate-200 p-5 overflow-hidden"
                  >
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                        {o.platform}
                      </span>
                      <span className="text-xs text-slate-500">{o.niche}</span>
                    </div>
                    <div className="mt-3 select-none blur-sm pointer-events-none space-y-2">
                      <div className="h-5 w-2/3 bg-slate-200 rounded" />
                      <div className="h-4 w-1/2 bg-slate-100 rounded" />
                      <div className="h-12 w-full bg-slate-100 rounded" />
                      <div className="h-4 w-3/4 bg-slate-200 rounded" />
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                        <Lock className="h-3.5 w-3.5 text-indigo-600" />
                        Followers: {o.min_followers?.toLocaleString("en-IN")}–
                        {o.max_followers?.toLocaleString("en-IN")}
                      </span>
                      <button
                        disabled={busy}
                        onClick={handleSubscribe}
                        className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                      >
                        Subscribe for ₹99
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {o.platform}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          Deadline: {String(o.deadline).slice(0, 10)}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-lg font-bold text-slate-900">
                        {o.title}
                      </h3>
                      <div className="text-sm font-medium text-indigo-600">
                        {o.brand_name} · {o.niche}
                      </div>
                      <p className="mt-2 text-sm text-slate-600">
                        {o.description}
                      </p>
                      <div className="mt-3 space-y-1 text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
                        <div>
                          <strong>Compensation:</strong> {o.compensation}
                        </div>
                        <div>
                          <strong>Deliverables:</strong> {o.deliverables}
                        </div>
                        <div>
                          <strong>Eligibility:</strong> {o.eligibility} (
                          {o.min_followers.toLocaleString("en-IN")}–
                          {o.max_followers.toLocaleString("en-IN")} followers)
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      {o.my_decision ? (
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            o.my_decision === "accepted"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {o.my_decision === "accepted"
                            ? `Taken · Stage: ${o.my_stage}`
                            : "Passed"}
                        </span>
                      ) : (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => respondOpp(o.id, "accepted")}
                            className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                          >
                            TAKE OPPORTUNITY
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => respondOpp(o.id, "passed")}
                            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            PASS
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {tab === "campaigns" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold text-slate-900">
              My Campaigns &amp; Medal Scorecard
            </h1>

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-100 font-semibold text-sm">
                My Applications
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Campaign</th>
                    <th className="p-3">Brand</th>
                    <th className="p-3">Stage</th>
                    <th className="p-3">Feedback</th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {dash.myApplications.map((a) => (
                    <tr key={a.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{a.title}</td>
                      <td className="p-3">{a.brand_name}</td>
                      <td className="p-3">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">
                          {a.stage}
                        </span>
                      </td>
                      <td className="p-3 text-xs text-slate-600">
                        {a.feedback_rating
                          ? `${a.feedback_rating}/5 · ${a.feedback_comment}`
                          : "—"}
                      </td>
                      <td className="p-3">
                        {["Accepted", "In Progress"].includes(a.stage) && (
                          <button
                            disabled={busy}
                            onClick={() => requestCompletion(a.id)}
                            className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                          >
                            Submit Completion
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!dash.myApplications.length && (
                    <tr>
                      <td
                        colSpan={5}
                        className="p-4 text-center text-slate-400"
                      >
                        No applications yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

              {(dash.trackingLinks?.length ?? 0) > 0 && (
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-2">
                  <h3 className="font-semibold text-sm">
                    My Assigned UTM Links &amp; Discount Codes
                  </h3>
                  <div className="space-y-2">
                    {dash.trackingLinks?.map((tl) => (
                      <div
                        key={tl.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold">
                            {tl.opportunity_title}
                          </span>{" "}
                          ({tl.brand_name}) · Code:{" "}
                          <code className="font-mono font-bold text-indigo-700">
                            {tl.discount_code}
                          </code>
                        </div>
                        <div className="text-slate-600">
                          {tl.clicks} clicks · {tl.conversions} conversions · ₹
                          {tl.revenue_rs} revenue
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl bg-white border border-slate-200 p-5">
                <h3 className="font-semibold mb-3">Points History</h3>
                <div className="space-y-2 text-sm">
                  {dash.pointsHistory.map((p) => (
                    <div
                      key={p.id}
                      className="flex justify-between border-b border-slate-100 pb-2"
                    >
                      <div>
                        <div className="font-medium text-slate-800">
                          {p.reason}
                        </div>
                        <div className="text-xs text-slate-400">
                          {new Date(p.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <span
                        className={`font-bold ${p.points >= 0 ? "text-emerald-600" : "text-red-600"}`}
                      >
                        {p.points >= 0 ? `+${p.points}` : p.points}
                      </span>
                    </div>
                  ))}
                  {!dash.pointsHistory.length && (
                    <div className="text-slate-400 text-sm">
                      No points earned yet.
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-5">
                <h3 className="font-semibold mb-3">Influencer Leaderboard</h3>
                <div className="space-y-2 text-sm">
                  {dash.leaderboard.map((l, idx) => (
                    <div
                      key={`${l.full_name}-${idx}`}
                      className="flex items-center justify-between border-b border-slate-100 pb-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 text-xs font-bold text-slate-400">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="font-medium">{l.full_name}</div>
                          <div className="text-xs text-slate-500">
                            {l.niche} · {l.completed_campaigns} completed
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-indigo-600">
                          {l.total_points} pts
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {l.current_medal_code}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "subscription" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold text-slate-900">
              Creator Pass Subscription — ₹99
            </h1>

            <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                  Current Plan Status
                </div>
                <div className="mt-1 text-xl font-bold">
                  {subData?.activeSubscription
                    ? "Active — Creator Pass ₹99"
                    : "Inactive / Free Tier"}
                </div>
                {subData?.activeSubscription && (
                  <div className="mt-1 text-sm text-slate-600">
                    Valid until{" "}
                    {new Date(
                      subData.activeSubscription.expires_at,
                    ).toLocaleDateString()}{" "}
                    ·{" "}
                    <span className="font-medium">
                      {subData.activeSubscription.is_simulated
                        ? "Simulated Demo Payment"
                        : "Verified Razorpay Payment"}
                    </span>
                  </div>
                )}
                {subData?.demoMode && (
                  <div className="mt-2 inline-block rounded bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs text-amber-800">
                    Demo Payment Mode Active (RAZORPAY_KEY_ID not configured —
                    simulated ₹99 payments are labeled clearly).
                  </div>
                )}
              </div>
              <button
                disabled={busy}
                onClick={handleSubscribe}
                className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {subData?.activeSubscription
                  ? "Renew for 30 More Days (₹99)"
                  : "Subscribe Now — ₹99"}
              </button>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-100 font-semibold text-sm">
                Payment History
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Order ID</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Gateway</th>
                    <th className="p-3">Mode</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {(subData?.payments || []).map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="p-3 font-mono text-xs">{p.order_id}</td>
                      <td className="p-3 font-semibold">₹{p.amount_rs}</td>
                      <td className="p-3">{p.gateway}</td>
                      <td className="p-3">
                        <span
                          className={`rounded px-2 py-0.5 text-xs ${p.is_simulated ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}
                        >
                          {p.is_simulated
                            ? "Simulated"
                            : p.webhook_verified
                              ? "Webhook Verified"
                              : "Verified"}
                        </span>
                      </td>
                      <td className="p-3 capitalize">{p.status}</td>
                      <td className="p-3 text-xs text-slate-500">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                  {!subData?.payments?.length && (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-4 text-center text-slate-400"
                      >
                        No payments yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "referrals" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold text-slate-900">
              Referral Program — Earn ₹100 per Creator
            </h1>

            <div className="rounded-2xl bg-white border border-slate-200 p-6">
              <div className="text-sm text-slate-600">
                Share your unique referral link. You earn <strong>₹100</strong>{" "}
                once your referred creator completes a ₹99 subscription (subject
                to admin approval).
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm font-bold">
                  {refData?.referralCode}
                </div>
                <input
                  readOnly
                  value={referralUrl}
                  className="flex-1 min-w-[240px] rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <button
                  onClick={() => {
                    navigator.clipboard
                      .writeText(referralUrl)
                      .then(() => flash("Referral link copied!"))
                      .catch(() =>
                        flash(
                          "Unable to copy referral link. Please copy it manually.",
                          "error",
                        ),
                      );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: "Total Referrals",
                  val: refData?.summary.totalReferrals || 0,
                },
                {
                  label: "Pending",
                  val: refData?.summary.pendingReferrals || 0,
                },
                {
                  label: "Successful",
                  val: refData?.summary.successfulReferrals || 0,
                },
                {
                  label: "Total Earned",
                  val: `₹${refData?.summary.totalEarnedRs || 0}`,
                },
                {
                  label: "Pending Rewards",
                  val: `₹${refData?.summary.pendingRewardsRs || 0}`,
                },
                {
                  label: "Paid Rewards",
                  val: `₹${refData?.summary.paidRewardsRs || 0}`,
                },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl bg-white border border-slate-200 p-4"
                >
                  <div className="text-xs text-slate-500">{s.label}</div>
                  <div className="mt-1 text-xl font-bold">{s.val}</div>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Creator</th>
                    <th className="p-3">Referral Status</th>
                    <th className="p-3">Reward</th>
                    <th className="p-3">Payout Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(refData?.referrals || []).map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="p-3">
                        {r.referred_name}{" "}
                        <span className="text-xs text-slate-400">
                          ({r.referred_email})
                        </span>
                      </td>
                      <td className="p-3 capitalize">{r.referral_status}</td>
                      <td className="p-3 font-semibold">
                        {r.amount_rs ? `₹${r.amount_rs}` : "—"}
                      </td>
                      <td className="p-3 capitalize">
                        {r.reward_status || "Awaiting ₹99 sub"}
                      </td>
                    </tr>
                  ))}
                  {!refData?.referrals?.length && (
                    <tr>
                      <td
                        colSpan={4}
                        className="p-4 text-center text-slate-400"
                      >
                        No referrals yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "notifications" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold text-slate-900">
                Notifications
              </h1>
              <button
                disabled={busy}
                onClick={markAllRead}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                Mark all read
              </button>
            </div>
            <div className="space-y-2">
              {dash.notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl border p-4 bg-white ${n.is_read ? "border-slate-200" : "border-indigo-300 bg-indigo-50/40"}`}
                >
                  <div className="flex justify-between">
                    <div className="font-semibold text-sm">{n.title}</div>
                    <div className="text-xs text-slate-400">
                      {new Date(n.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="mt-1 text-sm text-slate-600">{n.message}</div>
                </div>
              ))}
              {!dash.notifications.length && (
                <div className="text-slate-400 text-sm">No notifications.</div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default InfluencerApp;

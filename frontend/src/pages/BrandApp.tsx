import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Bookmark,
  Briefcase,
  Compass,
  Download,
  Kanban,
  LayoutDashboard,
  Link2,
  LogOut,
  Moon,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import { ErrorCard, PageSkeleton, ToastBanner } from "../components/ui";
import { usePathRoute } from "../hooks/usePathRoute";
import { useToast } from "../hooks/useToast";
import { api, downloadFile, getErrorMessage } from "../lib/api";
import type {
  AiRecommendedCreator,
  BrandCrmContact,
  BrandOverviewData,
  CampaignPrediction,
  DiscoverCreator,
  Theme,
} from "../types";

type BrandTab =
  | "overview"
  | "discover"
  | "crm"
  | "campaigns"
  | "applications"
  | "intelligence"
  | "notifications";

const BRAND_ROUTES: Record<BrandTab, string> = {
  overview: "/brand",
  discover: "/brand/discover",
  crm: "/brand/crm",
  campaigns: "/brand/campaigns",
  applications: "/brand/applications",
  intelligence: "/brand/intelligence",
  notifications: "/brand/notifications",
};

const CRM_STAGES: Array<BrandCrmContact["relationship_stage"]> = [
  "saved",
  "invited",
  "in_talks",
  "partnered",
  "archived",
];

const PIPELINE_COLUMNS = [
  "Applications Received",
  "Shortlisted",
  "Accepted",
  "In Progress",
  "Completed",
  "Rejected / Cancelled",
];

const MEDAL_BADGE: Record<string, string> = {
  BRONZE: "medal-bronze",
  SILVER: "bg-slate-200 text-slate-800 border-slate-400/40",
  GOLD: "bg-[#D98E32]/20 text-[#E8B04A] border-[#E8B04A]/50",
};

const BRAND_STAGES = [
  "Applications Received",
  "Shortlisted",
  "Accepted",
  "In Progress",
  "Rejected / Cancelled",
];

export function BrandApp({
  onLogout,
  theme,
  onToggleTheme,
}: {
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [tab, setTab] = usePathRoute<BrandTab>({
    routes: BRAND_ROUTES,
    defaultValue: "overview",
  });
  const [overview, setOverview] = useState<BrandOverviewData | null>(null);
  const [creators, setCreators] = useState<DiscoverCreator[]>([]);
  const [filters, setFilters] = useState({
    search: "",
    niche: "",
    city: "",
    medal: "",
    minFollowers: "",
    sortBy: "overall",
  });
  const [inviteTarget, setInviteTarget] = useState<DiscoverCreator | null>(null);
  const [inviteCampaignId, setInviteCampaignId] = useState("");
  const [inviteNote, setInviteNote] = useState("");
  const [newCampaign, setNewCampaign] = useState({
    title: "",
    description: "",
    platform: "Instagram Reels",
    niche: "Tech & Gadgets",
    minFollowers: "10000",
    maxFollowers: "500000",
    location: "Pan India",
    deliverables: "1 Reel + 2 Story frames",
    compensation: "₹15,000 + Product",
    deadline: "2027-02-28",
    slots: "5",
    eligibility: "Active creators with authentic engagement",
    startDate: "2027-01-05",
    endDate: "2027-03-05",
    status: "published" as "published" | "draft" | "paused",
  });
  const [deliverablesDraft, setDeliverablesDraft] = useState<
    Record<number, string>
  >({});
  const [crmNoteDraft, setCrmNoteDraft] = useState<Record<number, string>>({});
  const [crmFilterStage, setCrmFilterStage] = useState("");
  const [pipelineView, setPipelineView] = useState<"kanban" | "list">("kanban");
  const [pipelineCampaignFilter, setPipelineCampaignFilter] = useState("");
  const [feedbackDraft, setFeedbackDraft] = useState<
    Record<number, { rating: number; comment: string }>
  >({});
  const [aiCampaignId, setAiCampaignId] = useState("");
  const [aiResult, setAiResult] = useState<{
    prediction: CampaignPrediction;
    recommendations: AiRecommendedCreator[];
  } | null>(null);
  const [trackingForm, setTrackingForm] = useState({
    opportunityId: "",
    influencerUserId: "",
    utmSource: "instagram",
    utmMedium: "creator_reel",
    utmCampaign: "creator_launch",
    discountCode: "",
  });
  const [compForm, setCompForm] = useState({
    competitorName: "",
    platform: "Instagram Reels",
    niche: "Tech & Gadgets",
    campaignHook: "",
    estimatedSpendRs: "150000",
    estimatedReach: "350000",
    adUrl: "",
  });
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, flash } = useToast();

  const loadOverview = useCallback(async () => {
    setLoadError("");
    const data = await api<BrandOverviewData>("/api/brand/overview");
    setOverview(data);
    const firstPub = data.campaigns.find((c) => c.status === "published");
    setInviteCampaignId((prev) => prev || (firstPub ? String(firstPub.id) : ""));
  }, []);

  const loadCreators = useCallback(async () => {
    const qs = new URLSearchParams();
    if (filters.search) qs.set("search", filters.search);
    if (filters.niche) qs.set("niche", filters.niche);
    if (filters.city) qs.set("city", filters.city);
    if (filters.medal) qs.set("medal", filters.medal);
    if (filters.minFollowers) qs.set("minFollowers", filters.minFollowers);
    if (filters.sortBy) qs.set("sortBy", filters.sortBy);
    const res = await api<{ creators: DiscoverCreator[] }>(
      `/api/brand/creators?${qs.toString()}`,
    );
    setCreators(res.creators);
  }, [filters]);

  useEffect(() => {
    Promise.all([loadOverview(), loadCreators()]).catch((err) =>
      setLoadError(getErrorMessage(err)),
    );
  }, [loadOverview, loadCreators]);

  const createCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/brand/opportunities", {
        method: "POST",
        body: JSON.stringify({
          ...newCampaign,
          minFollowers: Number(newCampaign.minFollowers),
          maxFollowers: Number(newCampaign.maxFollowers),
          slots: Number(newCampaign.slots),
        }),
      });
      setNewCampaign((c) => ({ ...c, title: "", description: "" }));
      await loadOverview();
      flash("Campaign launched and published to creators.");
    } catch (err) {
      flash(getErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const setCampaignStatus = async (
    id: number,
    status: "published" | "paused" | "closed",
  ) => {
    try {
      await api(`/api/brand/opportunities/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadOverview();
      flash(`Campaign updated to ${status}.`);
    } catch (err) {
      flash(getErrorMessage(err), "error");
    }
  };

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget || !inviteCampaignId) return;
    setBusy(true);
    try {
      await api(`/api/brand/creators/${inviteTarget.user_id}/invite`, {
        method: "POST",
        body: JSON.stringify({
          opportunityId: Number(inviteCampaignId),
          note: inviteNote,
        }),
      });
      flash(`Invited ${inviteTarget.full_name} to your campaign.`);
      setInviteTarget(null);
      setInviteNote("");
    } catch (err) {
      flash(getErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const updateApplication = async (
    appId: number,
    payload: {
      stage?: string;
      assignedDeliverables?: string;
      rating?: number;
      feedbackComment?: string;
    },
  ) => {
    try {
      await api(`/api/brand/applications/${appId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      await Promise.all([loadOverview(), loadCreators()]);
      flash("Brand CRM updated.");
    } catch (err) {
      flash(getErrorMessage(err), "error");
    }
  };

  const saveCreatorToCrm = async (
    creatorUserId: number,
    relationshipStage: BrandCrmContact["relationship_stage"],
    note = "",
  ) => {
    try {
      await api(`/api/brand/creators/${creatorUserId}/crm`, {
        method: "POST",
        body: JSON.stringify({ relationshipStage, note }),
      });
      await loadOverview();
      flash("Saved to Creator CRM.");
    } catch (err) {
      flash(getErrorMessage(err), "error");
    }
  };

  const markReadAll = async () => {
    await api("/api/brand/notifications/read-all", { method: "POST" });
    await loadOverview();
  };

  if (loadError) {
    return (
      <ErrorCard
        title="Unable to load Brand Studio"
        message={loadError}
        onRetry={() => {
          Promise.all([loadOverview(), loadCreators()]).catch((err) =>
            setLoadError(getErrorMessage(err)),
          );
        }}
        onLogout={onLogout}
      />
    );
  }
  if (!overview) return <PageSkeleton cards={6} />;

  const { brand, kpis, campaigns, applications, crmContacts, notifications } =
    overview;
  const publishedCampaigns = campaigns.filter((c) => c.status === "published");
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const savedIds = new Set(crmContacts.map((c) => c.influencer_user_id));

  const navItems: Array<{ id: BrandTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "discover", label: "Discover & Rank", icon: Compass },
    { id: "crm", label: `Creator CRM (${kpis.savedCreators})`, icon: Users },
    { id: "campaigns", label: "Campaigns", icon: Briefcase },
    { id: "applications", label: "CRM Pipeline", icon: Kanban },
    { id: "intelligence", label: "Growth & Intel", icon: Activity },
    {
      id: "notifications",
      label: `Notifications${unreadCount ? ` (${unreadCount})` : ""}`,
      icon: Bell,
    },
  ];

  return (
    <div
      className="min-h-screen flex flex-col lg:flex-row"
      style={{ backgroundColor: "var(--bg)", color: "var(--ink)" }}
    >
      <aside className="w-full lg:w-64 shrink-0 bg-[#0B1120] text-slate-200 flex flex-col justify-between p-4 border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="px-2 py-3 border-b border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-400">
              Brand CRM
            </p>
            <h1 className="text-base font-bold text-white truncate mt-0.5">
              {brand.name}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {brand.industry} · {brand.location}
            </p>
          </div>
          <nav className="mt-4 space-y-1 flex lg:flex-col overflow-x-auto gap-1 lg:gap-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:bg-slate-800/70"
                  }`}
                >
                  <Icon size={16} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800 flex lg:flex-col gap-2">
          <button
            onClick={onToggleTheme}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </button>
          <button
            onClick={onLogout}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-950/40 cursor-pointer"
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
        <ToastBanner toast={toast} />

        {tab === "overview" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Brand CRM Overview</h2>
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  Free brand CRM — rank and save creators, launch campaigns, and
                  manage your creator pipeline.
                </p>
              </div>
              <button
                onClick={() => setTab("discover")}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Compass size={16} />
                Discover Creators
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                ["Creators in CRM", kpis.savedCreators],
                ["Discoverable Creators", kpis.discoverableCreators],
                ["Live Campaigns", kpis.activeCampaigns],
                ["Applicants", kpis.totalApplicants],
                ["Shortlisted", kpis.shortlistedApplicants],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl p-4 border"
                  style={{
                    backgroundColor: "var(--panel)",
                    borderColor: "var(--line)",
                  }}
                >
                  <p className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                    {label}
                  </p>
                  <p className="text-2xl font-bold mt-1">{val}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div
                className="rounded-xl p-5 border space-y-3"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--line)",
                }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">Top Ranked Creators</h3>
                  <button
                    onClick={() => setTab("discover")}
                    className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    Browse All →
                  </button>
                </div>
                {creators.slice(0, 4).map((c) => (
                  <div
                    key={c.user_id}
                    className="flex items-center justify-between rounded-lg border p-3 text-sm"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-extrabold ${
                          c.rank_position === 1
                            ? "bg-amber-400/20 text-amber-500"
                            : "bg-blue-600/15 text-blue-500"
                        }`}
                      >
                        #{c.rank_position}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{c.full_name}</p>
                        <p className="text-xs truncate" style={{ color: "var(--muted)" }}>
                          Rank Score {c.rank_score} · {c.niche} ·{" "}
                          {c.total_followers.toLocaleString()} followers
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${MEDAL_BADGE[c.current_medal_code] || MEDAL_BADGE.BRONZE}`}
                    >
                      {c.current_medal_code}
                    </span>
                  </div>
                ))}
              </div>

              <div
                className="rounded-xl p-5 border space-y-3"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--line)",
                }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">Recent Campaign Applicants</h3>
                  <button
                    onClick={() => setTab("applications")}
                    className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    Manage All →
                  </button>
                </div>
                {applications.length === 0 ? (
                  <p className="text-sm" style={{ color: "var(--muted)" }}>
                    No creator applications yet. Launch a campaign or invite
                    creators from Discover.
                  </p>
                ) : (
                  applications.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-lg border p-3 text-sm"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <div>
                        <p className="font-semibold">{a.influencer_name}</p>
                        <p className="text-xs" style={{ color: "var(--muted)" }}>
                          {a.opportunity_title}
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-600/15 text-blue-600">
                        {a.stage}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "discover" && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-bold">Discover Verified Creators</h2>
              <p className="text-sm" style={{ color: "var(--muted)" }}>
                Filter creators by niche, city, follower reach, and performance
                medal, or run AI campaign recommendations with fake engagement
                checks.
              </p>
            </div>

            {campaigns.length > 0 && (
              <div
                className="rounded-xl p-4 border space-y-3"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--line)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Sparkles size={16} className="text-amber-500" />
                    AI Influencer Recommendations &amp; Forecast
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Campaign for AI recommendations"
                      value={aiCampaignId || String(campaigns[0].id)}
                      onChange={(e) => setAiCampaignId(e.target.value)}
                      className="rounded-lg border px-3 py-1.5 text-xs"
                      style={{
                        borderColor: "var(--line)",
                        backgroundColor: "var(--panel)",
                      }}
                    >
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const targetId = aiCampaignId || String(campaigns[0].id);
                        try {
                          const data = await api<{
                            prediction: CampaignPrediction;
                            recommendations: AiRecommendedCreator[];
                          }>(
                            `/api/brand/recommendations?opportunityId=${targetId}`,
                          );
                          setAiResult(data);
                        } catch (err) {
                          flash(getErrorMessage(err), "error");
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Recommend Creators
                    </button>
                  </div>
                </div>
                {aiResult && (
                  <div className="space-y-2 pt-1">
                    <div className="text-xs" style={{ color: "var(--muted)" }}>
                      <strong>AI Forecast:</strong>{" "}
                      {aiResult.prediction.expectedViews.toLocaleString()} est.
                      views ·{" "}
                      {aiResult.prediction.expectedEngagements.toLocaleString()}{" "}
                      engagements · {aiResult.prediction.expectedConversions}{" "}
                      conversions ({aiResult.prediction.confidence} confidence)
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {aiResult.recommendations.slice(0, 3).map((rec) => (
                        <div
                          key={rec.user_id}
                          className="rounded-lg border p-3 text-xs space-y-1"
                          style={{ borderColor: "var(--line)" }}
                        >
                          <div className="flex items-center justify-between font-bold">
                            <span>{rec.full_name}</span>
                            <span className="text-emerald-500">
                              {rec.matchScore}% AI Match
                            </span>
                          </div>
                          <p style={{ color: "var(--muted)" }}>
                            {rec.reasons.slice(0, 2).join(" · ") || rec.niche}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div
              className="rounded-xl p-4 border grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
              style={{
                backgroundColor: "var(--panel)",
                borderColor: "var(--line)",
              }}
            >
              <input
                placeholder="Search creator or handle..."
                value={filters.search}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, search: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                placeholder="Filter niche (e.g. Tech)"
                value={filters.niche}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, niche: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                placeholder="Filter city (e.g. Mumbai)"
                value={filters.city}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, city: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                type="number"
                min={0}
                placeholder="Min followers"
                value={filters.minFollowers}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, minFollowers: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <select
                value={filters.medal}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, medal: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm"
                style={{
                  borderColor: "var(--line)",
                  backgroundColor: "var(--panel)",
                }}
              >
                <option value="">All Medals</option>
                <option value="GOLD">Gold Medal</option>
                <option value="SILVER">Silver Medal</option>
                <option value="BRONZE">Bronze Medal</option>
              </select>
              <select
                aria-label="Rank creators by"
                value={filters.sortBy}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, sortBy: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm font-semibold"
                style={{
                  borderColor: "var(--line)",
                  backgroundColor: "var(--panel)",
                }}
              >
                <option value="overall">Rank: Overall Score</option>
                <option value="followers">Rank: Most Followers</option>
                <option value="completed">Rank: Most Completed</option>
                <option value="rating">Rank: Top Rating</option>
              </select>
            </div>

            {inviteTarget && (
              <form
                onSubmit={sendInvite}
                className="rounded-xl p-5 border space-y-3"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--accent)",
                }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold">
                    Invite {inviteTarget.full_name} to a Campaign
                  </h3>
                  <button
                    type="button"
                    onClick={() => setInviteTarget(null)}
                    className="text-xs underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                {publishedCampaigns.length === 0 ? (
                  <p className="text-sm text-amber-500">
                    Publish a campaign in the Campaigns tab before sending
                    invitations.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      required
                      value={inviteCampaignId}
                      onChange={(e) => setInviteCampaignId(e.target.value)}
                      className="rounded-lg border px-3 py-2 text-sm"
                      style={{
                        borderColor: "var(--line)",
                        backgroundColor: "var(--panel)",
                      }}
                    >
                      {publishedCampaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.compensation})
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Optional note for the creator..."
                      value={inviteNote}
                      onChange={(e) => setInviteNote(e.target.value)}
                      className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                      style={{ borderColor: "var(--line)" }}
                    />
                  </div>
                )}
                {publishedCampaigns.length > 0 && (
                  <button
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Send size={14} />
                    {busy ? "Sending..." : "Send Campaign Invite"}
                  </button>
                )}
              </form>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {creators.map((c) => (
                <div
                  key={c.user_id}
                  className="rounded-xl p-5 border flex flex-col justify-between gap-4"
                  style={{
                    backgroundColor: "var(--panel)",
                    borderColor: "var(--line)",
                  }}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-extrabold ${
                            c.rank_position === 1
                              ? "bg-amber-400/20 text-amber-500"
                              : c.rank_position <= 3
                                ? "bg-blue-600/15 text-blue-500"
                                : "bg-slate-500/15 text-slate-400"
                          }`}
                        >
                          #{c.rank_position}
                        </span>
                        <div>
                          <h3 className="font-bold text-base">{c.full_name}</h3>
                          <p className="text-xs" style={{ color: "var(--muted)" }}>
                            {c.niche} · {c.city}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${MEDAL_BADGE[c.current_medal_code] || MEDAL_BADGE.BRONZE}`}
                      >
                        {c.current_medal_code}
                      </span>
                    </div>
                    <div className="text-xs space-y-1 pt-1">
                      <p>
                        <strong>Rank Score:</strong> {c.rank_score} pts
                        {c.avg_rating > 0 ? ` · Rating ${c.avg_rating}/5` : ""}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <ShieldAlert
                          size={12}
                          className={
                            c.fake_engagement_flag === "suspicious"
                              ? "text-red-500"
                              : c.fake_engagement_flag === "review"
                                ? "text-amber-500"
                                : "text-emerald-500"
                          }
                        />
                        <span>
                          ER {c.engagement_rate ?? 0}% ·{" "}
                          {c.audience_authenticity_score ?? 90}% auth (
                          {c.fake_engagement_flag || "verified"})
                        </span>
                      </p>
                      <p>
                        <strong>Followers:</strong>{" "}
                        {c.total_followers.toLocaleString()}
                      </p>
                      <p>
                        <strong>Scorecard:</strong> {c.total_points} pts ·{" "}
                        {c.completed_campaigns} completed
                      </p>
                      {c.instagram_username && (
                        <p>
                          <strong>Instagram:</strong> {c.instagram_username}
                        </p>
                      )}
                      {c.youtube_channel && (
                        <p>
                          <strong>YouTube:</strong> {c.youtube_channel}
                        </p>
                      )}
                      {c.portfolio_url && (
                        <a
                          href={c.portfolio_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-500 hover:underline inline-block"
                        >
                          View Portfolio ↗
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t gap-2" style={{ borderColor: "var(--line)" }}>
                    <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                      {c.is_subscribed ? "Creator Pass Active" : "Free Tier"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          void saveCreatorToCrm(c.user_id, "saved")
                        }
                        className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        style={{ borderColor: "var(--line)" }}
                      >
                        <Bookmark size={12} />
                        {savedIds.has(c.user_id) ? "Saved" : "Save"}
                      </button>
                      <button
                        onClick={() => setInviteTarget(c)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Invite
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "crm" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Creator CRM Roster</h2>
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  Track relationships, invite history, and private brand notes
                  for creators you discover or partner with.
                </p>
              </div>
              <select
                value={crmFilterStage}
                onChange={(e) => setCrmFilterStage(e.target.value)}
                className="rounded-lg border px-3 py-2 text-sm font-medium"
                style={{
                  borderColor: "var(--line)",
                  backgroundColor: "var(--panel)",
                }}
              >
                <option value="">All CRM Stages</option>
                {CRM_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace("_", " ").toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {crmContacts.length === 0 ? (
              <div
                className="rounded-xl p-6 border text-sm"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--line)",
                  color: "var(--muted)",
                }}
              >
                No creators saved in your CRM yet. Click <strong>Save</strong>{" "}
                or <strong>Invite</strong> in Discover &amp; Rank to add
                creators here.
              </div>
            ) : (
              <div className="space-y-3">
                {crmContacts
                  .filter(
                    (c) =>
                      !crmFilterStage ||
                      c.relationship_stage === crmFilterStage,
                  )
                  .map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl p-5 border space-y-3"
                      style={{
                        backgroundColor: "var(--panel)",
                        borderColor: "var(--line)",
                      }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-base">
                              {c.full_name}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${MEDAL_BADGE[c.current_medal_code] || MEDAL_BADGE.BRONZE}`}
                            >
                              {c.current_medal_code}
                            </span>
                          </div>
                          <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                            {c.niche} · {c.city} ·{" "}
                            {c.total_followers.toLocaleString()} followers ·
                            Rank Score {c.rank_score} pts
                            {c.instagram_username
                              ? ` · ${c.instagram_username}`
                              : ""}
                          </p>
                        </div>
                        <select
                          value={c.relationship_stage}
                          onChange={(e) =>
                            void saveCreatorToCrm(
                              c.influencer_user_id,
                              e.target
                                .value as BrandCrmContact["relationship_stage"],
                              crmNoteDraft[c.influencer_user_id] ?? c.note,
                            )
                          }
                          className="rounded-lg border px-3 py-1.5 text-xs font-semibold uppercase"
                          style={{
                            borderColor: "var(--line)",
                            backgroundColor: "var(--panel)",
                          }}
                        >
                          {CRM_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st.replace("_", " ")}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          placeholder="Private CRM notes (rates, responsiveness, creative fit)..."
                          value={crmNoteDraft[c.influencer_user_id] ?? c.note}
                          onChange={(e) =>
                            setCrmNoteDraft((d) => ({
                              ...d,
                              [c.influencer_user_id]: e.target.value,
                            }))
                          }
                          className="flex-1 rounded-lg border px-3 py-1.5 text-sm bg-transparent"
                          style={{ borderColor: "var(--line)" }}
                        />
                        <button
                          onClick={() =>
                            void saveCreatorToCrm(
                              c.influencer_user_id,
                              c.relationship_stage,
                              crmNoteDraft[c.influencer_user_id] ?? c.note,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {tab === "campaigns" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Brand Campaigns</h2>
              <p className="text-sm" style={{ color: "var(--muted)" }}>
                Publish briefs for subscribed creators to discover and accept.
              </p>
            </div>

            <form
              onSubmit={createCampaign}
              className="rounded-xl p-5 border grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              style={{
                backgroundColor: "var(--panel)",
                borderColor: "var(--line)",
              }}
            >
              <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 font-bold">
                <Plus size={16} />
                Launch New Campaign
              </div>
              <input
                required
                placeholder="Campaign Title *"
                value={newCampaign.title}
                onChange={(e) =>
                  setNewCampaign((c) => ({ ...c, title: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                required
                placeholder="Platform (e.g. Instagram Reels) *"
                value={newCampaign.platform}
                onChange={(e) =>
                  setNewCampaign((c) => ({ ...c, platform: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                required
                placeholder="Niche *"
                value={newCampaign.niche}
                onChange={(e) =>
                  setNewCampaign((c) => ({ ...c, niche: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                required
                placeholder="Compensation (e.g. ₹20,000) *"
                value={newCampaign.compensation}
                onChange={(e) =>
                  setNewCampaign((c) => ({
                    ...c,
                    compensation: e.target.value,
                  }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                required
                placeholder="Deliverables *"
                value={newCampaign.deliverables}
                onChange={(e) =>
                  setNewCampaign((c) => ({
                    ...c,
                    deliverables: e.target.value,
                  }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <input
                required
                type="date"
                value={newCampaign.deadline}
                onChange={(e) =>
                  setNewCampaign((c) => ({ ...c, deadline: e.target.value }))
                }
                className="rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
              />
              <textarea
                required
                placeholder="Campaign Description *"
                value={newCampaign.description}
                onChange={(e) =>
                  setNewCampaign((c) => ({ ...c, description: e.target.value }))
                }
                className="sm:col-span-2 lg:col-span-3 rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--line)" }}
                rows={2}
              />
              <div>
                <button
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
                >
                  {busy ? "Publishing..." : "Publish Campaign"}
                </button>
              </div>
            </form>

            <div className="space-y-3">
              {campaigns.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  style={{
                    backgroundColor: "var(--panel)",
                    borderColor: "var(--line)",
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold">{c.title}</h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-600/15 text-blue-600 uppercase">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      {c.platform} · {c.niche} · {c.compensation} · Deadline{" "}
                      {String(c.deadline).slice(0, 10)}
                    </p>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Views: {c.views_count} · Accepted: {c.accepted_count} ·
                      Shortlisted: {c.shortlisted_count} · Completed:{" "}
                      {c.completed_count}
                    </p>
                    {c.prediction && (
                      <p className="text-xs text-blue-500 font-medium">
                        AI Forecast:{" "}
                        {c.prediction.expectedViews.toLocaleString()} est. views
                        · {c.prediction.expectedEngagements.toLocaleString()}{" "}
                        engagements · {c.prediction.expectedConversions}{" "}
                        conversions ({c.prediction.confidence})
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {c.status !== "published" && (
                      <button
                        onClick={() => void setCampaignStatus(c.id, "published")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Publish
                      </button>
                    )}
                    {c.status === "published" && (
                      <button
                        onClick={() => void setCampaignStatus(c.id, "paused")}
                        className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                        style={{ borderColor: "var(--line)" }}
                      >
                        Pause
                      </button>
                    )}
                    {c.status !== "closed" && (
                      <button
                        onClick={() => void setCampaignStatus(c.id, "closed")}
                        className="px-3 py-1.5 rounded-lg border border-red-400/50 text-red-500 text-xs font-semibold cursor-pointer"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "applications" && (() => {
          const filteredApps = applications.filter(
            (a) =>
              !pipelineCampaignFilter ||
              String(a.opportunity_id) === pipelineCampaignFilter,
          );
          return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Brand CRM Pipeline</h2>
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  Move applicants across pipeline stages, assign deliverables,
                  and submit brand ratings. Final campaign completion is
                  confirmed by Platform Admin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={pipelineCampaignFilter}
                  onChange={(e) => setPipelineCampaignFilter(e.target.value)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                  style={{
                    borderColor: "var(--line)",
                    backgroundColor: "var(--panel)",
                  }}
                >
                  <option value="">All Campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <div
                  className="inline-flex rounded-lg border p-0.5 text-xs font-semibold"
                  style={{ borderColor: "var(--line)" }}
                >
                  <button
                    onClick={() => setPipelineView("kanban")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${pipelineView === "kanban" ? "bg-blue-600 text-white" : ""}`}
                  >
                    Kanban
                  </button>
                  <button
                    onClick={() => setPipelineView("list")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${pipelineView === "list" ? "bg-blue-600 text-white" : ""}`}
                  >
                    Details &amp; Ratings
                  </button>
                </div>
              </div>
            </div>

            {pipelineView === "kanban" ? (
              <div className="overflow-x-auto pb-2">
                <div className="grid grid-flow-col auto-cols-[260px] gap-3">
                  {PIPELINE_COLUMNS.map((col) => {
                    const colApps = filteredApps.filter((a) => a.stage === col);
                    return (
                      <div
                        key={col}
                        className="rounded-xl p-3 border space-y-2.5"
                        style={{
                          backgroundColor: "var(--panel-muted)",
                          borderColor: "var(--line)",
                        }}
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>{col}</span>
                          <span className="px-2 py-0.5 rounded-full bg-blue-600/15 text-blue-500">
                            {colApps.length}
                          </span>
                        </div>
                        {colApps.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-lg p-3 border space-y-2 text-xs"
                            style={{
                              backgroundColor: "var(--panel)",
                              borderColor: "var(--line)",
                            }}
                          >
                            <div>
                              <p className="font-bold">{a.influencer_name}</p>
                              <p style={{ color: "var(--muted)" }}>
                                {a.opportunity_title}
                              </p>
                              <p style={{ color: "var(--muted)" }}>
                                {a.current_medal_code || "BRONZE"} ·{" "}
                                {a.total_followers.toLocaleString()} followers
                              </p>
                            </div>
                            <select
                              disabled={a.stage === "Completed"}
                              value={a.stage}
                              onChange={(e) =>
                                void updateApplication(a.id, {
                                  stage: e.target.value,
                                })
                              }
                              className="w-full rounded border px-2 py-1 text-xs font-semibold"
                              style={{
                                borderColor: "var(--line)",
                                backgroundColor: "var(--panel)",
                              }}
                            >
                              {a.stage === "Completed" ? (
                                <option value="Completed">
                                  Completed (Admin Verified)
                                </option>
                              ) : (
                                BRAND_STAGES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : filteredApps.length === 0 ? (
              <div
                className="rounded-xl p-6 border text-sm"
                style={{
                  backgroundColor: "var(--panel)",
                  borderColor: "var(--line)",
                  color: "var(--muted)",
                }}
              >
                No applications match the selected campaign filter.
              </div>
            ) : (
              filteredApps.map((a) => {
                const fb = feedbackDraft[a.id] ?? {
                  rating: a.feedback_rating ?? 5,
                  comment: a.feedback_comment ?? "",
                };
                return (
                <div
                  key={a.id}
                  className="rounded-xl p-5 border space-y-3"
                  style={{
                    backgroundColor: "var(--panel)",
                    borderColor: "var(--line)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold">
                        {a.influencer_name} — {a.opportunity_title}
                      </h3>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        {a.influencer_email} · {a.influencer_phone} ·{" "}
                        {a.total_followers.toLocaleString()} followers · Medal:{" "}
                        {a.current_medal_code || "BRONZE"} ({a.total_points ?? 0}{" "}
                        pts)
                      </p>
                    </div>
                    <select
                      disabled={a.stage === "Completed"}
                      value={a.stage}
                      onChange={(e) =>
                        void updateApplication(a.id, { stage: e.target.value })
                      }
                      className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                      style={{
                        borderColor: "var(--line)",
                        backgroundColor: "var(--panel)",
                      }}
                    >
                      {a.stage === "Completed" ? (
                        <option value="Completed">Completed (Admin Verified)</option>
                      ) : (
                        BRAND_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      placeholder="Assign deliverables..."
                      value={
                        deliverablesDraft[a.id] ?? a.assigned_deliverables ?? ""
                      }
                      onChange={(e) =>
                        setDeliverablesDraft((d) => ({
                          ...d,
                          [a.id]: e.target.value,
                        }))
                      }
                      className="flex-1 rounded-lg border px-3 py-1.5 text-sm bg-transparent"
                      style={{ borderColor: "var(--line)" }}
                    />
                    <button
                      onClick={() =>
                        void updateApplication(a.id, {
                          assignedDeliverables:
                            deliverablesDraft[a.id] ??
                            a.assigned_deliverables ??
                            "",
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Deliverables
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                    <select
                      aria-label="Creator rating"
                      value={fb.rating}
                      onChange={(e) =>
                        setFeedbackDraft((d) => ({
                          ...d,
                          [a.id]: { ...fb, rating: Number(e.target.value) },
                        }))
                      }
                      className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                      style={{
                        borderColor: "var(--line)",
                        backgroundColor: "var(--panel)",
                      }}
                    >
                      {[5, 4, 3, 2, 1].map((r) => (
                        <option key={r} value={r}>
                          Rating: {r}/5
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Brand feedback on deliverable quality..."
                      value={fb.comment}
                      onChange={(e) =>
                        setFeedbackDraft((d) => ({
                          ...d,
                          [a.id]: { ...fb, comment: e.target.value },
                        }))
                      }
                      className="flex-1 rounded-lg border px-3 py-1.5 text-sm bg-transparent"
                      style={{ borderColor: "var(--line)" }}
                    />
                    <button
                      onClick={() =>
                        void updateApplication(a.id, {
                          rating: fb.rating,
                          feedbackComment: fb.comment,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{ borderColor: "var(--line)" }}
                    >
                      Save Rating
                    </button>
                  </div>
                </div>
                );
              })
            )}
          </div>
          );
        })()}

        {tab === "intelligence" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">
                  Growth, UTM Tracking &amp; Competitor Intelligence
                </h2>
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  Create UTM links &amp; discount codes, benchmark competitor
                  ads, and export executive PDF reports.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void downloadFile(
                    "/api/brand/reports/pdf",
                    "brand-crm-report.pdf",
                  )
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Download size={16} />
                Download PDF Report
              </button>
            </div>

            <div
              className="rounded-xl p-5 border space-y-4"
              style={{
                backgroundColor: "var(--panel)",
                borderColor: "var(--line)",
              }}
            >
              <div className="flex items-center gap-2 font-bold">
                <Link2 size={16} className="text-blue-500" />
                UTM &amp; Discount-Code Attribution
              </div>
              {campaigns.length > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await api("/api/brand/tracking", {
                        method: "POST",
                        body: JSON.stringify({
                          opportunityId: Number(
                            trackingForm.opportunityId || campaigns[0].id,
                          ),
                          influencerUserId: trackingForm.influencerUserId
                            ? Number(trackingForm.influencerUserId)
                            : undefined,
                          utmSource: trackingForm.utmSource,
                          utmMedium: trackingForm.utmMedium,
                          utmCampaign: trackingForm.utmCampaign,
                          discountCode: trackingForm.discountCode,
                        }),
                      });
                      setTrackingForm((f) => ({ ...f, discountCode: "" }));
                      await loadOverview();
                      flash("UTM & discount tracking link created.");
                    } catch (err) {
                      flash(getErrorMessage(err), "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="grid gap-2 sm:grid-cols-6"
                >
                  <select
                    value={trackingForm.opportunityId || String(campaigns[0].id)}
                    onChange={(e) =>
                      setTrackingForm((f) => ({
                        ...f,
                        opportunityId: e.target.value,
                      }))
                    }
                    className="rounded-lg border px-2.5 py-2 text-xs"
                    style={{
                      borderColor: "var(--line)",
                      backgroundColor: "var(--panel)",
                    }}
                  >
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={trackingForm.influencerUserId}
                    onChange={(e) =>
                      setTrackingForm((f) => ({
                        ...f,
                        influencerUserId: e.target.value,
                      }))
                    }
                    className="rounded-lg border px-2.5 py-2 text-xs"
                    style={{
                      borderColor: "var(--line)",
                      backgroundColor: "var(--panel)",
                    }}
                  >
                    <option value="">Any Creator</option>
                    {creators.map((c) => (
                      <option key={c.user_id} value={c.user_id}>
                        {c.full_name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="UTM Source"
                    value={trackingForm.utmSource}
                    onChange={(e) =>
                      setTrackingForm((f) => ({
                        ...f,
                        utmSource: e.target.value,
                      }))
                    }
                    className="rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                    style={{ borderColor: "var(--line)" }}
                  />
                  <input
                    required
                    placeholder="UTM Campaign"
                    value={trackingForm.utmCampaign}
                    onChange={(e) =>
                      setTrackingForm((f) => ({
                        ...f,
                        utmCampaign: e.target.value,
                      }))
                    }
                    className="rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                    style={{ borderColor: "var(--line)" }}
                  />
                  <input
                    required
                    placeholder="Promo Code (e.g. CREATOR20)"
                    value={trackingForm.discountCode}
                    onChange={(e) =>
                      setTrackingForm((f) => ({
                        ...f,
                        discountCode: e.target.value,
                      }))
                    }
                    className="rounded-lg border px-2.5 py-2 text-xs bg-transparent uppercase"
                    style={{ borderColor: "var(--line)" }}
                  />
                  <button
                    disabled={busy}
                    className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                  >
                    Create Link
                  </button>
                </form>
              )}
              <div className="space-y-2">
                {overview.trackingLinks.map((tl) => (
                  <div
                    key={tl.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div>
                      <span className="font-bold text-blue-500">
                        {tl.discount_code}
                      </span>{" "}
                      · {tl.opportunity_title}
                      {tl.influencer_name ? ` · ${tl.influencer_name}` : ""} ·{" "}
                      <code className="font-mono">
                        /api/public/track/{tl.discount_code}
                      </code>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>
                        {tl.clicks} clicks · {tl.conversions} conv · ₹
                        {tl.revenue_rs.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api(`/api/brand/tracking/${tl.id}/record`, {
                            method: "POST",
                            body: JSON.stringify({
                              clicks: 10,
                              conversions: 1,
                              revenueRs: 2500,
                            }),
                          });
                          await loadOverview();
                          flash("Recorded +1 conversion (₹2,500).");
                        }}
                        className="px-2.5 py-1 rounded border font-semibold cursor-pointer"
                        style={{ borderColor: "var(--line)" }}
                      >
                        +1 Conv (₹2,500)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="rounded-xl p-5 border space-y-4"
              style={{
                backgroundColor: "var(--panel)",
                borderColor: "var(--line)",
              }}
            >
              <div className="font-bold">Competitor Ad Tracking</div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await api("/api/brand/competitors", {
                      method: "POST",
                      body: JSON.stringify({
                        ...compForm,
                        estimatedSpendRs: Number(compForm.estimatedSpendRs),
                        estimatedReach: Number(compForm.estimatedReach),
                      }),
                    });
                    setCompForm((f) => ({
                      ...f,
                      competitorName: "",
                      campaignHook: "",
                    }));
                    await loadOverview();
                    flash("Competitor campaign logged.");
                  } catch (err) {
                    flash(getErrorMessage(err), "error");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="grid gap-2 sm:grid-cols-6"
              >
                <input
                  required
                  placeholder="Competitor Brand *"
                  value={compForm.competitorName}
                  onChange={(e) =>
                    setCompForm((f) => ({
                      ...f,
                      competitorName: e.target.value,
                    }))
                  }
                  className="rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
                <input
                  required
                  placeholder="Platform"
                  value={compForm.platform}
                  onChange={(e) =>
                    setCompForm((f) => ({ ...f, platform: e.target.value }))
                  }
                  className="rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
                <input
                  required
                  placeholder="Ad Hook / Angle *"
                  value={compForm.campaignHook}
                  onChange={(e) =>
                    setCompForm((f) => ({
                      ...f,
                      campaignHook: e.target.value,
                    }))
                  }
                  className="sm:col-span-2 rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Est. Spend ₹"
                  value={compForm.estimatedSpendRs}
                  onChange={(e) =>
                    setCompForm((f) => ({
                      ...f,
                      estimatedSpendRs: e.target.value,
                    }))
                  }
                  className="rounded-lg border px-2.5 py-2 text-xs bg-transparent"
                  style={{ borderColor: "var(--line)" }}
                />
                <button
                  disabled={busy}
                  className="rounded-lg bg-blue-600 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                >
                  Track Ad
                </button>
              </form>
              <div className="space-y-2">
                {overview.competitorAds.map((ad) => (
                  <div
                    key={ad.id}
                    className="flex items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div>
                      <strong>{ad.competitor_name}</strong> ({ad.platform}) —{" "}
                      {ad.campaign_hook}
                      <div style={{ color: "var(--muted)" }}>
                        Est. Spend: ₹{ad.estimated_spend_rs.toLocaleString()} ·
                        Est. Reach: {ad.estimated_reach.toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/api/brand/competitors/${ad.id}`, {
                          method: "DELETE",
                        });
                        await loadOverview();
                      }}
                      aria-label="Delete competitor ad"
                      className="text-red-500 p-1 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "notifications" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">Notifications</h2>
              <button
                onClick={() => void markReadAll()}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{ borderColor: "var(--line)" }}
              >
                Mark all read
              </button>
            </div>
            <div className="space-y-2">
              {notifications.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--muted)" }}>
                  No notifications yet.
                </p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl p-4 border"
                    style={{
                      backgroundColor: "var(--panel)",
                      borderColor: "var(--line)",
                    }}
                  >
                    <p className="font-semibold text-sm">{n.title}</p>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      {n.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default BrandApp;

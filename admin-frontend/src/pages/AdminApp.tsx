import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Gift,
  Kanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Sun,
  Users,
} from "lucide-react";
import { ErrorCard, PageSkeleton, ToastBanner } from "../components/ui";
import { usePathRoute } from "../hooks/usePathRoute";
import { useToast } from "../hooks/useToast";
import { api, apiCached, downloadFile, getErrorMessage } from "../lib/api";
import { invalidateCache } from "../lib/cache";
import type {
  AdminInfluencersData,
  AdminOpportunity,
  AdminOverviewData,
  AdminPipelineData,
  AdminReferralItem,
  AdminReportsData,
  BrandItem,
  GamificationData,
  Theme,
} from "../types";
import {
  BrandsTab,
  InfluencersTab,
  OpportunitiesTab,
  PipelineTab,
  type InfluencerFilter,
  type PipelineFilter,
} from "./admin/AdminCrmTabs";
import {
  GamificationTab,
  ReferralsTab,
  ReportsTab,
} from "./admin/AdminOpsTabs";
import { AdminOverview } from "./admin/AdminOverview";

type AdminTab =
  | "overview"
  | "influencers"
  | "brands"
  | "opportunities"
  | "pipeline"
  | "gamification"
  | "referrals"
  | "reports";

const ADMIN_ROUTES: Record<AdminTab, string> = {
  overview: "/",
  influencers: "/influencers",
  brands: "/brands",
  opportunities: "/opportunities",
  pipeline: "/pipeline",
  gamification: "/gamification",
  referrals: "/referrals",
  reports: "/reports",
};

const NAV_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "CRM Dashboard", icon: LayoutDashboard },
  { id: "influencers", label: "Influencer CRM", icon: Users },
  { id: "brands", label: "Brand CRM", icon: Building2 },
  { id: "opportunities", label: "Opportunities", icon: Briefcase },
  { id: "pipeline", label: "Kanban Pipeline", icon: Kanban },
  { id: "gamification", label: "Medals & Rules", icon: Award },
  { id: "referrals", label: "Referrals ₹100", icon: Gift },
  { id: "reports", label: "Reports & CSV", icon: BarChart3 },
];

function toQueryString(params: Record<string, string>): string {
  const q = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== ""),
  ).toString();
  return q ? `?${q}` : "";
}

export function AdminApp({
  onLogout,
  theme,
  onToggleTheme,
}: {
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [tab, setTab] = usePathRoute<AdminTab>({
    routes: ADMIN_ROUTES,
    defaultValue: "overview",
  });
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [infData, setInfData] = useState<AdminInfluencersData | null>(null);
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [opps, setOpps] = useState<AdminOpportunity[]>([]);
  const [pipeline, setPipeline] = useState<AdminPipelineData | null>(null);
  const [gamification, setGamification] = useState<GamificationData | null>(
    null,
  );
  const [referrals, setReferrals] = useState<AdminReferralItem[]>([]);
  const [reports, setReports] = useState<AdminReportsData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, flash } = useToast();

  // Keep filter/draft values in refs so typing inside child tabs never re-renders the AdminApp shell
  const infFilterRef = useRef<InfluencerFilter>({
    search: "",
    niche: "",
    city: "",
    minFollowers: "",
  });
  const pipeFilterRef = useRef<PipelineFilter>({
    brandId: "",
    opportunityId: "",
    status: "",
  });
  const dateRangeRef = useRef({
    from: "2026-01-01",
    to: "2027-12-31",
  });
  const gamificationDraftRef = useRef<GamificationData | null>(null);
  const busyRef = useRef(false);

  // Sequence guard prevents stale responses from overwriting newer tab/filter views
  const tabSeqRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadOverview = useCallback(async (force = false) => {
    if (force) invalidateCache("/api/admin/overview");
    const data = await apiCached<AdminOverviewData>("/api/admin/overview");
    if (mountedRef.current) setOverview(data);
  }, []);

  const loadInfluencers = useCallback(
    async (filter: InfluencerFilter, force = false) => {
      const path = `/api/admin/influencers${toQueryString(filter)}`;
      if (force) invalidateCache("/api/admin/influencers");
      const data = await apiCached<AdminInfluencersData>(path);
      if (mountedRef.current) setInfData(data);
    },
    [],
  );

  const loadBrands = useCallback(async (force = false) => {
    if (force) invalidateCache("/api/admin/brands");
    const data = await apiCached<{ brands: BrandItem[] }>("/api/admin/brands");
    if (mountedRef.current) setBrands(data.brands);
  }, []);

  const loadOpportunities = useCallback(async (force = false) => {
    if (force) invalidateCache("/api/admin/opportunities");
    const data = await apiCached<{ opportunities: AdminOpportunity[] }>(
      "/api/admin/opportunities",
    );
    if (mountedRef.current) setOpps(data.opportunities);
  }, []);

  const loadPipeline = useCallback(
    async (filter: PipelineFilter, force = false) => {
      const path = `/api/admin/pipeline${toQueryString(filter)}`;
      if (force) invalidateCache("/api/admin/pipeline");
      const data = await apiCached<AdminPipelineData>(path);
      if (mountedRef.current) setPipeline(data);
    },
    [],
  );

  const loadReferrals = useCallback(async (force = false) => {
    if (force) invalidateCache("/api/admin/referrals");
    const data = await apiCached<{ referrals: AdminReferralItem[] }>(
      "/api/admin/referrals",
    );
    if (mountedRef.current) setReferrals(data.referrals);
  }, []);

  const loadReports = useCallback(
    async (range: { from: string; to: string }, force = false) => {
      const path = `/api/admin/reports${toQueryString(range)}`;
      if (force) invalidateCache("/api/admin/reports");
      const data = await apiCached<AdminReportsData>(path);
      if (mountedRef.current) setReports(data);
    },
    [],
  );

  const loadTab = useCallback(
    async (activeTab: AdminTab) => {
      const seq = ++tabSeqRef.current;
      setLoadError("");
      try {
        switch (activeTab) {
          case "overview":
            await loadOverview();
            break;
          case "influencers":
            await loadInfluencers(infFilterRef.current);
            break;
          case "brands":
            await loadBrands();
            break;
          case "opportunities":
            await Promise.all([loadOpportunities(), loadBrands()]);
            break;
          case "pipeline":
            await Promise.all([
              loadPipeline(pipeFilterRef.current),
              loadBrands(),
              loadOpportunities(),
            ]);
            break;
          case "gamification":
            if (!gamification) {
              const gm = await apiCached<GamificationData>(
                "/api/admin/gamification",
              );
              if (mountedRef.current && seq === tabSeqRef.current) {
                gamificationDraftRef.current = gm;
                setGamification(gm);
              }
            }
            break;
          case "referrals":
            await loadReferrals();
            break;
          case "reports":
            await loadReports(dateRangeRef.current);
            break;
        }
      } catch (e) {
        if (!mountedRef.current || seq !== tabSeqRef.current) return;
        const msg = getErrorMessage(e);
        if (!overview) setLoadError(msg);
        else flash(msg, "error");
      }
    },
    // Intentionally keyed on tab change; explicit Filter/Apply buttons re-query with latest filter state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const runMutation = useCallback(
    async (fn: () => Promise<void>): Promise<boolean> => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setBusy(true);
      try {
        await fn();
        return true;
      } catch (e) {
        if (mountedRef.current) flash(getErrorMessage(e), "error");
        return false;
      } finally {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    },
    [flash],
  );

  const handleMarkAllRead = useCallback(() => {
    void runMutation(async () => {
      await api("/api/admin/notifications/read-all", { method: "POST" });
      await loadOverview(true);
    });
  }, [runMutation, loadOverview]);

  const validateDateRange = (range: { from: string; to: string }): boolean => {
    if (range.from && range.to && range.from > range.to) {
      flash("Start date must be on or before end date.", "error");
      return false;
    }
    return true;
  };

  if (!overview) {
    if (loadError) {
      return (
        <ErrorCard
          title="Unable to load Admin CRM"
          message={loadError}
          bgClass="bg-slate-100"
          onRetry={() => void loadTab("overview")}
          onLogout={onLogout}
        />
      );
    }
    return (
      <PageSkeleton
        cards={10}
        columns="sm:grid-cols-2 lg:grid-cols-5"
        bgClass="bg-slate-100"
        withCharts
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-slate-900 text-slate-200 p-4 flex flex-col justify-between shrink-0">
        <div>
          <div className="px-2 py-2 border-b border-slate-800 pb-4">
            <div className="font-bold text-white text-base">Admin CRM</div>
            <div className="text-xs text-slate-400">
              Influencer Opportunity Platform
            </div>
          </div>

          <nav className="mt-4 space-y-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium cursor-pointer ${
                  tab === item.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-6 space-y-1 border-t border-slate-800 pt-3">
          <button
            onClick={onToggleTheme}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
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
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 overflow-x-auto">
        <ToastBanner toast={toast} />

        {tab === "overview" && (
          <AdminOverview
            overview={overview}
            busy={busy}
            onMarkAllRead={handleMarkAllRead}
            onRunAlerts={() =>
              void runMutation(async () => {
                const res = await api<{ alertsCreated: number }>(
                  "/api/admin/alerts/run",
                  { method: "POST" },
                );
                invalidateCache("/api/admin/overview");
                await loadOverview(true);
                flash(
                  `Alert check complete (${res.alertsCreated} new alert(s)).`,
                );
              })
            }
          />
        )}

        {tab === "influencers" && (
          <InfluencersTab
            infData={infData}
            initialFilter={infFilterRef.current}
            busy={busy}
            onFilter={(nextFilter) => {
              infFilterRef.current = nextFilter;
              void runMutation(() => loadInfluencers(nextFilter, true));
            }}
            onToggleStatus={(id, nextStatus) =>
              void runMutation(async () => {
                await api(`/api/admin/influencers/${id}/status`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: nextStatus }),
                });
                invalidateCache("/api/admin/overview");
                await loadInfluencers(infFilterRef.current, true);
              })
            }
            onSaveNote={(id, note) =>
              runMutation(async () => {
                await api(`/api/admin/influencers/${id}/notes`, {
                  method: "POST",
                  body: JSON.stringify({ note }),
                });
                await loadInfluencers(infFilterRef.current, true);
              })
            }
            onSendMessage={(id, message) =>
              runMutation(async () => {
                await api(`/api/admin/influencers/${id}/contact`, {
                  method: "POST",
                  body: JSON.stringify({ message }),
                });
                flash("Notification sent to influencer.");
              })
            }
          />
        )}

        {tab === "brands" && (
          <BrandsTab
            brands={brands}
            busy={busy}
            onCreateBrand={(payload) =>
              runMutation(async () => {
                await api("/api/admin/brands", {
                  method: "POST",
                  body: JSON.stringify(payload),
                });
                invalidateCache("/api/admin/overview");
                flash("Brand created.");
                await loadBrands(true);
              })
            }
          />
        )}

        {tab === "opportunities" && (
          <OpportunitiesTab
            brands={brands}
            opps={opps}
            busy={busy}
            onCreateOpp={(payload) =>
              runMutation(async () => {
                await api("/api/admin/opportunities", {
                  method: "POST",
                  body: JSON.stringify(payload),
                });
                invalidateCache(
                  "/api/admin/overview",
                  "/api/admin/pipeline",
                  "/api/admin/brands",
                );
                flash("Opportunity created.");
                await loadOpportunities(true);
              })
            }
            onSetStatus={(id, status) =>
              void runMutation(async () => {
                await api(`/api/admin/opportunities/${id}/status`, {
                  method: "PATCH",
                  body: JSON.stringify({ status }),
                });
                invalidateCache("/api/admin/overview", "/api/admin/pipeline");
                await loadOpportunities(true);
              })
            }
            onDelete={(id) =>
              void runMutation(async () => {
                await api(`/api/admin/opportunities/${id}`, {
                  method: "DELETE",
                });
                invalidateCache(
                  "/api/admin/overview",
                  "/api/admin/pipeline",
                  "/api/admin/brands",
                );
                await loadOpportunities(true);
              })
            }
          />
        )}

        {tab === "pipeline" && pipeline && (
          <PipelineTab
            pipeline={pipeline}
            brands={brands}
            opps={opps}
            initialFilter={pipeFilterRef.current}
            busy={busy}
            onFilter={(nextFilter) => {
              pipeFilterRef.current = nextFilter;
              void runMutation(() => loadPipeline(nextFilter, true));
            }}
            onMoveStage={(appId, stage) =>
              void runMutation(async () => {
                await api(`/api/admin/applications/${appId}`, {
                  method: "PATCH",
                  body: JSON.stringify({ stage }),
                });
                invalidateCache(
                  "/api/admin/overview",
                  "/api/admin/influencers",
                );
                flash(`Application moved to ${stage}.`);
                await loadPipeline(pipeFilterRef.current, true);
              })
            }
            onCompleteWithFeedback={(appId) => {
              const ratingStr = window.prompt("Brand rating (1-5):", "5");
              if (ratingStr === null) return;
              const rating = Number(ratingStr);
              if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
                flash("Rating must be a whole number from 1 to 5.", "error");
                return;
              }
              const feedbackComment =
                window.prompt(
                  "Brand feedback comment:",
                  "Delivered on time with strong creative quality.",
                ) || "";
              const assignedDeliverables =
                window.prompt(
                  "Confirmed deliverables:",
                  "Deliverables verified",
                ) || undefined;
              void runMutation(async () => {
                await api(`/api/admin/applications/${appId}`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    stage: "Completed",
                    rating,
                    feedbackComment,
                    assignedDeliverables,
                    metDeadline: true,
                    excellentFeedback: rating >= 5,
                  }),
                });
                invalidateCache(
                  "/api/admin/overview",
                  "/api/admin/influencers",
                  "/api/admin/reports",
                );
                flash("Application moved to Completed.");
                await loadPipeline(pipeFilterRef.current, true);
              });
            }}
          />
        )}

        {tab === "gamification" && gamification && (
          <GamificationTab
            initialData={gamificationDraftRef.current ?? gamification}
            busy={busy}
            onDraftChange={(next) => {
              gamificationDraftRef.current = next;
            }}
            onSave={(next) =>
              void runMutation(async () => {
                await api("/api/admin/gamification", {
                  method: "PUT",
                  body: JSON.stringify(next),
                });
                gamificationDraftRef.current = next;
                setGamification(next);
                invalidateCache("/api/admin/gamification");
                flash("Gamification configuration saved.");
              })
            }
          />
        )}

        {tab === "referrals" && (
          <ReferralsTab
            referrals={referrals}
            busy={busy}
            onHandleReward={(rewardId, action) => {
              const payoutReference =
                action === "pay"
                  ? window.prompt(
                      "Enter payout reference (UPI / Bank Ref):",
                      `UPI-REF-${rewardId}`,
                    ) || ""
                  : "";
              void runMutation(async () => {
                await api(`/api/admin/referrals/rewards/${rewardId}`, {
                  method: "PATCH",
                  body: JSON.stringify({ action, payoutReference }),
                });
                invalidateCache("/api/admin/overview", "/api/admin/reports");
                flash(`Referral reward ${action}d.`);
                await loadReferrals(true);
              });
            }}
          />
        )}

        {tab === "reports" && reports && (
          <ReportsTab
            reports={reports}
            initialRange={dateRangeRef.current}
            busy={busy}
            onApply={(nextRange) => {
              if (!validateDateRange(nextRange)) return;
              dateRangeRef.current = nextRange;
              void runMutation(() => loadReports(nextRange, true));
            }}
            onExportCsv={(nextRange) => {
              if (!validateDateRange(nextRange)) return;
              dateRangeRef.current = nextRange;
              void runMutation(() =>
                downloadFile(
                  `/api/admin/reports/export${toQueryString(nextRange)}`,
                  "platform-revenue-report.csv",
                ),
              );
            }}
            onExportPdf={(nextRange) => {
              if (!validateDateRange(nextRange)) return;
              dateRangeRef.current = nextRange;
              void runMutation(() =>
                downloadFile(
                  `/api/admin/reports/pdf${toQueryString(nextRange)}`,
                  "platform-executive-report.pdf",
                ),
              );
            }}
          />
        )}
      </main>
    </div>
  );
}

export default AdminApp;

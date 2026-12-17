import { useEffect, useState } from "react";
import {
  Award,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Download,
  Gift,
  Kanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Sun,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, getToken } from "../api";

type AdminTab =
  | "overview"
  | "influencers"
  | "brands"
  | "opportunities"
  | "pipeline"
  | "gamification"
  | "referrals"
  | "reports";

export function AdminApp({
  onLogout,
  theme,
  onToggleTheme,
}: {
  onLogout: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [infData, setInfData] = useState<any>(null);
  const [brands, setBrands] = useState<any[]>([]);
  const [opps, setOpps] = useState<any[]>([]);
  const [pipeline, setPipeline] = useState<any>(null);
  const [gamification, setGamification] = useState<any>(null);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [reports, setReports] = useState<any>(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  // Filters & drawers
  const [infFilter, setInfFilter] = useState({ search: "", niche: "", city: "", minFollowers: "" });
  const [selectedInf, setSelectedInf] = useState<any>(null);
  const [noteText, setNoteText] = useState("");
  const [contactText, setContactText] = useState("");
  const [pipeFilter, setPipeFilter] = useState({ brandId: "", opportunityId: "", status: "" });
  const [dateRange, setDateRange] = useState({ from: "2026-01-01", to: "2027-12-31" });
  const [showBrandForm, setShowBrandForm] = useState(false);
  const [brandForm, setBrandForm] = useState({ name: "", contactPerson: "", email: "", phone: "", industry: "", website: "", location: "", description: "" });
  const [showOppForm, setShowOppForm] = useState(false);
  const [oppForm, setOppForm] = useState({
    brandId: "",
    title: "",
    description: "",
    platform: "Instagram Reels",
    niche: "Tech & Gadgets",
    minFollowers: "10000",
    maxFollowers: "500000",
    location: "Pan India",
    deliverables: "",
    compensation: "",
    deadline: "2027-02-01",
    slots: "5",
    eligibility: "",
    startDate: "2026-12-20",
    endDate: "2027-02-15",
    status: "published",
  });

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  const loadAll = async () => {
    const qInf = new URLSearchParams(
      Object.entries(infFilter).filter(([, v]) => v !== "")
    ).toString();
    const qPipe = new URLSearchParams(
      Object.entries(pipeFilter).filter(([, v]) => v !== "")
    ).toString();
    const qRep = new URLSearchParams(dateRange).toString();

    const [ov, inf, br, op, pl, gm, rf, rp] = await Promise.all([
      api("/api/admin/overview"),
      api(`/api/admin/influencers${qInf ? `?${qInf}` : ""}`),
      api("/api/admin/brands"),
      api("/api/admin/opportunities"),
      api(`/api/admin/pipeline${qPipe ? `?${qPipe}` : ""}`),
      api("/api/admin/gamification"),
      api("/api/admin/referrals"),
      api(`/api/admin/reports?${qRep}`),
    ]);
    setOverview(ov);
    setInfData(inf);
    setBrands(br.brands);
    setOpps(op.opportunities);
    setPipeline(pl);
    setGamification(gm);
    setReferrals(rf.referrals);
    setReports(rp);
  };

  useEffect(() => {
    loadAll().catch((e) => flash(e.message));
  }, [tab]);

  const createBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/brands", { method: "POST", body: JSON.stringify(brandForm) });
      setShowBrandForm(false);
      setBrandForm({ name: "", contactPerson: "", email: "", phone: "", industry: "", website: "", location: "", description: "" });
      flash("Brand created.");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const createOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/opportunities", { method: "POST", body: JSON.stringify(oppForm) });
      setShowOppForm(false);
      flash("Opportunity created.");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const moveStage = async (appId: number, stage: string, extra: Record<string, any> = {}) => {
    await api(`/api/admin/applications/${appId}`, {
      method: "PATCH",
      body: JSON.stringify({ stage, ...extra }),
    });
    flash(`Application moved to ${stage}.`);
    await loadAll();
  };

  const completeWithFeedback = async (appId: number) => {
    const ratingStr = window.prompt("Brand rating (1-5):", "5");
    if (!ratingStr) return;
    const feedbackComment = window.prompt("Brand feedback comment:", "Delivered on time with strong creative quality.") || "";
    const assignedDeliverables = window.prompt("Confirmed deliverables:", "Deliverables verified") || undefined;
    await moveStage(appId, "Completed", {
      rating: Number(ratingStr),
      feedbackComment,
      assignedDeliverables,
      metDeadline: true,
      excellentFeedback: Number(ratingStr) >= 5,
    });
  };

  const handleReward = async (rewardId: number, action: "approve" | "pay" | "reject") => {
    const payoutReference = action === "pay" ? window.prompt("Enter payout reference (UPI / Bank Ref):", `UPI-REF-${rewardId}`) || "" : "";
    await api(`/api/admin/referrals/rewards/${rewardId}`, {
      method: "PATCH",
      body: JSON.stringify({ action, payoutReference }),
    });
    flash(`Referral reward ${action}d.`);
    await loadAll();
  };

  const exportCsv = async () => {
    const q = new URLSearchParams(dateRange).toString();
    const res = await fetch(`/api/admin/reports/export?${q}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "platform-revenue-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!overview) {
    return (
      <div className="min-h-screen bg-slate-100 p-6 space-y-6 animate-pulse">
        <div className="h-8 w-64 rounded bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-slate-200" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-64 rounded-xl bg-white border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const nav: { id: AdminTab; label: string; icon: any }[] = [
    { id: "overview", label: "CRM Dashboard", icon: LayoutDashboard },
    { id: "influencers", label: "Influencer CRM", icon: Users },
    { id: "brands", label: "Brand CRM", icon: Building2 },
    { id: "opportunities", label: "Opportunities", icon: Briefcase },
    { id: "pipeline", label: "Kanban Pipeline", icon: Kanban },
    { id: "gamification", label: "Medals & Rules", icon: Award },
    { id: "referrals", label: "Referrals ₹100", icon: Gift },
    { id: "reports", label: "Reports & CSV", icon: BarChart3 },
  ];

  const k = overview.kpis;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-slate-900 text-slate-200 p-4 flex flex-col justify-between shrink-0">
        <div>
          <div className="px-2 py-2 border-b border-slate-800 pb-4">
            <div className="font-bold text-white text-base">Admin CRM</div>
            <div className="text-xs text-slate-400">Influencer Opportunity Platform</div>
          </div>

          <nav className="mt-4 space-y-1">
            {nav.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium cursor-pointer ${
                  tab === item.id ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-slate-800"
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
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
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
        {toast && (
          <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
            {toast}
          </div>
        )}

        {tab === "overview" && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold text-slate-900">CRM Executive Dashboard</h1>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: "Total Influencers", val: k.totalInfluencers },
                { label: "Active Paid Subscribers", val: k.activeSubscribers },
                { label: "Free Registrations", val: k.freeRegistrations },
                { label: "Total Opportunities", val: k.totalOpportunities },
                { label: "Active Campaigns", val: k.activeCampaigns },
                { label: "Pending Applications", val: k.pendingApplications },
                { label: "Accepted Opportunities", val: k.acceptedOpportunities },
                { label: "Completed Campaigns", val: k.completedCampaigns },
                { label: "Subscription Revenue", val: `₹${k.totalSubscriptionRevenueRs}` },
                { label: "Referral Liabilities", val: `₹${k.referralLiabilitiesRs}` },
              ].map((card) => (
                <div key={card.label} className="rounded-xl bg-white border border-slate-200 p-4">
                  <div className="text-xs text-slate-500">{card.label}</div>
                  <div className="mt-1 text-2xl font-bold text-slate-900">{card.val}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <div className="font-semibold text-sm mb-3">Monthly Registrations &amp; Growth</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={overview.charts.monthlyRegistrations}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="month" fontSize={11} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <YAxis allowDecimals={false} fontSize={11} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <Tooltip cursor={{ fill: "var(--accent-soft)", opacity: 0.4 }} contentStyle={{ backgroundColor: "var(--panel)", borderColor: "var(--line)", color: "var(--ink)", borderRadius: 12 }} />
                      <Line type="monotone" dataKey="registrations" stroke="var(--accent)" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <div className="font-semibold text-sm mb-3">Subscription Revenue (₹)</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.charts.subscriptionRevenue}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="month" fontSize={11} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <YAxis fontSize={11} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <Tooltip cursor={{ fill: "var(--accent-soft)", opacity: 0.4 }} contentStyle={{ backgroundColor: "var(--panel)", borderColor: "var(--line)", color: "var(--ink)", borderRadius: 12 }} />
                      <Bar dataKey="revenue_rs" fill="var(--emerald-cta)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <div className="font-semibold text-sm mb-3">Acceptance &amp; Completion by Campaign</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.charts.opportunityMetrics}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                      <XAxis dataKey="campaign" fontSize={10} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <YAxis allowDecimals={false} fontSize={11} stroke="var(--muted)" tick={{ fill: "var(--muted)" }} />
                      <Tooltip cursor={{ fill: "var(--accent-soft)", opacity: 0.4 }} contentStyle={{ backgroundColor: "var(--panel)", borderColor: "var(--line)", color: "var(--ink)", borderRadius: 12 }} />
                      <Bar dataKey="accepted" fill="var(--accent)" />
                      <Bar dataKey="completed" fill="var(--emerald-cta)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="font-semibold text-sm flex items-center gap-2">
                  <Bell className="h-4 w-4 text-indigo-600" /> Admin Notifications
                </div>
                <button
                  onClick={async () => { await api("/api/admin/notifications/read-all", { method: "POST" }); await loadAll(); }}
                  className="text-xs text-indigo-600 hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {overview.notifications.map((n: any) => (
                  <div key={n.id} className="text-sm border-b border-slate-100 pb-2 flex justify-between gap-2">
                    <div>
                      <span className="font-medium">{n.title}:</span> <span className="text-slate-600">{n.message}</span>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">{new Date(n.created_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "influencers" && (
          <div className="space-y-5">
            <h1 className="text-2xl font-bold text-slate-900">Influencer CRM</h1>

            <div className="grid gap-3 sm:grid-cols-5 bg-white p-4 rounded-xl border border-slate-200">
              <input placeholder="Search name, email, phone" value={infFilter.search} onChange={(e) => setInfFilter({ ...infFilter, search: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              <input placeholder="Filter niche" value={infFilter.niche} onChange={(e) => setInfFilter({ ...infFilter, niche: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              <input placeholder="Filter city" value={infFilter.city} onChange={(e) => setInfFilter({ ...infFilter, city: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              <input type="number" placeholder="Min followers" value={infFilter.minFollowers} onChange={(e) => setInfFilter({ ...infFilter, minFollowers: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
              <button onClick={loadAll} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-1.5 cursor-pointer">
                Apply Filters
              </button>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Influencer</th>
                    <th className="p-3">Socials</th>
                    <th className="p-3">Followers / Niche</th>
                    <th className="p-3">Subscription</th>
                    <th className="p-3">Scorecard</th>
                    <th className="p-3">Referrals</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(infData?.influencers || []).map((inf: any) => (
                    <tr key={inf.id} className="border-t border-slate-100">
                      <td className="p-3">
                        <div className="font-semibold">{inf.full_name}</div>
                        <div className="text-xs text-slate-500">{inf.email} · {inf.phone}</div>
                        <div className="text-xs text-slate-400">{inf.city} · Status: {inf.status}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <div>IG: {inf.instagram_username || "—"}</div>
                        <div>YT: {inf.youtube_channel || "—"}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-semibold">{inf.total_followers?.toLocaleString("en-IN")}</div>
                        <div>{inf.niche}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <span className={`rounded-full px-2 py-0.5 font-medium ${inf.sub_status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {inf.sub_status === "active" ? "Active ₹99" : "Free"}
                        </span>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-semibold">{inf.total_points || 0} pts ({inf.current_medal_code || "BRONZE"})</div>
                        <div>{inf.completed_campaigns || 0} completed</div>
                      </td>
                      <td className="p-3 text-xs">{inf.referrals_count} ({inf.referral_code})</td>
                      <td className="p-3 space-x-2">
                        <button onClick={() => setSelectedInf(inf)} className="text-xs text-indigo-600 hover:underline cursor-pointer">
                          Manage
                        </button>
                        <button
                          onClick={async () => {
                            await api(`/api/admin/influencers/${inf.id}/status`, {
                              method: "PATCH",
                              body: JSON.stringify({ status: inf.status === "active" ? "suspended" : "active" }),
                            });
                            await loadAll();
                          }}
                          className={`text-xs hover:underline cursor-pointer ${inf.status === "active" ? "text-red-600" : "text-emerald-600"}`}
                        >
                          {inf.status === "active" ? "Suspend" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedInf && (
              <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-lg">{selectedInf.full_name} — Notes, History &amp; Contact</h3>
                  <button onClick={() => setSelectedInf(null)} className="text-xs text-slate-500 cursor-pointer">Close</button>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Add Internal Admin Note</div>
                    <div className="flex gap-2">
                      <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Internal note..." className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                      <button
                        onClick={async () => {
                          if (!noteText.trim()) return;
                          await api(`/api/admin/influencers/${selectedInf.id}/notes`, { method: "POST", body: JSON.stringify({ note: noteText }) });
                          setNoteText("");
                          await loadAll();
                        }}
                        className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Save Note
                      </button>
                    </div>
                    <div className="mt-3 space-y-1.5 text-xs">
                      {(infData?.notes || []).filter((n: any) => n.influencer_user_id === selectedInf.id).map((n: any) => (
                        <div key={n.id} className="bg-slate-50 p-2 rounded">{n.note}</div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Contact Influencer (In-App Notification)</div>
                    <div className="flex gap-2">
                      <input value={contactText} onChange={(e) => setContactText(e.target.value)} placeholder="Send message..." className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                      <button
                        onClick={async () => {
                          if (!contactText.trim()) return;
                          await api(`/api/admin/influencers/${selectedInf.id}/contact`, { method: "POST", body: JSON.stringify({ message: contactText }) });
                          setContactText("");
                          flash("Notification sent to influencer.");
                        }}
                        className="rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs cursor-pointer"
                      >
                        Send
                      </button>
                    </div>
                    <div className="mt-3 text-xs font-semibold text-slate-500">Opportunity History</div>
                    <div className="mt-1 space-y-1 text-xs">
                      {(infData?.applications || []).filter((a: any) => a.influencer_user_id === selectedInf.id).map((a: any) => (
                        <div key={a.id} className="flex justify-between bg-slate-50 p-2 rounded">
                          <span>{a.opportunity_title} ({a.brand_name})</span>
                          <span className="font-medium">{a.stage}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "brands" && (
          <div className="space-y-5">
            <div className="flex justify-between items-center">
              <h1 className="text-2xl font-bold text-slate-900">Brand &amp; Client CRM</h1>
              <button onClick={() => setShowBrandForm(!showBrandForm)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer">
                {showBrandForm ? "Cancel" : "+ Add Brand"}
              </button>
            </div>

            {showBrandForm && (
              <form onSubmit={createBrand} className="rounded-xl bg-white border border-slate-200 p-5 grid gap-3 sm:grid-cols-3">
                <input required placeholder="Brand Name *" value={brandForm.name} onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Contact Person *" value={brandForm.contactPerson} onChange={(e) => setBrandForm({ ...brandForm, contactPerson: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="email" placeholder="Email *" value={brandForm.email} onChange={(e) => setBrandForm({ ...brandForm, email: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Phone *" value={brandForm.phone} onChange={(e) => setBrandForm({ ...brandForm, phone: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Industry *" value={brandForm.industry} onChange={(e) => setBrandForm({ ...brandForm, industry: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Location *" value={brandForm.location} onChange={(e) => setBrandForm({ ...brandForm, location: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input placeholder="Website" value={brandForm.website} onChange={(e) => setBrandForm({ ...brandForm, website: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input placeholder="Description" value={brandForm.description} onChange={(e) => setBrandForm({ ...brandForm, description: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button disabled={busy} className="rounded-lg bg-slate-900 text-white py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer">
                  {busy ? "Saving..." : "Save Brand"}
                </button>
              </form>
            )}

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Brand</th>
                    <th className="p-3">Contact</th>
                    <th className="p-3">Industry / Location</th>
                    <th className="p-3">Campaigns</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {brands.map((b) => (
                    <tr key={b.id} className="border-t border-slate-100">
                      <td className="p-3 font-semibold">{b.name}</td>
                      <td className="p-3 text-xs">{b.contact_person} · {b.email} · {b.phone}</td>
                      <td className="p-3 text-xs">{b.industry} · {b.location}</td>
                      <td className="p-3 font-semibold">{b.opportunities_count}</td>
                      <td className="p-3 capitalize">{b.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "opportunities" && (
          <div className="space-y-5">
            <div className="flex justify-between items-center">
              <h1 className="text-2xl font-bold text-slate-900">Opportunity Management CRM</h1>
              <button
                onClick={() => {
                  if (!oppForm.brandId && brands[0]) setOppForm((f) => ({ ...f, brandId: String(brands[0].id) }));
                  setShowOppForm(!showOppForm);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                {showOppForm ? "Cancel" : "+ Create Opportunity"}
              </button>
            </div>

            {showOppForm && (
              <form onSubmit={createOpp} className="rounded-xl bg-white border border-slate-200 p-5 grid gap-3 sm:grid-cols-3">
                <select required value={oppForm.brandId} onChange={(e) => setOppForm({ ...oppForm, brandId: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <option value="">Select Brand *</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <input required placeholder="Opportunity Title *" value={oppForm.title} onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Platform (e.g. Instagram Reels) *" value={oppForm.platform} onChange={(e) => setOppForm({ ...oppForm, platform: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Niche *" value={oppForm.niche} onChange={(e) => setOppForm({ ...oppForm, niche: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Compensation (e.g. ₹20,000) *" value={oppForm.compensation} onChange={(e) => setOppForm({ ...oppForm, compensation: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Location *" value={oppForm.location} onChange={(e) => setOppForm({ ...oppForm, location: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="number" placeholder="Min Followers" value={oppForm.minFollowers} onChange={(e) => setOppForm({ ...oppForm, minFollowers: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="number" placeholder="Max Followers" value={oppForm.maxFollowers} onChange={(e) => setOppForm({ ...oppForm, maxFollowers: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="number" placeholder="Slots" value={oppForm.slots} onChange={(e) => setOppForm({ ...oppForm, slots: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="date" value={oppForm.startDate} onChange={(e) => setOppForm({ ...oppForm, startDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="date" value={oppForm.deadline} onChange={(e) => setOppForm({ ...oppForm, deadline: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required type="date" value={oppForm.endDate} onChange={(e) => setOppForm({ ...oppForm, endDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Deliverables *" value={oppForm.deliverables} onChange={(e) => setOppForm({ ...oppForm, deliverables: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required placeholder="Eligibility *" value={oppForm.eligibility} onChange={(e) => setOppForm({ ...oppForm, eligibility: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <textarea required placeholder="Campaign Description *" value={oppForm.description} onChange={(e) => setOppForm({ ...oppForm, description: e.target.value })} className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button disabled={busy} className="rounded-lg bg-slate-900 text-white py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer">
                  {busy ? "Publishing..." : "Publish Opportunity"}
                </button>
              </form>
            )}

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Campaign</th>
                    <th className="p-3">Compensation / Deadline</th>
                    <th className="p-3">Funnel (Views / Acc / Pass / Short / Sel / Comp / Rej)</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {opps.map((o) => (
                    <tr key={o.id} className="border-t border-slate-100">
                      <td className="p-3">
                        <div className="font-semibold">{o.title}</div>
                        <div className="text-xs text-slate-500">{o.brand_name} · {o.platform} · {o.niche}</div>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-semibold">{o.compensation}</div>
                        <div>Due {String(o.deadline).slice(0, 10)}</div>
                      </td>
                      <td className="p-3 text-xs font-mono">
                        {o.views_count} / {o.accepted_count} / {o.passed_count} / {o.shortlisted_count} / {o.selected_count} / {o.completed_count} / {o.rejected_count}
                      </td>
                      <td className="p-3 capitalize font-medium">{o.status}</td>
                      <td className="p-3 space-x-2 text-xs">
                        {o.status !== "published" && (
                          <button onClick={async () => { await api(`/api/admin/opportunities/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "published" }) }); await loadAll(); }} className="text-emerald-600 hover:underline cursor-pointer">Publish</button>
                        )}
                        {o.status === "published" && (
                          <button onClick={async () => { await api(`/api/admin/opportunities/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "paused" }) }); await loadAll(); }} className="text-amber-600 hover:underline cursor-pointer">Pause</button>
                        )}
                        {o.status !== "closed" && (
                          <button onClick={async () => { await api(`/api/admin/opportunities/${o.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "closed" }) }); await loadAll(); }} className="text-slate-600 hover:underline cursor-pointer">Close</button>
                        )}
                        <button onClick={async () => { await api(`/api/admin/opportunities/${o.id}`, { method: "DELETE" }); await loadAll(); }} className="text-red-600 hover:underline cursor-pointer">Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "pipeline" && pipeline && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">CRM Kanban Pipeline</h1>
              <div className="flex flex-wrap gap-2">
                <select value={pipeFilter.brandId} onChange={(e) => setPipeFilter({ ...pipeFilter, brandId: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                  <option value="">All Brands</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select value={pipeFilter.opportunityId} onChange={(e) => setPipeFilter({ ...pipeFilter, opportunityId: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                  <option value="">All Campaigns</option>
                  {opps.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
                </select>
                <button onClick={loadAll} className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs cursor-pointer">Filter</button>
              </div>
            </div>

            <div className="flex gap-3 overflow-x-auto pb-4">
              {pipeline.stages.map((stage: string) => {
                const isOppStage = stage === "New Opportunity" || stage === "Published";
                const cards = isOppStage
                  ? pipeline.opportunityCards.filter((o: any) => o.pipeline_stage === stage)
                  : pipeline.applications.filter((a: any) => a.stage === stage);

                return (
                  <div key={stage} className="w-72 shrink-0 rounded-xl bg-slate-200/70 p-3">
                    <div className="flex justify-between items-center mb-3">
                      <span className="font-semibold text-xs text-slate-800">{stage}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">{cards.length}</span>
                    </div>
                    <div className="space-y-2.5">
                      {cards.map((c: any) =>
                        isOppStage ? (
                          <div key={`opp-${c.id}`} className="rounded-lg bg-white p-3 border border-slate-200 text-xs space-y-1">
                            <div className="font-bold text-slate-900">{c.title}</div>
                            <div className="text-slate-500">{c.brand_name} · {c.status}</div>
                          </div>
                        ) : (
                          <div key={`app-${c.id}`} className="rounded-lg bg-white p-3 border border-slate-200 text-xs space-y-2">
                            <div>
                              <div className="font-bold text-slate-900">{c.influencer_name}</div>
                              <div className="text-indigo-600 font-medium">{c.opportunity_title}</div>
                              <div className="text-slate-500">{c.brand_name} · {c.current_medal_code}</div>
                            </div>
                            {c.progress_note && <div className="bg-slate-50 p-1.5 rounded text-slate-600">{c.progress_note}</div>}
                            {c.feedback_rating && <div className="text-amber-700 font-medium">Rating {c.feedback_rating}/5 · {c.feedback_comment}</div>}
                            <div className="flex flex-wrap gap-1 pt-1">
                              <select
                                value={c.stage}
                                onChange={(e) => {
                                  if (e.target.value === "Completed") completeWithFeedback(c.id);
                                  else moveStage(c.id, e.target.value);
                                }}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                {pipeline.stages.slice(2).map((s: string) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "gamification" && gamification && (
          <div className="space-y-6 max-w-3xl">
            <h1 className="text-2xl font-bold text-slate-900">Medal Thresholds &amp; Points Rules</h1>
            <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
              <h3 className="font-semibold">Medal Thresholds</h3>
              {gamification.medals.map((m: any, idx: number) => (
                <div key={m.code} className="flex items-center justify-between gap-4">
                  <span className="font-medium text-sm">{m.name} ({m.code})</span>
                  <input
                    type="number"
                    value={m.min_points}
                    onChange={(e) => {
                      const next = [...gamification.medals];
                      next[idx] = { ...m, min_points: Number(e.target.value) };
                      setGamification({ ...gamification, medals: next });
                    }}
                    className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
              <h3 className="font-semibold pt-4 border-t border-slate-100">Points Rules</h3>
              {gamification.rules.map((r: any, idx: number) => (
                <div key={r.rule_key} className="flex items-center justify-between gap-4">
                  <span className="text-sm">{r.label}</span>
                  <input
                    type="number"
                    value={r.points}
                    onChange={(e) => {
                      const next = [...gamification.rules];
                      next[idx] = { ...r, points: Number(e.target.value) };
                      setGamification({ ...gamification, rules: next });
                    }}
                    className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
              <button
                onClick={async () => {
                  await api("/api/admin/gamification", { method: "PUT", body: JSON.stringify(gamification) });
                  flash("Gamification configuration saved.");
                }}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                Save Configuration
              </button>
            </div>
          </div>
        )}

        {tab === "referrals" && (
          <div className="space-y-5">
            <h1 className="text-2xl font-bold text-slate-900">Referral Program &amp; ₹100 Payouts</h1>
            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Referrer</th>
                    <th className="p-3">Referred Creator</th>
                    <th className="p-3">Referral Status</th>
                    <th className="p-3">Reward</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {referrals.map((r) => (
                    <tr key={r.referral_id} className="border-t border-slate-100">
                      <td className="p-3">{r.referrer_name} <span className="text-xs text-slate-400">({r.referral_code})</span></td>
                      <td className="p-3">{r.referred_name} <span className="text-xs text-slate-400">({r.referred_email})</span></td>
                      <td className="p-3 capitalize">{r.referral_status}</td>
                      <td className="p-3">{r.reward_id ? `₹${r.amount_rs} (${r.reward_status})` : "Awaiting ₹99 sub"}</td>
                      <td className="p-3 space-x-2 text-xs">
                        {r.reward_id && r.reward_status === "pending" && (
                          <button onClick={() => handleReward(r.reward_id, "approve")} className="text-indigo-600 hover:underline cursor-pointer">Approve</button>
                        )}
                        {r.reward_id && ["pending", "approved"].includes(r.reward_status) && (
                          <>
                            <button onClick={() => handleReward(r.reward_id, "pay")} className="text-emerald-600 hover:underline cursor-pointer">Mark Paid</button>
                            <button onClick={() => handleReward(r.reward_id, "reject")} className="text-red-600 hover:underline cursor-pointer">Reject Fraud</button>
                          </>
                        )}
                        {r.payout_reference && <span className="text-slate-400 font-mono">{r.payout_reference}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "reports" && reports && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1>
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" value={dateRange.from} onChange={(e) => setDateRange({ ...dateRange, from: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                <input type="date" value={dateRange.to} onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                <button onClick={loadAll} className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs cursor-pointer">Apply</button>
                <button onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <h3 className="font-semibold text-sm mb-2">Medal Distribution</h3>
                {reports.medalDistribution.map((m: any) => (
                  <div key={m.medal} className="flex justify-between text-sm py-1 border-b border-slate-100">
                    <span>{m.medal}</span>
                    <span className="font-bold">{m.count}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-4">
                <h3 className="font-semibold text-sm mb-2">Referral Reward Summary</h3>
                {reports.referralPerformance.map((r: any) => (
                  <div key={r.status} className="flex justify-between text-sm py-1 border-b border-slate-100 capitalize">
                    <span>{r.status} ({r.count})</span>
                    <span className="font-bold">₹{r.total_rs}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm">Subscription Revenue Ledger</div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="p-3">Influencer</th><th className="p-3">Gateway</th><th className="p-3">Mode</th><th className="p-3">Amount</th><th className="p-3">Date</th></tr>
                </thead>
                <tbody>
                  {reports.revenue.map((r: any) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="p-3">{r.full_name || r.email}</td>
                      <td className="p-3">{r.gateway}</td>
                      <td className="p-3">{r.is_simulated ? "Simulated" : "Verified"}</td>
                      <td className="p-3 font-semibold">₹{r.amount_rs}</td>
                      <td className="p-3 text-xs text-slate-500">{new Date(r.created_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

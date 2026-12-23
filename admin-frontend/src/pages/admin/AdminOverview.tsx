import { memo } from "react";
import { Bell } from "lucide-react";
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
import type { AdminOverviewData } from "../../types";

const TOOLTIP_CURSOR = { fill: "var(--accent-soft)", opacity: 0.4 };
const TOOLTIP_STYLE = {
  backgroundColor: "var(--panel)",
  borderColor: "var(--line)",
  color: "var(--ink)",
  borderRadius: 12,
};

export const AdminOverview = memo(function AdminOverview({
  overview,
  busy,
  onMarkAllRead,
  onRunAlerts,
}: {
  overview: AdminOverviewData;
  busy: boolean;
  onMarkAllRead: () => void;
  onRunAlerts: () => void;
}) {
  const k = overview.kpis;
  const kpiCards = [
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
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">
          CRM Executive Dashboard
        </h1>
        <button
          disabled={busy}
          onClick={onRunAlerts}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          <Bell className="h-3.5 w-3.5" /> Run Automated Alerts
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl bg-white border border-slate-200 p-4"
          >
            <div className="text-xs text-slate-500">{card.label}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {card.val}
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="font-semibold text-sm mb-3">
            Monthly Registrations &amp; Growth
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overview.charts.monthlyRegistrations}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis
                  dataKey="month"
                  fontSize={11}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <YAxis
                  allowDecimals={false}
                  fontSize={11}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <Tooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="registrations"
                  stroke="var(--accent)"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="font-semibold text-sm mb-3">
            Subscription Revenue (₹)
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.charts.subscriptionRevenue}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis
                  dataKey="month"
                  fontSize={11}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <YAxis
                  fontSize={11}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <Tooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="revenue_rs"
                  fill="var(--emerald-cta)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="font-semibold text-sm mb-3">
            Acceptance &amp; Completion by Campaign
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.charts.opportunityMetrics}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis
                  dataKey="campaign"
                  fontSize={10}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <YAxis
                  allowDecimals={false}
                  fontSize={11}
                  stroke="var(--muted)"
                  tick={{ fill: "var(--muted)" }}
                />
                <Tooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} />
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
            disabled={busy}
            onClick={onMarkAllRead}
            className="text-xs text-indigo-600 hover:underline disabled:opacity-50 cursor-pointer"
          >
            Mark all read
          </button>
        </div>
        <div className="space-y-2 max-h-56 overflow-y-auto">
          {overview.notifications.map((n) => (
            <div
              key={n.id}
              className="text-sm border-b border-slate-100 pb-2 flex justify-between gap-2"
            >
              <div>
                <span className="font-medium">{n.title}:</span>{" "}
                <span className="text-slate-600">{n.message}</span>
              </div>
              <span className="text-xs text-slate-400 shrink-0">
                {new Date(n.created_at).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

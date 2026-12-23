import { useState } from "react";
import { Download } from "lucide-react";
import type {
  AdminReferralItem,
  AdminReportsData,
  GamificationData,
} from "../../types";

export function GamificationTab({
  initialData,
  busy,
  onDraftChange,
  onSave,
}: {
  initialData: GamificationData;
  busy: boolean;
  onDraftChange: (g: GamificationData) => void;
  onSave: (g: GamificationData) => void;
}) {
  const [draft, setDraft] = useState<GamificationData>(initialData);

  const updateDraft = (next: GamificationData) => {
    setDraft(next);
    onDraftChange(next);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-bold text-slate-900">
        Medal Thresholds &amp; Points Rules
      </h1>
      <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
        <h3 className="font-semibold">Medal Thresholds</h3>
        {draft.medals.map((m, idx) => (
          <div key={m.code} className="flex items-center justify-between gap-4">
            <span className="font-medium text-sm">
              {m.name} ({m.code})
            </span>
            <input
              type="number"
              min={0}
              value={m.min_points}
              onChange={(e) => {
                const next = [...draft.medals];
                next[idx] = { ...m, min_points: Number(e.target.value) };
                updateDraft({ ...draft, medals: next });
              }}
              className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
        ))}
        <h3 className="font-semibold pt-4 border-t border-slate-100">
          Points Rules
        </h3>
        {draft.rules.map((r, idx) => (
          <div
            key={r.rule_key}
            className="flex items-center justify-between gap-4"
          >
            <span className="text-sm">{r.label}</span>
            <input
              type="number"
              value={r.points}
              onChange={(e) => {
                const next = [...draft.rules];
                next[idx] = { ...r, points: Number(e.target.value) };
                updateDraft({ ...draft, rules: next });
              }}
              className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave(draft)}
          className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
        >
          {busy ? "Saving..." : "Save Configuration"}
        </button>
      </div>
    </div>
  );
}

export function ReferralsTab({
  referrals,
  busy,
  onHandleReward,
}: {
  referrals: AdminReferralItem[];
  busy: boolean;
  onHandleReward: (
    rewardId: number,
    action: "approve" | "pay" | "reject",
  ) => void;
}) {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">
        Referral Program &amp; ₹100 Payouts
      </h1>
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
                <td className="p-3">
                  {r.referrer_name}{" "}
                  <span className="text-xs text-slate-400">
                    ({r.referral_code})
                  </span>
                </td>
                <td className="p-3">
                  {r.referred_name}{" "}
                  <span className="text-xs text-slate-400">
                    ({r.referred_email})
                  </span>
                </td>
                <td className="p-3 capitalize">{r.referral_status}</td>
                <td className="p-3">
                  {r.reward_id
                    ? `₹${r.amount_rs} (${r.reward_status})`
                    : "Awaiting ₹99 sub"}
                </td>
                <td className="p-3 space-x-2 text-xs">
                  {r.reward_id && r.reward_status === "pending" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onHandleReward(r.reward_id!, "approve")}
                      className="text-indigo-600 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                  {r.reward_id &&
                    ["pending", "approved"].includes(r.reward_status || "") && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onHandleReward(r.reward_id!, "pay")}
                          className="text-emerald-600 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onHandleReward(r.reward_id!, "reject")}
                          className="text-red-600 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Reject Fraud
                        </button>
                      </>
                    )}
                  {r.payout_reference && (
                    <span className="text-slate-400 font-mono">
                      {r.payout_reference}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReportsTab({
  reports,
  initialRange,
  busy,
  onApply,
  onExportCsv,
  onExportPdf,
}: {
  reports: AdminReportsData;
  initialRange: { from: string; to: string };
  busy: boolean;
  onApply: (range: { from: string; to: string }) => void;
  onExportCsv: (range: { from: string; to: string }) => void;
  onExportPdf: (range: { from: string; to: string }) => void;
}) {
  const [dateRange, setDateRange] = useState(initialRange);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">
          Reports &amp; Analytics
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From date"
            value={dateRange.from}
            onChange={(e) =>
              setDateRange({ ...dateRange, from: e.target.value })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="date"
            aria-label="To date"
            value={dateRange.to}
            onChange={(e) => setDateRange({ ...dateRange, to: e.target.value })}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onApply(dateRange)}
            className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
          >
            Apply
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onExportCsv(dateRange)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onExportPdf(dateRange)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <h3 className="font-semibold text-sm mb-2">Medal Distribution</h3>
          {reports.medalDistribution.map((m) => (
            <div
              key={m.medal}
              className="flex justify-between text-sm py-1 border-b border-slate-100"
            >
              <span>{m.medal}</span>
              <span className="font-bold">{m.count}</span>
            </div>
          ))}
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <h3 className="font-semibold text-sm mb-2">
            Referral Reward Summary
          </h3>
          {reports.referralPerformance.map((r) => (
            <div
              key={r.status}
              className="flex justify-between text-sm py-1 border-b border-slate-100 capitalize"
            >
              <span>
                {r.status} ({r.count})
              </span>
              <span className="font-bold">₹{r.total_rs}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm">
          Subscription Revenue Ledger
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="p-3">Influencer</th>
              <th className="p-3">Gateway</th>
              <th className="p-3">Mode</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Date</th>
            </tr>
          </thead>
          <tbody>
            {reports.revenue.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="p-3">{r.full_name || r.email}</td>
                <td className="p-3">{r.gateway}</td>
                <td className="p-3">
                  {r.is_simulated ? "Simulated" : "Verified"}
                </td>
                <td className="p-3 font-semibold">₹{r.amount_rs}</td>
                <td className="p-3 text-xs text-slate-500">
                  {new Date(r.created_at).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

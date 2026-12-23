import { useState, type FormEvent } from "react";
import type {
  AdminInfluencersData,
  AdminOpportunity,
  AdminPipelineData,
  BrandItem,
} from "../../types";

const INITIAL_BRAND_FORM = {
  name: "",
  contactPerson: "",
  email: "",
  phone: "",
  industry: "",
  website: "",
  location: "",
  description: "",
};

const INITIAL_OPP_FORM = {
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
};

export type InfluencerFilter = {
  search: string;
  niche: string;
  city: string;
  minFollowers: string;
};
export type PipelineFilter = {
  brandId: string;
  opportunityId: string;
  status: string;
};

export function InfluencersTab({
  infData,
  initialFilter,
  busy,
  onFilter,
  onToggleStatus,
  onSaveNote,
  onSendMessage,
}: {
  infData: AdminInfluencersData | null;
  initialFilter: InfluencerFilter;
  busy: boolean;
  onFilter: (filter: InfluencerFilter) => void;
  onToggleStatus: (id: number, nextStatus: "active" | "suspended") => void;
  onSaveNote: (id: number, note: string) => Promise<boolean>;
  onSendMessage: (id: number, message: string) => Promise<boolean>;
}) {
  const [infFilter, setInfFilter] = useState<InfluencerFilter>(initialFilter);
  const [selectedInfId, setSelectedInfId] = useState<number | null>(null);
  const [noteText, setNoteText] = useState("");
  const [contactText, setContactText] = useState("");

  // Derive selected influencer from latest server data (SSOT — never stale after status/note mutations)
  const selectedInf =
    selectedInfId !== null
      ? (infData?.influencers.find((i) => i.id === selectedInfId) ?? null)
      : null;

  const submitFilter = (e: FormEvent) => {
    e.preventDefault();
    onFilter(infFilter);
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">Influencer CRM</h1>

      <form
        onSubmit={submitFilter}
        className="grid gap-3 sm:grid-cols-5 bg-white p-4 rounded-xl border border-slate-200"
      >
        <input
          placeholder="Search name, email, phone"
          value={infFilter.search}
          onChange={(e) =>
            setInfFilter({ ...infFilter, search: e.target.value })
          }
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <input
          placeholder="Filter niche"
          value={infFilter.niche}
          onChange={(e) =>
            setInfFilter({ ...infFilter, niche: e.target.value })
          }
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <input
          placeholder="Filter city"
          value={infFilter.city}
          onChange={(e) => setInfFilter({ ...infFilter, city: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <input
          type="number"
          min={0}
          placeholder="Min followers"
          value={infFilter.minFollowers}
          onChange={(e) =>
            setInfFilter({ ...infFilter, minFollowers: e.target.value })
          }
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <button
          disabled={busy}
          className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-1.5 disabled:opacity-50 cursor-pointer"
        >
          Apply Filters
        </button>
      </form>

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
            {(infData?.influencers || []).map((inf) => (
              <tr key={inf.id} className="border-t border-slate-100">
                <td className="p-3">
                  <div className="font-semibold">{inf.full_name}</div>
                  <div className="text-xs text-slate-500">
                    {inf.email} · {inf.phone}
                  </div>
                  <div className="text-xs text-slate-400">
                    {inf.city} · Status: {inf.status}
                  </div>
                </td>
                <td className="p-3 text-xs">
                  <div>IG: {inf.instagram_username || "—"}</div>
                  <div>YT: {inf.youtube_channel || "—"}</div>
                </td>
                <td className="p-3 text-xs">
                  <div className="font-semibold">
                    {inf.total_followers?.toLocaleString("en-IN")}
                  </div>
                  <div>{inf.niche}</div>
                  {inf.audience_authenticity_score !== undefined && (
                    <div
                      className={`mt-0.5 font-semibold ${
                        inf.fake_engagement_flag === "suspicious"
                          ? "text-red-600"
                          : inf.fake_engagement_flag === "review"
                            ? "text-amber-600"
                            : "text-emerald-600"
                      }`}
                    >
                      ER {inf.engagement_rate ?? 0}% · {inf.audience_authenticity_score}% auth ({inf.fake_engagement_flag})
                    </div>
                  )}
                </td>
                <td className="p-3 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${inf.sub_status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                  >
                    {inf.sub_status === "active" ? "Active ₹99" : "Free"}
                  </span>
                </td>
                <td className="p-3 text-xs">
                  <div className="font-semibold">
                    {inf.total_points || 0} pts (
                    {inf.current_medal_code || "BRONZE"})
                  </div>
                  <div>{inf.completed_campaigns || 0} completed</div>
                </td>
                <td className="p-3 text-xs">
                  {inf.referrals_count} ({inf.referral_code})
                </td>
                <td className="p-3 space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedInfId(inf.id)}
                    className="text-xs text-indigo-600 hover:underline cursor-pointer"
                  >
                    Manage
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onToggleStatus(
                        inf.id,
                        inf.status === "active" ? "suspended" : "active",
                      )
                    }
                    className={`text-xs hover:underline disabled:opacity-50 cursor-pointer ${inf.status === "active" ? "text-red-600" : "text-emerald-600"}`}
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
            <h3 className="font-bold text-lg">
              {selectedInf.full_name} — Notes, History &amp; Contact{" "}
              <span className="text-xs font-medium text-slate-500 capitalize">
                ({selectedInf.status})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setSelectedInfId(null)}
              className="text-xs text-slate-500 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="text-xs font-semibold text-slate-500 mb-2">
                Add Internal Admin Note
              </div>
              <div className="flex gap-2">
                <input
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Internal note..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!noteText.trim()) return;
                    if (await onSaveNote(selectedInf.id, noteText))
                      setNoteText("");
                  }}
                  className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
                >
                  Save Note
                </button>
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                {(infData?.notes || [])
                  .filter((n) => n.influencer_user_id === selectedInf.id)
                  .map((n) => (
                    <div key={n.id} className="bg-slate-50 p-2 rounded">
                      {n.note}
                    </div>
                  ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 mb-2">
                Contact Influencer (In-App Notification)
              </div>
              <div className="flex gap-2">
                <input
                  value={contactText}
                  onChange={(e) => setContactText(e.target.value)}
                  placeholder="Send message..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (!contactText.trim()) return;
                    if (await onSendMessage(selectedInf.id, contactText))
                      setContactText("");
                  }}
                  className="rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
                >
                  Send
                </button>
              </div>
              <div className="mt-3 text-xs font-semibold text-slate-500">
                Opportunity History
              </div>
              <div className="mt-1 space-y-1 text-xs">
                {(infData?.applications || [])
                  .filter((a) => a.influencer_user_id === selectedInf.id)
                  .map((a) => (
                    <div
                      key={a.id}
                      className="flex justify-between bg-slate-50 p-2 rounded"
                    >
                      <span>
                        {a.opportunity_title} ({a.brand_name})
                      </span>
                      <span className="font-medium">{a.stage}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BrandsTab({
  brands,
  busy,
  onCreateBrand,
}: {
  brands: BrandItem[];
  busy: boolean;
  onCreateBrand: (payload: typeof INITIAL_BRAND_FORM) => Promise<boolean>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_BRAND_FORM);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await onCreateBrand(form)) {
      setShowForm(false);
      setForm(INITIAL_BRAND_FORM);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">
          Brand &amp; Client CRM
        </h1>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
        >
          {showForm ? "Cancel" : "+ Add Brand"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={submit}
          className="rounded-xl bg-white border border-slate-200 p-5 grid gap-3 sm:grid-cols-3"
        >
          <input
            required
            placeholder="Brand Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Contact Person *"
            value={form.contactPerson}
            onChange={(e) =>
              setForm({ ...form, contactPerson: e.target.value })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="email"
            placeholder="Email *"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Phone *"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Industry *"
            value={form.industry}
            onChange={(e) => setForm({ ...form, industry: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Location *"
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Website"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            disabled={busy}
            className="rounded-lg bg-slate-900 text-white py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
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
                <td className="p-3 text-xs">
                  {b.contact_person} · {b.email} · {b.phone}
                </td>
                <td className="p-3 text-xs">
                  {b.industry} · {b.location}
                </td>
                <td className="p-3 font-semibold">{b.opportunities_count}</td>
                <td className="p-3 capitalize">{b.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OpportunitiesTab({
  brands,
  opps,
  busy,
  onCreateOpp,
  onSetStatus,
  onDelete,
}: {
  brands: BrandItem[];
  opps: AdminOpportunity[];
  busy: boolean;
  onCreateOpp: (payload: typeof INITIAL_OPP_FORM) => Promise<boolean>;
  onSetStatus: (id: number, status: "published" | "paused" | "closed") => void;
  onDelete: (id: number) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_OPP_FORM);

  const activeBrandId = form.brandId || (brands[0] ? String(brands[0].id) : "");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await onCreateOpp({ ...form, brandId: activeBrandId })) {
      setShowForm(false);
      setForm({ ...INITIAL_OPP_FORM, brandId: activeBrandId });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">
          Opportunity Management CRM
        </h1>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
        >
          {showForm ? "Cancel" : "+ Create Opportunity"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={submit}
          className="rounded-xl bg-white border border-slate-200 p-5 grid gap-3 sm:grid-cols-3"
        >
          <select
            required
            value={activeBrandId}
            onChange={(e) => setForm({ ...form, brandId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Brand *</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Opportunity Title *"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Platform (e.g. Instagram Reels) *"
            value={form.platform}
            onChange={(e) => setForm({ ...form, platform: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Niche *"
            value={form.niche}
            onChange={(e) => setForm({ ...form, niche: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Compensation (e.g. ₹20,000) *"
            value={form.compensation}
            onChange={(e) => setForm({ ...form, compensation: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Location *"
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="number"
            min={0}
            placeholder="Min Followers"
            value={form.minFollowers}
            onChange={(e) => setForm({ ...form, minFollowers: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="number"
            min={0}
            placeholder="Max Followers"
            value={form.maxFollowers}
            onChange={(e) => setForm({ ...form, maxFollowers: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="number"
            min={1}
            placeholder="Slots"
            value={form.slots}
            onChange={(e) => setForm({ ...form, slots: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="date"
            value={form.startDate}
            onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="date"
            value={form.deadline}
            onChange={(e) => setForm({ ...form, deadline: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="date"
            value={form.endDate}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Deliverables *"
            value={form.deliverables}
            onChange={(e) => setForm({ ...form, deliverables: e.target.value })}
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Eligibility *"
            value={form.eligibility}
            onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            required
            placeholder="Campaign Description *"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            disabled={busy}
            className="rounded-lg bg-slate-900 text-white py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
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
              <th className="p-3">
                Funnel (Views / Acc / Pass / Short / Sel / Comp / Rej)
              </th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {opps.map((o) => (
              <tr key={o.id} className="border-t border-slate-100">
                <td className="p-3">
                  <div className="font-semibold">{o.title}</div>
                  <div className="text-xs text-slate-500">
                    {o.brand_name} · {o.platform} · {o.niche}
                  </div>
                </td>
                <td className="p-3 text-xs">
                  <div className="font-semibold">{o.compensation}</div>
                  <div>Due {String(o.deadline).slice(0, 10)}</div>
                </td>
                <td className="p-3 text-xs font-mono">
                  {o.views_count} / {o.accepted_count} / {o.passed_count} /{" "}
                  {o.shortlisted_count} / {o.selected_count} /{" "}
                  {o.completed_count} / {o.rejected_count}
                </td>
                <td className="p-3 capitalize font-medium">{o.status}</td>
                <td className="p-3 space-x-2 text-xs">
                  {o.status !== "published" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSetStatus(o.id, "published")}
                      className="text-emerald-600 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Publish
                    </button>
                  )}
                  {o.status === "published" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSetStatus(o.id, "paused")}
                      className="text-amber-600 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Pause
                    </button>
                  )}
                  {o.status !== "closed" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSetStatus(o.id, "closed")}
                      className="text-slate-600 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Close
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDelete(o.id)}
                    className="text-red-600 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PipelineTab({
  pipeline,
  brands,
  opps,
  initialFilter,
  busy,
  onFilter,
  onMoveStage,
  onCompleteWithFeedback,
}: {
  pipeline: AdminPipelineData;
  brands: BrandItem[];
  opps: AdminOpportunity[];
  initialFilter: PipelineFilter;
  busy: boolean;
  onFilter: (filter: PipelineFilter) => void;
  onMoveStage: (appId: number, stage: string) => void;
  onCompleteWithFeedback: (appId: number) => void;
}) {
  const [pipeFilter, setPipeFilter] = useState<PipelineFilter>(initialFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900">
          CRM Kanban Pipeline
        </h1>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by brand"
            value={pipeFilter.brandId}
            onChange={(e) =>
              setPipeFilter({ ...pipeFilter, brandId: e.target.value })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by campaign"
            value={pipeFilter.opportunityId}
            onChange={(e) =>
              setPipeFilter({ ...pipeFilter, opportunityId: e.target.value })
            }
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Campaigns</option>
            {opps.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => onFilter(pipeFilter)}
            className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
          >
            Filter
          </button>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {pipeline.stages.map((stage) => {
          const isOppStage =
            stage === "New Opportunity" || stage === "Published";
          const oppCards = isOppStage
            ? pipeline.opportunityCards.filter(
                (o) => o.pipeline_stage === stage,
              )
            : [];
          const appCards = !isOppStage
            ? pipeline.applications.filter((a) => a.stage === stage)
            : [];
          const count = isOppStage ? oppCards.length : appCards.length;

          return (
            <div
              key={stage}
              className="w-72 shrink-0 rounded-xl bg-slate-200/70 p-3"
            >
              <div className="flex justify-between items-center mb-3">
                <span className="font-semibold text-xs text-slate-800">
                  {stage}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold">
                  {count}
                </span>
              </div>
              <div className="space-y-2.5">
                {isOppStage
                  ? oppCards.map((c) => (
                      <div
                        key={`opp-${c.id}`}
                        className="rounded-lg bg-white p-3 border border-slate-200 text-xs space-y-1"
                      >
                        <div className="font-bold text-slate-900">
                          {c.title}
                        </div>
                        <div className="text-slate-500">
                          {c.brand_name} · {c.status}
                        </div>
                      </div>
                    ))
                  : appCards.map((c) => (
                      <div
                        key={`app-${c.id}`}
                        className="rounded-lg bg-white p-3 border border-slate-200 text-xs space-y-2"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {c.influencer_name}
                          </div>
                          <div className="text-indigo-600 font-medium">
                            {c.opportunity_title}
                          </div>
                          <div className="text-slate-500">
                            {c.brand_name} · {c.current_medal_code}
                          </div>
                        </div>
                        {c.progress_note && (
                          <div className="bg-slate-50 p-1.5 rounded text-slate-600">
                            {c.progress_note}
                          </div>
                        )}
                        {c.feedback_rating && (
                          <div className="text-amber-700 font-medium">
                            Rating {c.feedback_rating}/5 · {c.feedback_comment}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1 pt-1">
                          <select
                            aria-label={`Move ${c.influencer_name} stage`}
                            disabled={busy}
                            value={c.stage}
                            onChange={(e) => {
                              if (e.target.value === "Completed")
                                onCompleteWithFeedback(c.id);
                              else onMoveStage(c.id, e.target.value);
                            }}
                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-50"
                          >
                            {pipeline.stages.slice(2).map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

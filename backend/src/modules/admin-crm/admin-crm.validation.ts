import { HttpError, parsePositiveInt, queryString, requireString } from "../../common/http.ts";
import {
  OPPORTUNITY_STATUSES,
  PIPELINE_STAGES,
  type OpportunityStatus,
  type PipelineStage,
} from "../../config/index.ts";

export interface BrandPayload {
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  industry: string;
  website: string;
  location: string;
  description: string;
  status: "active" | "inactive";
}

export interface OpportunityPayload {
  brandId: number;
  title: string;
  description: string;
  imageUrl: string;
  platform: string;
  niche: string;
  minFollowers: number;
  maxFollowers: number;
  location: string;
  deliverables: string;
  compensation: string;
  deadline: string;
  slots: number;
  eligibility: string;
  startDate: string;
  endDate: string;
  status: OpportunityStatus;
}

export function validateInfluencerFilters(query: Record<string, unknown>) {
  return {
    search: queryString(query.search).toLowerCase(),
    niche: queryString(query.niche).toLowerCase(),
    city: queryString(query.city).toLowerCase(),
    minFollowers: Math.max(0, Number(query.minFollowers) || 0),
  };
}

export function validateInfluencerStatus(raw: unknown): "active" | "suspended" {
  const status = (raw as { status?: unknown } | undefined)?.status;
  if (status !== "active" && status !== "suspended") {
    throw new HttpError(400, "Status must be 'active' or 'suspended'");
  }
  return status;
}

export function validateBrandPayload(raw: unknown): BrandPayload {
  const b = (raw || {}) as Record<string, unknown>;
  const status = String(b.status || "active");
  if (status !== "active" && status !== "inactive") {
    throw new HttpError(400, "Brand status must be 'active' or 'inactive'");
  }
  return {
    name: requireString(b.name, "Brand name"),
    contactPerson: requireString(b.contactPerson, "Contact person"),
    email: requireString(b.email, "Email"),
    phone: requireString(b.phone, "Phone"),
    industry: requireString(b.industry, "Industry"),
    website: String(b.website || "").trim(),
    location: requireString(b.location, "Location"),
    description: String(b.description || "").trim(),
    status,
  };
}

export function validateOpportunityPayload(raw: unknown): OpportunityPayload {
  const b = (raw || {}) as Record<string, unknown>;
  const brandId = parsePositiveInt(b.brandId, "brandId");
  const minFollowers = Number(b.minFollowers ?? 0);
  const maxFollowers = Number(b.maxFollowers ?? 1000000);
  const slots = Number(b.slots ?? 1);
  const status = String(b.status || "published") as OpportunityStatus;

  if (!Number.isInteger(minFollowers) || minFollowers < 0 || !Number.isInteger(maxFollowers) || maxFollowers < minFollowers) {
    throw new HttpError(400, "Follower range must be non-negative integers with max >= min");
  }
  if (!Number.isInteger(slots) || slots <= 0) throw new HttpError(400, "Slots must be a positive integer");
  if (!OPPORTUNITY_STATUSES.includes(status)) throw new HttpError(400, "Invalid opportunity status");

  return {
    brandId,
    title: requireString(b.title, "Title"),
    description: requireString(b.description, "Description"),
    imageUrl: String(b.imageUrl || "").trim(),
    platform: requireString(b.platform, "Platform"),
    niche: requireString(b.niche, "Niche"),
    minFollowers,
    maxFollowers,
    location: requireString(b.location, "Location"),
    deliverables: requireString(b.deliverables, "Deliverables"),
    compensation: requireString(b.compensation, "Compensation"),
    deadline: requireString(b.deadline, "Deadline"),
    slots,
    eligibility: requireString(b.eligibility, "Eligibility"),
    startDate: requireString(b.startDate, "Start date"),
    endDate: requireString(b.endDate, "End date"),
    status,
  };
}

export function validateOpportunityStatus(raw: unknown): OpportunityStatus {
  const status = (raw as { status?: OpportunityStatus } | undefined)?.status;
  if (!status || !OPPORTUNITY_STATUSES.includes(status)) {
    throw new HttpError(400, "Invalid opportunity status");
  }
  return status;
}

export function validatePipelineFilters(query: Record<string, unknown>) {
  return {
    brandId: queryString(query.brandId),
    opportunityId: queryString(query.opportunityId),
    status: queryString(query.status),
  };
}

export function validateUpdateApplication(raw: unknown) {
  const b = (raw || {}) as {
    stage?: string;
    assignedDeliverables?: string;
    progressNote?: string;
    rating?: number;
    feedbackComment?: string;
    metDeadline?: boolean;
    excellentFeedback?: boolean;
  };
  if (b.stage && !PIPELINE_STAGES.includes(b.stage as PipelineStage)) {
    throw new HttpError(400, "Invalid pipeline stage");
  }
  return {
    stage: b.stage as PipelineStage | undefined,
    assignedDeliverables: b.assignedDeliverables,
    progressNote: b.progressNote,
    rating: b.rating,
    feedbackComment: b.feedbackComment,
    metDeadline: b.metDeadline ?? true,
    excellentFeedback: b.excellentFeedback ?? false,
  };
}

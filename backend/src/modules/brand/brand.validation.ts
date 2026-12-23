import { z } from "zod";
import {
  optionalTrimmedString,
  parsePositiveInt,
  trimmedString,
} from "../../common/validation.ts";
import { MEDAL_CODES, OPPORTUNITY_STATUSES } from "../../config/index.ts";

const creatorFilterSchema = z.object({
  search: optionalTrimmedString.transform((v) => v.toLowerCase()),
  niche: optionalTrimmedString.transform((v) => v.toLowerCase()),
  city: optionalTrimmedString.transform((v) => v.toLowerCase()),
  medal: z.enum(["", ...MEDAL_CODES]).catch(""),
  minFollowers: z.coerce.number().nonnegative().catch(0),
  sortBy: z.enum(["overall", "followers", "completed", "rating"]).catch("overall"),
});

const brandOpportunitySchema = z
  .object({
    title: trimmedString("Title"),
    description: trimmedString("Description"),
    imageUrl: optionalTrimmedString,
    platform: trimmedString("Platform"),
    niche: trimmedString("Niche"),
    minFollowers: z.coerce
      .number()
      .int()
      .min(0, "Minimum followers must be >= 0")
      .default(0),
    maxFollowers: z.coerce
      .number()
      .int()
      .min(0, "Maximum followers must be >= 0")
      .default(1000000),
    location: trimmedString("Location"),
    deliverables: trimmedString("Deliverables"),
    compensation: trimmedString("Compensation"),
    deadline: trimmedString("Deadline"),
    slots: z.coerce
      .number()
      .int()
      .positive("Slots must be a positive integer")
      .default(1),
    eligibility: trimmedString("Eligibility"),
    startDate: trimmedString("Start date"),
    endDate: trimmedString("End date"),
    status: z
      .enum(OPPORTUNITY_STATUSES, { error: "Invalid opportunity status" })
      .default("published"),
  })
  .refine((v) => v.maxFollowers >= v.minFollowers, {
    message: "maxFollowers must be greater than or equal to minFollowers",
    path: ["maxFollowers"],
  });

const statusSchema = z.object({
  status: z.enum(OPPORTUNITY_STATUSES, { error: "Invalid opportunity status" }),
});

const inviteCreatorSchema = z.object({
  opportunityId: z.coerce
    .number({ error: "Valid opportunityId is required" })
    .int()
    .positive("Valid opportunityId is required"),
  note: optionalTrimmedString,
});

const BRAND_APPLICATION_STAGES = [
  "Applications Received",
  "Shortlisted",
  "Accepted",
  "In Progress",
  "Rejected / Cancelled",
] as const;

export const BRAND_CRM_STAGES = [
  "saved",
  "invited",
  "in_talks",
  "partnered",
  "archived",
] as const;

const brandCrmSchema = z.object({
  relationshipStage: z
    .enum(BRAND_CRM_STAGES, { error: "Invalid CRM relationship stage" })
    .default("saved"),
  note: optionalTrimmedString,
});

const brandUpdateApplicationSchema = z.object({
  stage: z
    .enum(BRAND_APPLICATION_STAGES, { error: "Invalid brand pipeline stage" })
    .optional(),
  assignedDeliverables: z
    .string()
    .optional()
    .transform((v) => v?.trim()),
  rating: z.coerce
    .number()
    .int("Rating must be between 1 and 5")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .optional(),
  feedbackComment: z
    .string()
    .optional()
    .transform((v) => v?.trim()),
});

export type BrandOpportunityInput = z.infer<typeof brandOpportunitySchema>;
export type BrandCrmInput = z.infer<typeof brandCrmSchema>;

export const validateCreatorFilters = (raw: unknown) =>
  creatorFilterSchema.parse(raw ?? {});
export const validateBrandOpportunity = (raw: unknown): BrandOpportunityInput =>
  brandOpportunitySchema.parse(raw ?? {});
export const validateBrandOpportunityStatus = (
  rawId: unknown,
  rawBody: unknown,
) => ({
  id: parsePositiveInt(rawId, "opportunity ID"),
  status: statusSchema.parse(rawBody ?? {}).status,
});
export const validateInviteCreator = (rawUserId: unknown, rawBody: unknown) => ({
  creatorUserId: parsePositiveInt(rawUserId, "creator user ID"),
  ...inviteCreatorSchema.parse(rawBody ?? {}),
});
export const validateBrandCreatorCrm = (rawUserId: unknown, rawBody: unknown) => ({
  creatorUserId: parsePositiveInt(rawUserId, "creator user ID"),
  ...brandCrmSchema.parse(rawBody ?? {}),
});
export const validateBrandUpdateApplication = (
  rawId: unknown,
  rawBody: unknown,
) => ({
  applicationId: parsePositiveInt(rawId, "application ID"),
  ...brandUpdateApplicationSchema.parse(rawBody ?? {}),
});

const trackingLinkSchema = z.object({
  opportunityId: z.coerce
    .number({ error: "Valid opportunityId is required" })
    .int()
    .positive("Valid opportunityId is required"),
  influencerUserId: z.coerce.number().int().positive().optional(),
  utmSource: trimmedString("UTM source").default("instagram"),
  utmMedium: trimmedString("UTM medium").default("creator_post"),
  utmCampaign: trimmedString("UTM campaign"),
  discountCode: trimmedString("Discount code").transform((v) =>
    v.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
  ),
});

const recordTrackingSchema = z.object({
  clicks: z.coerce.number().int().min(0).default(0),
  conversions: z.coerce.number().int().min(0).default(0),
  revenueRs: z.coerce.number().int().min(0).default(0),
});

const competitorAdSchema = z.object({
  competitorName: trimmedString("Competitor name"),
  platform: trimmedString("Platform"),
  niche: trimmedString("Niche"),
  campaignHook: trimmedString("Campaign hook"),
  estimatedSpendRs: z.coerce.number().int().min(0).default(0),
  estimatedReach: z.coerce.number().int().min(0).default(0),
  adUrl: optionalTrimmedString,
});

export type TrackingLinkInput = z.infer<typeof trackingLinkSchema>;
export type CompetitorAdInput = z.infer<typeof competitorAdSchema>;

export const validateRecommendationQuery = (rawQuery: unknown) => {
  const obj = (rawQuery ?? {}) as { opportunityId?: unknown };
  return parsePositiveInt(obj.opportunityId, "opportunityId");
};
export const validateCreateTrackingLink = (rawBody: unknown): TrackingLinkInput =>
  trackingLinkSchema.parse(rawBody ?? {});
export const validateRecordTracking = (rawId: unknown, rawBody: unknown) => ({
  id: parsePositiveInt(rawId, "tracking link ID"),
  ...recordTrackingSchema.parse(rawBody ?? {}),
});
export const validateCompetitorAd = (rawBody: unknown): CompetitorAdInput =>
  competitorAdSchema.parse(rawBody ?? {});
export const validateCompetitorId = (rawId: unknown) =>
  parsePositiveInt(rawId, "competitor ad ID");

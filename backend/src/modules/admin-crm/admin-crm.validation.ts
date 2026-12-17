import { z } from "zod";
import {
  optionalTrimmedString,
  trimmedString,
} from "../../common/validation.ts";
import { OPPORTUNITY_STATUSES, PIPELINE_STAGES } from "../../config/index.ts";

const influencerFiltersSchema = z.object({
  search: optionalTrimmedString.transform((v) => v.toLowerCase()),
  niche: optionalTrimmedString.transform((v) => v.toLowerCase()),
  city: optionalTrimmedString.transform((v) => v.toLowerCase()),
  minFollowers: z.coerce.number().nonnegative().catch(0),
});

const influencerStatusSchema = z.object({
  status: z.enum(["active", "suspended"], {
    error: "Status must be 'active' or 'suspended'",
  }),
});

const noteSchema = z.object({ note: trimmedString("Note") });
const contactSchema = z.object({ message: trimmedString("Message") });

const brandSchema = z.object({
  name: trimmedString("Brand name"),
  contactPerson: trimmedString("Contact person"),
  email: trimmedString("Email").pipe(z.email("Valid brand email is required")),
  phone: trimmedString("Phone"),
  industry: trimmedString("Industry"),
  website: optionalTrimmedString,
  location: trimmedString("Location"),
  description: optionalTrimmedString,
  status: z
    .enum(["active", "inactive"], {
      error: "Brand status must be 'active' or 'inactive'",
    })
    .default("active"),
});

const opportunitySchema = z
  .object({
    brandId: z.coerce
      .number({ error: "Valid brandId is required" })
      .int()
      .positive("Valid brandId is required"),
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

const opportunityStatusSchema = z.object({
  status: z.enum(OPPORTUNITY_STATUSES, { error: "Invalid opportunity status" }),
});

const optionalPositiveIntFilter = z
  .string()
  .optional()
  .transform((v) => v?.trim() ?? "")
  .pipe(
    z.union([
      z.literal("").transform(() => null),
      z
        .string()
        .regex(/^\d+$/, "Filter ID must be a positive integer")
        .transform(Number)
        .refine(
          (n) => Number.isSafeInteger(n) && n > 0,
          "Filter ID must be a positive integer",
        ),
    ]),
  );

const pipelineFiltersSchema = z.object({
  brandId: optionalPositiveIntFilter,
  opportunityId: optionalPositiveIntFilter,
  status: optionalTrimmedString,
});

const updateApplicationSchema = z.object({
  stage: z
    .enum(PIPELINE_STAGES, { error: "Invalid pipeline stage" })
    .optional(),
  assignedDeliverables: z.string().trim().optional(),
  progressNote: z.string().trim().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  feedbackComment: z.string().trim().optional(),
  metDeadline: z.boolean().default(true),
  excellentFeedback: z.boolean().default(false),
});

export type BrandPayload = z.infer<typeof brandSchema>;
export type OpportunityPayload = z.infer<typeof opportunitySchema>;

export const validateInfluencerFilters = (q: unknown) =>
  influencerFiltersSchema.parse(q ?? {});
export const validateInfluencerStatus = (b: unknown) =>
  influencerStatusSchema.parse(b ?? {}).status;
export const validateNote = (b: unknown) => noteSchema.parse(b ?? {}).note;
export const validateContactMessage = (b: unknown) =>
  contactSchema.parse(b ?? {}).message;
export const validateBrandPayload = (b: unknown): BrandPayload =>
  brandSchema.parse(b ?? {});
export const validateOpportunityPayload = (b: unknown): OpportunityPayload =>
  opportunitySchema.parse(b ?? {});
export const validateOpportunityStatus = (b: unknown) =>
  opportunityStatusSchema.parse(b ?? {}).status;
export const validatePipelineFilters = (q: unknown) =>
  pipelineFiltersSchema.parse(q ?? {});
export const validateUpdateApplication = (b: unknown) =>
  updateApplicationSchema.parse(b ?? {});

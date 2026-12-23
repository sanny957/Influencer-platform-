import { z } from "zod";
import { parsePositiveInt, trimmedString } from "../../common/validation.ts";

export type OpportunityDecision = "accepted" | "passed";

const respondSchema = z.object({
  decision: z.enum(["accepted", "passed"], {
    error: "Decision must be 'accepted' or 'passed'",
  }),
});

const requestCompletionSchema = z.object({
  note: z
    .string()
    .optional()
    .transform((v) => v?.trim() || "Deliverables submitted for review."),
});

const socialSyncSchema = z.object({
  platform: z.enum(["Instagram", "YouTube"], {
    error: "Platform must be 'Instagram' or 'YouTube'",
  }),
  handle: trimmedString("Social handle"),
  followers: z.coerce.number().int().min(0).default(15000),
  avgLikes: z.coerce.number().int().min(0).default(480),
  avgComments: z.coerce.number().int().min(0).default(24),
});

export type SocialSyncInput = z.infer<typeof socialSyncSchema>;

export function validateSocialSync(rawBody: unknown): SocialSyncInput {
  return socialSyncSchema.parse(rawBody ?? {});
}

export function validateRespondOpportunity(rawId: unknown, rawBody: unknown) {
  const opportunityId = parsePositiveInt(rawId, "opportunity ID");
  const { decision } = respondSchema.parse(rawBody ?? {});
  return { opportunityId, decision };
}

export function validateRequestCompletion(rawId: unknown, rawBody: unknown) {
  const applicationId = parsePositiveInt(rawId, "application ID");
  const { note } = requestCompletionSchema.parse(rawBody ?? {});
  return { applicationId, note };
}

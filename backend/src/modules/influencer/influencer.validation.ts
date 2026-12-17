import { z } from "zod";
import { parsePositiveInt } from "../../common/validation.ts";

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

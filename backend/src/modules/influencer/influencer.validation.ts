import { HttpError, parsePositiveInt } from "../../common/http.ts";

export type OpportunityDecision = "accepted" | "passed";

export function validateRespondOpportunity(rawId: unknown, rawBody: unknown) {
  const opportunityId = parsePositiveInt(rawId, "opportunity ID");
  const decision = (rawBody as { decision?: unknown } | undefined)?.decision;
  if (decision !== "accepted" && decision !== "passed") {
    throw new HttpError(400, "Decision must be 'accepted' or 'passed'");
  }
  return { opportunityId, decision: decision as OpportunityDecision };
}

export function validateRequestCompletion(rawId: unknown, rawBody: unknown) {
  const applicationId = parsePositiveInt(rawId, "application ID");
  const note = String(
    (rawBody as { note?: unknown } | undefined)?.note || "Deliverables submitted for review."
  ).trim();
  return { applicationId, note };
}

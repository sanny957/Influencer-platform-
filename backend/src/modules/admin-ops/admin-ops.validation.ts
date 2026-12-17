import { HttpError, parseDateParam } from "../../common/http.ts";
import { MEDAL_CODES, type MedalCode } from "../../config/index.ts";

export function validateGamificationUpdate(raw: unknown) {
  const b = (raw || {}) as {
    medals?: Array<{ code?: unknown; min_points?: unknown }>;
    rules?: Array<{ rule_key?: unknown; points?: unknown }>;
  };

  const medals = (Array.isArray(b.medals) ? b.medals : [])
    .filter((m) => MEDAL_CODES.includes(m.code as MedalCode) && Number.isInteger(Number(m.min_points)))
    .map((m) => ({ code: m.code as MedalCode, min_points: Math.max(0, Number(m.min_points)) }));

  const rules = (Array.isArray(b.rules) ? b.rules : [])
    .filter((r) => typeof r.rule_key === "string" && r.rule_key && Number.isInteger(Number(r.points)))
    .map((r) => ({ rule_key: r.rule_key as string, points: Number(r.points) }));

  return { medals, rules };
}

export function validateReferralAction(raw: unknown) {
  const b = (raw || {}) as { action?: unknown; payoutReference?: string };
  if (b.action !== "approve" && b.action !== "pay" && b.action !== "reject") {
    throw new HttpError(400, "Action must be approve, pay, or reject");
  }
  return {
    action: b.action as "approve" | "pay" | "reject",
    payoutReference: String(b.payoutReference || ""),
  };
}

export const validateDateRange = (query: Record<string, unknown>) => ({
  from: parseDateParam(query.from, "2000-01-01"),
  to: parseDateParam(query.to, "2099-12-31"),
});

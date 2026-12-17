import { z } from "zod";
import {
  isoDateSchema,
  optionalTrimmedString,
  parseSchema,
  trimmedString,
} from "../../common/http.ts";
import { MEDAL_CODES } from "../../config/index.ts";

const gamificationUpdateSchema = z.object({
  medals: z
    .array(
      z.object({
        code: z.enum(MEDAL_CODES),
        min_points: z.coerce
          .number()
          .int()
          .min(0, "Medal min_points must be >= 0"),
      }),
    )
    .default([]),
  rules: z
    .array(
      z.object({
        rule_key: trimmedString("Rule key"),
        points: z.coerce.number().int("Rule points must be an integer"),
      }),
    )
    .default([]),
});

const referralActionSchema = z.object({
  action: z.enum(["approve", "pay", "reject"], {
    error: "Action must be approve, pay, or reject",
  }),
  payoutReference: optionalTrimmedString,
});

const dateRangeSchema = z.object({
  from: isoDateSchema.default("2000-01-01"),
  to: isoDateSchema.default("2099-12-31"),
});

export const validateGamificationUpdate = (b: unknown) =>
  parseSchema(gamificationUpdateSchema, b ?? {});
export const validateReferralAction = (b: unknown) =>
  parseSchema(referralActionSchema, b ?? {});
export const validateDateRange = (q: unknown) => {
  const raw = (q ?? {}) as Record<string, unknown>;
  return parseSchema(dateRangeSchema, {
    from:
      typeof raw.from === "string" && raw.from.trim() ? raw.from : undefined,
    to: typeof raw.to === "string" && raw.to.trim() ? raw.to : undefined,
  });
};

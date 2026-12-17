import { z } from "zod";

export const SUBSCRIPTION_PRICE_RS = 99;
export const SUBSCRIPTION_DAYS = 30;
export const REFERRAL_REWARD_RS = 100;
export const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;

export const MEDAL_CODES = ["BRONZE", "SILVER", "GOLD"] as const;
export type MedalCode = (typeof MEDAL_CODES)[number];

export const MEDAL_RANK: Record<MedalCode, number> = {
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
};

export const OPPORTUNITY_STATUSES = [
  "draft",
  "published",
  "paused",
  "closed",
] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export const PIPELINE_STAGES = [
  "New Opportunity",
  "Published",
  "Applications Received",
  "Shortlisted",
  "Accepted",
  "In Progress",
  "Completed",
  "Rejected / Cancelled",
] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

const emptyToNull = (v: string | undefined) => {
  const trimmed = v?.trim();
  return trimmed ? trimmed : null;
};

const optionalTrimmed = z.string().optional().transform(emptyToNull);

const razorpayEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    RAZORPAY_KEY_ID: optionalTrimmed,
    RAZORPAY_KEY_SECRET: optionalTrimmed,
    RAZORPAY_WEBHOOK_SECRET: optionalTrimmed,
  })
  .superRefine((val, ctx) => {
    if (Boolean(val.RAZORPAY_KEY_ID) !== Boolean(val.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["RAZORPAY_KEY_ID"],
        message:
          "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must both be set together",
      });
    }
    if (
      val.NODE_ENV === "production" &&
      val.RAZORPAY_KEY_ID &&
      !val.RAZORPAY_WEBHOOK_SECRET
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["RAZORPAY_WEBHOOK_SECRET"],
        message:
          "RAZORPAY_WEBHOOK_SECRET is required in production when Razorpay is enabled",
      });
    }
  });

const envSchema = razorpayEnvSchema
  .extend({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    JWT_SECRET: z.string().trim().optional(),
    DATABASE_URL: optionalTrimmed.refine(
      (v) => !v || /^postgres(ql)?:\/\//i.test(v),
      "DATABASE_URL must be a valid postgres:// or postgresql:// connection string",
    ),
    PGDATA_DIR: optionalTrimmed,
    SUBSCRIPTION_PRICE_RS: z.coerce
      .number()
      .int()
      .refine(
        (v) => v === SUBSCRIPTION_PRICE_RS,
        `SUBSCRIPTION_PRICE_RS must remain ${SUBSCRIPTION_PRICE_RS} to match DB constraints`,
      )
      .default(SUBSCRIPTION_PRICE_RS),
    REFERRAL_REWARD_RS: z.coerce
      .number()
      .int()
      .refine(
        (v) => v === REFERRAL_REWARD_RS,
        `REFERRAL_REWARD_RS must remain ${REFERRAL_REWARD_RS} to match DB constraints`,
      )
      .default(REFERRAL_REWARD_RS),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === "production") {
      if (
        !val.JWT_SECRET ||
        val.JWT_SECRET.length < 16 ||
        val.JWT_SECRET === "change-this-in-production-to-a-long-random-secret"
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["JWT_SECRET"],
          message:
            "JWT_SECRET must be at least 16 characters and not the example placeholder in production",
        });
      }
    }
  })
  .transform((val) => ({
    ...val,
    JWT_SECRET: val.JWT_SECRET || "dev-influencer-platform-secret-change-me",
  }));

export type EnvConfig = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): EnvConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

// Fail fast on startup when configuration is invalid.
export const env = parseEnv();
export const PORT = env.PORT;

export const getJwtSecret = (): string => env.JWT_SECRET;

export function getRazorpayConfig(raw: NodeJS.ProcessEnv = process.env) {
  const parsed = razorpayEnvSchema.parse(raw);
  return {
    keyId: parsed.RAZORPAY_KEY_ID,
    keySecret: parsed.RAZORPAY_KEY_SECRET,
    webhookSecret: parsed.RAZORPAY_WEBHOOK_SECRET,
    isDemo: !(parsed.RAZORPAY_KEY_ID && parsed.RAZORPAY_KEY_SECRET),
  };
}

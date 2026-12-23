import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = path.resolve(__dirname, "../../../.env");
if (fs.existsSync(ROOT_ENV_PATH)) {
  process.loadEnvFile(ROOT_ENV_PATH);
}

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

export interface RazorpayConfig {
  keyId: string | null;
  keySecret: string | null;
  webhookSecret: string | null;
  isDemo: boolean;
}

const emptyToNull = (v: string | undefined) => {
  const trimmed = v?.trim();
  return trimmed ? trimmed : null;
};

const optionalTrimmed = z.string().optional().transform(emptyToNull);

const TRUST_PROXY_PRESETS = new Set(["loopback", "linklocal", "uniquelocal"]);

function parseTrustProxy(raw: string | undefined): boolean | number | string {
  const val = (raw ?? "false").trim();
  if (!val || val === "false") return false;
  if (val === "true") return true;
  if (/^\d+$/.test(val)) return Number(val);
  if (TRUST_PROXY_PRESETS.has(val) || /^[\da-fA-F.:/,]+$/.test(val)) return val;
  throw new Error(
    "TRUST_PROXY must be 'true', 'false', a hop count, or a valid IP/CIDR/preset",
  );
}

function parseCorsOrigins(raw: string | undefined, nodeEnv: string): string[] {
  const items = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const item of items) {
    if (item === "*") {
      if (nodeEnv === "production") {
        throw new Error("CORS_ORIGIN cannot be '*' in production");
      }
      continue;
    }
    let parsed: URL;
    try {
      parsed = new URL(item);
    } catch {
      throw new Error(`CORS_ORIGIN entry "${item}" is not a valid URL`);
    }
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.origin !== item
    ) {
      throw new Error(
        `CORS_ORIGIN entry "${item}" must be an exact http(s) origin without trailing slash or path`,
      );
    }
  }
  return items;
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .optional(),
    JWT_SECRET: z.string().trim().optional(),
    DATABASE_URL: optionalTrimmed.refine(
      (v) => !v || /^mysql2?:\/\//i.test(v),
      "DATABASE_URL must be a valid mysql:// connection string",
    ),
    CORS_ORIGIN: z.string().optional(),
    TRUST_PROXY: z.string().optional(),
    RAZORPAY_KEY_ID: optionalTrimmed,
    RAZORPAY_KEY_SECRET: optionalTrimmed,
    RAZORPAY_WEBHOOK_SECRET: optionalTrimmed,
    FIREBASE_PROJECT_ID: optionalTrimmed,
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
  .transform((val, ctx) => {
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
    if (
      val.NODE_ENV === "production" &&
      (!val.JWT_SECRET ||
        val.JWT_SECRET.length < 16 ||
        val.JWT_SECRET === "change-this-in-production-to-a-long-random-secret")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET must be at least 16 characters and not the example placeholder in production",
      });
    }

    let corsOrigins: string[] = [];
    try {
      corsOrigins = parseCorsOrigins(val.CORS_ORIGIN, val.NODE_ENV);
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        path: ["CORS_ORIGIN"],
        message: err instanceof Error ? err.message : "Invalid CORS_ORIGIN",
      });
    }

    let trustProxy: boolean | number | string = false;
    try {
      trustProxy = parseTrustProxy(val.TRUST_PROXY);
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUST_PROXY"],
        message: err instanceof Error ? err.message : "Invalid TRUST_PROXY",
      });
    }

    return {
      ...val,
      DATABASE_URL:
        val.DATABASE_URL ?? "mysql://root:root@localhost:3306/influencer_platform",
      LOG_LEVEL: val.LOG_LEVEL ?? (val.NODE_ENV === "test" ? "silent" : "info"),
      JWT_SECRET: val.JWT_SECRET || "dev-influencer-platform-secret-change-me",
      CORS_ORIGINS: corsOrigins,
      TRUST_PROXY: trustProxy,
      RAZORPAY: {
        keyId: val.RAZORPAY_KEY_ID,
        keySecret: val.RAZORPAY_KEY_SECRET,
        webhookSecret: val.RAZORPAY_WEBHOOK_SECRET,
        isDemo: !(val.RAZORPAY_KEY_ID && val.RAZORPAY_KEY_SECRET),
      } satisfies RazorpayConfig,
    };
  });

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

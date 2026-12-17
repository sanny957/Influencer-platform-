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

export const PORT = Number(process.env.PORT || 4000);

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET environment variable is required in production",
    );
  }
  return "dev-influencer-platform-secret-change-me";
}

export function getRazorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID || null;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || null;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || null;
  return { keyId, keySecret, webhookSecret, isDemo: !(keyId && keySecret) };
}

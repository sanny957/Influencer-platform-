import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import {
  REFERRAL_REWARD_RS,
  SUBSCRIPTION_PRICE_RS,
  env,
  type RazorpayConfig,
} from "./config/index.ts";
import { makeAuthMiddleware } from "./middlewares/auth.ts";
import { globalErrorHandler } from "./middlewares/error.ts";
import { requestLogger } from "./middlewares/logger.ts";
import { notFoundHandler } from "./middlewares/not-found.ts";
import {
  corsMiddleware,
  helmetMiddleware,
  originValidationMiddleware,
} from "./middlewares/security.ts";
import { createAdminCrmRoutes } from "./modules/admin-crm/admin-crm.route.ts";
import { createAdminOpsRoutes } from "./modules/admin-ops/admin-ops.route.ts";
import { createAuthRoutes } from "./modules/auth/auth.route.ts";
import { createInfluencerRoutes } from "./modules/influencer/influencer.route.ts";
import { createSubscriptionsRoutes } from "./modules/subscriptions/subscriptions.route.ts";
import type { DbClient } from "./types/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../../frontend/dist");

export interface CreateAppOptions {
  razorpay?: Partial<RazorpayConfig>;
}

export function createApp(
  db: DbClient,
  options: CreateAppOptions = {},
): Express {
  const app = express();
  const razorpay: RazorpayConfig = {
    ...env.RAZORPAY,
    ...options.razorpay,
    isDemo:
      options.razorpay?.isDemo ??
      !(
        (options.razorpay?.keyId ?? env.RAZORPAY.keyId) &&
        (options.razorpay?.keySecret ?? env.RAZORPAY.keySecret)
      ),
  };

  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(requestLogger);
  app.use("/api", originValidationMiddleware);

  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf.toString("utf8");
      },
    }),
  );

  // Public landing stats endpoint (counts only, no private details)
  app.get("/api/public/summary", async (_req, res) => {
    const [{ rows: opp }, { rows: inf }, { rows: br }] = await Promise.all([
      db.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM opportunities WHERE status = 'published'",
      ),
      db.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'influencer'",
      ),
      db.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM brands WHERE status = 'active'",
      ),
    ]);
    res.json({
      publishedOpportunities: opp[0].cnt,
      registeredInfluencers: inf[0].cnt,
      activeBrands: br[0].cnt,
      subscriptionPriceRs: SUBSCRIPTION_PRICE_RS,
      referralRewardRs: REFERRAL_REWARD_RS,
    });
  });

  app.get("/api/health", (_req, res) =>
    res.json({ ok: true, dbMode: db.mode }),
  );

  const requireAuth = makeAuthMiddleware(db);
  app.use("/api/auth", createAuthRoutes(db, requireAuth));
  app.use(
    "/api/subscriptions",
    createSubscriptionsRoutes(db, requireAuth, razorpay),
  );
  app.use("/api/influencer", createInfluencerRoutes(db, requireAuth));
  app.use("/api/admin", createAdminCrmRoutes(db, requireAuth));
  app.use("/api/admin", createAdminOpsRoutes(db, requireAuth));

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(DIST_DIR, "index.html"));
    });
  }

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

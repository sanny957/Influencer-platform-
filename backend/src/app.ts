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
import {
  createFirebaseTokenVerifier,
  type FirebaseTokenVerifier,
} from "./lib/firebase.ts";
import { makeAuthMiddleware } from "./middlewares/auth.ts";
import { globalErrorHandler } from "./middlewares/error.ts";
import { requestLogger } from "./middlewares/logger.ts";
import { notFoundHandler } from "./middlewares/not-found.ts";
import {
  corsMiddleware,
  createApiRateLimiter,
  createAuthRateLimiter,
  helmetMiddleware,
  originValidationMiddleware,
} from "./middlewares/security.ts";
import { createAdminCrmRoutes } from "./modules/admin-crm/admin-crm.route.ts";
import { createAdminOpsRoutes } from "./modules/admin-ops/admin-ops.route.ts";
import { createAuthRoutes } from "./modules/auth/auth.route.ts";
import { createBrandRoutes } from "./modules/brand/brand.route.ts";
import { createInfluencerRoutes } from "./modules/influencer/influencer.route.ts";
import { createSubscriptionsRoutes } from "./modules/subscriptions/subscriptions.route.ts";
import type { DbClient } from "./types/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../../frontend/dist");
const ADMIN_DIST_DIR = path.resolve(__dirname, "../../admin-frontend/dist");

export function isAdminSubdomainHost(hostHeader: string | undefined): boolean {
  const host = (hostHeader ?? "").split(":")[0].trim().toLowerCase();
  return host === "admin" || host.startsWith("admin.");
}

function createSpaBundle(distDir: string) {
  if (!fs.existsSync(distDir)) return null;
  const assetsDir = path.join(distDir, "assets");
  const serveStatic = express.static(distDir, {
    setHeaders: (res, filePath) => {
      if (filePath.startsWith(assetsDir)) {
        res.setHeader(
          "Cache-Control",
          "public, max-age=31536000, immutable",
        );
      } else if (path.basename(filePath) === "index.html") {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  });
  return { serveStatic, indexPath: path.join(distDir, "index.html") };
}

export interface CreateAppOptions {
  authRateLimit?: number;
  razorpay?: Partial<RazorpayConfig>;
  firebase?: {
    projectId?: string | null;
    verifyIdToken?: FirebaseTokenVerifier;
  };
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
  app.use("/api", createApiRateLimiter());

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
        "SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM opportunities WHERE status = 'published'",
      ),
      db.query<{ cnt: number }>(
        "SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM users WHERE role = 'influencer'",
      ),
      db.query<{ cnt: number }>(
        "SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM brands WHERE status = 'active'",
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

  app.get("/api/public/track/:code", async (req, res) => {
    const code = String(req.params.code || "").trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: "Tracking code is required" });
      return;
    }
    const updateRes = await db.query(
      "UPDATE campaign_tracking_links SET clicks = clicks + 1 WHERE discount_code = ?",
      [code],
    );
    if (!updateRes.rowCount) {
      res.status(404).json({ error: "Tracking code not found" });
      return;
    }
    const { rows } = await db.query<{
      discount_code: string;
      clicks: number;
      utm_campaign: string;
      utm_source: string;
    }>(
      "SELECT discount_code, clicks, utm_campaign, utm_source FROM campaign_tracking_links WHERE discount_code = ?",
      [code],
    );
    res.json({ ok: true, link: rows[0] });
  });

  app.get("/api/health", async (_req, res) => {
    try {
      await db.query("SELECT 1");
      res.json({ ok: true, dbMode: db.mode });
    } catch {
      res.status(503).json({ ok: false, dbMode: db.mode });
    }
  });

  const verifyFirebaseToken =
    options.firebase?.verifyIdToken ??
    createFirebaseTokenVerifier(
      options.firebase?.projectId !== undefined
        ? options.firebase.projectId
        : env.FIREBASE_PROJECT_ID,
    );

  const requireAuth = makeAuthMiddleware(db);
  app.use(
    "/api/auth",
    createAuthRoutes(
      db,
      requireAuth,
      verifyFirebaseToken,
      createAuthRateLimiter(options.authRateLimit),
    ),
  );
  app.use(
    "/api/subscriptions",
    createSubscriptionsRoutes(db, requireAuth, razorpay),
  );
  app.use("/api/influencer", createInfluencerRoutes(db, requireAuth));
  app.use("/api/brand", createBrandRoutes(db, requireAuth));
  app.use("/api/admin", createAdminCrmRoutes(db, requireAuth));
  app.use("/api/admin", createAdminOpsRoutes(db, requireAuth));

  const frontBundle = createSpaBundle(DIST_DIR);
  const adminBundle = createSpaBundle(ADMIN_DIST_DIR);

  if (frontBundle || adminBundle) {
    app.use((req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      const wantsAdmin = isAdminSubdomainHost(req.get("host"));
      const bundle = wantsAdmin ? adminBundle : frontBundle;
      if (!bundle) {
        next();
        return;
      }
      bundle.serveStatic(req, res, () => {
        if (req.method !== "GET") {
          next();
          return;
        }
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(bundle.indexPath);
      });
    });
  }

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import { makeAuthMiddleware } from "./auth.ts";
import { createAuthRouter } from "./routes/auth.ts";
import { createSubscriptionsRouter } from "./routes/subscriptions.ts";
import { createInfluencerRouter } from "./routes/influencer.ts";
import { createAdminRouter } from "./routes/admin.ts";
import type { DbClient } from "./types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../../frontend/dist");

export function createApp(db: DbClient): Express {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    );
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });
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
    const { rows: opp } = await db.query<{ cnt: number }>(
      "SELECT COUNT(*)::int AS cnt FROM opportunities WHERE status = 'published'",
    );
    const { rows: inf } = await db.query<{ cnt: number }>(
      "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'influencer'",
    );
    const { rows: br } = await db.query<{ cnt: number }>(
      "SELECT COUNT(*)::int AS cnt FROM brands WHERE status = 'active'",
    );
    res.json({
      publishedOpportunities: opp[0].cnt,
      registeredInfluencers: inf[0].cnt,
      activeBrands: br[0].cnt,
      subscriptionPriceRs: 99,
      referralRewardRs: 100,
    });
  });

  app.get("/api/health", (_req, res) =>
    res.json({ ok: true, dbMode: db.mode }),
  );

  const requireAuth = makeAuthMiddleware(db);
  app.use("/api/auth", createAuthRouter(db, requireAuth));
  app.use("/api/subscriptions", createSubscriptionsRouter(db, requireAuth));
  app.use("/api/influencer", createInfluencerRouter(db, requireAuth));
  app.use("/api/admin", createAdminRouter(db, requireAuth));

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(DIST_DIR, "index.html"));
    });
  }

  return app;
}

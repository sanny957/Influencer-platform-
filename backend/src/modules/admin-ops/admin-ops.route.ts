import { Router, type RequestHandler } from "express";
import { parsePositiveInt } from "../../common/http.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  exportRevenueCsv,
  getAdminOverview,
  getReports,
  handleReferralAction,
  updateGamification,
} from "./admin-ops.service.ts";
import {
  validateDateRange,
  validateGamificationUpdate,
  validateReferralAction,
} from "./admin-ops.validation.ts";

export function createAdminOpsRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireRole("admin"));

  router.get("/overview", async (req, res) => {
    res.json(await getAdminOverview(db, req.user!.id));
  });

  router.get("/gamification", async (_req, res) => {
    const [{ rows: medals }, { rows: rules }] = await Promise.all([
      db.query("SELECT * FROM medals ORDER BY rank_order ASC"),
      db.query("SELECT * FROM points_rules ORDER BY rule_key ASC"),
    ]);
    res.json({ medals, rules });
  });

  router.put("/gamification", async (req, res) => {
    const { medals, rules } = validateGamificationUpdate(req.body);
    res.json(await updateGamification(db, req.user!.id, medals, rules));
  });

  router.get("/referrals", async (_req, res) => {
    const { rows } = await db.query(
      `SELECT r.id AS referral_id, r.referral_code, r.status AS referral_status, r.created_at,
              ref_p.full_name AS referrer_name, ref_u.email AS referrer_email,
              ed_p.full_name AS referred_name, ed_u.email AS referred_email,
              rr.id AS reward_id, rr.amount_rs, rr.status AS reward_status, rr.payout_reference, rr.paid_at
       FROM referrals r
       JOIN users ref_u ON ref_u.id = r.referrer_user_id
       JOIN influencer_profiles ref_p ON ref_p.user_id = r.referrer_user_id
       JOIN users ed_u ON ed_u.id = r.referred_user_id
       JOIN influencer_profiles ed_p ON ed_p.user_id = r.referred_user_id
       LEFT JOIN referral_rewards rr ON rr.referral_id = r.id
       ORDER BY r.created_at DESC`,
    );
    res.json({ referrals: rows });
  });

  router.patch("/referrals/rewards/:id", async (req, res) => {
    const rewardId = parsePositiveInt(req.params.id, "reward ID");
    const { action, payoutReference } = validateReferralAction(req.body);
    res.json(
      await handleReferralAction(
        db,
        req.user!.id,
        rewardId,
        action,
        payoutReference,
      ),
    );
  });

  router.get("/reports", async (req, res) => {
    const { from, to } = validateDateRange(req.query);
    res.json(await getReports(db, from, to));
  });

  router.get("/reports/export", async (req, res) => {
    const { from, to } = validateDateRange(req.query);
    const csv = await exportRevenueCsv(db, from, to);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="platform-revenue-report.csv"',
    );
    res.send(csv);
  });

  router.post("/notifications/read-all", async (req, res) => {
    await db.query(
      "UPDATE notifications SET is_read = TRUE WHERE user_id = $1",
      [req.user!.id],
    );
    res.json({ ok: true });
  });

  return router;
}

import { Router, type RequestHandler } from "express";
import { markNotificationsRead } from "../../common/domain.ts";
import { parsePositiveInt } from "../../common/validation.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  buildAdminPdfReport,
  exportRevenueCsv,
  getAdminOverview,
  getGamification,
  getReports,
  handleReferralAction,
  listReferrals,
  triggerAlertSweep,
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
    res.json(await getGamification(db));
  });

  router.put("/gamification", async (req, res) => {
    const { medals, rules } = validateGamificationUpdate(req.body);
    res.json(await updateGamification(db, req.user!.id, medals, rules));
  });

  router.get("/referrals", async (_req, res) => {
    res.json(await listReferrals(db));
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

  router.get("/reports/pdf", async (req, res) => {
    const { from, to } = validateDateRange(req.query);
    const pdf = await buildAdminPdfReport(db, from, to);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="platform-executive-report.pdf"',
    );
    res.send(pdf);
  });

  router.post("/alerts/run", async (_req, res) => {
    res.json(await triggerAlertSweep(db));
  });

  router.post("/notifications/read-all", async (req, res) => {
    await markNotificationsRead(db, req.user!.id);
    res.json({ ok: true });
  });

  return router;
}

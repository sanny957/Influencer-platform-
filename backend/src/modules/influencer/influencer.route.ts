import { Router, type RequestHandler } from "express";
import { markNotificationsRead } from "../../common/domain.ts";
import { parsePositiveInt } from "../../common/validation.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  getInfluencerDashboard,
  getInfluencerReferrals,
  listInfluencerOpportunities,
  requestCompletion,
  respondToOpportunity,
  syncSocialAccount,
} from "./influencer.service.ts";
import {
  validateRequestCompletion,
  validateRespondOpportunity,
  validateSocialSync,
} from "./influencer.validation.ts";

export function createInfluencerRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireRole("influencer"));

  router.get("/opportunities", async (req, res) => {
    res.json(await listInfluencerOpportunities(db, req.user!.id));
  });

  router.post("/opportunities/:id/respond", async (req, res) => {
    const { opportunityId, decision } = validateRespondOpportunity(
      req.params.id,
      req.body,
    );
    res
      .status(201)
      .json(
        await respondToOpportunity(db, req.user!.id, opportunityId, decision),
      );
  });

  router.post("/applications/:id/request-completion", async (req, res) => {
    const { applicationId, note } = validateRequestCompletion(
      req.params.id,
      req.body,
    );
    res.json(await requestCompletion(db, req.user!.id, applicationId, note));
  });

  router.get("/dashboard", async (req, res) => {
    res.json(await getInfluencerDashboard(db, req.user!.id));
  });

  router.get("/referrals", async (req, res) => {
    res.json(await getInfluencerReferrals(db, req.user!.id));
  });

  router.post("/social-sync", async (req, res) => {
    res.json(
      await syncSocialAccount(db, req.user!.id, validateSocialSync(req.body)),
    );
  });

  router.post("/notifications/read-all", async (req, res) => {
    await markNotificationsRead(db, req.user!.id);
    res.json({ ok: true });
  });

  router.post("/notifications/:id/read", async (req, res) => {
    await markNotificationsRead(
      db,
      req.user!.id,
      parsePositiveInt(req.params.id, "notification ID"),
    );
    res.json({ ok: true });
  });

  return router;
}

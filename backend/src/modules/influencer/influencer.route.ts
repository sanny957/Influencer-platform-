import { Router, type RequestHandler } from "express";
import { parsePositiveInt } from "../../common/http.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  getInfluencerDashboard,
  getInfluencerReferrals,
  listInfluencerOpportunities,
  requestCompletion,
  respondToOpportunity,
} from "./influencer.service.ts";
import {
  validateRequestCompletion,
  validateRespondOpportunity,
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

  router.post("/notifications/read-all", async (req, res) => {
    await db.query(
      "UPDATE notifications SET is_read = TRUE WHERE user_id = $1",
      [req.user!.id],
    );
    res.json({ ok: true });
  });

  router.post("/notifications/:id/read", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "notification ID");
    await db.query(
      "UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2",
      [id, req.user!.id],
    );
    res.json({ ok: true });
  });

  return router;
}

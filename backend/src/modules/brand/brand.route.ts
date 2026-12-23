import { Router, type RequestHandler } from "express";
import { markNotificationsRead } from "../../common/domain.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  buildBrandPdfReport,
  createBrandCompetitorAd,
  createBrandOpportunity,
  createBrandTrackingLink,
  deleteBrandCompetitorAd,
  discoverCreators,
  getBrandOverview,
  getBrandRecommendations,
  inviteCreatorToOpportunity,
  recordBrandTrackingMetrics,
  setBrandOpportunityStatus,
  updateBrandApplication,
  upsertBrandCreatorCrm,
} from "./brand.service.ts";
import {
  validateBrandCreatorCrm,
  validateBrandOpportunity,
  validateBrandOpportunityStatus,
  validateBrandUpdateApplication,
  validateCompetitorAd,
  validateCompetitorId,
  validateCreateTrackingLink,
  validateCreatorFilters,
  validateInviteCreator,
  validateRecommendationQuery,
  validateRecordTracking,
} from "./brand.validation.ts";

export function createBrandRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireRole("brand"));

  router.get("/overview", async (req, res) => {
    res.json(await getBrandOverview(db, req.user!.id));
  });

  router.get("/creators", async (req, res) => {
    res.json(await discoverCreators(db, validateCreatorFilters(req.query)));
  });

  router.post("/opportunities", async (req, res) => {
    res
      .status(201)
      .json(
        await createBrandOpportunity(
          db,
          req.user!.id,
          validateBrandOpportunity(req.body),
        ),
      );
  });

  router.patch("/opportunities/:id/status", async (req, res) => {
    const { id, status } = validateBrandOpportunityStatus(
      req.params.id,
      req.body,
    );
    res.json(await setBrandOpportunityStatus(db, req.user!.id, id, status));
  });

  router.post("/creators/:userId/invite", async (req, res) => {
    const { creatorUserId, opportunityId, note } = validateInviteCreator(
      req.params.userId,
      req.body,
    );
    res.json(
      await inviteCreatorToOpportunity(
        db,
        req.user!.id,
        creatorUserId,
        opportunityId,
        note,
      ),
    );
  });

  router.post("/creators/:userId/crm", async (req, res) => {
    const { creatorUserId, ...crmInput } = validateBrandCreatorCrm(
      req.params.userId,
      req.body,
    );
    res.json(
      await upsertBrandCreatorCrm(db, req.user!.id, creatorUserId, crmInput),
    );
  });

  router.patch("/applications/:id", async (req, res) => {
    const { applicationId, ...payload } = validateBrandUpdateApplication(
      req.params.id,
      req.body,
    );
    res.json(
      await updateBrandApplication(db, req.user!.id, applicationId, payload),
    );
  });

  router.post("/notifications/read-all", async (req, res) => {
    await markNotificationsRead(db, req.user!.id);
    res.json({ ok: true });
  });

  router.get("/recommendations", async (req, res) => {
    const oppId = validateRecommendationQuery(req.query);
    res.json(await getBrandRecommendations(db, req.user!.id, oppId));
  });

  router.post("/tracking", async (req, res) => {
    res
      .status(201)
      .json(
        await createBrandTrackingLink(
          db,
          req.user!.id,
          validateCreateTrackingLink(req.body),
        ),
      );
  });

  router.post("/tracking/:id/record", async (req, res) => {
    const { id, ...metrics } = validateRecordTracking(req.params.id, req.body);
    res.json(
      await recordBrandTrackingMetrics(db, req.user!.id, id, metrics),
    );
  });

  router.post("/competitors", async (req, res) => {
    res
      .status(201)
      .json(
        await createBrandCompetitorAd(
          db,
          req.user!.id,
          validateCompetitorAd(req.body),
        ),
      );
  });

  router.delete("/competitors/:id", async (req, res) => {
    res.json(
      await deleteBrandCompetitorAd(
        db,
        req.user!.id,
        validateCompetitorId(req.params.id),
      ),
    );
  });

  router.get("/reports/pdf", async (req, res) => {
    const pdf = await buildBrandPdfReport(db, req.user!.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="brand-crm-report.pdf"',
    );
    res.send(pdf);
  });

  return router;
}

import { Router, type RequestHandler } from "express";
import { parsePositiveInt } from "../../common/validation.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  addInfluencerNote,
  contactInfluencer,
  createBrand,
  createOpportunity,
  deleteBrand,
  deleteOpportunity,
  getPipeline,
  listBrands,
  listInfluencers,
  listOpportunities,
  setInfluencerStatus,
  setOpportunityStatus,
  updateApplication,
  updateBrand,
  updateOpportunity,
} from "./admin-crm.service.ts";
import {
  validateBrandPayload,
  validateContactMessage,
  validateInfluencerFilters,
  validateInfluencerStatus,
  validateNote,
  validateOpportunityPayload,
  validateOpportunityStatus,
  validatePipelineFilters,
  validateUpdateApplication,
} from "./admin-crm.validation.ts";

export function createAdminCrmRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireRole("admin"));

  router.get("/influencers", async (req, res) => {
    res.json(await listInfluencers(db, validateInfluencerFilters(req.query)));
  });

  router.patch("/influencers/:id/status", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "influencer ID");
    res.json(
      await setInfluencerStatus(
        db,
        req.user!.id,
        id,
        validateInfluencerStatus(req.body),
      ),
    );
  });

  router.post("/influencers/:id/notes", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "influencer ID");
    res
      .status(201)
      .json(
        await addInfluencerNote(db, req.user!.id, id, validateNote(req.body)),
      );
  });

  router.post("/influencers/:id/contact", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "influencer ID");
    res.json(
      await contactInfluencer(
        db,
        req.user!.id,
        id,
        validateContactMessage(req.body),
      ),
    );
  });

  router.get("/brands", async (_req, res) => {
    res.json(await listBrands(db));
  });

  router.post("/brands", async (req, res) => {
    res
      .status(201)
      .json(
        await createBrand(db, req.user!.id, validateBrandPayload(req.body)),
      );
  });

  router.put("/brands/:id", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "brand ID");
    res.json(await updateBrand(db, id, validateBrandPayload(req.body)));
  });

  router.delete("/brands/:id", async (req, res) => {
    res.json(
      await deleteBrand(db, parsePositiveInt(req.params.id, "brand ID")),
    );
  });

  router.get("/opportunities", async (_req, res) => {
    res.json(await listOpportunities(db));
  });

  router.post("/opportunities", async (req, res) => {
    res
      .status(201)
      .json(
        await createOpportunity(
          db,
          req.user!.id,
          validateOpportunityPayload(req.body),
        ),
      );
  });

  router.put("/opportunities/:id", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "opportunity ID");
    res.json(
      await updateOpportunity(db, id, validateOpportunityPayload(req.body)),
    );
  });

  router.patch("/opportunities/:id/status", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "opportunity ID");
    res.json(
      await setOpportunityStatus(
        db,
        req.user!.id,
        id,
        validateOpportunityStatus(req.body),
      ),
    );
  });

  router.delete("/opportunities/:id", async (req, res) => {
    res.json(
      await deleteOpportunity(
        db,
        parsePositiveInt(req.params.id, "opportunity ID"),
      ),
    );
  });

  router.get("/pipeline", async (req, res) => {
    res.json(await getPipeline(db, validatePipelineFilters(req.query)));
  });

  router.patch("/applications/:id", async (req, res) => {
    const appId = parsePositiveInt(req.params.id, "application ID");
    res.json(
      await updateApplication(
        db,
        req.user!.id,
        appId,
        validateUpdateApplication(req.body),
      ),
    );
  });

  return router;
}

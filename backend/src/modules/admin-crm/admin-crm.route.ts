import { Router, type RequestHandler } from "express";
import {
  assertFound,
  parsePositiveInt,
  requireString,
} from "../../common/http.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  addInfluencerNote,
  contactInfluencer,
  createBrand,
  createOpportunity,
  getPipeline,
  listInfluencers,
  setInfluencerStatus,
  setOpportunityStatus,
  updateApplication,
  updateBrand,
  updateOpportunity,
} from "./admin-crm.service.ts";
import {
  validateBrandPayload,
  validateInfluencerFilters,
  validateInfluencerStatus,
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
        await addInfluencerNote(
          db,
          req.user!.id,
          id,
          requireString(req.body?.note, "Note"),
        ),
      );
  });

  router.post("/influencers/:id/contact", async (req, res) => {
    const id = parsePositiveInt(req.params.id, "influencer ID");
    res.json(
      await contactInfluencer(
        db,
        req.user!.id,
        id,
        requireString(req.body?.message, "Message"),
      ),
    );
  });

  router.get("/brands", async (_req, res) => {
    const { rows } = await db.query(
      "SELECT b.*, COUNT(o.id)::int AS opportunities_count FROM brands b LEFT JOIN opportunities o ON o.brand_id = b.id GROUP BY b.id ORDER BY b.created_at DESC",
    );
    res.json({ brands: rows });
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
    const id = parsePositiveInt(req.params.id, "brand ID");
    const { rows } = await db.query<{ id: number }>(
      "DELETE FROM brands WHERE id = $1 RETURNING id",
      [id],
    );
    assertFound(rows[0], "Brand");
    res.json({ ok: true });
  });

  router.get("/opportunities", async (_req, res) => {
    const { rows } = await db.query(
      `SELECT o.*, b.name AS brand_name,
         (SELECT COUNT(*)::int FROM opportunity_views v WHERE v.opportunity_id = o.id) AS views_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.decision = 'accepted') AS accepted_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.decision = 'passed') AS passed_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Shortlisted') AS shortlisted_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.stage IN ('Accepted', 'In Progress')) AS selected_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Completed') AS completed_count,
         (SELECT COUNT(*)::int FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Rejected / Cancelled') AS rejected_count
       FROM opportunities o JOIN brands b ON b.id = o.brand_id ORDER BY o.created_at DESC`,
    );
    res.json({ opportunities: rows });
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
    const id = parsePositiveInt(req.params.id, "opportunity ID");
    const { rows } = await db.query<{ id: number }>(
      "DELETE FROM opportunities WHERE id = $1 RETURNING id",
      [id],
    );
    assertFound(rows[0], "Opportunity");
    res.json({ ok: true });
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

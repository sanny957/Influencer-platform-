import { Router, type RequestHandler } from "express";
import { requireRole } from "../auth.ts";
import { awardPoints, createNotification, logAudit } from "../services.ts";
import { HttpError, type DbClient } from "../types.ts";

const PIPELINE_STAGES = [
  "New Opportunity",
  "Published",
  "Applications Received",
  "Shortlisted",
  "Accepted",
  "In Progress",
  "Completed",
  "Rejected / Cancelled",
] as const;

type PipelineStage = (typeof PIPELINE_STAGES)[number];

interface InfluencerListRow {
  id: number;
  email: string;
  status: string;
  created_at: string;
  full_name: string;
  phone: string;
  instagram_username: string;
  youtube_channel: string;
  other_socials: string;
  total_followers: number;
  niche: string;
  city: string;
  portfolio_url: string;
  referral_code: string;
  total_points: number | null;
  current_medal_code: string | null;
  completed_campaigns: number | null;
  accepted_campaigns: number | null;
  sub_status: string | null;
  sub_expires_at: string | null;
  referrals_count: number;
}

interface PipelineAppRow {
  id: number;
  opportunity_id: number;
  brand_id: number;
  stage: string;
  [key: string]: unknown;
}

interface RevenueExportRow {
  id: number;
  full_name: string | null;
  email: string;
  gateway: string;
  amount_rs: number;
  is_simulated: boolean;
  webhook_verified: boolean;
  created_at: string;
}

const queryStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function createAdminRouter(db: DbClient, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth, requireRole("admin"));

  router.get("/overview", async (req, res) => {
    const { rows: infStats } = await db.query<{ total_influencers: number; active_subscribers: number }>(`
      SELECT
        COUNT(*)::int AS total_influencers,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active' AND s.expires_at > NOW()
        ))::int AS active_subscribers
      FROM users u WHERE u.role = 'influencer'
    `);
    const { rows: oppStats } = await db.query<{ total_opportunities: number; active_campaigns: number }>(`
      SELECT
        COUNT(*)::int AS total_opportunities,
        COUNT(*) FILTER (WHERE status = 'published')::int AS active_campaigns
      FROM opportunities
    `);
    const { rows: appStats } = await db.query<{
      pending_applications: number;
      accepted_opportunities: number;
      completed_campaigns: number;
    }>(`
      SELECT
        COUNT(*) FILTER (WHERE decision = 'accepted' AND stage IN ('Applications Received', 'Shortlisted'))::int AS pending_applications,
        COUNT(*) FILTER (WHERE decision = 'accepted')::int AS accepted_opportunities,
        COUNT(*) FILTER (WHERE stage = 'Completed')::int AS completed_campaigns
      FROM applications
    `);
    const { rows: revStats } = await db.query<{ total_revenue_rs: number }>(`
      SELECT COALESCE(SUM(amount_rs), 0)::int AS total_revenue_rs
      FROM payments WHERE status = 'verified'
    `);
    const { rows: refStats } = await db.query<{ referral_liabilities_rs: number }>(`
      SELECT COALESCE(SUM(amount_rs), 0)::int AS referral_liabilities_rs
      FROM referral_rewards WHERE status IN ('pending', 'approved')
    `);

    const totalInf = infStats[0].total_influencers;
    const paidInf = infStats[0].active_subscribers;

    // Chart datasets from live Postgres aggregates
    const { rows: monthlyRegs } = await db.query(`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS month, COUNT(*)::int AS registrations
      FROM users WHERE role = 'influencer'
      GROUP BY 1 ORDER BY 1 ASC
    `);
    const { rows: monthlyRev } = await db.query(`
      SELECT TO_CHAR(created_at, 'YYYY-MM') AS month, COALESCE(SUM(amount_rs), 0)::int AS revenue_rs
      FROM payments WHERE status = 'verified'
      GROUP BY 1 ORDER BY 1 ASC
    `);
    const { rows: oppRates } = await db.query(`
      SELECT
        LEFT(o.title, 18) AS campaign,
        COUNT(*) FILTER (WHERE a.decision = 'accepted')::int AS accepted,
        COUNT(*) FILTER (WHERE a.decision = 'passed')::int AS passed,
        COUNT(*) FILTER (WHERE a.stage = 'Completed')::int AS completed
      FROM opportunities o
      LEFT JOIN applications a ON a.opportunity_id = o.id
      GROUP BY o.id, o.title
      ORDER BY o.id ASC
      LIMIT 8
    `);

    const { rows: notifications } = await db.query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20",
      [req.user!.id]
    );

    res.json({
      kpis: {
        totalInfluencers: totalInf,
        activeSubscribers: paidInf,
        freeRegistrations: Math.max(0, totalInf - paidInf),
        totalOpportunities: oppStats[0].total_opportunities,
        activeCampaigns: oppStats[0].active_campaigns,
        pendingApplications: appStats[0].pending_applications,
        acceptedOpportunities: appStats[0].accepted_opportunities,
        completedCampaigns: appStats[0].completed_campaigns,
        totalSubscriptionRevenueRs: revStats[0].total_revenue_rs,
        referralLiabilitiesRs: refStats[0].referral_liabilities_rs,
      },
      charts: {
        monthlyRegistrations: monthlyRegs,
        subscriptionRevenue: monthlyRev,
        opportunityMetrics: oppRates,
      },
      notifications,
    });
  });

  // Influencer CRM
  router.get("/influencers", async (req, res) => {
    const search = queryStr(req.query.search).toLowerCase();
    const niche = queryStr(req.query.niche).toLowerCase();
    const city = queryStr(req.query.city).toLowerCase();
    const minFollowers = Number(req.query.minFollowers || 0);

    const { rows } = await db.query<InfluencerListRow>(
      `SELECT u.id, u.email, u.status, u.created_at,
              ip.full_name, ip.phone, ip.instagram_username, ip.youtube_channel, ip.other_socials,
              ip.total_followers, ip.niche, ip.city, ip.portfolio_url, ip.referral_code,
              sc.total_points, sc.current_medal_code, sc.completed_campaigns, sc.accepted_campaigns,
              (SELECT s.status FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.id DESC LIMIT 1) AS sub_status,
              (SELECT s.expires_at FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.id DESC LIMIT 1) AS sub_expires_at,
              (SELECT COUNT(*)::int FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count
       FROM users u
       JOIN influencer_profiles ip ON ip.user_id = u.id
       LEFT JOIN scorecards sc ON sc.user_id = u.id
       WHERE u.role = 'influencer'
       ORDER BY u.created_at DESC`
    );

    const filtered = rows.filter((r) => {
      if (search && !`${r.full_name} ${r.email} ${r.phone}`.toLowerCase().includes(search)) return false;
      if (niche && !r.niche.toLowerCase().includes(niche)) return false;
      if (city && !r.city.toLowerCase().includes(city)) return false;
      if (minFollowers > 0 && r.total_followers < minFollowers) return false;
      return true;
    });

    const { rows: notes } = await db.query(
      "SELECT n.*, ap.full_name AS admin_name FROM admin_notes n LEFT JOIN admin_profiles ap ON ap.user_id = n.admin_user_id ORDER BY n.created_at DESC"
    );
    const { rows: apps } = await db.query(
      `SELECT a.*, o.title AS opportunity_title, b.name AS brand_name
       FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       JOIN brands b ON b.id = o.brand_id
       ORDER BY a.updated_at DESC`
    );

    res.json({ influencers: filtered, notes, applications: apps });
  });

  router.patch("/influencers/:id/status", async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status as unknown;
    if (status !== "active" && status !== "suspended") {
      res.status(400).json({ error: "Status must be 'active' or 'suspended'" });
      return;
    }
    await db.query("UPDATE users SET status = $1 WHERE id = $2 AND role = 'influencer'", [status, id]);
    await logAudit(db, req.user!.id, `influencer_${status}`, "user", id, "");
    res.json({ ok: true, status });
  });

  router.post("/influencers/:id/notes", async (req, res) => {
    const id = Number(req.params.id);
    const note = String(req.body?.note || "").trim();
    if (!note) {
      res.status(400).json({ error: "Note cannot be empty" });
      return;
    }
    const { rows } = await db.query(
      "INSERT INTO admin_notes (influencer_user_id, admin_user_id, note) VALUES ($1, $2, $3) RETURNING *",
      [id, req.user!.id, note]
    );
    res.status(201).json({ note: rows[0] });
  });

  router.post("/influencers/:id/contact", async (req, res) => {
    const id = Number(req.params.id);
    const message = String(req.body?.message || "").trim();
    if (!message) {
      res.status(400).json({ error: "Message is required" });
      return;
    }
    await createNotification(db, id, "admin_message", "Message from Platform Admin", message);
    await logAudit(db, req.user!.id, "contact_influencer", "user", id, message);
    res.json({ ok: true });
  });

  // Brand & Client CRM
  router.get("/brands", async (_req, res) => {
    const { rows } = await db.query(
      `SELECT b.*, COUNT(o.id)::int AS opportunities_count
       FROM brands b
       LEFT JOIN opportunities o ON o.brand_id = b.id
       GROUP BY b.id
       ORDER BY b.created_at DESC`
    );
    res.json({ brands: rows });
  });

  router.post("/brands", async (req, res) => {
    const {
      name,
      contactPerson,
      email,
      phone,
      industry,
      website = "",
      location,
      description = "",
      status = "active",
    } = (req.body || {}) as Record<string, string | undefined>;
    if (!name || !contactPerson || !email || !phone || !industry || !location) {
      res.status(400).json({ error: "Brand name, contact person, email, phone, industry, and location are required" });
      return;
    }
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO brands (name, contact_person, email, phone, industry, website, location, description, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [name, contactPerson, email, phone, industry, website, location, description, status]
    );
    await logAudit(db, req.user!.id, "brand_created", "brand", rows[0].id, name);
    res.status(201).json({ brand: rows[0] });
  });

  router.put("/brands/:id", async (req, res) => {
    const id = Number(req.params.id);
    const {
      name,
      contactPerson,
      email,
      phone,
      industry,
      website = "",
      location,
      description = "",
      status = "active",
    } = (req.body || {}) as Record<string, string | undefined>;
    const { rows } = await db.query(
      `UPDATE brands SET name=$1, contact_person=$2, email=$3, phone=$4, industry=$5, website=$6, location=$7, description=$8, status=$9
       WHERE id=$10 RETURNING *`,
      [name, contactPerson, email, phone, industry, website, location, description, status, id]
    );
    if (!rows[0]) {
      res.status(404).json({ error: "Brand not found" });
      return;
    }
    res.json({ brand: rows[0] });
  });

  router.delete("/brands/:id", async (req, res) => {
    await db.query("DELETE FROM brands WHERE id = $1", [Number(req.params.id)]);
    res.json({ ok: true });
  });

  // Opportunity Management CRM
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
       FROM opportunities o
       JOIN brands b ON b.id = o.brand_id
       ORDER BY o.created_at DESC`
    );
    res.json({ opportunities: rows });
  });

  router.post("/opportunities", async (req, res) => {
    const b = (req.body || {}) as Record<string, unknown>;
    if (
      !b.brandId ||
      !b.title ||
      !b.description ||
      !b.platform ||
      !b.niche ||
      !b.location ||
      !b.deliverables ||
      !b.compensation ||
      !b.deadline ||
      !b.eligibility ||
      !b.startDate ||
      !b.endDate
    ) {
      res.status(400).json({ error: "All required opportunity fields must be provided" });
      return;
    }
    const status = String(b.status || "published");
    const pipelineStage = status === "published" ? "Published" : "New Opportunity";
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO opportunities
        (brand_id, title, description, image_url, platform, niche, min_followers, max_followers, location, deliverables, compensation, deadline, slots, eligibility, start_date, end_date, status, pipeline_stage, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
      [
        Number(b.brandId),
        b.title,
        b.description,
        b.imageUrl || "",
        b.platform,
        b.niche,
        Number(b.minFollowers || 0),
        Number(b.maxFollowers || 1000000),
        b.location,
        b.deliverables,
        b.compensation,
        b.deadline,
        Number(b.slots || 1),
        b.eligibility,
        b.startDate,
        b.endDate,
        status,
        pipelineStage,
        req.user!.id,
      ]
    );
    if (status === "published") {
      const { rows: infs } = await db.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'influencer' AND status = 'active'"
      );
      for (const inf of infs) {
        await createNotification(db, inf.id, "new_opportunity", "New Opportunity Published", `${String(b.title)} is now live.`);
      }
    }
    await logAudit(db, req.user!.id, "opportunity_created", "opportunity", rows[0].id, String(b.title));
    res.status(201).json({ opportunity: rows[0] });
  });

  router.put("/opportunities/:id", async (req, res) => {
    const id = Number(req.params.id);
    const b = (req.body || {}) as Record<string, unknown>;
    const { rows } = await db.query(
      `UPDATE opportunities
       SET brand_id=$1, title=$2, description=$3, image_url=$4, platform=$5, niche=$6, min_followers=$7, max_followers=$8,
           location=$9, deliverables=$10, compensation=$11, deadline=$12, slots=$13, eligibility=$14, start_date=$15, end_date=$16, status=$17
       WHERE id=$18 RETURNING *`,
      [
        Number(b.brandId),
        b.title,
        b.description,
        b.imageUrl || "",
        b.platform,
        b.niche,
        Number(b.minFollowers || 0),
        Number(b.maxFollowers || 1000000),
        b.location,
        b.deliverables,
        b.compensation,
        b.deadline,
        Number(b.slots || 1),
        b.eligibility,
        b.startDate,
        b.endDate,
        b.status || "published",
        id,
      ]
    );
    if (!rows[0]) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    res.json({ opportunity: rows[0] });
  });

  router.patch("/opportunities/:id/status", async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status as unknown;
    if (status !== "draft" && status !== "published" && status !== "paused" && status !== "closed") {
      res.status(400).json({ error: "Invalid opportunity status" });
      return;
    }
    const stage = status === "published" ? "Published" : status === "draft" ? "New Opportunity" : undefined;
    const { rows } = stage
      ? await db.query<{ id: number; title: string }>(
          "UPDATE opportunities SET status=$1, pipeline_stage=$2 WHERE id=$3 RETURNING *",
          [status, stage, id]
        )
      : await db.query<{ id: number; title: string }>(
          "UPDATE opportunities SET status=$1 WHERE id=$2 RETURNING *",
          [status, id]
        );
    if (!rows[0]) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    if (status === "published") {
      const { rows: infs } = await db.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'influencer' AND status = 'active'"
      );
      for (const inf of infs) {
        await createNotification(db, inf.id, "new_opportunity", "New Opportunity Published", `${rows[0].title} is now live.`);
      }
    }
    await logAudit(db, req.user!.id, `opportunity_${status}`, "opportunity", id, rows[0].title);
    res.json({ opportunity: rows[0] });
  });

  router.delete("/opportunities/:id", async (req, res) => {
    await db.query("DELETE FROM opportunities WHERE id = $1", [Number(req.params.id)]);
    res.json({ ok: true });
  });

  // Pipeline & Application Management
  router.get("/pipeline", async (req, res) => {
    const brandId = queryStr(req.query.brandId);
    const opportunityId = queryStr(req.query.opportunityId);
    const status = queryStr(req.query.status);
    const { rows: apps } = await db.query<PipelineAppRow>(
      `SELECT a.*, o.title AS opportunity_title, o.brand_id, o.deadline, o.compensation,
              b.name AS brand_name,
              ip.full_name AS influencer_name, ip.instagram_username, ip.total_followers, ip.niche, u.email AS influencer_email,
              sc.current_medal_code, sc.total_points,
              cf.rating AS feedback_rating, cf.comment AS feedback_comment, cf.excellent_bonus
       FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       JOIN brands b ON b.id = o.brand_id
       JOIN users u ON u.id = a.influencer_user_id
       JOIN influencer_profiles ip ON ip.user_id = a.influencer_user_id
       LEFT JOIN scorecards sc ON sc.user_id = a.influencer_user_id
       LEFT JOIN campaign_feedback cf ON cf.application_id = a.id
       WHERE a.decision = 'accepted'
       ORDER BY a.updated_at DESC`
    );
    const { rows: opps } = await db.query(
      `SELECT o.id, o.title, o.pipeline_stage, o.status, o.brand_id, b.name AS brand_name, o.created_at
       FROM opportunities o JOIN brands b ON b.id = o.brand_id`
    );

    const filteredApps = apps.filter((a) => {
      if (brandId && String(a.brand_id) !== brandId) return false;
      if (opportunityId && String(a.opportunity_id) !== opportunityId) return false;
      if (status && a.stage !== status) return false;
      return true;
    });

    res.json({ stages: PIPELINE_STAGES, applications: filteredApps, opportunityCards: opps });
  });

  router.patch("/applications/:id", async (req, res) => {
    const appId = Number(req.params.id);
    const {
      stage,
      assignedDeliverables,
      progressNote,
      rating,
      feedbackComment,
      metDeadline = true,
      excellentFeedback = false,
    } = (req.body || {}) as {
      stage?: string;
      assignedDeliverables?: string;
      progressNote?: string;
      rating?: number;
      feedbackComment?: string;
      metDeadline?: boolean;
      excellentFeedback?: boolean;
    };
    if (stage && !PIPELINE_STAGES.includes(stage as PipelineStage)) {
      res.status(400).json({ error: "Invalid pipeline stage" });
      return;
    }

    try {
      const updated = await db.transaction(async (tx) => {
        const { rows: appRows } = await tx.query<{
          id: number;
          influencer_user_id: number;
          stage: string;
          title: string;
        }>(
          `SELECT a.*, o.title FROM applications a
           JOIN opportunities o ON o.id = a.opportunity_id
           WHERE a.id = $1`,
          [appId]
        );
        const current = appRows[0];
        if (!current) {
          throw new HttpError(404, "Application not found");
        }

        const nextStage = stage || current.stage;
        const { rows: saved } = await tx.query(
          `UPDATE applications
           SET stage = $1,
               assigned_deliverables = COALESCE($2, assigned_deliverables),
               progress_note = COALESCE($3, progress_note),
               updated_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [nextStage, assignedDeliverables ?? null, progressNote ?? null, appId]
        );

        if (rating) {
          const numRating = Math.min(5, Math.max(1, Number(rating)));
          await tx.query(
            `INSERT INTO campaign_feedback (application_id, rating, comment, excellent_bonus, created_by)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (application_id) DO UPDATE SET rating=$2, comment=$3, excellent_bonus=$4`,
            [appId, numRating, String(feedbackComment || ""), Boolean(excellentFeedback || numRating === 5), req.user!.id]
          );
        }

        // Award completion points ONLY when transitioning into Completed by admin
        if (nextStage === "Completed" && current.stage !== "Completed") {
          await tx.query(
            "UPDATE scorecards SET completed_campaigns = completed_campaigns + 1, updated_at = NOW() WHERE user_id = $1",
            [current.influencer_user_id]
          );
          await awardPoints(tx, {
            userId: current.influencer_user_id,
            applicationId: appId,
            ruleKey: "complete_campaign",
            reason: `Completed ${current.title}`,
            awardedBy: req.user!.id,
          });
          if (metDeadline) {
            await awardPoints(tx, {
              userId: current.influencer_user_id,
              applicationId: appId,
              ruleKey: "meet_deadline",
              reason: `Met deadline for ${current.title}`,
              awardedBy: req.user!.id,
            });
          }
          if (excellentFeedback || Number(rating) === 5) {
            await awardPoints(tx, {
              userId: current.influencer_user_id,
              applicationId: appId,
              ruleKey: "excellent_feedback",
              reason: `Excellent brand feedback for ${current.title}`,
              awardedBy: req.user!.id,
            });
          }
          await createNotification(
            tx,
            current.influencer_user_id,
            "application_accepted",
            "Campaign Marked Completed!",
            `"${current.title}" was marked Completed. Your scorecard points have been credited.`
          );
        } else if (nextStage === "Accepted" && current.stage !== "Accepted") {
          await createNotification(
            tx,
            current.influencer_user_id,
            "application_accepted",
            "Application Approved!",
            `Your application for "${current.title}" has been approved.`
          );
        } else if (nextStage === "Rejected / Cancelled" && current.stage !== "Rejected / Cancelled") {
          if (current.stage === "Accepted" || current.stage === "In Progress") {
            await awardPoints(tx, {
              userId: current.influencer_user_id,
              applicationId: appId,
              ruleKey: "cancel_after_accept",
              reason: `Cancelled after acceptance: ${current.title}`,
              awardedBy: req.user!.id,
            });
          }
          await createNotification(
            tx,
            current.influencer_user_id,
            "application_rejected",
            "Application Status Updated",
            `Your application for "${current.title}" was moved to Rejected / Cancelled.`
          );
        }

        await logAudit(tx, req.user!.id, "application_stage_updated", "application", appId, nextStage);
        return saved[0];
      });

      res.json({ application: updated });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const message = err instanceof Error ? err.message : "Failed to update application";
      res.status(status).json({ error: message });
    }
  });

  // Gamification config
  router.get("/gamification", async (_req, res) => {
    const { rows: medals } = await db.query("SELECT * FROM medals ORDER BY rank_order ASC");
    const { rows: rules } = await db.query("SELECT * FROM points_rules ORDER BY rule_key ASC");
    res.json({ medals, rules });
  });

  router.put("/gamification", async (req, res) => {
    const { medals = [], rules = [] } = (req.body || {}) as {
      medals?: Array<{ code: string; min_points: number }>;
      rules?: Array<{ rule_key: string; points: number }>;
    };
    await db.transaction(async (tx) => {
      for (const m of medals) {
        if (["BRONZE", "SILVER", "GOLD"].includes(m.code) && Number.isInteger(Number(m.min_points))) {
          await tx.query("UPDATE medals SET min_points = $1 WHERE code = $2", [
            Math.max(0, Number(m.min_points)),
            m.code,
          ]);
        }
      }
      for (const r of rules) {
        if (r.rule_key && Number.isInteger(Number(r.points))) {
          await tx.query("UPDATE points_rules SET points = $1 WHERE rule_key = $2", [Number(r.points), r.rule_key]);
        }
      }
      await logAudit(tx, req.user!.id, "gamification_updated", "config", "medals", "Updated thresholds & rules");
    });
    res.json({ ok: true });
  });

  // Referral Management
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
       ORDER BY r.created_at DESC`
    );
    res.json({ referrals: rows });
  });

  router.patch("/referrals/rewards/:id", async (req, res) => {
    const rewardId = Number(req.params.id);
    const { action, payoutReference = "" } = (req.body || {}) as {
      action?: unknown;
      payoutReference?: string;
    };
    if (action !== "approve" && action !== "pay" && action !== "reject") {
      res.status(400).json({ error: "Action must be approve, pay, or reject" });
      return;
    }

    const { rows: rrRows } = await db.query<{
      id: number;
      referral_id: number;
      referrer_user_id: number;
    }>("SELECT * FROM referral_rewards WHERE id = $1", [rewardId]);
    const reward = rrRows[0];
    if (!reward) {
      res.status(404).json({ error: "Referral reward not found" });
      return;
    }

    if (action === "approve") {
      await db.query("UPDATE referral_rewards SET status = 'approved', reviewed_by = $1 WHERE id = $2", [
        req.user!.id,
        rewardId,
      ]);
    } else if (action === "pay") {
      await db.query(
        "UPDATE referral_rewards SET status = 'paid', payout_reference = $1, reviewed_by = $2, paid_at = NOW() WHERE id = $3",
        [payoutReference || `PAYOUT-${rewardId}`, req.user!.id, rewardId]
      );
      await createNotification(
        db,
        reward.referrer_user_id,
        "referral_reward_earned",
        "₹100 Referral Paid",
        `Your ₹100 referral payout (${payoutReference || "UPI"}) is complete.`
      );
    } else if (action === "reject") {
      await db.query("UPDATE referral_rewards SET status = 'rejected', reviewed_by = $1 WHERE id = $2", [
        req.user!.id,
        rewardId,
      ]);
      await db.query("UPDATE referrals SET status = 'fraudulent' WHERE id = $1", [reward.referral_id]);
    }
    await logAudit(db, req.user!.id, `referral_reward_${action}`, "referral_reward", rewardId, payoutReference);
    res.json({ ok: true });
  });

  // Reports & CSV export
  router.get("/reports", async (req, res) => {
    const from = queryStr(req.query.from) || "2000-01-01";
    const to = queryStr(req.query.to) || "2099-12-31";

    const { rows: revenue } = await db.query(
      `SELECT p.id, u.email, ip.full_name, p.gateway, p.amount_rs, p.is_simulated, p.webhook_verified, p.created_at
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN influencer_profiles ip ON ip.user_id = p.user_id
       WHERE p.status = 'verified' AND p.created_at::date BETWEEN $1::date AND $2::date
       ORDER BY p.created_at DESC`,
      [from, to]
    );
    const { rows: medalDist } = await db.query(
      "SELECT current_medal_code AS medal, COUNT(*)::int AS count FROM scorecards GROUP BY current_medal_code"
    );
    const { rows: campaignPerf } = await db.query(
      `SELECT o.id, o.title, b.name AS brand_name,
              COUNT(*) FILTER (WHERE a.decision = 'accepted')::int AS accepted,
              COUNT(*) FILTER (WHERE a.decision = 'passed')::int AS passed,
              COUNT(*) FILTER (WHERE a.stage = 'Completed')::int AS completed
       FROM opportunities o
       JOIN brands b ON b.id = o.brand_id
       LEFT JOIN applications a ON a.opportunity_id = o.id
       WHERE o.created_at::date BETWEEN $1::date AND $2::date
       GROUP BY o.id, o.title, b.name`,
      [from, to]
    );
    const { rows: referralPerf } = await db.query(
      `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(amount_rs), 0)::int AS total_rs
       FROM referral_rewards
       WHERE created_at::date BETWEEN $1::date AND $2::date
       GROUP BY status`,
      [from, to]
    );

    res.json({ revenue, medalDistribution: medalDist, campaignPerformance: campaignPerf, referralPerformance: referralPerf });
  });

  router.get("/reports/export", async (req, res) => {
    const from = queryStr(req.query.from) || "2000-01-01";
    const to = queryStr(req.query.to) || "2099-12-31";
    const { rows } = await db.query<RevenueExportRow>(
      `SELECT p.id, ip.full_name, u.email, p.gateway, p.amount_rs, p.is_simulated, p.webhook_verified, p.created_at
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN influencer_profiles ip ON ip.user_id = p.user_id
       WHERE p.status = 'verified' AND p.created_at::date BETWEEN $1::date AND $2::date
       ORDER BY p.created_at DESC`,
      [from, to]
    );
    const header = "payment_id,influencer_name,email,gateway,amount_rs,is_simulated,webhook_verified,created_at";
    const lines = rows.map((r) =>
      [
        r.id,
        `"${String(r.full_name || "").replace(/"/g, '""')}"`,
        r.email,
        r.gateway,
        r.amount_rs,
        r.is_simulated,
        r.webhook_verified,
        new Date(r.created_at).toISOString(),
      ].join(",")
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="platform-revenue-report.csv"');
    res.send([header, ...lines].join("\n"));
  });

  router.post("/notifications/read-all", async (req, res) => {
    await db.query("UPDATE notifications SET is_read = TRUE WHERE user_id = $1", [req.user!.id]);
    res.json({ ok: true });
  });

  return router;
}

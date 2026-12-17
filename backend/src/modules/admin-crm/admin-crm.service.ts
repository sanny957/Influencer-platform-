import {
  awardPoints,
  createNotification,
  logAudit,
  notifyRole,
} from "../../common/domain.ts";
import { assertFound } from "../../common/errors.ts";
import { PIPELINE_STAGES, type OpportunityStatus } from "../../config/index.ts";
import type { DbClient, QueryExecutor } from "../../types/index.ts";
import type {
  BrandPayload,
  OpportunityPayload,
} from "./admin-crm.validation.ts";

async function assertInfluencerExists(
  db: QueryExecutor,
  id: number,
): Promise<void> {
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM users WHERE id = $1 AND role = 'influencer'",
    [id],
  );
  assertFound(rows[0], "Influencer");
}

export async function listInfluencers(
  db: DbClient,
  filters: {
    search: string;
    niche: string;
    city: string;
    minFollowers: number;
  },
) {
  const [{ rows: influencers }, { rows: notes }, { rows: applications }] =
    await Promise.all([
      db.query(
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
         AND ($1 = '' OR LOWER(ip.full_name || ' ' || u.email || ' ' || ip.phone) LIKE '%' || $1 || '%')
         AND ($2 = '' OR LOWER(ip.niche) LIKE '%' || $2 || '%')
         AND ($3 = '' OR LOWER(ip.city) LIKE '%' || $3 || '%')
         AND ($4 = 0 OR ip.total_followers >= $4)
       ORDER BY u.created_at DESC`,
        [filters.search, filters.niche, filters.city, filters.minFollowers],
      ),
      db.query(
        "SELECT n.*, ap.full_name AS admin_name FROM admin_notes n LEFT JOIN admin_profiles ap ON ap.user_id = n.admin_user_id ORDER BY n.created_at DESC",
      ),
      db.query(
        "SELECT a.*, o.title AS opportunity_title, b.name AS brand_name FROM applications a JOIN opportunities o ON o.id = a.opportunity_id JOIN brands b ON b.id = o.brand_id ORDER BY a.updated_at DESC",
      ),
    ]);

  return { influencers, notes, applications };
}

export async function setInfluencerStatus(
  db: DbClient,
  adminId: number,
  id: number,
  status: "active" | "suspended",
) {
  const { rows } = await db.query<{ id: number }>(
    "UPDATE users SET status = $1 WHERE id = $2 AND role = 'influencer' RETURNING id",
    [status, id],
  );
  assertFound(rows[0], "Influencer");
  await logAudit(db, adminId, `influencer_${status}`, "user", id, "");
  return { ok: true, status };
}

export async function addInfluencerNote(
  db: DbClient,
  adminId: number,
  id: number,
  noteText: string,
) {
  await assertInfluencerExists(db, id);
  const { rows } = await db.query(
    "INSERT INTO admin_notes (influencer_user_id, admin_user_id, note) VALUES ($1, $2, $3) RETURNING *",
    [id, adminId, noteText],
  );
  return { note: rows[0] };
}

export async function contactInfluencer(
  db: DbClient,
  adminId: number,
  id: number,
  message: string,
) {
  await assertInfluencerExists(db, id);
  await createNotification(
    db,
    id,
    "admin_message",
    "Message from Platform Admin",
    message,
  );
  await logAudit(db, adminId, "contact_influencer", "user", id, message);
  return { ok: true };
}

export async function listBrands(db: DbClient) {
  const { rows } = await db.query(
    "SELECT b.*, COUNT(o.id)::int AS opportunities_count FROM brands b LEFT JOIN opportunities o ON o.brand_id = b.id GROUP BY b.id ORDER BY b.created_at DESC",
  );
  return { brands: rows };
}

export async function createBrand(
  db: DbClient,
  adminId: number,
  p: BrandPayload,
) {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO brands (name, contact_person, email, phone, industry, website, location, description, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      p.name,
      p.contactPerson,
      p.email,
      p.phone,
      p.industry,
      p.website,
      p.location,
      p.description,
      p.status,
    ],
  );
  await logAudit(db, adminId, "brand_created", "brand", rows[0].id, p.name);
  return { brand: rows[0] };
}

export async function updateBrand(db: DbClient, id: number, p: BrandPayload) {
  const { rows } = await db.query(
    `UPDATE brands SET name=$1, contact_person=$2, email=$3, phone=$4, industry=$5, website=$6, location=$7, description=$8, status=$9
     WHERE id=$10 RETURNING *`,
    [
      p.name,
      p.contactPerson,
      p.email,
      p.phone,
      p.industry,
      p.website,
      p.location,
      p.description,
      p.status,
      id,
    ],
  );
  return { brand: assertFound(rows[0], "Brand") };
}

export async function deleteBrand(db: DbClient, id: number) {
  const { rows } = await db.query<{ id: number }>(
    "DELETE FROM brands WHERE id = $1 RETURNING id",
    [id],
  );
  assertFound(rows[0], "Brand");
  return { ok: true };
}

export async function listOpportunities(db: DbClient) {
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
  return { opportunities: rows };
}

export async function createOpportunity(
  db: DbClient,
  adminId: number,
  p: OpportunityPayload,
) {
  const pipelineStage =
    p.status === "published" ? "Published" : "New Opportunity";
  const opportunity = await db.transaction(async (tx) => {
    const { rows: brandRows } = await tx.query<{ id: number }>(
      "SELECT id FROM brands WHERE id = $1",
      [p.brandId],
    );
    assertFound(brandRows[0], "Brand");

    const { rows } = await tx.query<{ id: number }>(
      `INSERT INTO opportunities
        (brand_id, title, description, image_url, platform, niche, min_followers, max_followers, location, deliverables, compensation, deadline, slots, eligibility, start_date, end_date, status, pipeline_stage, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
      [
        p.brandId,
        p.title,
        p.description,
        p.imageUrl,
        p.platform,
        p.niche,
        p.minFollowers,
        p.maxFollowers,
        p.location,
        p.deliverables,
        p.compensation,
        p.deadline,
        p.slots,
        p.eligibility,
        p.startDate,
        p.endDate,
        p.status,
        pipelineStage,
        adminId,
      ],
    );
    if (p.status === "published") {
      await notifyRole(
        tx,
        "influencer",
        "new_opportunity",
        "New Opportunity Published",
        `${p.title} is now live.`,
      );
    }
    await logAudit(
      tx,
      adminId,
      "opportunity_created",
      "opportunity",
      rows[0].id,
      p.title,
    );
    return rows[0];
  });
  return { opportunity };
}

export async function updateOpportunity(
  db: DbClient,
  id: number,
  p: OpportunityPayload,
) {
  const { rows } = await db.query(
    `UPDATE opportunities
     SET brand_id=$1, title=$2, description=$3, image_url=$4, platform=$5, niche=$6, min_followers=$7, max_followers=$8,
         location=$9, deliverables=$10, compensation=$11, deadline=$12, slots=$13, eligibility=$14, start_date=$15, end_date=$16, status=$17
     WHERE id=$18 RETURNING *`,
    [
      p.brandId,
      p.title,
      p.description,
      p.imageUrl,
      p.platform,
      p.niche,
      p.minFollowers,
      p.maxFollowers,
      p.location,
      p.deliverables,
      p.compensation,
      p.deadline,
      p.slots,
      p.eligibility,
      p.startDate,
      p.endDate,
      p.status,
      id,
    ],
  );
  return { opportunity: assertFound(rows[0], "Opportunity") };
}

export async function setOpportunityStatus(
  db: DbClient,
  adminId: number,
  id: number,
  status: OpportunityStatus,
) {
  const stage =
    status === "published"
      ? "Published"
      : status === "draft"
        ? "New Opportunity"
        : undefined;
  const opportunity = await db.transaction(async (tx) => {
    const { rows } = stage
      ? await tx.query<{ id: number; title: string }>(
          "UPDATE opportunities SET status=$1, pipeline_stage=$2 WHERE id=$3 RETURNING *",
          [status, stage, id],
        )
      : await tx.query<{ id: number; title: string }>(
          "UPDATE opportunities SET status=$1 WHERE id=$2 RETURNING *",
          [status, id],
        );
    const updated = assertFound(rows[0], "Opportunity");
    if (status === "published") {
      await notifyRole(
        tx,
        "influencer",
        "new_opportunity",
        "New Opportunity Published",
        `${updated.title} is now live.`,
      );
    }
    await logAudit(
      tx,
      adminId,
      `opportunity_${status}`,
      "opportunity",
      id,
      updated.title,
    );
    return updated;
  });
  return { opportunity };
}

export async function deleteOpportunity(db: DbClient, id: number) {
  const { rows } = await db.query<{ id: number }>(
    "DELETE FROM opportunities WHERE id = $1 RETURNING id",
    [id],
  );
  assertFound(rows[0], "Opportunity");
  return { ok: true };
}

export async function getPipeline(
  db: DbClient,
  filters: {
    brandId: number | null;
    opportunityId: number | null;
    status: string;
  },
) {
  const [{ rows: applications }, { rows: opportunityCards }] =
    await Promise.all([
      db.query(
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
         AND ($1::int IS NULL OR o.brand_id = $1)
         AND ($2::int IS NULL OR a.opportunity_id = $2)
         AND ($3 = '' OR a.stage = $3)
       ORDER BY a.updated_at DESC`,
        [filters.brandId, filters.opportunityId, filters.status],
      ),
      db.query(
        "SELECT o.id, o.title, o.pipeline_stage, o.status, o.brand_id, b.name AS brand_name, o.created_at FROM opportunities o JOIN brands b ON b.id = o.brand_id",
      ),
    ]);

  return { stages: PIPELINE_STAGES, applications, opportunityCards };
}

export async function updateApplication(
  db: DbClient,
  adminId: number,
  appId: number,
  input: {
    stage?: string;
    assignedDeliverables?: string;
    progressNote?: string;
    rating?: number;
    feedbackComment?: string;
    metDeadline: boolean;
    excellentFeedback: boolean;
  },
) {
  const application = await db.transaction(async (tx) => {
    const { rows: appRows } = await tx.query<{
      id: number;
      influencer_user_id: number;
      stage: string;
      title: string;
    }>(
      "SELECT a.*, o.title FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = $1",
      [appId],
    );
    const current = assertFound(appRows[0], "Application");

    const nextStage = input.stage || current.stage;
    const { rows: saved } = await tx.query(
      `UPDATE applications
       SET stage = $1, assigned_deliverables = COALESCE($2, assigned_deliverables),
           progress_note = COALESCE($3, progress_note), updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [
        nextStage,
        input.assignedDeliverables ?? null,
        input.progressNote ?? null,
        appId,
      ],
    );

    if (input.rating) {
      const numRating = Math.min(5, Math.max(1, Number(input.rating)));
      await tx.query(
        `INSERT INTO campaign_feedback (application_id, rating, comment, excellent_bonus, created_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (application_id) DO UPDATE SET rating=$2, comment=$3, excellent_bonus=$4`,
        [
          appId,
          numRating,
          String(input.feedbackComment || ""),
          Boolean(input.excellentFeedback || numRating === 5),
          adminId,
        ],
      );
    }

    if (nextStage === "Completed" && current.stage !== "Completed") {
      await tx.query(
        "UPDATE scorecards SET completed_campaigns = completed_campaigns + 1, updated_at = NOW() WHERE user_id = $1",
        [current.influencer_user_id],
      );
      const rules: Array<[string, string]> = [
        ["complete_campaign", `Completed ${current.title}`],
      ];
      if (input.metDeadline)
        rules.push(["meet_deadline", `Met deadline for ${current.title}`]);
      if (input.excellentFeedback || Number(input.rating) === 5) {
        rules.push([
          "excellent_feedback",
          `Excellent brand feedback for ${current.title}`,
        ]);
      }
      for (const [ruleKey, reason] of rules) {
        await awardPoints(tx, {
          userId: current.influencer_user_id,
          applicationId: appId,
          ruleKey,
          reason,
          awardedBy: adminId,
        });
      }
      await createNotification(
        tx,
        current.influencer_user_id,
        "application_accepted",
        "Campaign Marked Completed!",
        `"${current.title}" was marked Completed. Your scorecard points have been credited.`,
      );
    } else if (nextStage === "Accepted" && current.stage !== "Accepted") {
      await createNotification(
        tx,
        current.influencer_user_id,
        "application_accepted",
        "Application Approved!",
        `Your application for "${current.title}" has been approved.`,
      );
    } else if (
      nextStage === "Rejected / Cancelled" &&
      current.stage !== "Rejected / Cancelled"
    ) {
      if (current.stage === "Accepted" || current.stage === "In Progress") {
        await awardPoints(tx, {
          userId: current.influencer_user_id,
          applicationId: appId,
          ruleKey: "cancel_after_accept",
          reason: `Cancelled after acceptance: ${current.title}`,
          awardedBy: adminId,
        });
      }
      await createNotification(
        tx,
        current.influencer_user_id,
        "application_rejected",
        "Application Status Updated",
        `Your application for "${current.title}" was moved to Rejected / Cancelled.`,
      );
    }

    await logAudit(
      tx,
      adminId,
      "application_stage_updated",
      "application",
      appId,
      nextStage,
    );
    return saved[0];
  });

  return { application };
}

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
    "SELECT id FROM users WHERE id = ? AND role = 'influencer'",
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
  const where = ["u.role = 'influencer'"];
  const params: unknown[] = [];
  if (filters.search) {
    where.push(
      "LOWER(CONCAT(ip.full_name, ' ', u.email, ' ', ip.phone)) LIKE CONCAT('%', LOWER(?), '%')",
    );
    params.push(filters.search);
  }
  if (filters.niche) {
    where.push("LOWER(ip.niche) LIKE CONCAT('%', LOWER(?), '%')");
    params.push(filters.niche);
  }
  if (filters.city) {
    where.push("LOWER(ip.city) LIKE CONCAT('%', LOWER(?), '%')");
    params.push(filters.city);
  }
  if (filters.minFollowers > 0) {
    where.push("ip.total_followers >= ?");
    params.push(filters.minFollowers);
  }

  const [{ rows: influencers }, { rows: notes }, { rows: applications }] =
    await Promise.all([
      db.query(
        `SELECT u.id, u.email, u.status, u.created_at,
              ip.full_name, ip.phone, ip.instagram_username, ip.youtube_channel, ip.other_socials,
              ip.total_followers, ip.niche, ip.city, ip.portfolio_url, ip.referral_code,
              ip.engagement_rate, ip.audience_authenticity_score, ip.fake_engagement_flag,
              sc.total_points, sc.current_medal_code, sc.completed_campaigns, sc.accepted_campaigns,
              (SELECT s.status FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.id DESC LIMIT 1) AS sub_status,
              (SELECT s.expires_at FROM subscriptions s WHERE s.user_id = u.id ORDER BY s.id DESC LIMIT 1) AS sub_expires_at,
              (SELECT CAST(COUNT(*) AS SIGNED) FROM referrals r WHERE r.referrer_user_id = u.id) AS referrals_count
       FROM users u
       JOIN influencer_profiles ip ON ip.user_id = u.id
       LEFT JOIN scorecards sc ON sc.user_id = u.id
       WHERE ${where.join(" AND ")}
       ORDER BY u.created_at DESC`,
        params,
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
  await assertInfluencerExists(db, id);
  await db.query(
    "UPDATE users SET status = ? WHERE id = ? AND role = 'influencer'",
    [status, id],
  );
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
  const res = await db.query(
    "INSERT INTO admin_notes (influencer_user_id, admin_user_id, note) VALUES (?, ?, ?)",
    [id, adminId, noteText],
  );
  const { rows } = await db.query("SELECT * FROM admin_notes WHERE id = ?", [
    res.insertId,
  ]);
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
    "SELECT b.*, CAST(COUNT(o.id) AS SIGNED) AS opportunities_count FROM brands b LEFT JOIN opportunities o ON o.brand_id = b.id GROUP BY b.id ORDER BY b.created_at DESC",
  );
  return { brands: rows };
}

export async function createBrand(
  db: DbClient,
  adminId: number,
  p: BrandPayload,
) {
  const res = await db.query(
    `INSERT INTO brands (name, contact_person, email, phone, industry, website, location, description, status)
     VALUES (?,?,?,?,?,?,?,?,?)`,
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
  const { rows } = await db.query<{ id: number }>(
    "SELECT * FROM brands WHERE id = ?",
    [res.insertId],
  );
  await logAudit(db, adminId, "brand_created", "brand", rows[0].id, p.name);
  return { brand: rows[0] };
}

export async function updateBrand(db: DbClient, id: number, p: BrandPayload) {
  await db.query(
    `UPDATE brands SET name=?, contact_person=?, email=?, phone=?, industry=?, website=?, location=?, description=?, status=?
     WHERE id=?`,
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
  const { rows } = await db.query("SELECT * FROM brands WHERE id = ?", [id]);
  return { brand: assertFound(rows[0], "Brand") };
}

export async function deleteBrand(db: DbClient, id: number) {
  const res = await db.query("DELETE FROM brands WHERE id = ?", [id]);
  if (!res.rowCount) assertFound(undefined, "Brand");
  return { ok: true };
}

export async function listOpportunities(db: DbClient) {
  const { rows } = await db.query(
    `SELECT o.*, b.name AS brand_name,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM opportunity_views v WHERE v.opportunity_id = o.id) AS views_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.decision = 'accepted') AS accepted_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.decision = 'passed') AS passed_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Shortlisted') AS shortlisted_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage IN ('Accepted', 'In Progress')) AS selected_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Completed') AS completed_count,
       (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Rejected / Cancelled') AS rejected_count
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
      "SELECT id FROM brands WHERE id = ?",
      [p.brandId],
    );
    assertFound(brandRows[0], "Brand");

    const res = await tx.query(
      `INSERT INTO opportunities
        (brand_id, title, description, image_url, platform, niche, min_followers, max_followers, location, deliverables, compensation, deadline, slots, eligibility, start_date, end_date, status, pipeline_stage, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
    const { rows } = await tx.query<{ id: number }>(
      "SELECT * FROM opportunities WHERE id = ?",
      [res.insertId],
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
  await db.query(
    `UPDATE opportunities
     SET brand_id=?, title=?, description=?, image_url=?, platform=?, niche=?, min_followers=?, max_followers=?,
         location=?, deliverables=?, compensation=?, deadline=?, slots=?, eligibility=?, start_date=?, end_date=?, status=?
     WHERE id=?`,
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
  const { rows } = await db.query("SELECT * FROM opportunities WHERE id = ?", [
    id,
  ]);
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
    if (stage) {
      await tx.query(
        "UPDATE opportunities SET status=?, pipeline_stage=? WHERE id=?",
        [status, stage, id],
      );
    } else {
      await tx.query("UPDATE opportunities SET status=? WHERE id=?", [
        status,
        id,
      ]);
    }
    const { rows } = await tx.query<{ id: number; title: string }>(
      "SELECT * FROM opportunities WHERE id = ?",
      [id],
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
  const res = await db.query("DELETE FROM opportunities WHERE id = ?", [id]);
  if (!res.rowCount) assertFound(undefined, "Opportunity");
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
  const where = ["a.decision = 'accepted'"];
  const params: unknown[] = [];
  if (filters.brandId !== null) {
    where.push("o.brand_id = ?");
    params.push(filters.brandId);
  }
  if (filters.opportunityId !== null) {
    where.push("a.opportunity_id = ?");
    params.push(filters.opportunityId);
  }
  if (filters.status) {
    where.push("a.stage = ?");
    params.push(filters.status);
  }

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
       WHERE ${where.join(" AND ")}
       ORDER BY a.updated_at DESC`,
        params,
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
      "SELECT a.*, o.title FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = ?",
      [appId],
    );
    const current = assertFound(appRows[0], "Application");

    const nextStage = input.stage || current.stage;
    await tx.query(
      `UPDATE applications
       SET stage = ?, assigned_deliverables = COALESCE(?, assigned_deliverables),
           progress_note = COALESCE(?, progress_note), updated_at = NOW(3)
       WHERE id = ?`,
      [
        nextStage,
        input.assignedDeliverables ?? null,
        input.progressNote ?? null,
        appId,
      ],
    );
    const { rows: saved } = await tx.query(
      "SELECT * FROM applications WHERE id = ?",
      [appId],
    );

    if (input.rating) {
      const numRating = Math.min(5, Math.max(1, Number(input.rating)));
      await tx.query(
        `INSERT INTO campaign_feedback (application_id, rating, comment, excellent_bonus, created_by)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment), excellent_bonus = VALUES(excellent_bonus)`,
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
        "UPDATE scorecards SET completed_campaigns = completed_campaigns + 1, updated_at = NOW(3) WHERE user_id = ?",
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

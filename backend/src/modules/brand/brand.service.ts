import {
  awardPoints,
  createNotification,
  logAudit,
  notifyRole,
} from "../../common/domain.ts";
import {
  buildPdfReport,
  predictCampaignPerformance,
  runCampaignAlertSweep,
  scoreCreatorRecommendation,
  type RecommendationCampaignInput,
  type RecommendationCreatorInput,
} from "../../common/intelligence.ts";
import { assertFound, conflict } from "../../common/errors.ts";
import type { OpportunityStatus } from "../../config/index.ts";
import type { DbClient, QueryExecutor } from "../../types/index.ts";
import type {
  BrandCrmInput,
  BrandOpportunityInput,
  CompetitorAdInput,
  TrackingLinkInput,
} from "./brand.validation.ts";

interface BrandRow {
  id: number;
  user_id: number;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  industry: string;
  website: string;
  location: string;
  description: string;
  status: "active" | "inactive";
}

async function getBrandForUser(
  db: QueryExecutor,
  userId: number,
): Promise<BrandRow> {
  const { rows } = await db.query<BrandRow>(
    "SELECT * FROM brands WHERE user_id = ? LIMIT 1",
    [userId],
  );
  return assertFound(rows[0], "Brand profile");
}

export async function getBrandOverview(db: DbClient, userId: number) {
  await runCampaignAlertSweep(db);
  const brand = await getBrandForUser(db, userId);
  const [
    { rows: campaigns },
    { rows: applications },
    { rows: crmContacts },
    { rows: creatorCountRows },
    { rows: notifications },
    { rows: trackingLinks },
    { rows: competitorAds },
    { rows: activeCreators },
  ] = await Promise.all([
    db.query<
      Record<string, unknown> &
        RecommendationCampaignInput & {
          title: string;
          status: string;
          accepted_count: number;
        }
    >(
      `SELECT o.*,
        (SELECT CAST(COUNT(*) AS SIGNED) FROM opportunity_views v WHERE v.opportunity_id = o.id) AS views_count,
        (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.decision = 'accepted') AS accepted_count,
        (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Shortlisted') AS shortlisted_count,
        (SELECT CAST(COUNT(*) AS SIGNED) FROM applications a WHERE a.opportunity_id = o.id AND a.stage = 'Completed') AS completed_count
       FROM opportunities o WHERE o.brand_id = ? ORDER BY o.created_at DESC`,
      [brand.id],
    ),
    db.query(
      `SELECT a.*, o.title AS opportunity_title, o.compensation, o.deadline,
              ip.full_name AS influencer_name, ip.instagram_username, ip.youtube_channel,
              ip.total_followers, ip.niche, ip.city, ip.portfolio_url,
              u.email AS influencer_email, ip.phone AS influencer_phone,
              sc.current_medal_code, sc.total_points, sc.completed_campaigns,
              cf.rating AS feedback_rating, cf.comment AS feedback_comment
       FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       JOIN users u ON u.id = a.influencer_user_id
       JOIN influencer_profiles ip ON ip.user_id = a.influencer_user_id
       LEFT JOIN scorecards sc ON sc.user_id = a.influencer_user_id
       LEFT JOIN campaign_feedback cf ON cf.application_id = a.id
       WHERE o.brand_id = ? AND a.decision = 'accepted'
       ORDER BY a.updated_at DESC`,
      [brand.id],
    ),
    db.query(
      `SELECT c.id, c.influencer_user_id, c.relationship_stage, c.note, c.updated_at,
              ip.full_name, ip.instagram_username, ip.youtube_channel,
              ip.total_followers, ip.niche, ip.city, ip.portfolio_url,
              COALESCE(sc.current_medal_code, 'BRONZE') AS current_medal_code,
              COALESCE(sc.total_points, 0) AS total_points,
              COALESCE(sc.completed_campaigns, 0) AS completed_campaigns,
              (COALESCE(sc.total_points, 0) + COALESCE(sc.completed_campaigns, 0) * 25 + LEAST(100, FLOOR(ip.total_followers / 5000))) AS rank_score
       FROM brand_creator_crm c
       JOIN users u ON u.id = c.influencer_user_id
       JOIN influencer_profiles ip ON ip.user_id = c.influencer_user_id
       LEFT JOIN scorecards sc ON sc.user_id = c.influencer_user_id
       WHERE c.brand_id = ?
       ORDER BY c.updated_at DESC`,
      [brand.id],
    ),
    db.query<{ cnt: number }>(
      "SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM users WHERE role = 'influencer' AND status = 'active'",
    ),
    db.query(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [userId],
    ),
    db.query(
      `SELECT t.*, o.title AS opportunity_title, ip.full_name AS influencer_name
       FROM campaign_tracking_links t
       JOIN opportunities o ON o.id = t.opportunity_id
       LEFT JOIN influencer_profiles ip ON ip.user_id = t.influencer_user_id
       WHERE t.brand_id = ?
       ORDER BY t.created_at DESC`,
      [brand.id],
    ),
    db.query(
      "SELECT * FROM competitor_ads WHERE brand_id = ? ORDER BY observed_at DESC",
      [brand.id],
    ),
    db.query<RecommendationCreatorInput>(
      `SELECT u.id AS user_id, ip.niche, ip.city, ip.instagram_username, ip.youtube_channel,
              ip.total_followers, COALESCE(sc.total_points, 0) AS total_points,
              COALESCE(sc.completed_campaigns, 0) AS completed_campaigns,
              ip.engagement_rate, ip.audience_authenticity_score, ip.fake_engagement_flag
       FROM users u
       JOIN influencer_profiles ip ON ip.user_id = u.id
       LEFT JOIN scorecards sc ON sc.user_id = u.id
       WHERE u.role = 'influencer' AND u.status = 'active'`,
    ),
  ]);

  const campaignsWithPredictions = campaigns.map((c) => {
    const nicheMatches = activeCreators.filter((cr) =>
      cr.niche.toLowerCase().includes(String(c.niche || "").toLowerCase()),
    );
    return {
      ...c,
      prediction: predictCampaignPerformance(
        c,
        nicheMatches.length > 0 ? nicheMatches : activeCreators,
      ),
    };
  });

  const activeCampaigns = campaigns.filter(
    (c) => c.status === "published",
  ).length;
  const shortlisted = applications.filter(
    (a) => a.stage === "Shortlisted",
  ).length;
  const completed = applications.filter((a) => a.stage === "Completed").length;

  return {
    brand,
    kpis: {
      totalCampaigns: campaigns.length,
      activeCampaigns,
      totalApplicants: applications.length,
      shortlistedApplicants: shortlisted,
      completedCampaigns: completed,
      discoverableCreators: creatorCountRows[0]?.cnt ?? 0,
      savedCreators: crmContacts.length,
    },
    campaigns: campaignsWithPredictions,
    applications,
    crmContacts,
    trackingLinks,
    competitorAds,
    notifications,
  };
}

const CREATOR_SORT_SQL: Record<
  "overall" | "followers" | "completed" | "rating",
  string
> = {
  overall:
    "rank_score DESC, COALESCE(sc.total_points, 0) DESC, ip.total_followers DESC",
  followers: "ip.total_followers DESC, COALESCE(sc.total_points, 0) DESC",
  completed:
    "COALESCE(sc.completed_campaigns, 0) DESC, COALESCE(sc.total_points, 0) DESC",
  rating:
    "avg_rating DESC, COALESCE(sc.completed_campaigns, 0) DESC, COALESCE(sc.total_points, 0) DESC",
};

export async function discoverCreators(
  db: DbClient,
  filters: {
    search: string;
    niche: string;
    city: string;
    medal: string;
    minFollowers: number;
    sortBy: "overall" | "followers" | "completed" | "rating";
  },
) {
  const where = ["u.role = 'influencer'", "u.status = 'active'"];
  const params: unknown[] = [];
  if (filters.search) {
    where.push(
      "LOWER(CONCAT(ip.full_name, ' ', ip.instagram_username, ' ', ip.youtube_channel, ' ', ip.niche)) LIKE CONCAT('%', LOWER(?), '%')",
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
  if (filters.medal) {
    where.push("sc.current_medal_code = ?");
    params.push(filters.medal);
  }
  if (filters.minFollowers > 0) {
    where.push("ip.total_followers >= ?");
    params.push(filters.minFollowers);
  }

  const orderBy = CREATOR_SORT_SQL[filters.sortBy] ?? CREATOR_SORT_SQL.overall;
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT u.id AS user_id, ip.full_name, ip.instagram_username, ip.youtube_channel, ip.other_socials,
            ip.total_followers, ip.niche, ip.city, ip.portfolio_url,
            ip.engagement_rate, ip.audience_authenticity_score, ip.fake_engagement_flag, ip.social_synced_at,
            COALESCE(sc.total_points, 0) AS total_points,
            COALESCE(sc.current_medal_code, 'BRONZE') AS current_medal_code,
            COALESCE(sc.completed_campaigns, 0) AS completed_campaigns,
            COALESCE(ROUND((
              SELECT AVG(cf.rating)
              FROM campaign_feedback cf
              JOIN applications a ON a.id = cf.application_id
              WHERE a.influencer_user_id = u.id
            ), 1), 0) AS avg_rating,
            (COALESCE(sc.total_points, 0) + COALESCE(sc.completed_campaigns, 0) * 25 + LEAST(100, FLOOR(ip.total_followers / 5000))) AS rank_score,
            EXISTS (
              SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active' AND s.expires_at > NOW(3)
            ) AS is_subscribed
     FROM users u
     JOIN influencer_profiles ip ON ip.user_id = u.id
     LEFT JOIN scorecards sc ON sc.user_id = u.id
     WHERE ${where.join(" AND ")}
     ORDER BY ${orderBy}`,
    params,
  );
  return {
    creators: rows.map((row, idx) => ({ ...row, rank_position: idx + 1 })),
  };
}

export async function createBrandOpportunity(
  db: DbClient,
  userId: number,
  p: BrandOpportunityInput,
) {
  const brand = await getBrandForUser(db, userId);
  const pipelineStage =
    p.status === "published" ? "Published" : "New Opportunity";

  const opportunity = await db.transaction(async (tx) => {
    const res = await tx.query(
      `INSERT INTO opportunities
        (brand_id, title, description, image_url, platform, niche, min_followers, max_followers, location, deliverables, compensation, deadline, slots, eligibility, start_date, end_date, status, pipeline_stage, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        brand.id,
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
        userId,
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
        "New Brand Campaign Live",
        `${brand.name} published "${p.title}".`,
      );
    }
    await logAudit(
      tx,
      userId,
      "brand_opportunity_created",
      "opportunity",
      rows[0].id,
      p.title,
    );
    return rows[0];
  });
  return { opportunity };
}

export async function setBrandOpportunityStatus(
  db: DbClient,
  userId: number,
  id: number,
  status: OpportunityStatus,
) {
  const brand = await getBrandForUser(db, userId);
  const stage =
    status === "published"
      ? "Published"
      : status === "draft"
        ? "New Opportunity"
        : undefined;

  const opportunity = await db.transaction(async (tx) => {
    const { rows: existing } = await tx.query<{ id: number; title: string }>(
      "SELECT id, title FROM opportunities WHERE id = ? AND brand_id = ?",
      [id, brand.id],
    );
    assertFound(existing[0], "Campaign");

    if (stage) {
      await tx.query(
        "UPDATE opportunities SET status = ?, pipeline_stage = ? WHERE id = ? AND brand_id = ?",
        [status, stage, id, brand.id],
      );
    } else {
      await tx.query(
        "UPDATE opportunities SET status = ? WHERE id = ? AND brand_id = ?",
        [status, id, brand.id],
      );
    }
    const { rows } = await tx.query<{ id: number; title: string }>(
      "SELECT * FROM opportunities WHERE id = ?",
      [id],
    );
    if (status === "published") {
      await notifyRole(
        tx,
        "influencer",
        "new_opportunity",
        "New Brand Campaign Live",
        `${brand.name} published "${rows[0].title}".`,
      );
    }
    await logAudit(tx, userId, `brand_opportunity_${status}`, "opportunity", id, rows[0].title);
    return rows[0];
  });

  return { opportunity };
}

export async function inviteCreatorToOpportunity(
  db: DbClient,
  brandUserId: number,
  creatorUserId: number,
  opportunityId: number,
  note: string,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const [{ rows: creatorRows }, { rows: oppRows }] = await Promise.all([
    db.query<{ id: number }>(
      "SELECT id FROM users WHERE id = ? AND role = 'influencer' AND status = 'active'",
      [creatorUserId],
    ),
    db.query<{ id: number; title: string }>(
      "SELECT id, title FROM opportunities WHERE id = ? AND brand_id = ? AND status = 'published'",
      [opportunityId, brand.id],
    ),
  ]);
  assertFound(creatorRows[0], "Active creator");
  const opp = assertFound(oppRows[0], "Published brand campaign");

  const msg = note
    ? `${brand.name} invited you to apply for "${opp.title}": ${note}`
    : `${brand.name} discovered your profile and invited you to apply for "${opp.title}".`;
  await db.query(
    `INSERT INTO brand_creator_crm (brand_id, influencer_user_id, relationship_stage, note)
     VALUES (?, ?, 'invited', ?)
     ON DUPLICATE KEY UPDATE
       relationship_stage = IF(relationship_stage = 'saved', 'invited', relationship_stage),
       note = IF(? <> '', ?, note),
       updated_at = NOW(3)`,
    [brand.id, creatorUserId, note || "", note || "", note || ""],
  );
  await createNotification(
    db,
    creatorUserId,
    "brand_invite",
    `Campaign Invite from ${brand.name}`,
    msg,
  );
  await logAudit(
    db,
    brandUserId,
    "brand_invited_creator",
    "opportunity",
    opp.id,
    `Creator #${creatorUserId}`,
  );
  return { ok: true };
}

export async function upsertBrandCreatorCrm(
  db: DbClient,
  brandUserId: number,
  creatorUserId: number,
  input: BrandCrmInput,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const { rows: creatorRows } = await db.query<{ id: number }>(
    "SELECT id FROM users WHERE id = ? AND role = 'influencer' AND status = 'active'",
    [creatorUserId],
  );
  assertFound(creatorRows[0], "Active creator");

  await db.query(
    `INSERT INTO brand_creator_crm (brand_id, influencer_user_id, relationship_stage, note)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       relationship_stage = VALUES(relationship_stage),
       note = VALUES(note),
       updated_at = NOW(3)`,
    [brand.id, creatorUserId, input.relationshipStage, input.note],
  );
  const { rows } = await db.query(
    "SELECT * FROM brand_creator_crm WHERE brand_id = ? AND influencer_user_id = ?",
    [brand.id, creatorUserId],
  );
  await logAudit(
    db,
    brandUserId,
    "brand_crm_updated",
    "brand_creator_crm",
    rows[0].id as number,
    input.relationshipStage,
  );
  return { entry: rows[0] };
}

export async function updateBrandApplication(
  db: DbClient,
  brandUserId: number,
  appId: number,
  input: {
    stage?: string;
    assignedDeliverables?: string;
    rating?: number;
    feedbackComment?: string;
  },
) {
  const brand = await getBrandForUser(db, brandUserId);
  const application = await db.transaction(async (tx) => {
    const { rows: appRows } = await tx.query<{
      id: number;
      influencer_user_id: number;
      stage: string;
      title: string;
    }>(
      `SELECT a.*, o.title
       FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       WHERE a.id = ? AND o.brand_id = ?`,
      [appId, brand.id],
    );
    const current = assertFound(appRows[0], "Campaign application");
    const nextStage = input.stage || current.stage;

    await tx.query(
      `UPDATE applications
       SET stage = ?, assigned_deliverables = COALESCE(?, assigned_deliverables), updated_at = NOW(3)
       WHERE id = ?`,
      [nextStage, input.assignedDeliverables ?? null, appId],
    );
    if (input.rating) {
      await tx.query(
        `INSERT INTO campaign_feedback (application_id, rating, comment, excellent_bonus, created_by)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment), excellent_bonus = VALUES(excellent_bonus)`,
        [
          appId,
          input.rating,
          input.feedbackComment ?? "",
          input.rating === 5,
          brandUserId,
        ],
      );
    }
    const { rows: saved } = await tx.query(
      "SELECT * FROM applications WHERE id = ?",
      [appId],
    );

    if (nextStage === "Accepted" && current.stage !== "Accepted") {
      await createNotification(
        tx,
        current.influencer_user_id,
        "application_accepted",
        `${brand.name} Approved Your Application!`,
        `Your application for "${current.title}" has been approved by ${brand.name}.`,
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
          reason: `Cancelled by brand after acceptance: ${current.title}`,
          awardedBy: brandUserId,
        });
      }
      await createNotification(
        tx,
        current.influencer_user_id,
        "application_rejected",
        "Campaign Application Updated",
        `${brand.name} moved your application for "${current.title}" to Rejected / Cancelled.`,
      );
    }

    await logAudit(
      tx,
      brandUserId,
      "brand_application_updated",
      "application",
      appId,
      nextStage,
    );
    return saved[0];
  });

  return { application };
}

export async function getBrandRecommendations(
  db: DbClient,
  brandUserId: number,
  opportunityId: number,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const [{ rows: oppRows }, { rows: creatorRows }] = await Promise.all([
    db.query<
      Record<string, unknown> &
        RecommendationCampaignInput & {
          title: string;
          status: string;
          accepted_count: number;
        }
    >(
      "SELECT * FROM opportunities WHERE id = ? AND brand_id = ?",
      [opportunityId, brand.id],
    ),
    db.query<
      Record<string, unknown> &
        RecommendationCreatorInput & {
          full_name: string;
          current_medal_code: string;
        }
    >(
      `SELECT u.id AS user_id, ip.full_name, ip.instagram_username, ip.youtube_channel,
              ip.total_followers, ip.niche, ip.city, ip.portfolio_url,
              ip.engagement_rate, ip.audience_authenticity_score, ip.fake_engagement_flag,
              COALESCE(sc.total_points, 0) AS total_points,
              COALESCE(sc.current_medal_code, 'BRONZE') AS current_medal_code,
              COALESCE(sc.completed_campaigns, 0) AS completed_campaigns
       FROM users u
       JOIN influencer_profiles ip ON ip.user_id = u.id
       LEFT JOIN scorecards sc ON sc.user_id = u.id
       WHERE u.role = 'influencer' AND u.status = 'active'`,
    ),
  ]);
  const campaign = assertFound(oppRows[0], "Brand campaign");
  const scored = creatorRows
    .map((creator) => ({
      ...creator,
      ...scoreCreatorRecommendation(campaign, creator),
    }))
    .sort((a, b) => b.matchScore - a.matchScore);

  return {
    campaign,
    prediction: predictCampaignPerformance(campaign, scored),
    recommendations: scored,
  };
}

export async function createBrandTrackingLink(
  db: DbClient,
  brandUserId: number,
  input: TrackingLinkInput,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const [{ rows: oppRows }, { rows: existing }] = await Promise.all([
    db.query<{ id: number }>(
      "SELECT id FROM opportunities WHERE id = ? AND brand_id = ?",
      [input.opportunityId, brand.id],
    ),
    db.query<{ id: number }>(
      "SELECT id FROM campaign_tracking_links WHERE discount_code = ?",
      [input.discountCode],
    ),
  ]);
  assertFound(oppRows[0], "Brand campaign");
  if (existing.length > 0) throw conflict("Discount code already exists");

  const res = await db.query(
    `INSERT INTO campaign_tracking_links
      (opportunity_id, brand_id, influencer_user_id, utm_source, utm_medium, utm_campaign, discount_code)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.opportunityId,
      brand.id,
      input.influencerUserId ?? null,
      input.utmSource,
      input.utmMedium,
      input.utmCampaign,
      input.discountCode,
    ],
  );
  const { rows } = await db.query(
    "SELECT * FROM campaign_tracking_links WHERE id = ?",
    [res.insertId],
  );
  await logAudit(
    db,
    brandUserId,
    "tracking_link_created",
    "campaign_tracking_link",
    res.insertId!,
    input.discountCode,
  );
  return { link: rows[0] };
}

export async function recordBrandTrackingMetrics(
  db: DbClient,
  brandUserId: number,
  id: number,
  metrics: { clicks: number; conversions: number; revenueRs: number },
) {
  const brand = await getBrandForUser(db, brandUserId);
  const res = await db.query(
    `UPDATE campaign_tracking_links
     SET clicks = clicks + ?, conversions = conversions + ?, revenue_rs = revenue_rs + ?
     WHERE id = ? AND brand_id = ?`,
    [metrics.clicks, metrics.conversions, metrics.revenueRs, id, brand.id],
  );
  if (!res.rowCount) assertFound(undefined, "Tracking link");
  const { rows } = await db.query(
    "SELECT * FROM campaign_tracking_links WHERE id = ?",
    [id],
  );
  return { link: rows[0] };
}

export async function createBrandCompetitorAd(
  db: DbClient,
  brandUserId: number,
  input: CompetitorAdInput,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const res = await db.query(
    `INSERT INTO competitor_ads
      (brand_id, competitor_name, platform, niche, campaign_hook, estimated_spend_rs, estimated_reach, ad_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      brand.id,
      input.competitorName,
      input.platform,
      input.niche,
      input.campaignHook,
      input.estimatedSpendRs,
      input.estimatedReach,
      input.adUrl,
    ],
  );
  const { rows } = await db.query("SELECT * FROM competitor_ads WHERE id = ?", [
    res.insertId,
  ]);
  return { competitorAd: rows[0] };
}

export async function deleteBrandCompetitorAd(
  db: DbClient,
  brandUserId: number,
  id: number,
) {
  const brand = await getBrandForUser(db, brandUserId);
  const res = await db.query(
    "DELETE FROM competitor_ads WHERE id = ? AND brand_id = ?",
    [id, brand.id],
  );
  if (!res.rowCount) assertFound(undefined, "Competitor ad");
  return { ok: true };
}

export async function buildBrandPdfReport(
  db: DbClient,
  brandUserId: number,
): Promise<Buffer> {
  const overview = await getBrandOverview(db, brandUserId);
  const totalClicks = (
    overview.trackingLinks as Array<{ clicks: number }>
  ).reduce((s, l) => s + Number(l.clicks || 0), 0);
  const totalRevenue = (
    overview.trackingLinks as Array<{ revenue_rs: number }>
  ).reduce((s, l) => s + Number(l.revenue_rs || 0), 0);

  return buildPdfReport(
    `${overview.brand.name} - Brand CRM & Campaign Report`,
    `Industry: ${overview.brand.industry} | Location: ${overview.brand.location} | Generated: ${new Date().toISOString().slice(0, 10)}`,
    [
      {
        heading: "1. Workspace KPIs",
        lines: [
          `Campaigns: ${overview.kpis.totalCampaigns} (${overview.kpis.activeCampaigns} live)`,
          `Applicants: ${overview.kpis.totalApplicants} | Shortlisted: ${overview.kpis.shortlistedApplicants} | Saved in CRM: ${overview.kpis.savedCreators}`,
          `Tracked UTM Clicks: ${totalClicks} | Attributed Revenue: INR ${totalRevenue}`,
        ],
      },
      {
        heading: "2. Campaigns & AI Performance Predictions",
        lines: (
          overview.campaigns as Array<{
            title: string;
            status: string;
            accepted_count: number;
            prediction: { expectedViews: number; expectedConversions: number; confidence: string };
          }>
        ).map(
          (c) =>
            `${c.title} [${c.status}] - Applicants: ${c.accepted_count} | Forecast: ${c.prediction.expectedViews} views, ${c.prediction.expectedConversions} conv (${c.prediction.confidence})`,
        ),
      },
      {
        heading: "3. UTM & Discount Code Attribution",
        lines: (
          overview.trackingLinks as Array<{
            discount_code: string;
            utm_campaign: string;
            clicks: number;
            conversions: number;
            revenue_rs: number;
          }>
        ).map(
          (l) =>
            `${l.discount_code} (${l.utm_campaign}) - ${l.clicks} clicks, ${l.conversions} conversions, INR ${l.revenue_rs}`,
        ),
      },
      {
        heading: "4. Competitor Ad Benchmarks",
        lines: (
          overview.competitorAds as Array<{
            competitor_name: string;
            platform: string;
            campaign_hook: string;
            estimated_spend_rs: number;
          }>
        ).map(
          (ad) =>
            `${ad.competitor_name} (${ad.platform}): ${ad.campaign_hook} | Est. Spend INR ${ad.estimated_spend_rs}`,
        ),
      },
    ],
  );
}

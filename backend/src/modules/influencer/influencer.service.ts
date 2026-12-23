import {
  awardPoints,
  getActiveSubscription,
  logAudit,
  notifyAdmins,
} from "../../common/domain.ts";
import { analyzeEngagement } from "../../common/intelligence.ts";
import { assertFound, conflict, paymentRequired } from "../../common/errors.ts";
import { SUBSCRIPTION_PRICE_RS } from "../../config/index.ts";
import type { DbClient } from "../../types/index.ts";
import type {
  OpportunityDecision,
  SocialSyncInput,
} from "./influencer.validation.ts";

interface InfluencerOpportunityRow {
  id: number;
  title: string;
  brand_name: string;
  platform: string;
  niche: string;
  min_followers: number;
  max_followers: number;
  slots: number;
  my_decision: string | null;
  my_stage: string | null;
  [key: string]: unknown;
}

export async function listInfluencerOpportunities(
  db: DbClient,
  userId: number,
) {
  const [activeSub, { rows }] = await Promise.all([
    getActiveSubscription(db, userId),
    db.query<InfluencerOpportunityRow>(
      `SELECT o.*, b.name AS brand_name, a.decision AS my_decision, a.stage AS my_stage,
              a.assigned_deliverables, a.progress_note
       FROM opportunities o
       JOIN brands b ON b.id = o.brand_id
       LEFT JOIN applications a ON a.opportunity_id = o.id AND a.influencer_user_id = ?
       WHERE o.status = 'published' ORDER BY o.created_at DESC`,
      [userId],
    ),
  ]);

  if (!activeSub) {
    return {
      isSubscribed: false,
      totalAvailable: rows.length,
      opportunities: rows.map((o) => ({
        id: o.id,
        locked: true,
        teaserTitle: "Confidential Brand Campaign",
        platform: o.platform,
        niche: o.niche,
        min_followers: o.min_followers,
        max_followers: o.max_followers,
        slots: o.slots,
        my_decision: o.my_decision,
        my_stage: o.my_stage,
      })),
    };
  }

  if (rows.length > 0) {
    await db.query(
      "INSERT IGNORE INTO opportunity_views (opportunity_id, user_id) SELECT id, ? FROM opportunities WHERE status = 'published'",
      [userId],
    );
  }

  return {
    isSubscribed: true,
    totalAvailable: rows.length,
    opportunities: rows.map((o) => ({ ...o, locked: false })),
  };
}

export async function respondToOpportunity(
  db: DbClient,
  userId: number,
  opportunityId: number,
  decision: OpportunityDecision,
) {
  if (!(await getActiveSubscription(db, userId))) {
    throw paymentRequired(
      `Active ₹${SUBSCRIPTION_PRICE_RS} subscription required before accepting or passing opportunities`,
    );
  }

  const application = await db.transaction(async (tx) => {
    const { rows: oppRows } = await tx.query<{
      id: number;
      title: string;
      brand_name: string;
    }>(
      "SELECT o.id, o.title, b.name AS brand_name FROM opportunities o JOIN brands b ON b.id = o.brand_id WHERE o.id = ? AND o.status = 'published'",
      [opportunityId],
    );
    const opp = assertFound(oppRows[0], "Published opportunity");

    const { rows: existing } = await tx.query<{ id: number; decision: string }>(
      "SELECT id, decision FROM applications WHERE opportunity_id = ? AND influencer_user_id = ?",
      [opportunityId, userId],
    );
    if (existing.length > 0)
      throw conflict(`You already ${existing[0].decision} this opportunity`);

    const stage = decision === "accepted" ? "Applications Received" : "Passed";
    const insertAppRes = await tx.query(
      "INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage) VALUES (?, ?, ?, ?)",
      [opportunityId, userId, decision, stage],
    );
    const { rows: appRows } = await tx.query<{ id: number }>(
      "SELECT * FROM applications WHERE id = ?",
      [insertAppRes.insertId],
    );
    const app = appRows[0];

    if (decision === "accepted") {
      await tx.query(
        "UPDATE scorecards SET accepted_campaigns = accepted_campaigns + 1, updated_at = NOW(3) WHERE user_id = ?",
        [userId],
      );
      await awardPoints(tx, {
        userId,
        applicationId: app.id,
        ruleKey: "accept_opportunity",
        reason: `Accepted ${opp.title}`,
      });
      await notifyAdmins(
        tx,
        "new_opportunity_acceptance",
        "New Opportunity Acceptance",
        `Creator #${userId} accepted "${opp.title}" (${opp.brand_name}).`,
      );
    }

    await logAudit(
      tx,
      userId,
      `opportunity_${decision}`,
      "application",
      app.id,
      opp.title,
    );
    return app;
  });

  return { application };
}

export async function requestCompletion(
  db: DbClient,
  userId: number,
  applicationId: number,
  note: string,
) {
  const { rows } = await db.query<{ id: number; title: string }>(
    "SELECT a.id, o.title FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = ? AND a.influencer_user_id = ? AND a.decision = 'accepted'",
    [applicationId, userId],
  );
  const app = assertFound(rows[0], "Application");

  await db.query(
    "UPDATE applications SET progress_note = ?, updated_at = NOW(3) WHERE id = ?",
    [note, applicationId],
  );
  await notifyAdmins(
    db,
    "campaign_completion_request",
    "Campaign Completion Request",
    `Creator #${userId} requested completion review for "${app.title}".`,
  );
  return { ok: true };
}

export async function getInfluencerDashboard(db: DbClient, userId: number) {
  const [
    subscription,
    { rows: profRows },
    { rows: oppCount },
    { rows: appCounts },
    { rows: scRows },
    { rows: medals },
    { rows: pointsHistory },
    { rows: refEarnings },
    { rows: leaderboard },
    { rows: myApplications },
    { rows: notifications },
    { rows: socialAccounts },
    { rows: trackingLinks },
  ] = await Promise.all([
    getActiveSubscription(db, userId),
    db.query("SELECT * FROM influencer_profiles WHERE user_id = ?", [userId]),
    db.query<{ cnt: number }>(
      "SELECT CAST(COUNT(*) AS SIGNED) AS cnt FROM opportunities WHERE status = 'published'",
    ),
    db.query<{
      accepted_total: number;
      completed_total: number;
      pending_total: number;
    }>(
      `SELECT
         CAST(COALESCE(SUM(CASE WHEN decision = 'accepted' THEN 1 ELSE 0 END), 0) AS SIGNED) AS accepted_total,
         CAST(COALESCE(SUM(CASE WHEN stage = 'Completed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS completed_total,
         CAST(COALESCE(SUM(CASE WHEN decision = 'accepted' AND stage IN ('Applications Received', 'Shortlisted') THEN 1 ELSE 0 END), 0) AS SIGNED) AS pending_total
       FROM applications WHERE influencer_user_id = ?`,
      [userId],
    ),
    db.query<{ total_points: number; current_medal_code: string }>(
      "SELECT total_points, current_medal_code FROM scorecards WHERE user_id = ?",
      [userId],
    ),
    db.query<{
      id: number;
      code: string;
      name: string;
      min_points: number;
      rank_order: number;
    }>("SELECT * FROM medals ORDER BY rank_order ASC"),
    db.query(
      "SELECT * FROM points_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 25",
      [userId],
    ),
    db.query<{ earned_rs: number }>(
      "SELECT CAST(COALESCE(SUM(CASE WHEN status IN ('approved', 'paid') THEN amount_rs ELSE 0 END), 0) AS SIGNED) AS earned_rs FROM referral_rewards WHERE referrer_user_id = ?",
      [userId],
    ),
    db.query(
      `SELECT p.full_name, p.instagram_username, p.niche, s.total_points, s.current_medal_code, s.completed_campaigns
       FROM scorecards s JOIN influencer_profiles p ON p.user_id = s.user_id JOIN users u ON u.id = s.user_id
       WHERE u.status = 'active' ORDER BY s.total_points DESC, s.completed_campaigns DESC LIMIT 10`,
    ),
    db.query(
      `SELECT a.*, o.title, o.platform, o.compensation, o.deadline, b.name AS brand_name,
              cf.rating AS feedback_rating, cf.comment AS feedback_comment
       FROM applications a JOIN opportunities o ON o.id = a.opportunity_id JOIN brands b ON b.id = o.brand_id
       LEFT JOIN campaign_feedback cf ON cf.application_id = a.id
       WHERE a.influencer_user_id = ? ORDER BY a.updated_at DESC`,
      [userId],
    ),
    db.query(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30",
      [userId],
    ),
    db.query(
      "SELECT * FROM social_sync_accounts WHERE user_id = ? ORDER BY last_synced_at DESC",
      [userId],
    ),
    db.query(
      `SELECT t.*, o.title AS opportunity_title, b.name AS brand_name
       FROM campaign_tracking_links t
       JOIN opportunities o ON o.id = t.opportunity_id
       JOIN brands b ON b.id = t.brand_id
       WHERE t.influencer_user_id = ?
       ORDER BY t.created_at DESC`,
      [userId],
    ),
  ]);

  const sc = scRows[0] || { total_points: 0, current_medal_code: "BRONZE" };
  const currentMedal =
    medals.find((m) => m.code === sc.current_medal_code) || medals[0];
  const nextMedal = medals.find((m) => m.min_points > sc.total_points) || null;
  const progressPct =
    nextMedal && currentMedal
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((sc.total_points - currentMedal.min_points) /
                Math.max(1, nextMedal.min_points - currentMedal.min_points)) *
                100,
            ),
          ),
        )
      : 100;

  return {
    profile: profRows[0] || null,
    isSubscribed: Boolean(subscription),
    subscription,
    kpis: {
      availableOpportunities: oppCount[0].cnt,
      acceptedOpportunities: appCounts[0].accepted_total,
      completedCampaigns: appCounts[0].completed_total,
      pendingApplications: appCounts[0].pending_total,
      currentPoints: sc.total_points,
      currentMedal: currentMedal?.name || "Bronze Medal",
      currentMedalCode: sc.current_medal_code,
      nextMedal: nextMedal
        ? {
            name: nextMedal.name,
            minPoints: nextMedal.min_points,
            pointsNeeded: nextMedal.min_points - sc.total_points,
          }
        : null,
      progressPct,
      referralEarningsRs: refEarnings[0].earned_rs,
    },
    medals,
    pointsHistory,
    leaderboard,
    myApplications,
    notifications,
    socialAccounts,
    trackingLinks,
  };
}

/** Syncs creator social handle (real YouTube Data API when YOUTUBE_API_KEY is configured, otherwise simulated) and updates fraud authenticity metrics. */
export async function syncSocialAccount(
  db: DbClient,
  userId: number,
  input: SocialSyncInput,
) {
  let followers = input.followers;
  const avgLikes = input.avgLikes;
  const avgComments = input.avgComments;
  let syncMode: "api" | "simulated" = "simulated";

  const ytKey = process.env.YOUTUBE_API_KEY?.trim();
  if (input.platform === "YouTube" && ytKey) {
    try {
      const handleParam = input.handle.startsWith("@")
        ? `forHandle=${encodeURIComponent(input.handle)}`
        : `forUsername=${encodeURIComponent(input.handle)}`;
      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=statistics&${handleParam}&key=${encodeURIComponent(ytKey)}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          items?: Array<{ statistics?: { subscriberCount?: string } }>;
        };
        const subs = Number(data.items?.[0]?.statistics?.subscriberCount);
        if (Number.isFinite(subs) && subs > 0) {
          followers = subs;
          syncMode = "api";
        }
      }
    } catch {
      // Fallback to provided metrics when external API is unreachable
    }
  }

  const analysis = analyzeEngagement(followers, avgLikes, avgComments);
  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO social_sync_accounts
        (user_id, platform, handle, followers, avg_likes, avg_comments, engagement_rate, authenticity_score, sync_mode, last_synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3))
       ON DUPLICATE KEY UPDATE
         handle = VALUES(handle),
         followers = VALUES(followers),
         avg_likes = VALUES(avg_likes),
         avg_comments = VALUES(avg_comments),
         engagement_rate = VALUES(engagement_rate),
         authenticity_score = VALUES(authenticity_score),
         sync_mode = VALUES(sync_mode),
         last_synced_at = NOW(3)`,
      [
        userId,
        input.platform,
        input.handle,
        followers,
        avgLikes,
        avgComments,
        analysis.engagementRate,
        analysis.authenticityScore,
        syncMode,
      ],
    );

    const handleCol =
      input.platform === "Instagram" ? "instagram_username" : "youtube_channel";
    await tx.query(
      `UPDATE influencer_profiles
       SET ${handleCol} = ?, total_followers = GREATEST(total_followers, ?),
           avg_likes = ?, avg_comments = ?, engagement_rate = ?,
           audience_authenticity_score = ?, fake_engagement_flag = ?, social_synced_at = NOW(3)
       WHERE user_id = ?`,
      [
        input.handle,
        followers,
        avgLikes,
        avgComments,
        analysis.engagementRate,
        analysis.authenticityScore,
        analysis.fakeEngagementFlag,
        userId,
      ],
    );

    if (analysis.fakeEngagementFlag === "suspicious") {
      await notifyAdmins(
        tx,
        "fraud_engagement_alert",
        "Suspicious Engagement Sync Detected",
        `Creator #${userId} (${input.platform}: ${input.handle}) scored ${analysis.authenticityScore}% authenticity (${analysis.analysisNote}).`,
      );
    }

    await logAudit(
      tx,
      userId,
      "social_account_synced",
      "user",
      userId,
      `${input.platform}:${syncMode}:${analysis.fakeEngagementFlag}`,
    );
  });

  return {
    platform: input.platform,
    handle: input.handle,
    followers,
    syncMode,
    ...analysis,
  };
}

export async function getInfluencerReferrals(db: DbClient, userId: number) {
  const [{ rows: prof }, { rows: referrals }] = await Promise.all([
    db.query<{ referral_code: string }>(
      "SELECT referral_code FROM influencer_profiles WHERE user_id = ?",
      [userId],
    ),
    db.query<{
      id: number;
      referral_status: string;
      created_at: string;
      referred_name: string;
      referred_email: string;
      reward_id: number | null;
      amount_rs: number | null;
      reward_status: string | null;
      payout_reference: string | null;
      paid_at: string | null;
    }>(
      `SELECT r.id, r.status AS referral_status, r.created_at,
              ip.full_name AS referred_name, u.email AS referred_email,
              rr.id AS reward_id, rr.amount_rs, rr.status AS reward_status, rr.payout_reference, rr.paid_at
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       JOIN influencer_profiles ip ON ip.user_id = r.referred_user_id
       LEFT JOIN referral_rewards rr ON rr.referral_id = r.id
       WHERE r.referrer_user_id = ? ORDER BY r.created_at DESC`,
      [userId],
    ),
  ]);

  let pendingReferrals = 0;
  let successfulReferrals = 0;
  let totalEarnedRs = 0;
  let pendingRewardsRs = 0;
  let paidRewardsRs = 0;

  for (const r of referrals) {
    if (r.referral_status === "pending") pendingReferrals++;
    else if (r.referral_status === "qualified") successfulReferrals++;
    const amt = r.amount_rs || 0;
    if (r.reward_status === "approved") totalEarnedRs += amt;
    else if (r.reward_status === "paid") {
      totalEarnedRs += amt;
      paidRewardsRs += amt;
    } else if (r.reward_status === "pending") {
      pendingRewardsRs += amt;
    }
  }

  return {
    referralCode: prof[0]?.referral_code || "",
    summary: {
      totalReferrals: referrals.length,
      pendingReferrals,
      successfulReferrals,
      totalEarnedRs,
      pendingRewardsRs,
      paidRewardsRs,
    },
    referrals,
  };
}

import { createNotification, logAudit } from "../../common/domain.ts";
import { assertFound } from "../../common/errors.ts";
import { REFERRAL_REWARD_RS, type MedalCode } from "../../config/index.ts";
import type { DbClient, QueryExecutor } from "../../types/index.ts";

interface VerifiedPaymentRow {
  id: number;
  full_name: string | null;
  email: string;
  gateway: string;
  amount_rs: number;
  is_simulated: boolean;
  webhook_verified: boolean;
  created_at: string;
}

function queryVerifiedPayments(db: QueryExecutor, from: string, to: string) {
  return db
    .query<VerifiedPaymentRow>(
      `SELECT p.id, u.email, ip.full_name, p.gateway, p.amount_rs, p.is_simulated, p.webhook_verified, p.created_at
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN influencer_profiles ip ON ip.user_id = p.user_id
       WHERE p.status = 'verified' AND p.created_at::date BETWEEN $1::date AND $2::date
       ORDER BY p.created_at DESC`,
      [from, to],
    )
    .then((r) => r.rows);
}

export async function getAdminOverview(db: DbClient, adminUserId: number) {
  const [
    { rows: infStats },
    { rows: oppStats },
    { rows: appStats },
    { rows: revStats },
    { rows: refStats },
    { rows: monthlyRegistrations },
    { rows: subscriptionRevenue },
    { rows: opportunityMetrics },
    { rows: notifications },
  ] = await Promise.all([
    db.query<{ total_influencers: number; active_subscribers: number }>(`
      SELECT
        COUNT(*)::int AS total_influencers,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active' AND s.expires_at > NOW()
        ))::int AS active_subscribers
      FROM users u WHERE u.role = 'influencer'
    `),
    db.query<{ total_opportunities: number; active_campaigns: number }>(
      "SELECT COUNT(*)::int AS total_opportunities, COUNT(*) FILTER (WHERE status = 'published')::int AS active_campaigns FROM opportunities",
    ),
    db.query<{
      pending_applications: number;
      accepted_opportunities: number;
      completed_campaigns: number;
    }>(`
      SELECT
        COUNT(*) FILTER (WHERE decision = 'accepted' AND stage IN ('Applications Received', 'Shortlisted'))::int AS pending_applications,
        COUNT(*) FILTER (WHERE decision = 'accepted')::int AS accepted_opportunities,
        COUNT(*) FILTER (WHERE stage = 'Completed')::int AS completed_campaigns
      FROM applications
    `),
    db.query<{ total_revenue_rs: number }>(
      "SELECT COALESCE(SUM(amount_rs), 0)::int AS total_revenue_rs FROM payments WHERE status = 'verified'",
    ),
    db.query<{ referral_liabilities_rs: number }>(
      "SELECT COALESCE(SUM(amount_rs), 0)::int AS referral_liabilities_rs FROM referral_rewards WHERE status IN ('pending', 'approved')",
    ),
    db.query(
      "SELECT TO_CHAR(created_at, 'YYYY-MM') AS month, COUNT(*)::int AS registrations FROM users WHERE role = 'influencer' GROUP BY 1 ORDER BY 1 ASC",
    ),
    db.query(
      "SELECT TO_CHAR(created_at, 'YYYY-MM') AS month, COALESCE(SUM(amount_rs), 0)::int AS revenue_rs FROM payments WHERE status = 'verified' GROUP BY 1 ORDER BY 1 ASC",
    ),
    db.query(`
      SELECT LEFT(o.title, 18) AS campaign,
        COUNT(*) FILTER (WHERE a.decision = 'accepted')::int AS accepted,
        COUNT(*) FILTER (WHERE a.decision = 'passed')::int AS passed,
        COUNT(*) FILTER (WHERE a.stage = 'Completed')::int AS completed
      FROM opportunities o LEFT JOIN applications a ON a.opportunity_id = o.id
      GROUP BY o.id, o.title ORDER BY o.id ASC LIMIT 8
    `),
    db.query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20",
      [adminUserId],
    ),
  ]);

  const totalInfluencers = infStats[0].total_influencers;
  const activeSubscribers = infStats[0].active_subscribers;

  return {
    kpis: {
      totalInfluencers,
      activeSubscribers,
      freeRegistrations: Math.max(0, totalInfluencers - activeSubscribers),
      totalOpportunities: oppStats[0].total_opportunities,
      activeCampaigns: oppStats[0].active_campaigns,
      pendingApplications: appStats[0].pending_applications,
      acceptedOpportunities: appStats[0].accepted_opportunities,
      completedCampaigns: appStats[0].completed_campaigns,
      totalSubscriptionRevenueRs: revStats[0].total_revenue_rs,
      referralLiabilitiesRs: refStats[0].referral_liabilities_rs,
    },
    charts: { monthlyRegistrations, subscriptionRevenue, opportunityMetrics },
    notifications,
  };
}

export async function updateGamification(
  db: DbClient,
  adminId: number,
  medals: Array<{ code: MedalCode; min_points: number }>,
  rules: Array<{ rule_key: string; points: number }>,
) {
  await db.transaction(async (tx) => {
    for (const m of medals) {
      await tx.query("UPDATE medals SET min_points = $1 WHERE code = $2", [
        m.min_points,
        m.code,
      ]);
    }
    for (const r of rules) {
      await tx.query(
        "UPDATE points_rules SET points = $1 WHERE rule_key = $2",
        [r.points, r.rule_key],
      );
    }
    await logAudit(
      tx,
      adminId,
      "gamification_updated",
      "config",
      "medals",
      "Updated thresholds & rules",
    );
  });
  return { ok: true };
}

export async function handleReferralAction(
  db: DbClient,
  adminId: number,
  rewardId: number,
  action: "approve" | "pay" | "reject",
  payoutReference: string,
) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{
      id: number;
      referral_id: number;
      referrer_user_id: number;
    }>(
      "SELECT id, referral_id, referrer_user_id FROM referral_rewards WHERE id = $1",
      [rewardId],
    );
    const reward = assertFound(rows[0], "Referral reward");

    if (action === "approve") {
      await tx.query(
        "UPDATE referral_rewards SET status = 'approved', reviewed_by = $1 WHERE id = $2",
        [adminId, rewardId],
      );
    } else if (action === "pay") {
      await tx.query(
        "UPDATE referral_rewards SET status = 'paid', payout_reference = $1, reviewed_by = $2, paid_at = NOW() WHERE id = $3",
        [payoutReference || `PAYOUT-${rewardId}`, adminId, rewardId],
      );
      await createNotification(
        tx,
        reward.referrer_user_id,
        "referral_reward_earned",
        `₹${REFERRAL_REWARD_RS} Referral Paid`,
        `Your ₹${REFERRAL_REWARD_RS} referral payout (${payoutReference || "UPI"}) is complete.`,
      );
    } else {
      await tx.query(
        "UPDATE referral_rewards SET status = 'rejected', reviewed_by = $1 WHERE id = $2",
        [adminId, rewardId],
      );
      await tx.query(
        "UPDATE referrals SET status = 'fraudulent' WHERE id = $1",
        [reward.referral_id],
      );
    }

    await logAudit(
      tx,
      adminId,
      `referral_reward_${action}`,
      "referral_reward",
      rewardId,
      payoutReference,
    );
  });
  return { ok: true };
}

export async function getReports(db: DbClient, from: string, to: string) {
  const [
    revenue,
    { rows: medalDistribution },
    { rows: campaignPerformance },
    { rows: referralPerformance },
  ] = await Promise.all([
    queryVerifiedPayments(db, from, to),
    db.query(
      "SELECT current_medal_code AS medal, COUNT(*)::int AS count FROM scorecards GROUP BY current_medal_code",
    ),
    db.query(
      `SELECT o.id, o.title, b.name AS brand_name,
                COUNT(*) FILTER (WHERE a.decision = 'accepted')::int AS accepted,
                COUNT(*) FILTER (WHERE a.decision = 'passed')::int AS passed,
                COUNT(*) FILTER (WHERE a.stage = 'Completed')::int AS completed
         FROM opportunities o JOIN brands b ON b.id = o.brand_id LEFT JOIN applications a ON a.opportunity_id = o.id
         WHERE o.created_at::date BETWEEN $1::date AND $2::date GROUP BY o.id, o.title, b.name`,
      [from, to],
    ),
    db.query(
      `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(amount_rs), 0)::int AS total_rs
         FROM referral_rewards WHERE created_at::date BETWEEN $1::date AND $2::date GROUP BY status`,
      [from, to],
    ),
  ]);
  return {
    revenue,
    medalDistribution,
    campaignPerformance,
    referralPerformance,
  };
}

export async function exportRevenueCsv(
  db: DbClient,
  from: string,
  to: string,
): Promise<string> {
  const rows = await queryVerifiedPayments(db, from, to);
  const header =
    "payment_id,influencer_name,email,gateway,amount_rs,is_simulated,webhook_verified,created_at";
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
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

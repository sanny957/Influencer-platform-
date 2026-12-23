import { createNotification, logAudit } from "../../common/domain.ts";
import {
  buildPdfReport,
  runCampaignAlertSweep,
} from "../../common/intelligence.ts";
import { assertFound, conflict } from "../../common/errors.ts";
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
       WHERE p.status = 'verified' AND DATE(p.created_at) BETWEEN ? AND ?
       ORDER BY p.created_at DESC`,
      [from, to],
    )
    .then((r) => r.rows);
}

export async function getAdminOverview(db: DbClient, adminUserId: number) {
  await runCampaignAlertSweep(db);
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
        CAST(COUNT(*) AS SIGNED) AS total_influencers,
        CAST(COALESCE(SUM(CASE WHEN EXISTS (
          SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active' AND s.expires_at > NOW(3)
        ) THEN 1 ELSE 0 END), 0) AS SIGNED) AS active_subscribers
      FROM users u WHERE u.role = 'influencer'
    `),
    db.query<{ total_opportunities: number; active_campaigns: number }>(
      "SELECT CAST(COUNT(*) AS SIGNED) AS total_opportunities, CAST(COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS SIGNED) AS active_campaigns FROM opportunities",
    ),
    db.query<{
      pending_applications: number;
      accepted_opportunities: number;
      completed_campaigns: number;
    }>(`
      SELECT
        CAST(COALESCE(SUM(CASE WHEN decision = 'accepted' AND stage IN ('Applications Received', 'Shortlisted') THEN 1 ELSE 0 END), 0) AS SIGNED) AS pending_applications,
        CAST(COALESCE(SUM(CASE WHEN decision = 'accepted' THEN 1 ELSE 0 END), 0) AS SIGNED) AS accepted_opportunities,
        CAST(COALESCE(SUM(CASE WHEN stage = 'Completed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS completed_campaigns
      FROM applications
    `),
    db.query<{ total_revenue_rs: number }>(
      "SELECT CAST(COALESCE(SUM(amount_rs), 0) AS SIGNED) AS total_revenue_rs FROM payments WHERE status = 'verified'",
    ),
    db.query<{ referral_liabilities_rs: number }>(
      "SELECT CAST(COALESCE(SUM(amount_rs), 0) AS SIGNED) AS referral_liabilities_rs FROM referral_rewards WHERE status IN ('pending', 'approved')",
    ),
    db.query(
      "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, CAST(COUNT(*) AS SIGNED) AS registrations FROM users WHERE role = 'influencer' GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month ASC",
    ),
    db.query(
      "SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, CAST(COALESCE(SUM(amount_rs), 0) AS SIGNED) AS revenue_rs FROM payments WHERE status = 'verified' GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month ASC",
    ),
    db.query(`
      SELECT LEFT(o.title, 18) AS campaign,
        CAST(COALESCE(SUM(CASE WHEN a.decision = 'accepted' THEN 1 ELSE 0 END), 0) AS SIGNED) AS accepted,
        CAST(COALESCE(SUM(CASE WHEN a.decision = 'passed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS passed,
        CAST(COALESCE(SUM(CASE WHEN a.stage = 'Completed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS completed
      FROM opportunities o LEFT JOIN applications a ON a.opportunity_id = o.id
      GROUP BY o.id, o.title ORDER BY o.id ASC LIMIT 8
    `),
    db.query(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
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

export async function getGamification(db: DbClient) {
  const [{ rows: medals }, { rows: rules }] = await Promise.all([
    db.query("SELECT * FROM medals ORDER BY rank_order ASC"),
    db.query("SELECT * FROM points_rules ORDER BY rule_key ASC"),
  ]);
  return { medals, rules };
}

export async function listReferrals(db: DbClient) {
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
     ORDER BY r.created_at DESC`,
  );
  return { referrals: rows };
}

export async function updateGamification(
  db: DbClient,
  adminId: number,
  medals: Array<{ code: MedalCode; min_points: number }>,
  rules: Array<{ rule_key: string; points: number }>,
) {
  await db.transaction(async (tx) => {
    for (const m of medals) {
      await tx.query("UPDATE medals SET min_points = ? WHERE code = ?", [
        m.min_points,
        m.code,
      ]);
    }
    for (const r of rules) {
      await tx.query("UPDATE points_rules SET points = ? WHERE rule_key = ?", [
        r.points,
        r.rule_key,
      ]);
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
      status: string;
    }>(
      "SELECT id, referral_id, referrer_user_id, status FROM referral_rewards WHERE id = ?",
      [rewardId],
    );
    const reward = assertFound(rows[0], "Referral reward");

    if (action === "approve") {
      if (reward.status !== "pending") {
        throw conflict(
          `Cannot approve a referral reward with status '${reward.status}'`,
        );
      }
      await tx.query(
        "UPDATE referral_rewards SET status = 'approved', reviewed_by = ? WHERE id = ? AND status = 'pending'",
        [adminId, rewardId],
      );
    } else if (action === "pay") {
      if (reward.status !== "pending" && reward.status !== "approved") {
        throw conflict(
          `Cannot pay a referral reward with status '${reward.status}'`,
        );
      }
      await tx.query(
        "UPDATE referral_rewards SET status = 'paid', payout_reference = ?, reviewed_by = ?, paid_at = NOW(3) WHERE id = ? AND status IN ('pending', 'approved')",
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
      if (reward.status !== "pending" && reward.status !== "approved") {
        throw conflict(
          `Cannot reject a referral reward with status '${reward.status}'`,
        );
      }
      await tx.query(
        "UPDATE referral_rewards SET status = 'rejected', reviewed_by = ? WHERE id = ? AND status IN ('pending', 'approved')",
        [adminId, rewardId],
      );
      await tx.query(
        "UPDATE referrals SET status = 'fraudulent' WHERE id = ?",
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
      "SELECT current_medal_code AS medal, CAST(COUNT(*) AS SIGNED) AS count FROM scorecards GROUP BY current_medal_code",
    ),
    db.query(
      `SELECT o.id, o.title, b.name AS brand_name,
                CAST(COALESCE(SUM(CASE WHEN a.decision = 'accepted' THEN 1 ELSE 0 END), 0) AS SIGNED) AS accepted,
                CAST(COALESCE(SUM(CASE WHEN a.decision = 'passed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS passed,
                CAST(COALESCE(SUM(CASE WHEN a.stage = 'Completed' THEN 1 ELSE 0 END), 0) AS SIGNED) AS completed
         FROM opportunities o JOIN brands b ON b.id = o.brand_id LEFT JOIN applications a ON a.opportunity_id = o.id
         WHERE DATE(o.created_at) BETWEEN ? AND ? GROUP BY o.id, o.title, b.name`,
      [from, to],
    ),
    db.query(
      `SELECT status, CAST(COUNT(*) AS SIGNED) AS count, CAST(COALESCE(SUM(amount_rs), 0) AS SIGNED) AS total_rs
         FROM referral_rewards WHERE DATE(created_at) BETWEEN ? AND ? GROUP BY status`,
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

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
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
      csvCell(r.full_name),
      csvCell(r.email),
      r.gateway,
      r.amount_rs,
      r.is_simulated,
      r.webhook_verified,
      new Date(r.created_at).toISOString(),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

export async function triggerAlertSweep(db: DbClient) {
  const alertsCreated = await runCampaignAlertSweep(db);
  return { alertsCreated };
}

export async function buildAdminPdfReport(
  db: DbClient,
  from: string,
  to: string,
): Promise<Buffer> {
  const data = await getReports(db, from, to);
  const totalRevenue = data.revenue.reduce((sum, r) => sum + r.amount_rs, 0);

  return buildPdfReport(
    "Influencer Opportunity Platform - Executive Report",
    `Period: ${from} to ${to} | Generated: ${new Date().toISOString().slice(0, 10)}`,
    [
      {
        heading: "1. Subscription Revenue Summary",
        lines: [
          `Verified Payments: ${data.revenue.length}`,
          `Total Subscription Revenue: INR ${totalRevenue}`,
          ...data.revenue
            .slice(0, 10)
            .map(
              (r) =>
                `#${r.id} ${r.full_name || r.email} | INR ${r.amount_rs} | ${r.gateway}${r.is_simulated ? " (demo)" : ""}`,
            ),
        ],
      },
      {
        heading: "2. Medal Distribution",
        lines: (
          data.medalDistribution as Array<{ medal: string; count: number }>
        ).map((m) => `${m.medal}: ${m.count} creator(s)`),
      },
      {
        heading: "3. Campaign Performance",
        lines: (
          data.campaignPerformance as Array<{
            title: string;
            brand_name: string;
            accepted: number;
            passed: number;
            completed: number;
          }>
        ).map(
          (c) =>
            `${c.title} (${c.brand_name}) - Accepted: ${c.accepted}, Passed: ${c.passed}, Completed: ${c.completed}`,
        ),
      },
      {
        heading: "4. Referral Liabilities & Payouts",
        lines: (
          data.referralPerformance as Array<{
            status: string;
            count: number;
            total_rs: number;
          }>
        ).map((r) => `${r.status}: ${r.count} reward(s), INR ${r.total_rs}`),
      },
    ],
  );
}

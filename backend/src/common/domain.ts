import {
  MEDAL_RANK,
  REFERRAL_REWARD_RS,
  SUBSCRIPTION_PRICE_RS,
  type MedalCode,
} from "../config/index.ts";
import type { QueryExecutor, SubscriptionRow } from "../types/index.ts";

export interface AwardPointsInput {
  userId: number;
  applicationId?: number | null;
  ruleKey: string;
  pointsDelta?: number | null;
  reason: string;
  awardedBy?: number | null;
}

export async function createNotification(
  db: QueryExecutor,
  userId: number,
  type: string,
  title: string,
  message: string,
): Promise<void> {
  await db.query(
    "INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)",
    [userId, type, title, message],
  );
}

export async function notifyRole(
  db: QueryExecutor,
  role: "admin" | "influencer",
  type: string,
  title: string,
  message: string,
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (user_id, type, title, message)
     SELECT id, ?, ?, ? FROM users WHERE role = ? AND status = 'active'`,
    [type, title, message, role],
  );
}

export const notifyAdmins = (
  db: QueryExecutor,
  type: string,
  title: string,
  message: string,
): Promise<void> => notifyRole(db, "admin", type, title, message);

export async function markNotificationsRead(
  db: QueryExecutor,
  userId: number,
  notificationId?: number,
): Promise<void> {
  if (notificationId !== undefined) {
    await db.query(
      "UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?",
      [notificationId, userId],
    );
    return;
  }
  await db.query("UPDATE notifications SET is_read = TRUE WHERE user_id = ?", [
    userId,
  ]);
}

export async function logAudit(
  db: QueryExecutor,
  actorUserId: number | null,
  action: string,
  entityType: string,
  entityId: string | number,
  details = "",
): Promise<void> {
  await db.query(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)",
    [actorUserId, action, entityType, String(entityId), details],
  );
}

export async function getActiveSubscription(
  db: QueryExecutor,
  userId: number,
): Promise<SubscriptionRow | null> {
  await db.query(
    "UPDATE subscriptions SET status = 'expired' WHERE user_id = ? AND status = 'active' AND expires_at <= NOW(3)",
    [userId],
  );
  const { rows } = await db.query<SubscriptionRow>(
    `SELECT * FROM subscriptions
     WHERE user_id = ? AND status = 'active' AND expires_at > NOW(3)
     ORDER BY expires_at DESC LIMIT 1`,
    [userId],
  );
  return rows[0] || null;
}

export async function awardPoints(
  db: QueryExecutor,
  {
    userId,
    applicationId = null,
    ruleKey,
    pointsDelta = null,
    reason,
    awardedBy = null,
  }: AwardPointsInput,
): Promise<{
  pointsAwarded: number;
  totalPoints: number;
  medalCode: MedalCode;
}> {
  let pts = pointsDelta;
  if (pts === null || pts === undefined) {
    const { rows } = await db.query<{ points: number }>(
      "SELECT points FROM points_rules WHERE rule_key = ?",
      [ruleKey],
    );
    pts = rows[0]?.points ?? 0;
  }
  await db.query(
    `INSERT INTO points_transactions (user_id, application_id, rule_key, points, reason, awarded_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, applicationId, ruleKey, pts, reason, awardedBy],
  );
  await db.query(
    `UPDATE scorecards
     SET total_points = GREATEST(0, total_points + ?), updated_at = NOW(3)
     WHERE user_id = ?`,
    [pts, userId],
  );
  const [{ rows: sc }, { rows: medals }] = await Promise.all([
    db.query<{ total_points: number; current_medal_code: MedalCode }>(
      "SELECT total_points, current_medal_code FROM scorecards WHERE user_id = ?",
      [userId],
    ),
    db.query<{ code: MedalCode; name: string; min_points: number }>(
      "SELECT code, name, min_points FROM medals ORDER BY min_points DESC",
    ),
  ]);

  const totalPoints = sc[0]?.total_points ?? 0;
  const prevCode: MedalCode = sc[0]?.current_medal_code ?? "BRONZE";
  const matched = medals.find((m) => totalPoints >= m.min_points);
  const nextCode: MedalCode = matched?.code ?? "BRONZE";
  const nextName = matched?.name ?? "Bronze Medal";

  if (nextCode !== prevCode) {
    await db.query(
      "UPDATE scorecards SET current_medal_code = ?, updated_at = NOW(3) WHERE user_id = ?",
      [nextCode, userId],
    );
    if (totalPoints > 0 && MEDAL_RANK[nextCode] > MEDAL_RANK[prevCode]) {
      await createNotification(
        db,
        userId,
        "medal_upgraded",
        `Medal Upgraded to ${nextName}!`,
        `Congratulations! Your scorecard reached ${totalPoints} points and unlocked ${nextName}.`,
      );
    }
  }

  return { pointsAwarded: pts, totalPoints, medalCode: nextCode };
}

export async function qualifyReferralOnSubscription(
  db: QueryExecutor,
  referredUserId: number,
): Promise<{ id: number; referrer_user_id: number } | null> {
  const { rows } = await db.query<{ id: number; referrer_user_id: number }>(
    "SELECT id, referrer_user_id FROM referrals WHERE referred_user_id = ? AND status = 'pending'",
    [referredUserId],
  );
  const referral = rows[0];
  if (!referral) return null;

  await db.query("UPDATE referrals SET status = 'qualified' WHERE id = ?", [
    referral.id,
  ]);
  const { rows: existingReward } = await db.query<{ id: number }>(
    "SELECT id FROM referral_rewards WHERE referral_id = ?",
    [referral.id],
  );
  if (existingReward.length > 0) return referral;

  await db.query(
    "INSERT INTO referral_rewards (referral_id, referrer_user_id, amount_rs, status) VALUES (?, ?, ?, 'pending')",
    [referral.id, referral.referrer_user_id, REFERRAL_REWARD_RS],
  );
  await createNotification(
    db,
    referral.referrer_user_id,
    "referral_reward_earned",
    `₹${REFERRAL_REWARD_RS} Referral Reward Unlocked`,
    `Your referred creator activated a ₹${SUBSCRIPTION_PRICE_RS} subscription. ₹${REFERRAL_REWARD_RS} reward is queued for admin approval.`,
  );
  await notifyAdmins(
    db,
    "new_referral",
    `Qualifying ₹${REFERRAL_REWARD_RS} Referral Pending Approval`,
    `Referral #${referral.id} qualified after ₹${SUBSCRIPTION_PRICE_RS} subscription payment.`,
  );
  return referral;
}

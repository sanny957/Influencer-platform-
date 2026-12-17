export async function createNotification(db, userId, type, title, message) {
  await db.query(
    "INSERT INTO notifications (user_id, type, title, message) VALUES ($1, $2, $3, $4)",
    [userId, type, title, message]
  );
}

export async function notifyAdmins(db, type, title, message) {
  const { rows } = await db.query("SELECT id FROM users WHERE role = 'admin' AND status = 'active'");
  for (const admin of rows) {
    await createNotification(db, admin.id, type, title, message);
  }
}

export async function logAudit(db, actorUserId, action, entityType, entityId, details = "") {
  await db.query(
    "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5)",
    [actorUserId, action, entityType, String(entityId), details]
  );
}

export async function getActiveSubscription(db, userId) {
  // Expire elapsed active subscriptions first so status stays consistent.
  await db.query(
    "UPDATE subscriptions SET status = 'expired' WHERE user_id = $1 AND status = 'active' AND expires_at <= NOW()",
    [userId]
  );
  const { rows } = await db.query(
    `SELECT * FROM subscriptions
     WHERE user_id = $1 AND status = 'active' AND expires_at > NOW()
     ORDER BY expires_at DESC LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

export async function recomputeMedal(db, userId, totalPoints) {
  const { rows: medals } = await db.query(
    "SELECT code, name, min_points FROM medals ORDER BY min_points DESC"
  );
  let nextCode = "BRONZE";
  let nextName = "Bronze Medal";
  for (const m of medals) {
    if (totalPoints >= m.min_points) {
      nextCode = m.code;
      nextName = m.name;
      break;
    }
  }
  const { rows: prevRows } = await db.query(
    "SELECT current_medal_code FROM scorecards WHERE user_id = $1",
    [userId]
  );
  const prevCode = prevRows[0]?.current_medal_code || "BRONZE";
  await db.query(
    "UPDATE scorecards SET current_medal_code = $1, updated_at = NOW() WHERE user_id = $2",
    [nextCode, userId]
  );
  if (nextCode !== prevCode && totalPoints > 0) {
    const rank = { BRONZE: 1, SILVER: 2, GOLD: 3 };
    if ((rank[nextCode] || 0) > (rank[prevCode] || 0)) {
      await createNotification(
        db,
        userId,
        "medal_upgraded",
        `Medal Upgraded to ${nextName}!`,
        `Congratulations! Your scorecard reached ${totalPoints} points and unlocked ${nextName}.`
      );
    }
  }
  return nextCode;
}

export async function awardPoints(db, { userId, applicationId = null, ruleKey, pointsDelta = null, reason, awardedBy = null }) {
  let pts = pointsDelta;
  if (pts === null || pts === undefined) {
    const { rows } = await db.query("SELECT points FROM points_rules WHERE rule_key = $1", [ruleKey]);
    pts = rows[0]?.points ?? 0;
  }
  await db.query(
    `INSERT INTO points_transactions (user_id, application_id, rule_key, points, reason, awarded_by)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, applicationId, ruleKey, pts, reason, awardedBy]
  );
  const { rows: sc } = await db.query(
    `UPDATE scorecards
     SET total_points = GREATEST(0, total_points + $1), updated_at = NOW()
     WHERE user_id = $2
     RETURNING total_points`,
    [pts, userId]
  );
  const totalPoints = sc[0]?.total_points ?? 0;
  const medalCode = await recomputeMedal(db, userId, totalPoints);
  return { pointsAwarded: pts, totalPoints, medalCode };
}

export async function qualifyReferralOnSubscription(db, referredUserId) {
  const { rows } = await db.query(
    "SELECT * FROM referrals WHERE referred_user_id = $1 AND status = 'pending'",
    [referredUserId]
  );
  const referral = rows[0];
  if (!referral) return null;

  await db.query("UPDATE referrals SET status = 'qualified' WHERE id = $1", [referral.id]);
  const { rows: existingReward } = await db.query(
    "SELECT id FROM referral_rewards WHERE referral_id = $1",
    [referral.id]
  );
  if (existingReward.length > 0) return referral;

  await db.query(
    `INSERT INTO referral_rewards (referral_id, referrer_user_id, amount_rs, status)
     VALUES ($1, $2, 100, 'pending')`,
    [referral.id, referral.referrer_user_id]
  );
  await createNotification(
    db,
    referral.referrer_user_id,
    "referral_reward_earned",
    "₹100 Referral Reward Unlocked",
    "Your referred creator activated a ₹99 subscription. ₹100 reward is queued for admin approval."
  );
  await notifyAdmins(
    db,
    "new_referral",
    "Qualifying ₹100 Referral Pending Approval",
    `Referral #${referral.id} qualified after ₹99 subscription payment.`
  );
  return referral;
}

import crypto from "node:crypto";
import {
  getActiveSubscription,
  logAudit,
  notifyAdmins,
} from "../../common/domain.ts";
import {
  badRequest,
  conflict,
  forbidden,
  unauthorized,
} from "../../common/errors.ts";
import { env } from "../../config/index.ts";
import {
  hashPassword,
  hashResetToken,
  signToken,
  verifyPassword,
} from "../../lib/crypto.ts";
import type { AuthUser, DbClient, UserRole } from "../../types/index.ts";
import type { RegisterInput } from "./auth.validation.ts";

function makeReferralCode(name: string): string {
  const prefix =
    name
      .replace(/[^a-zA-Z]/g, "")
      .toUpperCase()
      .slice(0, 5) || "CR";
  return `${prefix}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

export async function registerInfluencer(db: DbClient, input: RegisterInput) {
  const { user, tokenVersion, ownCode } = await db.transaction(async (tx) => {
    const { rows: existing } = await tx.query<{ id: number }>(
      "SELECT id FROM users WHERE email = $1",
      [input.email],
    );
    if (existing.length > 0) throw conflict("Email already registered");

    let referrerId: number | null = null;
    if (input.referralCode) {
      const { rows: refRows } = await tx.query<{ user_id: number }>(
        "SELECT user_id FROM influencer_profiles WHERE referral_code = $1",
        [input.referralCode],
      );
      referrerId = refRows[0]?.user_id ?? null;
    }

    const passwordHash = await hashPassword(input.password);
    const { rows: userRows } = await tx.query<
      AuthUser & { token_version: number }
    >(
      "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'influencer') RETURNING id, email, role, status, token_version",
      [input.email, passwordHash],
    );
    const { token_version: ver, ...created } = userRows[0];
    if (referrerId === created.id) referrerId = null;

    const code = makeReferralCode(input.fullName);
    await tx.query(
      `INSERT INTO influencer_profiles
        (user_id, full_name, phone, instagram_username, youtube_channel, other_socials, total_followers, niche, city, portfolio_url, referral_code, referred_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        created.id,
        input.fullName,
        input.phone,
        input.instagramUsername,
        input.youtubeChannel,
        input.otherSocials,
        input.totalFollowers,
        input.niche,
        input.city,
        input.portfolioUrl,
        code,
        referrerId,
      ],
    );
    await tx.query(
      "INSERT INTO scorecards (user_id, total_points, current_medal_code) VALUES ($1, 0, 'BRONZE')",
      [created.id],
    );
    if (referrerId) {
      await tx.query(
        "INSERT INTO referrals (referrer_user_id, referred_user_id, referral_code, status) VALUES ($1, $2, $3, 'pending')",
        [referrerId, created.id, input.referralCode],
      );
    }

    await notifyAdmins(
      tx,
      "new_registration",
      "New Influencer Registered",
      `${input.fullName} (${input.email}) joined the platform.`,
    );
    await logAudit(
      tx,
      created.id,
      "influencer_registered",
      "user",
      created.id,
      input.email,
    );
    return { user: created, tokenVersion: ver, ownCode: code };
  });

  return {
    token: signToken({ sub: user.id, role: user.role, ver: tokenVersion }),
    user: { ...user, fullName: input.fullName, referralCode: ownCode },
  };
}

export async function loginUser(
  db: DbClient,
  email: string,
  password: string,
  role?: UserRole,
) {
  const { rows } = await db.query<
    AuthUser & { password_hash: string; token_version: number }
  >(
    "SELECT id, email, password_hash, role, status, token_version FROM users WHERE email = $1",
    [email],
  );
  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw unauthorized("Invalid email or password");
  }
  if (role && user.role !== role)
    throw forbidden(`Please use the ${user.role} login portal`);
  if (user.status !== "active")
    throw forbidden("Your account is suspended. Contact admin.");

  await logAudit(db, user.id, "user_login", "user", user.id, user.role);
  return {
    token: signToken({
      sub: user.id,
      role: user.role,
      ver: user.token_version,
    }),
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    },
  };
}

export async function issuePasswordReset(db: DbClient, email: string) {
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM users WHERE email = $1",
    [email],
  );
  if (!rows[0])
    return {
      message: "If that email exists, a reset token has been generated.",
    };

  const token = crypto.randomBytes(16).toString("hex");
  await db.query(
    "UPDATE users SET reset_token = $1, reset_token_expires_at = NOW() + INTERVAL '15 minutes' WHERE id = $2",
    [hashResetToken(token), rows[0].id],
  );
  // In non-production local/demo mode, return the token directly since no SMTP server is configured.
  if (env.NODE_ENV !== "production") {
    return { message: "Password reset token generated.", resetToken: token };
  }
  return { message: "If that email exists, a reset link has been sent." };
}

export async function resetPassword(
  db: DbClient,
  token: string,
  newPassword: string,
) {
  const passwordHash = await hashPassword(newPassword);
  const { rows } = await db.query<{ id: number }>(
    `UPDATE users
     SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL, token_version = token_version + 1
     WHERE reset_token = $2 AND reset_token_expires_at > NOW()
     RETURNING id`,
    [passwordHash, hashResetToken(token)],
  );
  if (!rows[0]) throw badRequest("Invalid or expired reset token");
  return { message: "Password updated successfully" };
}

export async function logoutUser(db: DbClient, userId: number) {
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE users SET token_version = token_version + 1 WHERE id = $1",
      [userId],
    );
    await logAudit(tx, userId, "user_logout", "user", userId, "");
  });
  return { ok: true };
}

export async function getSessionProfile(db: DbClient, user: AuthUser) {
  if (user.role === "admin") {
    const { rows } = await db.query<{ full_name: string; title: string }>(
      "SELECT full_name, title FROM admin_profiles WHERE user_id = $1",
      [user.id],
    );
    return { user, profile: rows[0] || { full_name: "Administrator" } };
  }
  const [{ rows: prof }, subscription, { rows: sc }] = await Promise.all([
    db.query("SELECT * FROM influencer_profiles WHERE user_id = $1", [user.id]),
    getActiveSubscription(db, user.id),
    db.query("SELECT * FROM scorecards WHERE user_id = $1", [user.id]),
  ]);
  return {
    user,
    profile: prof[0] || null,
    subscription,
    isSubscribed: Boolean(subscription),
    scorecard: sc[0] || null,
  };
}

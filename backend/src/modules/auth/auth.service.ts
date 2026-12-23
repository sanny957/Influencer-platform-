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
import type { FirebaseTokenVerifier } from "../../lib/firebase.ts";
import type {
  AuthUser,
  DbClient,
  QueryExecutor,
  UserRole,
} from "../../types/index.ts";
import type {
  FirebaseRegisterInput,
  RegisterBrandInput,
  RegisterInput,
} from "./auth.validation.ts";

type InfluencerProfileData = Omit<RegisterInput, "email" | "password">;

function makeReferralCode(name: string): string {
  const prefix =
    name
      .replace(/[^a-zA-Z]/g, "")
      .toUpperCase()
      .slice(0, 5) || "CR";
  return `${prefix}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

function assertLoginAllowed(user: AuthUser, role?: UserRole): void {
  if (role && user.role !== role) {
    throw forbidden(`Please use the ${user.role} login portal`);
  }
  if (user.status !== "active") {
    throw forbidden("Your account is suspended. Contact admin.");
  }
}

function issueAuthResponse(user: AuthUser, tokenVersion: number) {
  return {
    token: signToken({ sub: user.id, role: user.role, ver: tokenVersion }),
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    },
  };
}

async function createInfluencerRecords(
  tx: QueryExecutor,
  params: {
    email: string;
    passwordHash: string;
    firebaseUid: string | null;
    profile: InfluencerProfileData;
    auditAction: string;
  },
) {
  const { email, passwordHash, firebaseUid, profile, auditAction } = params;
  const { rows: existing } = await tx.query<{
    id: number;
    firebase_uid: string | null;
  }>(
    firebaseUid
      ? "SELECT id, firebase_uid FROM users WHERE firebase_uid = ? OR email = ?"
      : "SELECT id, firebase_uid FROM users WHERE email = ?",
    firebaseUid ? [firebaseUid, email] : [email],
  );
  if (existing.length > 0) {
    const uidMatch =
      firebaseUid && existing.some((r) => r.firebase_uid === firebaseUid);
    throw conflict(
      uidMatch
        ? "Firebase account already registered"
        : "Email already registered",
    );
  }

  let referrerId: number | null = null;
  if (profile.referralCode) {
    const { rows: refRows } = await tx.query<{ user_id: number }>(
      "SELECT user_id FROM influencer_profiles WHERE referral_code = ?",
      [profile.referralCode],
    );
    referrerId = refRows[0]?.user_id ?? null;
  }

  const insertUserRes = await tx.query(
    "INSERT INTO users (email, password_hash, role, firebase_uid) VALUES (?, ?, 'influencer', ?)",
    [email, passwordHash, firebaseUid],
  );
  const { rows: userRows } = await tx.query<
    AuthUser & { token_version: number }
  >(
    "SELECT id, email, role, status, token_version FROM users WHERE id = ?",
    [insertUserRes.insertId],
  );
  const { token_version: tokenVersion, ...user } = userRows[0];
  if (referrerId === user.id) referrerId = null;

  const ownCode = makeReferralCode(profile.fullName);
  await tx.query(
    `INSERT INTO influencer_profiles
      (user_id, full_name, phone, instagram_username, youtube_channel, other_socials, total_followers, niche, city, portfolio_url, referral_code, referred_by_user_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      user.id,
      profile.fullName,
      profile.phone,
      profile.instagramUsername,
      profile.youtubeChannel,
      profile.otherSocials,
      profile.totalFollowers,
      profile.niche,
      profile.city,
      profile.portfolioUrl,
      ownCode,
      referrerId,
    ],
  );
  await tx.query(
    "INSERT INTO scorecards (user_id, total_points, current_medal_code) VALUES (?, 0, 'BRONZE')",
    [user.id],
  );
  if (referrerId) {
    await tx.query(
      "INSERT INTO referrals (referrer_user_id, referred_user_id, referral_code, status) VALUES (?, ?, ?, 'pending')",
      [referrerId, user.id, profile.referralCode],
    );
  }

  await notifyAdmins(
    tx,
    "new_registration",
    "New Influencer Registered",
    `${profile.fullName} (${email}) joined the platform.`,
  );
  await logAudit(tx, user.id, auditAction, "user", user.id, email);
  return { user, tokenVersion, ownCode };
}

export async function registerInfluencer(db: DbClient, input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);
  const { user, tokenVersion, ownCode } = await db.transaction((tx) =>
    createInfluencerRecords(tx, {
      email: input.email,
      passwordHash,
      firebaseUid: null,
      profile: input,
      auditAction: "influencer_registered",
    }),
  );

  return {
    token: signToken({ sub: user.id, role: user.role, ver: tokenVersion }),
    user: { ...user, fullName: input.fullName, referralCode: ownCode },
  };
}

export async function registerBrand(db: DbClient, input: RegisterBrandInput) {
  const passwordHash = await hashPassword(input.password);
  const { user, tokenVersion, brandId } = await db.transaction(async (tx) => {
    const { rows: existing } = await tx.query<{ id: number }>(
      "SELECT id FROM users WHERE email = ?",
      [input.email],
    );
    if (existing.length > 0) throw conflict("Email already registered");

    const userRes = await tx.query(
      "INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'brand')",
      [input.email, passwordHash],
    );
    const { rows: userRows } = await tx.query<
      AuthUser & { token_version: number }
    >(
      "SELECT id, email, role, status, token_version FROM users WHERE id = ?",
      [userRes.insertId],
    );
    const { token_version: tv, ...createdUser } = userRows[0];

    const brandRes = await tx.query(
      `INSERT INTO brands (user_id, name, contact_person, email, phone, industry, website, location, description, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        createdUser.id,
        input.name,
        input.contactPerson,
        input.email,
        input.phone,
        input.industry,
        input.website,
        input.location,
        input.description,
      ],
    );

    await notifyAdmins(
      tx,
      "new_registration",
      "New Brand Registered",
      `${input.name} (${input.email}) joined to discover creators.`,
    );
    await logAudit(
      tx,
      createdUser.id,
      "brand_registered",
      "brand",
      brandRes.insertId!,
      input.name,
    );
    return {
      user: createdUser,
      tokenVersion: tv,
      brandId: brandRes.insertId!,
    };
  });

  return {
    token: signToken({ sub: user.id, role: user.role, ver: tokenVersion }),
    user: { ...user, fullName: input.name, brandId },
  };
}

/**
 * Authenticates an existing user via a verified Firebase ID token, or returns
 * `needsOnboarding: true` for new influencers completing social profile setup.
 */
export async function loginWithFirebase(
  db: DbClient,
  verifyFirebaseToken: FirebaseTokenVerifier,
  idToken: string,
  role?: UserRole,
) {
  const claims = await verifyFirebaseToken(idToken);
  const { rows } = await db.query<
    AuthUser & { firebase_uid: string | null; token_version: number }
  >(
    "SELECT id, email, role, status, firebase_uid, token_version FROM users WHERE firebase_uid = ? OR email = ?",
    [claims.uid, claims.email],
  );
  const matchedByUid = rows.find((r) => r.firebase_uid === claims.uid);
  const user = matchedByUid ?? rows[0];

  if (!user) {
    if (role === "admin") {
      throw forbidden(
        "Admin accounts must be pre-provisioned by an administrator.",
      );
    }
    if (role === "brand") {
      throw forbidden(
        "Please register your brand account with email and password first.",
      );
    }
    return {
      needsOnboarding: true as const,
      firebaseUser: {
        uid: claims.uid,
        email: claims.email,
        fullName: claims.name,
        emailVerified: claims.emailVerified,
      },
    };
  }

  if (!matchedByUid && !claims.emailVerified) {
    throw forbidden(
      "Please verify your email address in Firebase before linking this account.",
    );
  }
  if (user.firebase_uid && user.firebase_uid !== claims.uid) {
    throw conflict("Email is already linked to another Firebase account");
  }

  assertLoginAllowed(user, role);

  if (!user.firebase_uid) {
    const { rowCount } = await db.query(
      "UPDATE users SET firebase_uid = ? WHERE id = ? AND firebase_uid IS NULL",
      [claims.uid, user.id],
    );
    if (rowCount === 0) {
      throw conflict("Email is already linked to another Firebase account");
    }
  }

  await logAudit(db, user.id, "firebase_login", "user", user.id, user.role);
  return {
    needsOnboarding: false as const,
    ...issueAuthResponse(user, user.token_version),
  };
}

/** Completes registration for a Firebase-authenticated creator with profile & referral details. */
export async function registerFirebaseInfluencer(
  db: DbClient,
  verifyFirebaseToken: FirebaseTokenVerifier,
  input: FirebaseRegisterInput,
) {
  const claims = await verifyFirebaseToken(input.idToken);
  const passwordHash = await hashPassword(
    crypto.randomBytes(24).toString("hex"),
  );
  const { user, tokenVersion, ownCode } = await db.transaction((tx) =>
    createInfluencerRecords(tx, {
      email: claims.email,
      passwordHash,
      firebaseUid: claims.uid,
      profile: input,
      auditAction: "firebase_influencer_registered",
    }),
  );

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
    "SELECT id, email, password_hash, role, status, token_version FROM users WHERE email = ?",
    [email],
  );
  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw unauthorized("Invalid email or password");
  }
  assertLoginAllowed(user, role);

  await logAudit(db, user.id, "user_login", "user", user.id, user.role);
  return issueAuthResponse(user, user.token_version);
}

export async function issuePasswordReset(db: DbClient, email: string) {
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM users WHERE email = ?",
    [email],
  );
  if (!rows[0])
    return {
      message: "If that email exists, a reset token has been generated.",
    };

  const token = crypto.randomBytes(16).toString("hex");
  await db.query(
    "UPDATE users SET reset_token = ?, reset_token_expires_at = DATE_ADD(NOW(3), INTERVAL 15 MINUTE) WHERE id = ?",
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
  const res = await db.query(
    `UPDATE users
     SET password_hash = ?, reset_token = NULL, reset_token_expires_at = NULL, token_version = token_version + 1
     WHERE reset_token = ? AND reset_token_expires_at > NOW(3)`,
    [passwordHash, hashResetToken(token)],
  );
  if (!res.rowCount) throw badRequest("Invalid or expired reset token");
  return { message: "Password updated successfully" };
}

export async function logoutUser(db: DbClient, userId: number) {
  await db.transaction(async (tx) => {
    await tx.query(
      "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
      [userId],
    );
    await logAudit(tx, userId, "user_logout", "user", userId, "");
  });
  return { ok: true };
}

export async function getSessionProfile(db: DbClient, user: AuthUser) {
  if (user.role === "admin") {
    const { rows } = await db.query<{ full_name: string; title: string }>(
      "SELECT full_name, title FROM admin_profiles WHERE user_id = ?",
      [user.id],
    );
    return { user, profile: rows[0] || { full_name: "Administrator" } };
  }
  if (user.role === "brand") {
    const { rows } = await db.query(
      "SELECT * FROM brands WHERE user_id = ? LIMIT 1",
      [user.id],
    );
    return { user, profile: rows[0] || null };
  }
  const [{ rows: prof }, subscription, { rows: sc }] = await Promise.all([
    db.query("SELECT * FROM influencer_profiles WHERE user_id = ?", [user.id]),
    getActiveSubscription(db, user.id),
    db.query("SELECT * FROM scorecards WHERE user_id = ?", [user.id]),
  ]);
  return {
    user,
    profile: prof[0] || null,
    subscription,
    isSubscribed: Boolean(subscription),
    scorecard: sc[0] || null,
  };
}

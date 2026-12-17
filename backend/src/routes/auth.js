import crypto from "node:crypto";
import { Router } from "express";
import { hashPassword, signToken, verifyPassword } from "../auth.js";
import { getActiveSubscription, logAudit, notifyAdmins } from "../services.js";

function makeReferralCode(name) {
  const prefix = String(name || "CR")
    .replace(/[^a-zA-Z]/g, "")
    .toUpperCase()
    .slice(0, 5) || "CR";
  return `${prefix}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

export function createAuthRouter(db, requireAuth) {
  const router = Router();

  router.post("/register", async (req, res) => {
    const {
      fullName,
      email,
      phone,
      password,
      instagramUsername = "",
      youtubeChannel = "",
      otherSocials = "",
      totalFollowers = 0,
      niche,
      city,
      portfolioUrl = "",
      referralCode = "",
    } = req.body || {};

    const cleanEmail = String(email || "").trim().toLowerCase();
    const followers = Number(totalFollowers);
    if (!fullName || !cleanEmail || !cleanEmail.includes("@") || !phone || !password || password.length < 6 || !niche || !city) {
      return res.status(400).json({
        error: "Full name, valid email, phone, password (6+ chars), niche, and city are required",
      });
    }
    if (!Number.isInteger(followers) || followers < 0) {
      return res.status(400).json({ error: "Total followers must be a non-negative integer" });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const { rows: existing } = await tx.query("SELECT id FROM users WHERE email = $1", [cleanEmail]);
        if (existing.length > 0) {
          const err = new Error("Email already registered");
          err.status = 409;
          throw err;
        }

        let referrerUserId = null;
        const cleanRef = String(referralCode || "").trim().toUpperCase();
        if (cleanRef) {
          const { rows: refRows } = await tx.query(
            "SELECT user_id FROM influencer_profiles WHERE referral_code = $1",
            [cleanRef]
          );
          if (refRows[0]) {
            referrerUserId = refRows[0].user_id;
          }
        }

        const { rows: userRows } = await tx.query(
          "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'influencer') RETURNING id, email, role, status",
          [cleanEmail, hashPassword(password)]
        );
        const user = userRows[0];

        // Prevent self-referral by email/id even if code somehow collided
        if (referrerUserId === user.id) referrerUserId = null;

        const ownCode = makeReferralCode(fullName);
        await tx.query(
          `INSERT INTO influencer_profiles
            (user_id, full_name, phone, instagram_username, youtube_channel, other_socials, total_followers, niche, city, portfolio_url, referral_code, referred_by_user_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            user.id,
            String(fullName).trim(),
            String(phone).trim(),
            String(instagramUsername).trim(),
            String(youtubeChannel).trim(),
            String(otherSocials).trim(),
            followers,
            String(niche).trim(),
            String(city).trim(),
            String(portfolioUrl).trim(),
            ownCode,
            referrerUserId,
          ]
        );

        await tx.query(
          "INSERT INTO scorecards (user_id, total_points, current_medal_code) VALUES ($1, 0, 'BRONZE')",
          [user.id]
        );

        if (referrerUserId) {
          await tx.query(
            "INSERT INTO referrals (referrer_user_id, referred_user_id, referral_code, status) VALUES ($1, $2, $3, 'pending')",
            [referrerUserId, user.id, cleanRef]
          );
        }

        await notifyAdmins(
          tx,
          "new_registration",
          "New Influencer Registered",
          `${String(fullName).trim()} (${cleanEmail}) joined the platform.`
        );
        await logAudit(tx, user.id, "influencer_registered", "user", user.id, cleanEmail);

        return { user, ownCode };
      });

      const token = signToken({ sub: result.user.id, role: result.user.role });
      res.status(201).json({
        token,
        user: { ...result.user, fullName: String(fullName).trim(), referralCode: result.ownCode },
      });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message || "Registration failed" });
    }
  });

  router.post("/login", async (req, res) => {
    const { email, password, role } = req.body || {};
    const cleanEmail = String(email || "").trim().toLowerCase();
    const { rows } = await db.query(
      "SELECT id, email, password_hash, role, status FROM users WHERE email = $1",
      [cleanEmail]
    );
    const user = rows[0];
    if (!user || !verifyPassword(String(password || ""), user.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    if (role && user.role !== role) {
      return res.status(403).json({ error: `Please use the ${user.role} login portal` });
    }
    if (user.status !== "active") {
      return res.status(403).json({ error: "Your account is suspended. Contact admin." });
    }
    const token = signToken({ sub: user.id, role: user.role });
    await logAudit(db, user.id, "user_login", "user", user.id, user.role);
    res.json({ token, user: { id: user.id, email: user.email, role: user.role, status: user.status } });
  });

  router.post("/forgot-password", async (req, res) => {
    const cleanEmail = String(req.body?.email || "").trim().toLowerCase();
    const { rows } = await db.query("SELECT id FROM users WHERE email = $1", [cleanEmail]);
    if (!rows[0]) {
      return res.json({ message: "If that email exists, a reset token has been generated." });
    }
    const token = crypto.randomBytes(16).toString("hex");
    await db.query(
      "UPDATE users SET reset_token = $1, reset_token_expires_at = NOW() + INTERVAL '15 minutes' WHERE id = $2",
      [token, rows[0].id]
    );
    // shortcut: returns resetToken in JSON because no SMTP server is configured in local demo mode.
    res.json({ message: "Password reset token generated.", resetToken: token });
  });

  router.post("/reset-password", async (req, res) => {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: "Valid token and password (6+ chars) required" });
    }
    const { rows } = await db.query(
      "SELECT id FROM users WHERE reset_token = $1 AND reset_token_expires_at > NOW()",
      [String(token).trim()]
    );
    if (!rows[0]) {
      return res.status(400).json({ error: "Invalid or expired reset token" });
    }
    await db.query(
      "UPDATE users SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2",
      [hashPassword(String(newPassword)), rows[0].id]
    );
    res.json({ message: "Password updated successfully" });
  });

  router.get("/me", requireAuth, async (req, res) => {
    if (req.user.role === "admin") {
      const { rows } = await db.query("SELECT full_name, title FROM admin_profiles WHERE user_id = $1", [req.user.id]);
      return res.json({ user: req.user, profile: rows[0] || { full_name: "Administrator" } });
    }
    const { rows: prof } = await db.query("SELECT * FROM influencer_profiles WHERE user_id = $1", [req.user.id]);
    const activeSub = await getActiveSubscription(db, req.user.id);
    const { rows: sc } = await db.query("SELECT * FROM scorecards WHERE user_id = $1", [req.user.id]);
    res.json({
      user: req.user,
      profile: prof[0] || null,
      subscription: activeSub,
      isSubscribed: Boolean(activeSub),
      scorecard: sc[0] || null,
    });
  });

  router.post("/logout", requireAuth, async (req, res) => {
    await logAudit(db, req.user.id, "user_logout", "user", req.user.id, "");
    res.json({ ok: true });
  });

  return router;
}

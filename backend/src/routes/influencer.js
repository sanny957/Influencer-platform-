import { Router } from "express";
import { requireRole } from "../auth.js";
import { awardPoints, getActiveSubscription, logAudit, notifyAdmins } from "../services.js";

export function createInfluencerRouter(db, requireAuth) {
  const router = Router();
  router.use(requireAuth, requireRole("influencer"));

  router.get("/opportunities", async (req, res) => {
    const activeSub = await getActiveSubscription(db, req.user.id);
    const isSubscribed = Boolean(activeSub);

    const { rows } = await db.query(
      `SELECT o.*, b.name AS brand_name, a.decision AS my_decision, a.stage AS my_stage,
              a.assigned_deliverables, a.progress_note
       FROM opportunities o
       JOIN brands b ON b.id = o.brand_id
       LEFT JOIN applications a ON a.opportunity_id = o.id AND a.influencer_user_id = $1
       WHERE o.status = 'published'
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );

    if (!isSubscribed) {
      // Backend authorization: strip all confidential campaign & brand fields for unsubscribed users
      const blurred = rows.map((o) => ({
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
      }));
      return res.json({ isSubscribed: false, totalAvailable: rows.length, opportunities: blurred });
    }

    for (const o of rows) {
      await db.query(
        "INSERT INTO opportunity_views (opportunity_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [o.id, req.user.id]
      );
    }

    return res.json({
      isSubscribed: true,
      totalAvailable: rows.length,
      opportunities: rows.map((o) => ({ ...o, locked: false })),
    });
  });

  router.post("/opportunities/:id/respond", async (req, res) => {
    const oppId = Number(req.params.id);
    const decision = req.body?.decision;
    if (!Number.isInteger(oppId) || !["accepted", "passed"].includes(decision)) {
      return res.status(400).json({ error: "Valid opportunity id and decision ('accepted' or 'passed') required" });
    }

    const activeSub = await getActiveSubscription(db, req.user.id);
    if (!activeSub) {
      return res.status(402).json({ error: "Active ₹99 subscription required before accepting or passing opportunities" });
    }

    try {
      const outcome = await db.transaction(async (tx) => {
        const { rows: oppRows } = await tx.query(
          `SELECT o.*, b.name AS brand_name FROM opportunities o
           JOIN brands b ON b.id = o.brand_id
           WHERE o.id = $1 AND o.status = 'published'`,
          [oppId]
        );
        const opp = oppRows[0];
        if (!opp) {
          const e = new Error("Published opportunity not found");
          e.status = 404;
          throw e;
        }

        const { rows: existing } = await tx.query(
          "SELECT id, decision FROM applications WHERE opportunity_id = $1 AND influencer_user_id = $2",
          [oppId, req.user.id]
        );
        if (existing.length > 0) {
          const e = new Error(`You already ${existing[0].decision} this opportunity`);
          e.status = 409;
          throw e;
        }

        const stage = decision === "accepted" ? "Applications Received" : "Passed";
        const { rows: appRows } = await tx.query(
          `INSERT INTO applications (opportunity_id, influencer_user_id, decision, stage)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [oppId, req.user.id, decision, stage]
        );
        const app = appRows[0];

        if (decision === "accepted") {
          await tx.query(
            "UPDATE scorecards SET accepted_campaigns = accepted_campaigns + 1, updated_at = NOW() WHERE user_id = $1",
            [req.user.id]
          );
          await awardPoints(tx, {
            userId: req.user.id,
            applicationId: app.id,
            ruleKey: "accept_opportunity",
            reason: `Accepted ${opp.title}`,
          });
          await notifyAdmins(
            tx,
            "new_opportunity_acceptance",
            "New Opportunity Acceptance",
            `Creator #${req.user.id} accepted "${opp.title}" (${opp.brand_name}).`
          );
        }

        await logAudit(tx, req.user.id, `opportunity_${decision}`, "application", app.id, opp.title);
        return app;
      });

      res.status(201).json({ application: outcome });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.post("/applications/:id/request-completion", async (req, res) => {
    const appId = Number(req.params.id);
    const note = String(req.body?.note || "Deliverables submitted for review.").trim();
    const { rows } = await db.query(
      `SELECT a.*, o.title FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       WHERE a.id = $1 AND a.influencer_user_id = $2 AND a.decision = 'accepted'`,
      [appId, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: "Application not found" });
    await db.query(
      "UPDATE applications SET progress_note = $1, updated_at = NOW() WHERE id = $2",
      [note, appId]
    );
    await notifyAdmins(
      db,
      "campaign_completion_request",
      "Campaign Completion Request",
      `Creator #${req.user.id} requested completion review for "${rows[0].title}".`
    );
    res.json({ ok: true });
  });

  router.get("/dashboard", async (req, res) => {
    const activeSub = await getActiveSubscription(db, req.user.id);
    const { rows: profRows } = await db.query("SELECT * FROM influencer_profiles WHERE user_id = $1", [req.user.id]);
    const { rows: oppCount } = await db.query("SELECT COUNT(*)::int AS cnt FROM opportunities WHERE status = 'published'");
    const { rows: appCounts } = await db.query(
      `SELECT
         COUNT(*) FILTER (WHERE decision = 'accepted')::int AS accepted_total,
         COUNT(*) FILTER (WHERE stage = 'Completed')::int AS completed_total,
         COUNT(*) FILTER (WHERE decision = 'accepted' AND stage IN ('Applications Received', 'Shortlisted'))::int AS pending_total
       FROM applications WHERE influencer_user_id = $1`,
      [req.user.id]
    );
    const { rows: scRows } = await db.query("SELECT * FROM scorecards WHERE user_id = $1", [req.user.id]);
    const { rows: medals } = await db.query("SELECT * FROM medals ORDER BY rank_order ASC");
    const { rows: pointsHistory } = await db.query(
      "SELECT * FROM points_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25",
      [req.user.id]
    );
    const { rows: refEarnings } = await db.query(
      `SELECT
         COALESCE(SUM(amount_rs) FILTER (WHERE status IN ('approved', 'paid')), 0)::int AS earned_rs,
         COALESCE(SUM(amount_rs) FILTER (WHERE status = 'paid'), 0)::int AS paid_rs
       FROM referral_rewards WHERE referrer_user_id = $1`,
      [req.user.id]
    );
    const { rows: leaderboard } = await db.query(
      `SELECT p.full_name, p.instagram_username, p.niche, s.total_points, s.current_medal_code, s.completed_campaigns
       FROM scorecards s
       JOIN influencer_profiles p ON p.user_id = s.user_id
       JOIN users u ON u.id = s.user_id
       WHERE u.status = 'active'
       ORDER BY s.total_points DESC, s.completed_campaigns DESC
       LIMIT 10`
    );
    const { rows: myApps } = await db.query(
      `SELECT a.*, o.title, o.platform, o.compensation, o.deadline, b.name AS brand_name,
              cf.rating AS feedback_rating, cf.comment AS feedback_comment
       FROM applications a
       JOIN opportunities o ON o.id = a.opportunity_id
       JOIN brands b ON b.id = o.brand_id
       LEFT JOIN campaign_feedback cf ON cf.application_id = a.id
       WHERE a.influencer_user_id = $1
       ORDER BY a.updated_at DESC`,
      [req.user.id]
    );
    const { rows: notifications } = await db.query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30",
      [req.user.id]
    );

    const sc = scRows[0] || { total_points: 0, current_medal_code: "BRONZE", completed_campaigns: 0, accepted_campaigns: 0 };
    const currentMedal = medals.find((m) => m.code === sc.current_medal_code) || medals[0];
    const nextMedal = medals.find((m) => m.min_points > sc.total_points) || null;
    let progressPct = 100;
    if (nextMedal && currentMedal) {
      const span = Math.max(1, nextMedal.min_points - currentMedal.min_points);
      progressPct = Math.min(100, Math.max(0, Math.round(((sc.total_points - currentMedal.min_points) / span) * 100)));
    }

    res.json({
      profile: profRows[0] || null,
      isSubscribed: Boolean(activeSub),
      subscription: activeSub,
      kpis: {
        availableOpportunities: oppCount[0].cnt,
        acceptedOpportunities: appCounts[0].accepted_total,
        completedCampaigns: appCounts[0].completed_total,
        pendingApplications: appCounts[0].pending_total,
        currentPoints: sc.total_points,
        currentMedal: currentMedal?.name || "Bronze Medal",
        currentMedalCode: sc.current_medal_code,
        nextMedal: nextMedal ? { name: nextMedal.name, minPoints: nextMedal.min_points, pointsNeeded: nextMedal.min_points - sc.total_points } : null,
        progressPct,
        referralEarningsRs: refEarnings[0].earned_rs,
      },
      medals,
      pointsHistory,
      leaderboard,
      myApplications: myApps,
      notifications,
    });
  });

  router.get("/referrals", async (req, res) => {
    const { rows: prof } = await db.query("SELECT referral_code FROM influencer_profiles WHERE user_id = $1", [req.user.id]);
    const code = prof[0]?.referral_code || "";
    const { rows: items } = await db.query(
      `SELECT r.id, r.status AS referral_status, r.created_at,
              ip.full_name AS referred_name, u.email AS referred_email,
              rr.id AS reward_id, rr.amount_rs, rr.status AS reward_status, rr.payout_reference, rr.paid_at
       FROM referrals r
       JOIN users u ON u.id = r.referred_user_id
       JOIN influencer_profiles ip ON ip.user_id = r.referred_user_id
       LEFT JOIN referral_rewards rr ON rr.referral_id = r.id
       WHERE r.referrer_user_id = $1
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );

    const summary = {
      totalReferrals: items.length,
      pendingReferrals: items.filter((i) => i.referral_status === "pending").length,
      successfulReferrals: items.filter((i) => i.referral_status === "qualified").length,
      totalEarnedRs: items.filter((i) => ["approved", "paid"].includes(i.reward_status)).reduce((s, i) => s + (i.amount_rs || 0), 0),
      pendingRewardsRs: items.filter((i) => i.reward_status === "pending").reduce((s, i) => s + (i.amount_rs || 0), 0),
      paidRewardsRs: items.filter((i) => i.reward_status === "paid").reduce((s, i) => s + (i.amount_rs || 0), 0),
    };

    res.json({ referralCode: code, summary, referrals: items });
  });

  router.post("/notifications/read-all", async (req, res) => {
    await db.query("UPDATE notifications SET is_read = TRUE WHERE user_id = $1", [req.user.id]);
    res.json({ ok: true });
  });

  router.post("/notifications/:id/read", async (req, res) => {
    await db.query("UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2", [Number(req.params.id), req.user.id]);
    res.json({ ok: true });
  });

  return router;
}

import crypto from "node:crypto";
import { Router } from "express";
import { requireRole } from "../auth.js";
import { getActiveSubscription, logAudit, notifyAdmins, qualifyReferralOnSubscription } from "../services.js";

const SUB_PRICE_RS = 99;

function razorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

async function createRazorpayOrder(amountPaise, receipt) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const resp = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt }),
  });
  if (!resp.ok) throw new Error("Razorpay order creation failed");
  return resp.json();
}

export function createSubscriptionsRouter(db, requireAuth) {
  const router = Router();

  router.get("/me", requireAuth, requireRole("influencer"), async (req, res) => {
    const active = await getActiveSubscription(db, req.user.id);
    const { rows: history } = await db.query(
      `SELECT p.*, s.plan_name, s.starts_at, s.expires_at, s.status AS subscription_status
       FROM payments p
       JOIN subscriptions s ON s.id = p.subscription_id
       WHERE p.user_id = $1
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    const { rows: latestSub } = await db.query(
      "SELECT * FROM subscriptions WHERE user_id = $1 ORDER BY id DESC LIMIT 1",
      [req.user.id]
    );
    res.json({
      priceRs: SUB_PRICE_RS,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || null,
      demoMode: !razorpayConfigured(),
      activeSubscription: active,
      latestSubscription: latestSub[0] || null,
      payments: history,
    });
  });

  router.post("/create-order", requireAuth, requireRole("influencer"), async (req, res) => {
    const isDemo = !razorpayConfigured();
    const receipt = `sub_${req.user.id}_${Date.now()}`;

    let orderId = `order_demo_${crypto.randomBytes(6).toString("hex")}`;
    if (!isDemo) {
      try {
        const order = await createRazorpayOrder(SUB_PRICE_RS * 100, receipt);
        orderId = order.id;
      } catch (err) {
        return res.status(502).json({ error: err.message });
      }
    }

    const result = await db.transaction(async (tx) => {
      const { rows: subRows } = await tx.query(
        `INSERT INTO subscriptions (user_id, plan_name, amount_rs, status, is_simulated)
         VALUES ($1, 'Creator Pass ₹99', $2, 'pending', $3) RETURNING *`,
        [req.user.id, SUB_PRICE_RS, isDemo]
      );
      const sub = subRows[0];
      await tx.query(
        `INSERT INTO payments (user_id, subscription_id, gateway, order_id, amount_rs, status, is_simulated)
         VALUES ($1, $2, $3, $4, $5, 'created', $6)`,
        [req.user.id, sub.id, isDemo ? "demo" : "razorpay", orderId, SUB_PRICE_RS, isDemo]
      );
      return sub;
    });

    res.status(201).json({
      orderId,
      subscriptionId: result.id,
      amountRs: SUB_PRICE_RS,
      amountPaise: SUB_PRICE_RS * 100,
      currency: "INR",
      gateway: isDemo ? "demo" : "razorpay",
      isSimulated: isDemo,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || null,
    });
  });

  async function activateOrder(tx, { orderId, paymentId, signature, webhookVerified, rawPayload }) {
    const { rows: payRows } = await tx.query(
      "SELECT * FROM payments WHERE order_id = $1",
      [orderId]
    );
    const payment = payRows[0];
    if (!payment) return null;
    if (payment.status === "verified") {
      if (webhookVerified && !payment.webhook_verified) {
        await tx.query("UPDATE payments SET webhook_verified = TRUE WHERE id = $1", [payment.id]);
      }
      const { rows: s } = await tx.query("SELECT * FROM subscriptions WHERE id = $1", [payment.subscription_id]);
      return { payment, subscription: s[0], alreadyVerified: true };
    }

    await tx.query(
      `UPDATE payments
       SET payment_id = $1, signature = $2, status = 'verified', webhook_verified = $3, raw_payload = $4
       WHERE id = $5`,
      [paymentId, signature || "", webhookVerified, rawPayload || "", payment.id]
    );

    // Renewal support: extend from current active expiry if not yet expired
    const { rows: currentActive } = await tx.query(
      "SELECT expires_at FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > NOW() ORDER BY expires_at DESC LIMIT 1",
      [payment.user_id]
    );
    const startsExpr = currentActive[0] ? "$2::timestamptz" : "NOW()";
    const expiresExpr = currentActive[0] ? "$2::timestamptz + INTERVAL '30 days'" : "NOW() + INTERVAL '30 days'";
    const params = currentActive[0]
      ? [payment.subscription_id, currentActive[0].expires_at]
      : [payment.subscription_id];

    if (currentActive[0]) {
      await tx.query("UPDATE subscriptions SET status = 'expired' WHERE user_id = $1 AND status = 'active'", [payment.user_id]);
    }

    const { rows: subRows } = await tx.query(
      `UPDATE subscriptions
       SET status = 'active', starts_at = ${startsExpr}, expires_at = ${expiresExpr}
       WHERE id = $1
       RETURNING *`,
      params
    );

    await qualifyReferralOnSubscription(tx, payment.user_id);
    await notifyAdmins(
      tx,
      "new_subscription",
      payment.is_simulated ? "Simulated ₹99 Subscription" : "Verified ₹99 Subscription",
      `User #${payment.user_id} activated Creator Pass ₹99 (${payment.gateway}).`
    );
    await logAudit(tx, payment.user_id, "subscription_activated", "subscription", payment.subscription_id, payment.gateway);
    return { payment, subscription: subRows[0], alreadyVerified: false };
  }

  router.post("/verify", requireAuth, requireRole("influencer"), async (req, res) => {
    const { orderId, paymentId, signature } = req.body || {};
    if (!orderId) return res.status(400).json({ error: "orderId is required" });

    const { rows: payRows } = await db.query(
      "SELECT * FROM payments WHERE order_id = $1 AND user_id = $2",
      [String(orderId), req.user.id]
    );
    const payment = payRows[0];
    if (!payment) return res.status(404).json({ error: "Payment order not found" });

    if (!payment.is_simulated) {
      const secret = process.env.RAZORPAY_KEY_SECRET;
      const expected = crypto
        .createHmac("sha256", secret)
        .update(`${orderId}|${paymentId || ""}`)
        .digest("hex");
      if (!paymentId || !signature || expected !== signature) {
        await db.query("UPDATE payments SET status = 'failed' WHERE id = $1", [payment.id]);
        return res.status(400).json({ error: "Invalid Razorpay payment signature" });
      }
    }

    const resolvedPaymentId = paymentId || `pay_demo_${crypto.randomBytes(5).toString("hex")}`;
    const result = await db.transaction((tx) =>
      activateOrder(tx, {
        orderId: payment.order_id,
        paymentId: resolvedPaymentId,
        signature: signature || (payment.is_simulated ? "demo_simulated_sig" : ""),
        webhookVerified: false,
        rawPayload: JSON.stringify(req.body || {}),
      })
    );

    res.json({ verified: true, isSimulated: payment.is_simulated, subscription: result.subscription });
  });

  // Backend webhook for Razorpay payment.captured / order.paid verification
  router.post("/webhook", async (req, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || "";
    const sig = req.headers["x-razorpay-signature"];
    const rawBody = req.rawBody || JSON.stringify(req.body || {});

    if (webhookSecret) {
      const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
      if (!sig || sig !== expected) {
        return res.status(400).json({ error: "Invalid webhook signature" });
      }
    }

    const event = req.body?.event;
    const entity = req.body?.payload?.payment?.entity;
    if (event !== "payment.captured" && event !== "order.paid") {
      return res.json({ ignored: true });
    }
    const orderId = entity?.order_id;
    const paymentId = entity?.id || `pay_wh_${Date.now()}`;
    if (!orderId) return res.status(400).json({ error: "Missing order_id in webhook payload" });

    const activated = await db.transaction((tx) =>
      activateOrder(tx, {
        orderId,
        paymentId,
        signature: String(sig || "webhook"),
        webhookVerified: true,
        rawPayload: rawBody,
      })
    );
    if (!activated) return res.status(404).json({ error: "Order not found" });
    res.json({ ok: true, webhookVerified: true, subscriptionId: activated.subscription?.id });
  });

  return router;
}

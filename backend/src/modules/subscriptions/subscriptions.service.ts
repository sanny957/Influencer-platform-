import crypto from "node:crypto";
import {
  getActiveSubscription,
  logAudit,
  notifyAdmins,
  qualifyReferralOnSubscription,
} from "../../common/domain.ts";
import { HttpError, assertFound, badRequest } from "../../common/errors.ts";
import {
  SUBSCRIPTION_DAYS,
  SUBSCRIPTION_PRICE_RS,
  env,
  type RazorpayConfig,
} from "../../config/index.ts";
import { timingSafeEqualStr } from "../../lib/crypto.ts";
import type {
  DbClient,
  QueryExecutor,
  SubscriptionRow,
} from "../../types/index.ts";

interface PaymentRow {
  id: number;
  user_id: number;
  subscription_id: number;
  gateway: "razorpay" | "demo";
  order_id: string;
  payment_id: string | null;
  signature: string;
  amount_rs: number;
  status: "created" | "verified" | "failed";
  is_simulated: boolean;
  webhook_verified: boolean;
}

async function createRazorpayOrder(
  keyId: string,
  keySecret: string,
  amountPaise: number,
  receipt: string,
) {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const resp = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) throw new HttpError(502, "Razorpay order creation failed");
  return (await resp.json()) as { id: string };
}

async function activateOrder(
  tx: QueryExecutor,
  params: {
    orderId: string;
    paymentId: string;
    signature: string;
    webhookVerified: boolean;
    rawPayload: string;
  },
) {
  const { rows: payRows } = await tx.query<PaymentRow>(
    "SELECT * FROM payments WHERE order_id = ?",
    [params.orderId],
  );
  const payment = payRows[0];
  if (!payment) return null;

  if (payment.status === "verified") {
    if (params.webhookVerified && !payment.webhook_verified) {
      await tx.query(
        "UPDATE payments SET webhook_verified = TRUE WHERE id = ?",
        [payment.id],
      );
    }
    const { rows } = await tx.query<SubscriptionRow>(
      "SELECT * FROM subscriptions WHERE id = ?",
      [payment.subscription_id],
    );
    return { payment, subscription: rows[0] };
  }

  await tx.query(
    "UPDATE payments SET payment_id = ?, signature = ?, status = 'verified', webhook_verified = ?, raw_payload = ? WHERE id = ?",
    [
      params.paymentId,
      params.signature,
      params.webhookVerified,
      params.rawPayload,
      payment.id,
    ],
  );

  // Extend from active expiry on renewal rather than forfeiting remaining days.
  const { rows: active } = await tx.query<{ expires_at: string }>(
    "SELECT expires_at FROM subscriptions WHERE user_id = ? AND status = 'active' AND expires_at > NOW(3) ORDER BY expires_at DESC LIMIT 1",
    [payment.user_id],
  );

  if (active[0]) {
    await tx.query(
      "UPDATE subscriptions SET status = 'expired' WHERE user_id = ? AND status = 'active'",
      [payment.user_id],
    );
    await tx.query(
      `UPDATE subscriptions
       SET status = 'active', starts_at = ?, expires_at = DATE_ADD(?, INTERVAL ${SUBSCRIPTION_DAYS} DAY)
       WHERE id = ?`,
      [active[0].expires_at, active[0].expires_at, payment.subscription_id],
    );
  } else {
    await tx.query(
      `UPDATE subscriptions
       SET status = 'active', starts_at = NOW(3), expires_at = DATE_ADD(NOW(3), INTERVAL ${SUBSCRIPTION_DAYS} DAY)
       WHERE id = ?`,
      [payment.subscription_id],
    );
  }

  const { rows: subRows } = await tx.query<SubscriptionRow>(
    "SELECT * FROM subscriptions WHERE id = ?",
    [payment.subscription_id],
  );

  await qualifyReferralOnSubscription(tx, payment.user_id);
  await notifyAdmins(
    tx,
    "new_subscription",
    payment.is_simulated
      ? `Simulated ₹${SUBSCRIPTION_PRICE_RS} Subscription`
      : `Verified ₹${SUBSCRIPTION_PRICE_RS} Subscription`,
    `User #${payment.user_id} activated Creator Pass ₹${SUBSCRIPTION_PRICE_RS} (${payment.gateway}).`,
  );
  await logAudit(
    tx,
    payment.user_id,
    "subscription_activated",
    "subscription",
    payment.subscription_id,
    payment.gateway,
  );
  return { payment, subscription: subRows[0] };
}

export async function getSubscriptionStatus(
  db: DbClient,
  userId: number,
  rzp: RazorpayConfig,
) {
  const [activeSubscription, { rows: payments }, { rows: latest }] =
    await Promise.all([
      getActiveSubscription(db, userId),
      db.query(
        `SELECT p.*, s.plan_name, s.starts_at, s.expires_at, s.status AS subscription_status
       FROM payments p JOIN subscriptions s ON s.id = p.subscription_id
       WHERE p.user_id = ? ORDER BY p.created_at DESC`,
        [userId],
      ),
      db.query<SubscriptionRow>(
        "SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        [userId],
      ),
    ]);
  return {
    priceRs: SUBSCRIPTION_PRICE_RS,
    razorpayKeyId: rzp.keyId,
    demoMode: rzp.isDemo,
    activeSubscription,
    latestSubscription: latest[0] || null,
    payments,
  };
}

export async function createSubscriptionOrder(
  db: DbClient,
  userId: number,
  rzp: RazorpayConfig,
) {
  if (rzp.isDemo && env.NODE_ENV === "production") {
    throw new HttpError(503, "Payment gateway is not configured");
  }
  let orderId = `order_demo_${crypto.randomBytes(6).toString("hex")}`;
  if (!rzp.isDemo && rzp.keyId && rzp.keySecret) {
    const order = await createRazorpayOrder(
      rzp.keyId,
      rzp.keySecret,
      SUBSCRIPTION_PRICE_RS * 100,
      `sub_${userId}_${Date.now()}`,
    );
    orderId = order.id;
  }

  const subscription = await db.transaction(async (tx) => {
    const insertSubRes = await tx.query(
      `INSERT INTO subscriptions (user_id, plan_name, amount_rs, status, is_simulated)
       VALUES (?, ?, ?, 'pending', ?)`,
      [
        userId,
        `Creator Pass ₹${SUBSCRIPTION_PRICE_RS}`,
        SUBSCRIPTION_PRICE_RS,
        rzp.isDemo,
      ],
    );
    const { rows } = await tx.query<SubscriptionRow>(
      "SELECT * FROM subscriptions WHERE id = ?",
      [insertSubRes.insertId],
    );
    await tx.query(
      `INSERT INTO payments (user_id, subscription_id, gateway, order_id, amount_rs, status, is_simulated)
       VALUES (?, ?, ?, ?, ?, 'created', ?)`,
      [
        userId,
        rows[0].id,
        rzp.isDemo ? "demo" : "razorpay",
        orderId,
        SUBSCRIPTION_PRICE_RS,
        rzp.isDemo,
      ],
    );
    return rows[0];
  });

  return {
    orderId,
    subscriptionId: subscription.id,
    amountRs: SUBSCRIPTION_PRICE_RS,
    amountPaise: SUBSCRIPTION_PRICE_RS * 100,
    currency: "INR",
    gateway: rzp.isDemo ? "demo" : "razorpay",
    isSimulated: rzp.isDemo,
    razorpayKeyId: rzp.keyId,
  };
}

export async function verifySubscriptionPayment(
  db: DbClient,
  userId: number,
  input: {
    orderId: string;
    paymentId?: string;
    signature?: string;
    rawPayload: string;
  },
  rzp: RazorpayConfig,
) {
  const { rows } = await db.query<PaymentRow>(
    "SELECT * FROM payments WHERE order_id = ? AND user_id = ?",
    [input.orderId, userId],
  );
  const payment = assertFound(rows[0], "Payment order");

  if (payment.is_simulated && env.NODE_ENV === "production") {
    throw new HttpError(503, "Demo payments are disabled in production");
  }

  if (!payment.is_simulated) {
    if (!rzp.keySecret)
      throw new HttpError(500, "Razorpay secret not configured");
    const expected = crypto
      .createHmac("sha256", rzp.keySecret)
      .update(`${input.orderId}|${input.paymentId || ""}`)
      .digest("hex");
    if (
      !input.paymentId ||
      !input.signature ||
      !timingSafeEqualStr(input.signature, expected)
    ) {
      await db.query("UPDATE payments SET status = 'failed' WHERE id = ?", [
        payment.id,
      ]);
      throw badRequest("Invalid Razorpay payment signature");
    }
  }

  const paymentId =
    input.paymentId || `pay_demo_${crypto.randomBytes(5).toString("hex")}`;
  const result = await db.transaction((tx) =>
    activateOrder(tx, {
      orderId: payment.order_id,
      paymentId,
      signature:
        input.signature || (payment.is_simulated ? "demo_simulated_sig" : ""),
      webhookVerified: false,
      rawPayload: input.rawPayload,
    }),
  );
  return {
    verified: true,
    isSimulated: payment.is_simulated,
    subscription: result?.subscription ?? null,
  };
}

export async function handleRazorpayWebhook(
  db: DbClient,
  input: {
    event?: string;
    orderId?: string;
    paymentId: string;
    signature: string;
    rawBody: string;
  },
  rzp: RazorpayConfig,
) {
  if (!rzp.isDemo && !rzp.webhookSecret)
    throw new HttpError(500, "Razorpay webhook secret not configured");
  if (rzp.webhookSecret) {
    const expected = crypto
      .createHmac("sha256", rzp.webhookSecret)
      .update(input.rawBody)
      .digest("hex");
    if (!input.signature || !timingSafeEqualStr(input.signature, expected)) {
      throw badRequest("Invalid webhook signature");
    }
  }

  if (input.event !== "payment.captured" && input.event !== "order.paid")
    return { ignored: true };
  if (!input.orderId) throw badRequest("Missing order_id in webhook payload");

  const activated = assertFound(
    await db.transaction((tx) =>
      activateOrder(tx, {
        orderId: input.orderId!,
        paymentId: input.paymentId,
        signature: input.signature || "webhook",
        webhookVerified: true,
        rawPayload: input.rawBody,
      }),
    ),
    "Order",
  );
  return {
    ok: true,
    webhookVerified: true,
    subscriptionId: activated.subscription?.id,
  };
}

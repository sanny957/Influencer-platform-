import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { parseEnv } from "../src/config/index.ts";
import { createDb, runMigrations } from "../src/lib/db.ts";
import { createGracefulShutdown } from "../src/lib/shutdown.ts";
import { createOriginValidationMiddleware } from "../src/middlewares/security.ts";
import { ensureSeedData } from "../src/seed.ts";
import type { DbClient } from "../src/types/index.ts";

let db: DbClient;
let server: Server;
let baseUrl: string;

interface ReqOptions {
  method?: string;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function req<T = Record<string, any>>(
  path: string,
  { method = "GET", body, token, headers = {} }: ReqOptions = {},
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: T | string | null = null;
  try {
    json = JSON.parse(text) as T;
  } catch {
    json = text;
  }
  return { status: res.status, data: json as T, raw: text };
}

before(async () => {
  db = await createDb({ dataDir: "memory://" });
  await runMigrations(db);
  await ensureSeedData(db);
  const app = createApp(db, { razorpay: { webhookSecret: "test_wh_secret" } });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await db?.close();
});

test("enforces ₹99 gate, Razorpay webhook verification, gamification, referrals, and admin RBAC", async () => {
  // 1. Register referrer & referred influencer (free)
  const reg1 = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Neha Test",
      email: "neha.test@creator.in",
      phone: "9999900001",
      password: "Password123",
      totalFollowers: 25000,
      niche: "Tech & Gadgets",
      city: "Delhi",
    },
  });
  assert.equal(reg1.status, 201);
  const referrerCode = reg1.data.user.referralCode as string;
  const referrerToken = reg1.data.token as string;

  const reg2 = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Karan Test",
      email: "karan.test@creator.in",
      phone: "9999900002",
      password: "Password123",
      totalFollowers: 30000,
      niche: "Tech & Gadgets",
      city: "Mumbai",
      referralCode: referrerCode,
    },
  });
  assert.equal(reg2.status, 201);
  const karanToken = reg2.data.token as string;
  const karanUserId = reg2.data.user.id as number;

  // 2. Influencer cannot access admin endpoints
  const forbidden = await req("/api/admin/overview", { token: karanToken });
  assert.equal(forbidden.status, 403);

  // 3. Free user sees blurred cards with zero brand/compensation leak and cannot accept
  const lockedOpps = await req("/api/influencer/opportunities", {
    token: karanToken,
  });
  assert.equal(lockedOpps.status, 200);
  assert.equal(lockedOpps.data.isSubscribed, false);
  assert.ok(lockedOpps.data.totalAvailable >= 5);
  const sampleLocked = lockedOpps.data.opportunities[0];
  assert.equal(sampleLocked.locked, true);
  assert.equal(sampleLocked.brand_name, undefined);
  assert.equal(sampleLocked.compensation, undefined);
  assert.equal(sampleLocked.description, undefined);

  const blockedAccept = await req(
    `/api/influencer/opportunities/${sampleLocked.id}/respond`,
    {
      method: "POST",
      token: karanToken,
      body: { decision: "accepted" },
    },
  );
  assert.equal(blockedAccept.status, 402);

  // 4. Create ₹99 order, reject bad webhook signature, then activate via signed webhook (idempotently)
  const order = await req("/api/subscriptions/create-order", {
    method: "POST",
    token: karanToken,
  });
  assert.equal(order.status, 201);
  assert.equal(order.data.amountRs, 99);

  const whPayload = {
    event: "payment.captured",
    payload: {
      payment: { entity: { id: "pay_wh_123", order_id: order.data.orderId } },
    },
  };
  const badWh = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: whPayload,
    headers: { "x-razorpay-signature": "invalid_sig" },
  });
  assert.equal(badWh.status, 400);

  const whRaw = JSON.stringify(whPayload);
  const whSig = crypto
    .createHmac("sha256", "test_wh_secret")
    .update(whRaw)
    .digest("hex");
  const whRes = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: whPayload,
    headers: { "x-razorpay-signature": whSig },
  });
  assert.equal(whRes.status, 200);
  assert.equal(whRes.data.webhookVerified, true);

  // Replaying the same webhook must be idempotent
  const whReplay = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: whPayload,
    headers: { "x-razorpay-signature": whSig },
  });
  assert.equal(whReplay.status, 200);
  assert.equal(whReplay.data.subscriptionId, whRes.data.subscriptionId);

  // 5. Unlocked opportunities now visible and can be accepted / passed once
  const unlocked = await req("/api/influencer/opportunities", {
    token: karanToken,
  });
  assert.equal(unlocked.data.isSubscribed, true);
  assert.ok(unlocked.data.opportunities[0].brand_name);
  assert.ok(unlocked.data.opportunities[0].compensation);

  const opp1 = unlocked.data.opportunities[0].id as number;
  const opp2 = unlocked.data.opportunities[1].id as number;

  const acceptRes = await req(`/api/influencer/opportunities/${opp1}/respond`, {
    method: "POST",
    token: karanToken,
    body: { decision: "accepted" },
  });
  assert.equal(acceptRes.status, 201);
  const appId = acceptRes.data.application.id as number;

  const dupRes = await req(`/api/influencer/opportunities/${opp1}/respond`, {
    method: "POST",
    token: karanToken,
    body: { decision: "accepted" },
  });
  assert.equal(dupRes.status, 409);

  const passRes = await req(`/api/influencer/opportunities/${opp2}/respond`, {
    method: "POST",
    token: karanToken,
    body: { decision: "passed" },
  });
  assert.equal(passRes.status, 201);

  // 6. Referrer sees qualifying ₹100 pending reward
  const refStatus = await req("/api/influencer/referrals", {
    token: referrerToken,
  });
  assert.equal(refStatus.status, 200);
  assert.equal(refStatus.data.summary.successfulReferrals, 1);
  assert.equal(refStatus.data.summary.pendingRewardsRs, 100);

  // 7. Admin logs in, completes application (+50 +15 +20 = 90 total pts), approves & pays ₹100 referral, exports CSV
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: {
      email: "admin@influencerhub.in",
      password: "Admin@123",
      role: "admin",
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;

  const completeRes = await req(`/api/admin/applications/${appId}`, {
    method: "PATCH",
    token: adminToken,
    body: {
      stage: "Completed",
      rating: 5,
      feedbackComment: "Awesome reel!",
      metDeadline: true,
      excellentFeedback: true,
    },
  });
  assert.equal(completeRes.status, 200);

  const karanDash = await req("/api/influencer/dashboard", {
    token: karanToken,
  });
  assert.equal(karanDash.data.kpis.currentPoints, 90); // 5 + 50 + 15 + 20
  assert.equal(karanDash.data.kpis.completedCampaigns, 1);

  const adminRefs = await req("/api/admin/referrals", { token: adminToken });
  const nehaReward = (
    adminRefs.data.referrals as Array<{
      referred_email: string;
      amount_rs: number;
      reward_id: number;
    }>
  ).find((r) => r.referred_email === "karan.test@creator.in");
  assert.ok(nehaReward);
  assert.equal(nehaReward.amount_rs, 100);

  const payReward = await req(
    `/api/admin/referrals/rewards/${nehaReward.reward_id}`,
    {
      method: "PATCH",
      token: adminToken,
      body: { action: "pay", payoutReference: "UPI-TEST-100" },
    },
  );
  assert.equal(payReward.status, 200);

  const csvRes = await req("/api/admin/reports/export", { token: adminToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.raw, /payment_id,influencer_name/);

  // 8. Admin suspends and reactivates user, verifying 403 while suspended
  const suspendRes = await req(`/api/admin/influencers/${karanUserId}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "suspended" },
  });
  assert.equal(suspendRes.status, 200);

  const suspendedDash = await req("/api/influencer/dashboard", {
    token: karanToken,
  });
  assert.equal(suspendedDash.status, 403);

  const reactivateRes = await req(
    `/api/admin/influencers/${karanUserId}/status`,
    {
      method: "PATCH",
      token: adminToken,
      body: { status: "active" },
    },
  );
  assert.equal(reactivateRes.status, 200);
});

test("validates route parameters, missing resources, and date filters cleanly", async () => {
  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: {
      email: "admin@influencerhub.in",
      password: "Admin@123",
      role: "admin",
    },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;

  const badBrandId = await req("/api/admin/brands/not-a-number", {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(badBrandId.status, 400);

  const missingBrand = await req("/api/admin/brands/999999", {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(missingBrand.status, 404);

  const invalidBrandPut = await req("/api/admin/brands/1", {
    method: "PUT",
    token: adminToken,
    body: { name: "" },
  });
  assert.equal(invalidBrandPut.status, 400);

  const invalidReportDate = await req("/api/admin/reports?from=not-a-date", {
    token: adminToken,
  });
  assert.equal(invalidReportDate.status, 400);

  const badEmailReg = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Bad Email",
      email: "not-an-email",
      phone: "9999900099",
      password: "Password123",
      niche: "Tech",
      city: "Delhi",
    },
  });
  assert.equal(badEmailReg.status, 400);

  const badGamification = await req("/api/admin/gamification", {
    method: "PUT",
    token: adminToken,
    body: { medals: [{ code: "PLATINUM", min_points: 500 }] },
  });
  assert.equal(badGamification.status, 400);
});

test("parseEnv fails fast on invalid production, Razorpay, or numeric configuration", () => {
  const valid = parseEnv({
    PORT: "4000",
    NODE_ENV: "development",
    RAZORPAY_KEY_ID: "  ",
  });
  assert.equal(valid.PORT, 4000);
  assert.equal(valid.RAZORPAY_KEY_ID, null);

  assert.throws(
    () => parseEnv({ NODE_ENV: "production", JWT_SECRET: "short" }),
    /JWT_SECRET/,
  );
  assert.throws(
    () =>
      parseEnv({ NODE_ENV: "development", RAZORPAY_KEY_ID: "rzp_test_123" }),
    /RAZORPAY_KEY_SECRET/,
  );
  assert.throws(() => parseEnv({ PORT: "99999" }), /PORT/);
  assert.throws(
    () => parseEnv({ DATABASE_URL: "mysql://localhost/db" }),
    /DATABASE_URL/,
  );
  assert.throws(
    () =>
      parseEnv({
        NODE_ENV: "production",
        JWT_SECRET: "a_very_long_production_secret_1234",
        CORS_ORIGIN: "*",
      }),
    /CORS_ORIGIN/,
  );
  assert.throws(
    () => parseEnv({ CORS_ORIGIN: "https://example.com/path" }),
    /CORS_ORIGIN/,
  );
  assert.throws(
    () => parseEnv({ TRUST_PROXY: "invalid proxy" }),
    /TRUST_PROXY/,
  );

  const prod = parseEnv({
    NODE_ENV: "production",
    JWT_SECRET: "a_very_long_production_secret_1234",
    CORS_ORIGIN: "https://app.example.com, https://admin.example.com",
    TRUST_PROXY: "1",
  });
  assert.deepEqual(prod.CORS_ORIGINS, [
    "https://app.example.com",
    "https://admin.example.com",
  ]);
  assert.equal(prod.TRUST_PROXY, 1);
});

test("applies helmet security headers and cors policy", async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:5173" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-powered-by"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(
    res.headers
      .get("content-security-policy")
      ?.includes("https://checkout.razorpay.com"),
  );
  assert.equal(
    res.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );
});

test("originValidation rejects unlisted origins on mutating requests in production", () => {
  const mw = createOriginValidationMiddleware("production", [
    "https://app.example.com",
  ]);
  const makeReq = (method: string, origin?: string) =>
    ({
      method,
      protocol: "https",
      headers: origin
        ? { origin, host: "api.example.com" }
        : { host: "api.example.com" },
      get: (h: string) =>
        h.toLowerCase() === "host" ? "api.example.com" : undefined,
    }) as Parameters<typeof mw>[0];

  let nextCalled = 0;
  const next = () => {
    nextCalled++;
  };

  // No Origin (mobile/webhook), GET, same-origin, and allowlisted Origin pass
  mw(makeReq("POST"), {} as never, next);
  mw(makeReq("GET", "https://evil.example.com"), {} as never, next);
  mw(makeReq("POST", "https://api.example.com"), {} as never, next);
  mw(makeReq("POST", "https://app.example.com"), {} as never, next);
  assert.equal(nextCalled, 4);

  // Unlisted Origin on mutating request throws 403
  assert.throws(
    () => mw(makeReq("POST", "https://evil.example.com"), {} as never, next),
    (err: unknown) =>
      err instanceof Error && (err as { status?: number }).status === 403,
  );
});

test("notFoundHandler and globalErrorHandler return consistent JSON errors", async () => {
  const notFoundRes = await req("/api/nonexistent-endpoint");
  assert.equal(notFoundRes.status, 404);
  assert.match(
    notFoundRes.data.error,
    /Route not found: GET \/api\/nonexistent-endpoint/,
  );

  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid json",
  });
  assert.equal(badJson.status, 400);
  const badJsonData = (await badJson.json()) as { error: string };
  assert.equal(badJsonData.error, "Invalid JSON request body");
});

test("createGracefulShutdown drains idle connections, closes DB, is idempotent, and forces exit on timeout", async () => {
  const events: string[] = [];
  const exitCodes: number[] = [];

  const shutdown = createGracefulShutdown({
    server: {
      close: (cb) => {
        events.push("server.close");
        cb?.();
        return undefined as never;
      },
      closeIdleConnections: () => {
        events.push("server.closeIdleConnections");
      },
      closeAllConnections: () => {
        events.push("server.closeAllConnections");
      },
    },
    db: {
      close: async () => {
        events.push("db.close");
      },
    },
    onExit: (code) => {
      exitCodes.push(code);
    },
  });

  await Promise.all([shutdown("SIGTERM", 0), shutdown("SIGINT", 0)]);
  assert.deepEqual(events, [
    "server.close",
    "server.closeIdleConnections",
    "db.close",
  ]);
  assert.deepEqual(exitCodes, [0]);

  // Timeout path forces connection closure and exits with code 1
  const timedOutCodes: number[] = [];
  let forcedAll = false;
  const stalledShutdown = createGracefulShutdown({
    server: {
      close: () => undefined as never,
      closeIdleConnections: () => {},
      closeAllConnections: () => {
        forcedAll = true;
      },
    },
    db: { close: async () => {} },
    timeoutMs: 25,
    onExit: (code) => {
      timedOutCodes.push(code);
    },
  });
  void stalledShutdown("SIGTERM", 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(forcedAll, true);
  assert.deepEqual(timedOutCodes, [1]);
});

test("logout and password reset revoke prior JWTs and hash reset tokens in DB", async () => {
  const reg = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Revoke Test",
      email: "revoke.test@creator.in",
      phone: "9999900077",
      password: "Password123",
      niche: "Tech",
      city: "Pune",
    },
  });
  assert.equal(reg.status, 201);
  const oldToken = reg.data.token as string;

  // Logout bumps token_version so oldToken is rejected
  const out = await req("/api/auth/logout", {
    method: "POST",
    token: oldToken,
  });
  assert.equal(out.status, 200);

  const staleMe = await req("/api/auth/me", { token: oldToken });
  assert.equal(staleMe.status, 401);

  // Forgot password stores hashed token (not plaintext), reset-password consumes it & revokes login token
  const login = await req("/api/auth/login", {
    method: "POST",
    body: { email: "revoke.test@creator.in", password: "Password123" },
  });
  assert.equal(login.status, 200);
  const activeToken = login.data.token as string;

  const forgot = await req("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "revoke.test@creator.in" },
  });
  assert.equal(forgot.status, 200);
  const resetToken = forgot.data.resetToken as string;
  assert.ok(resetToken);

  const { rows: dbUser } = await db.query<{ reset_token: string }>(
    "SELECT reset_token FROM users WHERE email = 'revoke.test@creator.in'",
  );
  assert.notEqual(dbUser[0].reset_token, resetToken);

  const resetRes = await req("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken, newPassword: "NewPassword123" },
  });
  assert.equal(resetRes.status, 200);

  const revokedAfterReset = await req("/api/auth/me", { token: activeToken });
  assert.equal(revokedAfterReset.status, 401);
});

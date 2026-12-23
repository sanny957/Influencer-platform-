import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import express from "express";
import mysql from "mysql2/promise";
import { createApp, isAdminSubdomainHost } from "../src/app.ts";
import { env, parseEnv } from "../src/config/index.ts";
import { signToken, verifyToken } from "../src/lib/crypto.ts";
import { createDb, runMigrations } from "../src/lib/db.ts";
import { createFirebaseTokenVerifier } from "../src/lib/firebase.ts";
import { createGracefulShutdown } from "../src/lib/shutdown.ts";
import { globalErrorHandler } from "../src/middlewares/error.ts";
import { createOriginValidationMiddleware } from "../src/middlewares/security.ts";
import { ensureSeedData } from "../src/seed.ts";
import type { DbClient } from "../src/types/index.ts";

let db: DbClient;
let server: Server;
let baseUrl: string;
let actorSeq = 0;

interface ReqOptions {
  method?: string;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper parses arbitrary JSON endpoints
async function req<T = Record<string, any>>(
  path: string,
  { method = "GET", body, token, headers = {} }: ReqOptions = {},
  origin = baseUrl,
) {
  const res = await fetch(`${origin}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

async function registerInfluencer(
  overrides: Partial<{
    fullName: string;
    email: string;
    phone: string;
    password: string;
    totalFollowers: number;
    niche: string;
    city: string;
    referralCode: string;
  }> = {},
) {
  actorSeq += 1;
  const email = overrides.email ?? `creator.${actorSeq}@test.in`;
  const res = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: overrides.fullName ?? `Creator ${actorSeq}`,
      email,
      phone: overrides.phone ?? `99999${String(actorSeq).padStart(5, "0")}`,
      password: overrides.password ?? "Password123",
      totalFollowers: overrides.totalFollowers ?? 25000,
      niche: overrides.niche ?? "Tech & Gadgets",
      city: overrides.city ?? "Delhi",
      ...(overrides.referralCode
        ? { referralCode: overrides.referralCode }
        : {}),
    },
  });
  assert.equal(res.status, 201);
  return {
    id: res.data.user.id as number,
    email,
    token: res.data.token as string,
    referralCode: res.data.user.referralCode as string,
  };
}

async function loginAdmin() {
  const res = await req("/api/auth/login", {
    method: "POST",
    body: {
      email: "admin@influencerhub.in",
      password: "Admin@123",
      role: "admin",
    },
  });
  assert.equal(res.status, 200);
  return res.data.token as string;
}

async function subscribeViaWebhook(token: string, paymentId: string) {
  const order = await req("/api/subscriptions/create-order", {
    method: "POST",
    token,
  });
  assert.equal(order.status, 201);
  assert.equal(order.data.amountRs, 99);

  const payload = {
    event: "payment.captured",
    payload: {
      payment: { entity: { id: paymentId, order_id: order.data.orderId } },
    },
  };
  const signature = crypto
    .createHmac("sha256", "test_wh_secret")
    .update(JSON.stringify(payload))
    .digest("hex");

  const whRes = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: payload,
    headers: { "x-razorpay-signature": signature },
  });
  assert.equal(whRes.status, 200);
  assert.equal(whRes.data.webhookVerified, true);
  return {
    orderId: order.data.orderId as string,
    payload,
    signature,
    subscriptionId: whRes.data.subscriptionId as number,
  };
}

async function resetTestDatabase(databaseUrl: string): Promise<void> {
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Invalid test database name: ${dbName}`);
  }
  parsed.pathname = "/";
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const adminConn = await mysql.createConnection({
    uri: parsed.toString(),
    allowPublicKeyRetrieval: isLoopback,
  });
  try {
    await adminConn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    await adminConn.query(
      `CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await adminConn.end();
  }
}

before(async () => {
  const testDbUrl =
    process.env.TEST_DATABASE_URL ??
    "mysql://root:root@127.0.0.1:3306/influencer_platform_test";
  await resetTestDatabase(testDbUrl);
  db = await createDb({ databaseUrl: testDbUrl });
  await runMigrations(db);
  await ensureSeedData(db);
  const app = createApp(db, {
    authRateLimit: 200,
    razorpay: { webhookSecret: "test_wh_secret" },
  });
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

test("authentication, RBAC, token revocation, and password reset invariants", async () => {
  const unauth = await req("/api/auth/me");
  assert.equal(unauth.status, 401);

  const tampered = await req("/api/auth/me", { token: "invalid.jwt.token" });
  assert.equal(tampered.status, 401);

  const user = await registerInfluencer();

  const dupEmail = await req("/api/auth/register", {
    method: "POST",
    body: {
      fullName: "Duplicate User",
      email: user.email,
      phone: "9888800001",
      password: "Password123",
      niche: "Tech",
      city: "Mumbai",
    },
  });
  assert.equal(dupEmail.status, 409);

  const wrongPass = await req("/api/auth/login", {
    method: "POST",
    body: { email: user.email, password: "WrongPassword1" },
  });
  assert.equal(wrongPass.status, 401);

  const forbiddenAdmin = await req("/api/admin/overview", {
    token: user.token,
  });
  assert.equal(forbiddenAdmin.status, 403);

  // Logout bumps token_version so prior JWT is rejected
  const out = await req("/api/auth/logout", {
    method: "POST",
    token: user.token,
  });
  assert.equal(out.status, 200);
  const staleMe = await req("/api/auth/me", { token: user.token });
  assert.equal(staleMe.status, 401);

  // Unknown email on forgot-password does not leak resetToken
  const unknownForgot = await req("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "nobody@nowhere.in" },
  });
  assert.equal(unknownForgot.status, 200);
  assert.equal(unknownForgot.data.resetToken, undefined);

  // Reset flow hashes token in DB, consumes it once, and revokes active JWTs
  const login = await req("/api/auth/login", {
    method: "POST",
    body: { email: user.email, password: "Password123" },
  });
  assert.equal(login.status, 200);
  const activeToken = login.data.token as string;

  const forgot = await req("/api/auth/forgot-password", {
    method: "POST",
    body: { email: user.email },
  });
  assert.equal(forgot.status, 200);
  const resetToken = forgot.data.resetToken as string;
  assert.ok(resetToken);

  const { rows: dbUser } = await db.query<{ reset_token: string }>(
    "SELECT reset_token FROM users WHERE id = ?",
    [user.id],
  );
  assert.notEqual(dbUser[0].reset_token, resetToken);

  const resetRes = await req("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken, newPassword: "NewPassword123" },
  });
  assert.equal(resetRes.status, 200);

  const replayReset = await req("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken, newPassword: "AnotherPassword123" },
  });
  assert.equal(replayReset.status, 400);

  const revokedAfterReset = await req("/api/auth/me", { token: activeToken });
  assert.equal(revokedAfterReset.status, 401);
});

test("₹99 subscription gate, Razorpay webhook verification, idempotency, and opportunity responses", async () => {
  const creator = await registerInfluencer();

  // Unsubscribed creator sees locked cards without brand/compensation leak and cannot accept
  const locked = await req("/api/influencer/opportunities", {
    token: creator.token,
  });
  assert.equal(locked.status, 200);
  assert.equal(locked.data.isSubscribed, false);
  assert.ok(locked.data.totalAvailable >= 5);
  const sample = locked.data.opportunities[0];
  assert.equal(sample.locked, true);
  assert.equal(sample.brand_name, undefined);
  assert.equal(sample.compensation, undefined);
  assert.equal(sample.description, undefined);

  const blockedAccept = await req(
    `/api/influencer/opportunities/${sample.id}/respond`,
    {
      method: "POST",
      token: creator.token,
      body: { decision: "accepted" },
    },
  );
  assert.equal(blockedAccept.status, 402);

  // Bad webhook signature is rejected before activation
  const badWh = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: {
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_bad", order_id: "ord_bad" } } },
    },
    headers: { "x-razorpay-signature": "invalid_sig" },
  });
  assert.equal(badWh.status, 400);

  // Valid signed webhook activates subscription and replays idempotently
  const { payload, signature, subscriptionId } = await subscribeViaWebhook(
    creator.token,
    "pay_wh_gate_1",
  );
  const whReplay = await req("/api/subscriptions/webhook", {
    method: "POST",
    body: payload,
    headers: { "x-razorpay-signature": signature },
  });
  assert.equal(whReplay.status, 200);
  assert.equal(whReplay.data.subscriptionId, subscriptionId);

  // Subscribed creator sees full details and can respond once per opportunity
  const unlocked = await req("/api/influencer/opportunities", {
    token: creator.token,
  });
  assert.equal(unlocked.data.isSubscribed, true);
  assert.ok(unlocked.data.opportunities[0].brand_name);
  assert.ok(unlocked.data.opportunities[0].compensation);

  const opp1 = unlocked.data.opportunities[0].id as number;
  const opp2 = unlocked.data.opportunities[1].id as number;

  const acceptRes = await req(`/api/influencer/opportunities/${opp1}/respond`, {
    method: "POST",
    token: creator.token,
    body: { decision: "accepted" },
  });
  assert.equal(acceptRes.status, 201);

  const dupRes = await req(`/api/influencer/opportunities/${opp1}/respond`, {
    method: "POST",
    token: creator.token,
    body: { decision: "accepted" },
  });
  assert.equal(dupRes.status, 409);

  const passRes = await req(`/api/influencer/opportunities/${opp2}/respond`, {
    method: "POST",
    token: creator.token,
    body: { decision: "passed" },
  });
  assert.equal(passRes.status, 201);
});

test("end-to-end referral reward, campaign completion points, CSV export, and suspension isolation", async () => {
  const referrer = await registerInfluencer();
  const referred = await registerInfluencer({
    fullName: "=SUM(1,2)",
    referralCode: referrer.referralCode,
  });
  const outsider = await registerInfluencer();

  await subscribeViaWebhook(referred.token, `pay_wh_e2e_${referred.id}`);

  // Referrer sees qualifying ₹100 pending reward once referred user subscribes
  const refStatus = await req("/api/influencer/referrals", {
    token: referrer.token,
  });
  assert.equal(refStatus.status, 200);
  assert.equal(refStatus.data.summary.successfulReferrals, 1);
  assert.equal(refStatus.data.summary.pendingRewardsRs, 100);

  const opps = await req("/api/influencer/opportunities", {
    token: referred.token,
  });
  const oppId = opps.data.opportunities[0].id as number;
  const acceptRes = await req(
    `/api/influencer/opportunities/${oppId}/respond`,
    {
      method: "POST",
      token: referred.token,
      body: { decision: "accepted" },
    },
  );
  assert.equal(acceptRes.status, 201);
  const appId = acceptRes.data.application.id as number;

  // Creator can request completion on own application, but outsider cannot hijack it
  const outsiderReq = await req(
    `/api/influencer/applications/${appId}/request-completion`,
    {
      method: "POST",
      token: outsider.token,
      body: { note: "Trying to hijack" },
    },
  );
  assert.equal(outsiderReq.status, 404);

  const completionReq = await req(
    `/api/influencer/applications/${appId}/request-completion`,
    {
      method: "POST",
      token: referred.token,
      body: { note: "Reel uploaded and live" },
    },
  );
  assert.equal(completionReq.status, 200);

  // Admin completes application (+50 +15 +20 = 90 total pts), pays referral, and exports CSV
  const adminToken = await loginAdmin();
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

  const dash = await req("/api/influencer/dashboard", {
    token: referred.token,
  });
  assert.equal(dash.data.kpis.currentPoints, 90);
  assert.equal(dash.data.kpis.completedCampaigns, 1);

  const adminRefs = await req("/api/admin/referrals", { token: adminToken });
  const reward = (
    adminRefs.data.referrals as Array<{
      referred_email: string;
      amount_rs: number;
      reward_id: number;
    }>
  ).find((r) => r.referred_email === referred.email);
  assert.ok(reward);
  assert.equal(reward.amount_rs, 100);

  const payReward = await req(
    `/api/admin/referrals/rewards/${reward.reward_id}`,
    {
      method: "PATCH",
      token: adminToken,
      body: { action: "pay", payoutReference: "UPI-TEST-100" },
    },
  );
  assert.equal(payReward.status, 200);

  // Paid reward cannot be re-paid or rejected
  const doublePay = await req(
    `/api/admin/referrals/rewards/${reward.reward_id}`,
    {
      method: "PATCH",
      token: adminToken,
      body: { action: "pay", payoutReference: "UPI-DUP" },
    },
  );
  assert.equal(doublePay.status, 409);

  const rejectPaid = await req(
    `/api/admin/referrals/rewards/${reward.reward_id}`,
    {
      method: "PATCH",
      token: adminToken,
      body: { action: "reject" },
    },
  );
  assert.equal(rejectPaid.status, 409);

  const csvRes = await req("/api/admin/reports/export", { token: adminToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.raw, /payment_id,influencer_name/);
  assert.match(csvRes.raw, /"'=SUM\(1,2\)"/);

  // Suspension blocks protected access immediately; reactivation restores access
  const suspendRes = await req(`/api/admin/influencers/${referred.id}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { status: "suspended" },
  });
  assert.equal(suspendRes.status, 200);
  assert.equal(
    (await req("/api/influencer/dashboard", { token: referred.token })).status,
    403,
  );

  const reactivateRes = await req(
    `/api/admin/influencers/${referred.id}/status`,
    {
      method: "PATCH",
      token: adminToken,
      body: { status: "active" },
    },
  );
  assert.equal(reactivateRes.status, 200);
  assert.equal(
    (await req("/api/influencer/dashboard", { token: referred.token })).status,
    200,
  );
});

test("validates route parameters, query filters, missing resources, and error contracts", async () => {
  const adminToken = await loginAdmin();

  const cases = await Promise.all([
    req("/api/admin/brands/not-a-number", {
      method: "DELETE",
      token: adminToken,
    }),
    req("/api/admin/brands/999999", { method: "DELETE", token: adminToken }),
    req("/api/admin/brands/1", {
      method: "PUT",
      token: adminToken,
      body: { name: "" },
    }),
    req("/api/admin/reports?from=not-a-date", { token: adminToken }),
    req("/api/admin/pipeline?brandId=abc", { token: adminToken }),
    req("/api/auth/register", {
      method: "POST",
      body: {
        fullName: "Bad Email",
        email: "not-an-email",
        phone: "9999900099",
        password: "Password123",
        niche: "Tech",
        city: "Delhi",
      },
    }),
    req("/api/admin/gamification", {
      method: "PUT",
      token: adminToken,
      body: { medals: [{ code: "PLATINUM", min_points: 500 }] },
    }),
  ]);

  assert.deepEqual(
    cases.map((c) => c.status),
    [400, 404, 400, 400, 400, 400, 400],
  );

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

test("security headers, CORS policy, and production origin validation over real HTTP", async () => {
  const health = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:5173" },
  });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-powered-by"), null);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.ok(
    health.headers
      .get("content-security-policy")
      ?.includes("https://checkout.razorpay.com"),
  );
  assert.equal(
    health.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );

  // Exercise production origin validation middleware through a real Express HTTP server
  const prodApp = express();
  prodApp.use(
    createOriginValidationMiddleware("production", ["https://app.example.com"]),
  );
  prodApp.all("/test", (_req, res) => res.json({ ok: true }));
  prodApp.use(globalErrorHandler);

  let prodServer: Server | undefined;
  try {
    const prodOrigin = await new Promise<string>((resolve) => {
      prodServer = prodApp.listen(0, "127.0.0.1", () => {
        const addr = prodServer!.address() as AddressInfo;
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });

    const noOrigin = await req("/test", { method: "POST" }, prodOrigin);
    const safeGet = await req(
      "/test",
      { method: "GET", headers: { Origin: "https://evil.example.com" } },
      prodOrigin,
    );
    const sameOrigin = await req(
      "/test",
      { method: "POST", headers: { Origin: prodOrigin } },
      prodOrigin,
    );
    const allowlisted = await req(
      "/test",
      { method: "POST", headers: { Origin: "https://app.example.com" } },
      prodOrigin,
    );
    const rejected = await req(
      "/test",
      { method: "POST", headers: { Origin: "https://evil.example.com" } },
      prodOrigin,
    );

    assert.deepEqual(
      [
        noOrigin.status,
        safeGet.status,
        sameOrigin.status,
        allowlisted.status,
        rejected.status,
      ],
      [200, 200, 200, 200, 403],
    );
  } finally {
    await new Promise<void>((resolve) =>
      prodServer ? prodServer.close(() => resolve()) : resolve(),
    );
  }
});

test("parseEnv fails fast on invalid production, Razorpay, or network configuration", () => {
  const valid = parseEnv({
    PORT: "4000",
    NODE_ENV: "development",
    RAZORPAY_KEY_ID: "  ",
  });
  assert.equal(valid.PORT, 4000);
  assert.equal(valid.RAZORPAY.keyId, null);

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
    () => parseEnv({ DATABASE_URL: "postgres://localhost/db" }),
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

test("createGracefulShutdown is idempotent, drains cleanly, and forces exit on timeout", async () => {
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

  // Timeout path forces connection closure and exits with code 1 without sleep timers
  let forcedAll = false;
  const timedOutCode = await new Promise<number>((resolve) => {
    const stalledShutdown = createGracefulShutdown({
      server: {
        close: () => undefined as never,
        closeIdleConnections: () => {},
        closeAllConnections: () => {
          forcedAll = true;
        },
      },
      db: { close: async () => {} },
      timeoutMs: 20,
      onExit: resolve,
    });
    void stalledShutdown("SIGTERM", 0);
  });

  assert.equal(forcedAll, true);
  assert.equal(timedOutCode, 1);
});

test("verifyToken rejects invalid alg header, non-positive sub, or unknown role", () => {
  const valid = signToken({ sub: 42, role: "influencer", ver: 0 });
  assert.equal(verifyToken(valid)?.sub, 42);

  const mint = (headerObj: object, bodyObj: object) => {
    const h = Buffer.from(JSON.stringify(headerObj)).toString("base64url");
    const b = Buffer.from(JSON.stringify(bodyObj)).toString("base64url");
    const s = crypto
      .createHmac("sha256", env.JWT_SECRET)
      .update(`${h}.${b}`)
      .digest("base64url");
    return `${h}.${b}.${s}`;
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;

  assert.equal(
    verifyToken(mint({ alg: "HS512", typ: "JWT" }, { sub: 42, role: "influencer", ver: 0, exp })),
    null,
  );
  assert.equal(
    verifyToken(mint({ alg: "HS256", typ: "JWT" }, { sub: -1, role: "influencer", ver: 0, exp })),
    null,
  );
  assert.equal(
    verifyToken(mint({ alg: "HS256", typ: "JWT" }, { sub: 42, role: "superadmin", ver: 0, exp })),
    null,
  );
});

test("createFirebaseTokenVerifier verifies RS256 signatures, issuer, audience, and expiry", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const projectId = "influencer-demo-proj";
  const verifier = createFirebaseTokenVerifier(projectId, async () => ({
    kid1: publicKey,
  }));

  const mintRs256 = (overrides: Record<string, unknown> = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(
      JSON.stringify({ alg: "RS256", kid: "kid1" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: "fb_uid_123",
        email: "Creator@Example.com",
        email_verified: true,
        name: "Test Creator",
        iat: now - 10,
        auth_time: now - 10,
        exp: now + 3600,
        ...overrides,
      }),
    ).toString("base64url");
    const sig = crypto
      .sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), privateKey)
      .toString("base64url");
    return `${header}.${payload}.${sig}`;
  };

  const claims = await verifier(mintRs256());
  assert.equal(claims.uid, "fb_uid_123");
  assert.equal(claims.email, "creator@example.com");
  assert.equal(claims.emailVerified, true);
  assert.equal(claims.name, "Test Creator");

  await assert.rejects(() => verifier(mintRs256({ aud: "other-project" })));
  await assert.rejects(() =>
    verifier(mintRs256({ exp: Math.floor(Date.now() / 1000) - 60 })),
  );
  const tampered = `${mintRs256().slice(0, -4)}AAAA`;
  await assert.rejects(() => verifier(tampered));

  // Prototype key lookup must fail with 401 rather than invoking Object.prototype.toString
  const protoHeader = Buffer.from(
    JSON.stringify({ alg: "RS256", kid: "toString" }),
  ).toString("base64url");
  const validParts = mintRs256().split(".");
  await assert.rejects(
    () => verifier(`${protoHeader}.${validParts[1]}.${validParts[2]}`),
    { status: 401 },
  );

  const unconfigured = createFirebaseTokenVerifier(null);
  await assert.rejects(() => unconfigured(mintRs256()), { status: 503 });
});

test("Firebase Auth onboarding, login, role guard, and unconfigured 503 behavior", async () => {
  // Default test server has no FIREBASE_PROJECT_ID configured -> 503 on Firebase routes
  const unconfigured = await req("/api/auth/firebase", {
    method: "POST",
    body: { idToken: "dummy.token.value" },
  });
  assert.equal(unconfigured.status, 503);

  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const projectId = "influencer-test-proj";
  const verifier = createFirebaseTokenVerifier(projectId, async () => ({
    fbk1: publicKey,
  }));

  const fbApp = createApp(db, {
    firebase: { projectId, verifyIdToken: verifier },
  });
  const fbServer = fbApp.listen(0);
  const fbOrigin = `http://127.0.0.1:${(fbServer.address() as AddressInfo).port}`;

  const mintFirebaseJwt = (uid: string, email: string, name: string) => {
    const now = Math.floor(Date.now() / 1000);
    const h = Buffer.from(
      JSON.stringify({ alg: "RS256", kid: "fbk1" }),
    ).toString("base64url");
    const p = Buffer.from(
      JSON.stringify({
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: uid,
        email,
        email_verified: true,
        name,
        iat: now - 5,
        auth_time: now - 5,
        exp: now + 3600,
      }),
    ).toString("base64url");
    const s = crypto
      .sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey)
      .toString("base64url");
    return `${h}.${p}.${s}`;
  };

  try {
    const newIdToken = mintFirebaseJwt(
      "fb_new_creator_1",
      "fbcreator@example.com",
      "Firebase Creator",
    );

    // Unknown user trying Admin portal must be rejected
    const adminReject = await req(
      "/api/auth/firebase",
      { method: "POST", body: { idToken: newIdToken, role: "admin" } },
      fbOrigin,
    );
    assert.equal(adminReject.status, 403);

    // New influencer triggers onboarding
    const onboardRes = await req(
      "/api/auth/firebase",
      { method: "POST", body: { idToken: newIdToken, role: "influencer" } },
      fbOrigin,
    );
    assert.equal(onboardRes.status, 200);
    assert.equal(onboardRes.data.needsOnboarding, true);
    assert.equal(onboardRes.data.firebaseUser.email, "fbcreator@example.com");

    // Complete influencer onboarding registration
    const regRes = await req(
      "/api/auth/firebase/register",
      {
        method: "POST",
        body: {
          idToken: newIdToken,
          fullName: "Firebase Creator",
          phone: "+91 9000012345",
          niche: "Tech & Gadgets",
          city: "Mumbai",
          totalFollowers: 22000,
        },
      },
      fbOrigin,
    );
    assert.equal(regRes.status, 201);
    assert.ok(regRes.data.token);

    // Returned JWT authenticates /api/auth/me
    const meRes = await req(
      "/api/auth/me",
      { token: regRes.data.token },
      fbOrigin,
    );
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, "fbcreator@example.com");

    // Subsequent Firebase sign-in logs right in without onboarding
    const returningRes = await req(
      "/api/auth/firebase",
      { method: "POST", body: { idToken: newIdToken, role: "influencer" } },
      fbOrigin,
    );
    assert.equal(returningRes.status, 200);
    assert.equal(returningRes.data.needsOnboarding, false);
    assert.ok(returningRes.data.token);

    // Wrong-portal login on an existing unlinked user must reject without linking firebase_uid
    const wrongPortalToken = mintFirebaseJwt(
      "fb_should_not_link",
      "meera@creator.in",
      "Meera",
    );
    const wrongPortalRes = await req(
      "/api/auth/firebase",
      { method: "POST", body: { idToken: wrongPortalToken, role: "admin" } },
      fbOrigin,
    );
    assert.equal(wrongPortalRes.status, 403);
    const { rows: meeraRow } = await db.query<{ firebase_uid: string | null }>(
      "SELECT firebase_uid FROM users WHERE email = 'meera@creator.in'",
    );
    assert.equal(meeraRow[0].firebase_uid, null);

    // Verified Firebase email links existing local user seamlessly
    const linkedToken = mintFirebaseJwt(
      "fb_linked_rohan",
      "rohan@creator.in",
      "Rohan Mehta",
    );
    const linkedRes = await req(
      "/api/auth/firebase",
      { method: "POST", body: { idToken: linkedToken, role: "influencer" } },
      fbOrigin,
    );
    assert.equal(linkedRes.status, 200);
    assert.equal(linkedRes.data.needsOnboarding, false);
    assert.equal(linkedRes.data.user.email, "rohan@creator.in");
  } finally {
    await new Promise<void>((resolve) => fbServer.close(() => resolve()));
  }
});

test("brand discovery registration, creator invites, campaign lifecycle, and admin subdomain detection", async () => {
  assert.equal(isAdminSubdomainHost("admin.localhost:4000"), true);
  assert.equal(isAdminSubdomainHost("ADMIN.yourplatform.com"), true);
  assert.equal(isAdminSubdomainHost("localhost:4000"), false);
  assert.equal(isAdminSubdomainHost("yourplatform.com"), false);

  const brandReg = await req("/api/auth/register-brand", {
    method: "POST",
    body: {
      name: "Volt Audio Co",
      contactPerson: "Sia Verma",
      email: "team@voltaudio.test",
      password: "Password123",
      phone: "+91 9811122233",
      industry: "Consumer Tech",
      location: "Bengaluru",
      website: "https://voltaudio.test",
      description: "Wireless headphones & studio gear",
    },
  });
  assert.equal(brandReg.status, 201);
  const brandToken = brandReg.data.token as string;
  assert.equal(brandReg.data.user.role, "brand");

  // Brand cannot access admin or influencer routes
  const brandAdminCheck = await req("/api/admin/overview", {
    token: brandToken,
  });
  assert.equal(brandAdminCheck.status, 403);
  const brandInfCheck = await req("/api/influencer/dashboard", {
    token: brandToken,
  });
  assert.equal(brandInfCheck.status, 403);

  // Brand discovers & ranks creators (public profile only, no private contact info leaked)
  const rankedAll = await req("/api/brand/creators?sortBy=overall", {
    token: brandToken,
  });
  assert.equal(rankedAll.status, 200);
  assert.ok(rankedAll.data.creators.length >= 2);
  assert.equal(rankedAll.data.creators[0].rank_position, 1);
  assert.ok(
    rankedAll.data.creators[0].rank_score >=
      rankedAll.data.creators[1].rank_score,
  );

  const byFollowers = await req("/api/brand/creators?sortBy=followers", {
    token: brandToken,
  });
  assert.equal(byFollowers.status, 200);
  assert.ok(
    byFollowers.data.creators[0].total_followers >=
      byFollowers.data.creators[1].total_followers,
  );

  const creatorsRes = await req(
    "/api/brand/creators?niche=Tech",
    { token: brandToken },
  );
  assert.equal(creatorsRes.status, 200);
  assert.ok(creatorsRes.data.creators.length >= 1);
  const discovered = creatorsRes.data.creators[0];
  assert.equal(discovered.email, undefined);
  assert.equal(discovered.phone, undefined);

  // Brand launches a published campaign free of paywall
  const campRes = await req("/api/brand/opportunities", {
    method: "POST",
    token: brandToken,
    body: {
      title: "Volt ANC Unboxing Drop",
      description: "Show real street ANC performance in 45s",
      platform: "Instagram Reels",
      niche: "Tech & Gadgets",
      location: "Pan India",
      deliverables: "1 Reel + 1 Story",
      compensation: "₹16,000",
      deadline: "2027-02-20",
      slots: 5,
      eligibility: "Tech creators with >10k followers",
      startDate: "2027-01-10",
      endDate: "2027-02-25",
      status: "published",
    },
  });
  assert.equal(campRes.status, 201);
  const oppId = campRes.data.opportunity.id as number;

  // Brand invites discovered creator to campaign
  const inviteRes = await req(`/api/brand/creators/${discovered.user_id}/invite`, {
    method: "POST",
    token: brandToken,
    body: { opportunityId: oppId, note: "Loved your audio review!" },
  });
  assert.equal(inviteRes.status, 200);

  // Subscribed creator accepts the brand's campaign
  const creator = await registerInfluencer({ niche: "Tech & Gadgets" });
  await subscribeViaWebhook(creator.token, `pay_brand_${Date.now()}`);
  const creatorBlockedBrandRoute = await req("/api/brand/overview", {
    token: creator.token,
  });
  assert.equal(creatorBlockedBrandRoute.status, 403);

  const acceptRes = await req(`/api/influencer/opportunities/${oppId}/respond`, {
    method: "POST",
    token: creator.token,
    body: { decision: "accepted" },
  });
  assert.equal(acceptRes.status, 201);
  const appId = acceptRes.data.application.id as number;

  // Brand shortlists creator, saves CRM notes & rating, but cannot self-complete (admin-only)
  const crmSaveRes = await req(`/api/brand/creators/${discovered.user_id}/crm`, {
    method: "POST",
    token: brandToken,
    body: {
      relationshipStage: "partnered",
      note: "High ROI tech creator — top shortlist for Q1",
    },
  });
  assert.equal(crmSaveRes.status, 200);
  assert.equal(crmSaveRes.data.entry.relationship_stage, "partnered");

  const brandOverview = await req("/api/brand/overview", {
    token: brandToken,
  });
  assert.equal(brandOverview.status, 200);
  assert.ok(brandOverview.data.kpis.savedCreators >= 1);
  assert.equal(brandOverview.data.crmContacts[0].email, undefined);

  const shortlistRes = await req(`/api/brand/applications/${appId}`, {
    method: "PATCH",
    token: brandToken,
    body: {
      stage: "Shortlisted",
      assignedDeliverables: "Upload draft reel by Jan 20",
      rating: 5,
      feedbackComment: "Crisp audio and timely script",
    },
  });
  assert.equal(shortlistRes.status, 200);
  assert.equal(shortlistRes.data.application.stage, "Shortlisted");

  const illegalComplete = await req(`/api/brand/applications/${appId}`, {
    method: "PATCH",
    token: brandToken,
    body: { stage: "Completed" },
  });
  assert.equal(illegalComplete.status, 400);
});

test("AI recommendations, fake engagement detection, social sync, UTM tracking, competitor ads, alerts, and PDF reports", async () => {
  // 1. Creator Social Media API sync + Fake Engagement Detection
  const botCreator = await registerInfluencer({
    niche: "Tech & Gadgets",
    totalFollowers: 100000,
  });
  const suspiciousSync = await req("/api/influencer/social-sync", {
    method: "POST",
    token: botCreator.token,
    body: {
      platform: "Instagram",
      handle: "@bot.creator",
      followers: 100000,
      avgLikes: 200,
      avgComments: 0,
    },
  });
  assert.equal(suspiciousSync.status, 200);
  assert.equal(suspiciousSync.data.fakeEngagementFlag, "suspicious");
  assert.ok(suspiciousSync.data.authenticityScore < 55);

  const healthyCreator = await registerInfluencer({
    niche: "Tech & Gadgets",
    totalFollowers: 60000,
  });
  const healthySync = await req("/api/influencer/social-sync", {
    method: "POST",
    token: healthyCreator.token,
    body: {
      platform: "YouTube",
      handle: "HealthyTechChannel",
      followers: 60000,
      avgLikes: 2400,
      avgComments: 180,
    },
  });
  assert.equal(healthySync.status, 200);
  assert.equal(healthySync.data.fakeEngagementFlag, "verified");
  assert.equal(healthySync.data.syncMode, "simulated");

  // 2. Brand login -> AI recommendations & performance forecast -> UTM & Discount code -> Competitor ads -> PDF report
  const brandLogin = await req("/api/auth/login", {
    method: "POST",
    body: { email: "brand@boat-demo.in", password: "Brand@123", role: "brand" },
  });
  assert.equal(brandLogin.status, 200);
  const bToken = brandLogin.data.token as string;

  const overviewRes = await req("/api/brand/overview", { token: bToken });
  assert.equal(overviewRes.status, 200);
  const oppId = overviewRes.data.campaigns[0].id as number;
  assert.ok(overviewRes.data.campaigns[0].prediction.expectedViews > 0);
  assert.ok(overviewRes.data.competitorAds.length >= 2);
  assert.ok(overviewRes.data.trackingLinks.length >= 2);

  const recsRes = await req(`/api/brand/recommendations?opportunityId=${oppId}`, {
    token: bToken,
  });
  assert.equal(recsRes.status, 200);
  assert.ok(recsRes.data.recommendations.length >= 2);
  assert.ok(recsRes.data.prediction.expectedConversions >= 2);

  const promoCode = `TESTUTM${Date.now().toString().slice(-5)}`;
  const trkRes = await req("/api/brand/tracking", {
    method: "POST",
    token: bToken,
    body: {
      opportunityId: oppId,
      influencerUserId: healthyCreator.id,
      utmSource: "youtube",
      utmMedium: "creator_video",
      utmCampaign: "test_utm_drop",
      discountCode: promoCode,
    },
  });
  assert.equal(trkRes.status, 201);
  const trkId = trkRes.data.link.id as number;

  const publicClick = await req(`/api/public/track/${promoCode}`);
  assert.equal(publicClick.status, 200);
  assert.equal(publicClick.data.link.clicks, 1);

  const recConv = await req(`/api/brand/tracking/${trkId}/record`, {
    method: "POST",
    token: bToken,
    body: { clicks: 5, conversions: 2, revenueRs: 4500 },
  });
  assert.equal(recConv.status, 200);
  assert.equal(recConv.data.link.clicks, 6);
  assert.equal(recConv.data.link.conversions, 2);
  assert.equal(recConv.data.link.revenue_rs, 4500);

  const compCreate = await req("/api/brand/competitors", {
    method: "POST",
    token: bToken,
    body: {
      competitorName: "Sony India Audio",
      platform: "Instagram Reels",
      niche: "Tech & Gadgets",
      campaignHook: "Festival Noise Cancel Reels",
      estimatedSpendRs: 250000,
      estimatedReach: 500000,
    },
  });
  assert.equal(compCreate.status, 201);
  const compDel = await req(`/api/brand/competitors/${compCreate.data.competitorAd.id}`, {
    method: "DELETE",
    token: bToken,
  });
  assert.equal(compDel.status, 200);

  const brandPdf = await fetch(`${baseUrl}/api/brand/reports/pdf`, {
    headers: { Authorization: `Bearer ${bToken}` },
  });
  assert.equal(brandPdf.status, 200);
  assert.equal(brandPdf.headers.get("content-type"), "application/pdf");
  const brandPdfBytes = Buffer.from(await brandPdf.arrayBuffer());
  assert.ok(brandPdfBytes.subarray(0, 8).toString("utf8").startsWith("%PDF-1.4"));

  // 3. Admin automated alerts sweep & executive PDF report
  const adminToken = await loginAdmin();
  const alertRes = await req("/api/admin/alerts/run", {
    method: "POST",
    token: adminToken,
  });
  assert.equal(alertRes.status, 200);
  assert.equal(typeof alertRes.data.alertsCreated, "number");

  const adminPdf = await fetch(
    `${baseUrl}/api/admin/reports/pdf?from=2026-01-01&to=2027-12-31`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(adminPdf.status, 200);
  assert.equal(adminPdf.headers.get("content-type"), "application/pdf");
  const adminPdfBytes = Buffer.from(await adminPdf.arrayBuffer());
  assert.ok(adminPdfBytes.subarray(0, 8).toString("utf8").startsWith("%PDF-1.4"));
});

import crypto from "node:crypto";
import type { RequestHandler } from "express";
import type { AuthUser, DbClient, UserRole } from "./types.ts";

const SECRET =
  process.env.JWT_SECRET || "dev-influencer-platform-secret-change-me";
const TOKEN_TTL_SEC = 60 * 60 * 24 * 7;

export interface TokenClaims {
  sub: number;
  role: UserRole;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hash, "hex");
  return (
    derived.length === target.length && crypto.timingSafeEqual(derived, target)
  );
}

const b64url = (input: string): string =>
  Buffer.from(input).toString("base64url");

export function signToken(
  payload: { sub: number; role: UserRole },
  ttlSeconds: number = TOKEN_TTL_SEC,
): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }),
  );
  const sig = crypto
    .createHmac("sha256", SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): TokenClaims | null {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  )
    return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as TokenClaims;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000))
      return null;
    return decoded;
  } catch {
    return null;
  }
}

export function makeAuthMiddleware(db: DbClient): RequestHandler {
  return async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const claims = verifyToken(token);
    if (!claims?.sub) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const { rows } = await db.query<AuthUser>(
      "SELECT id, email, role, status FROM users WHERE id = $1",
      [claims.sub],
    );
    const user = rows[0];
    if (!user) {
      res.status(401).json({ error: "Invalid session" });
      return;
    }
    if (user.status !== "active") {
      res.status(403).json({ error: "Account is suspended. Contact admin." });
      return;
    }
    req.user = user;
    next();
  };
}

export function requireRole(role: UserRole): RequestHandler {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      res.status(403).json({ error: `${role} access required` });
      return;
    }
    next();
  };
}

import crypto from "node:crypto";
import { TOKEN_TTL_SECONDS, getJwtSecret } from "../config/index.ts";
import type { UserRole } from "../types/index.ts";

export interface TokenClaims {
  sub: number;
  role: UserRole;
  ver: number;
  exp: number;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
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
  payload: { sub: number; role: UserRole; ver: number },
  ttlSeconds: number = TOKEN_TTL_SECONDS,
): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }),
  );
  const sig = crypto
    .createHmac("sha256", getJwtSecret())
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): TokenClaims | null {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getJwtSecret())
    .update(`${header}.${body}`)
    .digest("base64url");
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as TokenClaims;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000))
      return null;
    if (typeof decoded.ver !== "number") return null;
    return decoded;
  } catch {
    return null;
  }
}

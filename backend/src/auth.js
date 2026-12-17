import crypto from "node:crypto";

const SECRET = process.env.JWT_SECRET || "dev-influencer-platform-secret-change-me";
const TOKEN_TTL_SEC = 60 * 60 * 24 * 7;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hash, "hex");
  return derived.length === target.length && crypto.timingSafeEqual(derived, target);
}

const b64url = (input) => Buffer.from(input).toString("base64url");

export function signToken(payload, ttlSeconds = TOKEN_TTL_SEC) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const sig = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function makeAuthMiddleware(db) {
  return async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const claims = verifyToken(token);
    if (!claims?.sub) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const { rows } = await db.query(
      "SELECT id, email, role, status FROM users WHERE id = $1",
      [claims.sub]
    );
    const user = rows[0];
    if (!user) return res.status(401).json({ error: "Invalid session" });
    if (user.status !== "active") {
      return res.status(403).json({ error: "Account is suspended. Contact admin." });
    }
    req.user = user;
    next();
  };
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: `${role} access required` });
    }
    next();
  };
}

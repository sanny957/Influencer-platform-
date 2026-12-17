import type { RequestHandler } from "express";
import { forbidden, unauthorized } from "../common/errors.ts";
import { verifyToken } from "../lib/crypto.ts";
import type { AuthUser, DbClient, UserRole } from "../types/index.ts";

export function makeAuthMiddleware(db: DbClient): RequestHandler {
  return async (req, _res, next) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const claims = verifyToken(token);
    if (!claims?.sub) throw unauthorized("Authentication required");

    const { rows } = await db.query<AuthUser>(
      "SELECT id, email, role, status FROM users WHERE id = $1",
      [claims.sub],
    );
    const user = rows[0];
    if (!user) throw unauthorized("Invalid session");
    if (user.status !== "active")
      throw forbidden("Account is suspended. Contact admin.");

    req.user = user;
    next();
  };
}

export function requireRole(role: UserRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || req.user.role !== role) {
      throw forbidden(`${role} access required`);
    }
    next();
  };
}

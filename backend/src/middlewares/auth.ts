import type { RequestHandler } from "express";
import { HttpError } from "../common/http.ts";
import { verifyToken } from "../lib/crypto.ts";
import type { AuthUser, DbClient, UserRole } from "../types/index.ts";

export function makeAuthMiddleware(db: DbClient): RequestHandler {
  return async (req, _res, next) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const claims = verifyToken(token);
    if (!claims?.sub) throw new HttpError(401, "Authentication required");

    const { rows } = await db.query<AuthUser>(
      "SELECT id, email, role, status FROM users WHERE id = $1",
      [claims.sub],
    );
    const user = rows[0];
    if (!user) throw new HttpError(401, "Invalid session");
    if (user.status !== "active")
      throw new HttpError(403, "Account is suspended. Contact admin.");

    req.user = user;
    next();
  };
}

export function requireRole(role: UserRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.user || req.user.role !== role) {
      throw new HttpError(403, `${role} access required`);
    }
    next();
  };
}

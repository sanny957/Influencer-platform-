import { Router, type RequestHandler } from "express";
import { logAudit } from "../../common/domain.ts";
import type { DbClient } from "../../types/index.ts";
import {
  getSessionProfile,
  issuePasswordReset,
  loginUser,
  registerInfluencer,
  resetPassword,
} from "./auth.service.ts";
import {
  validateForgotPassword,
  validateLogin,
  validateRegister,
  validateResetPassword,
} from "./auth.validation.ts";

export function createAuthRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.post("/register", async (req, res) => {
    res
      .status(201)
      .json(await registerInfluencer(db, validateRegister(req.body)));
  });

  router.post("/login", async (req, res) => {
    const { email, password, role } = validateLogin(req.body);
    res.json(await loginUser(db, email, password, role));
  });

  router.post("/forgot-password", async (req, res) => {
    res.json(await issuePasswordReset(db, validateForgotPassword(req.body)));
  });

  router.post("/reset-password", async (req, res) => {
    const { token, newPassword } = validateResetPassword(req.body);
    res.json(await resetPassword(db, token, newPassword));
  });

  router.get("/me", requireAuth, async (req, res) => {
    res.json(await getSessionProfile(db, req.user!));
  });

  router.post("/logout", requireAuth, async (req, res) => {
    await logAudit(db, req.user!.id, "user_logout", "user", req.user!.id, "");
    res.json({ ok: true });
  });

  return router;
}

import { Router, type RequestHandler } from "express";
import { sendCreated, sendOk, sendSuccess } from "../../common/response.ts";
import { authRateLimiter } from "../../middlewares/security.ts";
import type { DbClient } from "../../types/index.ts";
import {
  getSessionProfile,
  issuePasswordReset,
  loginUser,
  logoutUser,
  registerInfluencer,
  resetPassword,
} from "./auth.service.ts";
import {
  validateForgotPassword,
  validateLogin,
  validateRegister,
  validateResetPassword,
} from "./auth.validation.ts";

export function createAuthRoutes(db: DbClient, requireAuth: RequestHandler): Router {
  const router = Router();

  router.post("/register", authRateLimiter, async (req, res) => {
    sendCreated(res, await registerInfluencer(db, validateRegister(req.body)));
  });

  router.post("/login", authRateLimiter, async (req, res) => {
    const { email, password, role } = validateLogin(req.body);
    sendSuccess(res, await loginUser(db, email, password, role));
  });

  router.post("/forgot-password", authRateLimiter, async (req, res) => {
    sendSuccess(res, await issuePasswordReset(db, validateForgotPassword(req.body)));
  });

  router.post("/reset-password", authRateLimiter, async (req, res) => {
    const { token, newPassword } = validateResetPassword(req.body);
    sendSuccess(res, await resetPassword(db, token, newPassword));
  });

  router.get("/me", requireAuth, async (req, res) => {
    sendSuccess(res, await getSessionProfile(db, req.user!));
  });

  router.post("/logout", requireAuth, async (req, res) => {
    await logoutUser(db, req.user!.id);
    sendOk(res);
  });

  return router;
}

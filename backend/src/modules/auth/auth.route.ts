import { Router, type RequestHandler } from "express";
import type { FirebaseTokenVerifier } from "../../lib/firebase.ts";
import { createAuthRateLimiter } from "../../middlewares/security.ts";
import type { DbClient } from "../../types/index.ts";
import {
  getSessionProfile,
  issuePasswordReset,
  loginUser,
  loginWithFirebase,
  logoutUser,
  registerBrand,
  registerFirebaseInfluencer,
  registerInfluencer,
  resetPassword,
} from "./auth.service.ts";
import {
  validateFirebaseLogin,
  validateFirebaseRegister,
  validateForgotPassword,
  validateLogin,
  validateRegister,
  validateRegisterBrand,
  validateResetPassword,
} from "./auth.validation.ts";

export function createAuthRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
  verifyFirebaseToken: FirebaseTokenVerifier,
  authRateLimiter: RequestHandler = createAuthRateLimiter(),
): Router {
  const router = Router();

  router.post("/register", authRateLimiter, async (req, res) => {
    res
      .status(201)
      .json(await registerInfluencer(db, validateRegister(req.body)));
  });

  router.post("/register-brand", authRateLimiter, async (req, res) => {
    res
      .status(201)
      .json(await registerBrand(db, validateRegisterBrand(req.body)));
  });

  router.post("/login", authRateLimiter, async (req, res) => {
    const { email, password, role } = validateLogin(req.body);
    res.json(await loginUser(db, email, password, role));
  });

  router.post("/firebase", authRateLimiter, async (req, res) => {
    const { idToken, role } = validateFirebaseLogin(req.body);
    res.json(await loginWithFirebase(db, verifyFirebaseToken, idToken, role));
  });

  router.post("/firebase/register", authRateLimiter, async (req, res) => {
    res
      .status(201)
      .json(
        await registerFirebaseInfluencer(
          db,
          verifyFirebaseToken,
          validateFirebaseRegister(req.body),
        ),
      );
  });

  router.post("/forgot-password", authRateLimiter, async (req, res) => {
    res.json(await issuePasswordReset(db, validateForgotPassword(req.body)));
  });

  router.post("/reset-password", authRateLimiter, async (req, res) => {
    const { token, newPassword } = validateResetPassword(req.body);
    res.json(await resetPassword(db, token, newPassword));
  });

  router.get("/me", requireAuth, async (req, res) => {
    res.json(await getSessionProfile(db, req.user!));
  });

  router.post("/logout", requireAuth, async (req, res) => {
    res.json(await logoutUser(db, req.user!.id));
  });

  return router;
}

import { Router, type RequestHandler } from "express";
import { env, type RazorpayConfig } from "../../config/index.ts";
import { requireRole } from "../../middlewares/auth.ts";
import type { DbClient } from "../../types/index.ts";
import {
  createSubscriptionOrder,
  getSubscriptionStatus,
  handleRazorpayWebhook,
  verifySubscriptionPayment,
} from "./subscriptions.service.ts";
import {
  validateVerifyPayment,
  validateWebhook,
} from "./subscriptions.validation.ts";

export function createSubscriptionsRoutes(
  db: DbClient,
  requireAuth: RequestHandler,
  razorpay: RazorpayConfig = env.RAZORPAY,
): Router {
  const router = Router();
  const influencerOnly = [requireAuth, requireRole("influencer")];

  router.get("/me", ...influencerOnly, async (req, res) => {
    res.json(await getSubscriptionStatus(db, req.user!.id, razorpay));
  });

  router.post("/create-order", ...influencerOnly, async (req, res) => {
    res
      .status(201)
      .json(await createSubscriptionOrder(db, req.user!.id, razorpay));
  });

  router.post("/verify", ...influencerOnly, async (req, res) => {
    res.json(
      await verifySubscriptionPayment(
        db,
        req.user!.id,
        validateVerifyPayment(req.body),
        razorpay,
      ),
    );
  });

  router.post("/webhook", async (req, res) => {
    const input = validateWebhook(
      req.body,
      req.headers["x-razorpay-signature"],
      req.rawBody,
    );
    res.json(await handleRazorpayWebhook(db, input, razorpay));
  });

  return router;
}

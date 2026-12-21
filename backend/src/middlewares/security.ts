import cors, { type CorsOptions } from "cors";
import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { forbidden } from "../common/errors.ts";
import { env } from "../config/index.ts";

export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "https://checkout.razorpay.com",
        "https://apis.google.com",
      ],
      frameSrc: [
        "'self'",
        "https://api.razorpay.com",
        "https://checkout.razorpay.com",
        "https://*.firebaseapp.com",
        "https://accounts.google.com",
      ],
      connectSrc: [
        "'self'",
        "https://api.razorpay.com",
        "https://lumberjack.razorpay.com",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://www.googleapis.com",
      ],
      imgSrc: ["'self'", "data:", "https:"],
      styleSrc: ["'self'", "'unsafe-inline'"],
    },
  },
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

export function buildCorsOptions(
  nodeEnv = env.NODE_ENV,
  allowedOrigins = env.CORS_ORIGINS,
): CorsOptions {
  let origin: CorsOptions["origin"];
  if (allowedOrigins.includes("*")) {
    origin = true;
  } else if (allowedOrigins.length > 0) {
    const allowed = new Set(allowedOrigins);
    origin = (reqOrigin, cb) => cb(null, !reqOrigin || allowed.has(reqOrigin));
  } else {
    origin = nodeEnv !== "production";
  }

  return {
    origin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  };
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createOriginValidationMiddleware(
  nodeEnv = env.NODE_ENV,
  allowedOrigins = env.CORS_ORIGINS,
): RequestHandler {
  if (nodeEnv !== "production") {
    return (_req, _res, next) => next();
  }
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (!origin || !MUTATING_METHODS.has(req.method)) {
      next();
      return;
    }
    const host = req.get("host");
    const selfOrigin = host ? `${req.protocol}://${host}` : "";
    if (origin === selfOrigin || allowed.has(origin)) {
      next();
      return;
    }
    throw forbidden("Origin not allowed");
  };
}

export function createApiRateLimiter(limit = 300): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === "/health",
    message: { error: "Too many requests. Please try again shortly." },
  });
}

export function createAuthRateLimiter(limit = 20): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "Too many authentication attempts. Please try again later.",
    },
  });
}

export const corsMiddleware = cors(buildCorsOptions());
export const originValidationMiddleware = createOriginValidationMiddleware();
export const apiRateLimiter = createApiRateLimiter();
export const authRateLimiter = createAuthRateLimiter();

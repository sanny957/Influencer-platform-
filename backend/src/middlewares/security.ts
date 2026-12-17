import cors, { type CorsOptions } from "cors";
import type { RequestHandler } from "express";
import helmet from "helmet";
import { HttpError } from "../common/http.ts";
import { env } from "../config/index.ts";

export const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://checkout.razorpay.com"],
      frameSrc: [
        "'self'",
        "https://api.razorpay.com",
        "https://checkout.razorpay.com",
      ],
      connectSrc: [
        "'self'",
        "https://api.razorpay.com",
        "https://lumberjack.razorpay.com",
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
    origin = nodeEnv === "production" ? false : true;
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
    throw new HttpError(403, "Origin not allowed");
  };
}

export const corsMiddleware = cors(buildCorsOptions());
export const originValidationMiddleware = createOriginValidationMiddleware();

import pino from "pino";
import { env } from "../config/index.ts";

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "influencer-platform-api" },
  redact: {
    paths: ["req.headers.authorization", "*.password", "*.token", "*.secret"],
    censor: "[REDACTED]",
  },
});

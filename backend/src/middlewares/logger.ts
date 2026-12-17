import type { RequestHandler } from "express";
import { logger } from "../lib/logger.ts";

export const requestLogger: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.on("finish", () => {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    const fields = {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs,
      ip: req.ip,
    };
    if (res.statusCode >= 500) logger.error(fields, "HTTP request failed");
    else if (res.statusCode >= 400) logger.warn(fields, "HTTP client error");
    else logger.info(fields, "HTTP request");
  });
  next();
};

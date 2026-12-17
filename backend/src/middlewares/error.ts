import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../common/errors.ts";
import { logger } from "../lib/logger.ts";

const PG_ERROR_MAP: Record<string, { status: number; message: string }> = {
  "23505": { status: 409, message: "Resource already exists" },
  "23503": { status: 400, message: "Referenced resource does not exist" },
  "22P02": { status: 400, message: "Invalid input syntax" },
  "23514": { status: 400, message: "Input violates data constraints" },
};

export const globalErrorHandler: ErrorRequestHandler = (
  err,
  req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res
      .status(400)
      .json({ error: err.issues[0]?.message || "Validation failed" });
    return;
  }

  const bodyErr = err as { type?: string };
  if (bodyErr?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON request body" });
    return;
  }
  if (bodyErr?.type === "entity.too.large") {
    res.status(413).json({ error: "Request payload too large" });
    return;
  }

  const pgErr = err as { code?: string };
  if (pgErr?.code && PG_ERROR_MAP[pgErr.code]) {
    const mapped = PG_ERROR_MAP[pgErr.code];
    res.status(mapped.status).json({ error: mapped.message });
    return;
  }

  logger.error(
    { err, method: req.method, path: req.originalUrl },
    "Unhandled server error",
  );
  res.status(500).json({ error: "Internal server error" });
};

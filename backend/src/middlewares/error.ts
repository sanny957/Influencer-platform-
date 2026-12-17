import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../common/errors.ts";
import { sendError } from "../common/response.ts";
import { logger } from "../lib/logger.ts";

const PG_ERROR_MAP: Record<string, { status: number; message: string }> = {
  "23505": { status: 409, message: "Resource already exists" },
  "23503": { status: 400, message: "Referenced resource does not exist" },
  "22P02": { status: 400, message: "Invalid input syntax" },
  "23514": { status: 400, message: "Input violates data constraints" },
};

export const globalErrorHandler: ErrorRequestHandler = (
  err,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof HttpError) {
    sendError(res, err.status, err.message);
    return;
  }

  if (err instanceof ZodError) {
    sendError(res, 400, err.issues[0]?.message || "Validation failed");
    return;
  }

  const bodyErr = err as { type?: string };
  if (bodyErr?.type === "entity.parse.failed") {
    sendError(res, 400, "Invalid JSON request body");
    return;
  }
  if (bodyErr?.type === "entity.too.large") {
    sendError(res, 413, "Request payload too large");
    return;
  }

  const pgErr = err as { code?: string };
  if (pgErr?.code && PG_ERROR_MAP[pgErr.code]) {
    const mapped = PG_ERROR_MAP[pgErr.code];
    sendError(res, mapped.status, mapped.message);
    return;
  }

  logger.error(
    { err, method: _req.method, path: _req.originalUrl },
    "Unhandled server error",
  );
  sendError(res, 500, "Internal server error");
};

import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../common/http.ts";

export const errorMiddleware: ErrorRequestHandler = (err, _req, res, _next) => {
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
  const syntaxErr = err as { type?: string };
  if (syntaxErr?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON request body" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};

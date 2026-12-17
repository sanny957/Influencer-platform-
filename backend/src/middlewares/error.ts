import type { ErrorRequestHandler } from "express";
import { HttpError } from "../common/http.ts";

export const errorMiddleware: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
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

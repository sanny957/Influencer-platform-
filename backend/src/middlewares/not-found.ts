import type { RequestHandler } from "express";
import { notFound } from "../common/errors.ts";

export const notFoundHandler: RequestHandler = (req) => {
  throw notFound(`Route not found: ${req.method} ${req.originalUrl}`);
};

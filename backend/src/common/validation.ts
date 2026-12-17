import { z } from "zod";
import { badRequest } from "./errors.ts";

const positiveIntSchema = z.coerce.number().int().positive();

export function parsePositiveInt(raw: unknown, label = "ID"): number {
  const result = positiveIntSchema.safeParse(raw);
  if (!result.success) throw badRequest(`Valid ${label} is required`);
  return result.data;
}

export const trimmedString = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`);

export const optionalTrimmedString = z
  .string()
  .optional()
  .transform((v) => v?.trim() ?? "");

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be valid YYYY-MM-DD strings")
  .refine(
    (s) => !Number.isNaN(Date.parse(s)),
    "Dates must be valid YYYY-MM-DD strings",
  );

import { z } from "zod";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function assertFound<T>(row: T | null | undefined, label: string): T {
  if (!row) throw new HttpError(404, `${label} not found`);
  return row;
}

export function parseSchema<T extends z.ZodType>(
  schema: T,
  data: unknown,
): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(
      400,
      result.error.issues[0]?.message || "Invalid request input",
    );
  }
  return result.data;
}

const positiveIntSchema = z.coerce.number().int().positive();

export function parsePositiveInt(raw: unknown, label = "ID"): number {
  const result = positiveIntSchema.safeParse(raw);
  if (!result.success) {
    throw new HttpError(400, `Valid ${label} is required`);
  }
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

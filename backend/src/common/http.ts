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

export function parsePositiveInt(raw: unknown, label = "ID"): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `Valid ${label} is required`);
  }
  return num;
}

export function queryString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDateParam(value: unknown, fallback: string): string {
  const str = queryString(value);
  if (!str) return fallback;
  if (!ISO_DATE_RE.test(str) || Number.isNaN(Date.parse(str))) {
    throw new HttpError(400, "Dates must be valid YYYY-MM-DD strings");
  }
  return str;
}

export function requireString(value: unknown, label: string): string {
  const str = typeof value === "string" ? value.trim() : "";
  if (!str) throw new HttpError(400, `${label} is required`);
  return str;
}

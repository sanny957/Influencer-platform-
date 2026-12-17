import type { Response } from "express";

export function sendSuccess<T>(res: Response, data: T, status = 200): void {
  res.status(status).json(data);
}

export function sendCreated<T>(res: Response, data: T): void {
  res.status(201).json(data);
}

export function sendOk(res: Response): void {
  res.status(200).json({ ok: true });
}

export function sendError(
  res: Response,
  status: number,
  message: string,
): void {
  res.status(status).json({ error: message });
}

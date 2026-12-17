import { HttpError, requireString } from "../../common/http.ts";
import type { UserRole } from "../../types/index.ts";

export interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  instagramUsername: string;
  youtubeChannel: string;
  otherSocials: string;
  totalFollowers: number;
  niche: string;
  city: string;
  portfolioUrl: string;
  referralCode: string;
}

export function validateRegister(raw: unknown): RegisterInput {
  const b = (raw || {}) as Record<string, unknown>;
  const fullName = requireString(b.fullName, "Full name");
  const email = String(b.email || "").trim().toLowerCase();
  const phone = String(b.phone || "").trim();
  const password = String(b.password || "");
  const niche = String(b.niche || "").trim();
  const city = String(b.city || "").trim();
  const totalFollowers = Number(b.totalFollowers ?? 0);

  if (!email.includes("@") || !phone || password.length < 6 || !niche || !city) {
    throw new HttpError(
      400,
      "Full name, valid email, phone, password (6+ chars), niche, and city are required"
    );
  }
  if (!Number.isInteger(totalFollowers) || totalFollowers < 0) {
    throw new HttpError(400, "Total followers must be a non-negative integer");
  }

  return {
    fullName,
    email,
    phone,
    password,
    instagramUsername: String(b.instagramUsername || "").trim(),
    youtubeChannel: String(b.youtubeChannel || "").trim(),
    otherSocials: String(b.otherSocials || "").trim(),
    totalFollowers,
    niche,
    city,
    portfolioUrl: String(b.portfolioUrl || "").trim(),
    referralCode: String(b.referralCode || "").trim().toUpperCase(),
  };
}

export function validateLogin(raw: unknown) {
  const b = (raw || {}) as { email?: unknown; password?: unknown; role?: UserRole };
  return {
    email: String(b.email || "").trim().toLowerCase(),
    password: String(b.password || ""),
    role: b.role,
  };
}

export function validateForgotPassword(raw: unknown): string {
  return String((raw as { email?: unknown } | undefined)?.email || "").trim().toLowerCase();
}

export function validateResetPassword(raw: unknown) {
  const b = (raw || {}) as { token?: unknown; newPassword?: unknown };
  const token = String(b.token || "").trim();
  const newPassword = String(b.newPassword || "");
  if (!token || newPassword.length < 6) {
    throw new HttpError(400, "Valid token and password (6+ chars) required");
  }
  return { token, newPassword };
}

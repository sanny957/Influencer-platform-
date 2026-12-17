import { z } from "zod";
import {
  optionalTrimmedString,
  parseSchema,
  trimmedString,
} from "../../common/http.ts";

const registerSchema = z.object({
  fullName: trimmedString("Full name"),
  email: z
    .string({ error: "Valid email is required" })
    .trim()
    .toLowerCase()
    .pipe(z.email("Valid email is required")),
  phone: trimmedString("Phone"),
  password: z
    .string({ error: "Password must be at least 6 characters" })
    .min(6, "Password must be at least 6 characters"),
  instagramUsername: optionalTrimmedString,
  youtubeChannel: optionalTrimmedString,
  otherSocials: optionalTrimmedString,
  totalFollowers: z.coerce
    .number({ error: "Total followers must be a non-negative integer" })
    .int("Total followers must be a non-negative integer")
    .min(0, "Total followers must be a non-negative integer")
    .default(0),
  niche: trimmedString("Niche"),
  city: trimmedString("City"),
  portfolioUrl: optionalTrimmedString,
  referralCode: optionalTrimmedString.transform((v) => v.toUpperCase()),
});

const loginSchema = z.object({
  email: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim().toLowerCase()),
  password: z.string().optional().default(""),
  role: z.enum(["admin", "influencer"]).optional(),
});

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim().toLowerCase()),
});

const resetPasswordSchema = z.object({
  token: trimmedString("Reset token"),
  newPassword: z
    .string({ error: "Password must be at least 6 characters" })
    .min(6, "Password must be at least 6 characters"),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const validateRegister = (raw: unknown): RegisterInput =>
  parseSchema(registerSchema, raw ?? {});
export const validateLogin = (raw: unknown) =>
  parseSchema(loginSchema, raw ?? {});
export const validateForgotPassword = (raw: unknown): string =>
  parseSchema(forgotPasswordSchema, raw ?? {}).email;
export const validateResetPassword = (raw: unknown) =>
  parseSchema(resetPasswordSchema, raw ?? {});

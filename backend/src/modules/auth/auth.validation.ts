import { z } from "zod";
import {
  optionalTrimmedString,
  trimmedString,
} from "../../common/validation.ts";

const influencerProfileFields = {
  fullName: trimmedString("Full name"),
  phone: trimmedString("Phone"),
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
};

const registerSchema = z.object({
  ...influencerProfileFields,
  email: z
    .string({ error: "Valid email is required" })
    .trim()
    .toLowerCase()
    .pipe(z.email("Valid email is required")),
  password: z
    .string({ error: "Password must be at least 6 characters" })
    .min(6, "Password must be at least 6 characters"),
});

const registerBrandSchema = z.object({
  name: trimmedString("Brand name"),
  contactPerson: trimmedString("Contact person"),
  email: z
    .string({ error: "Valid email is required" })
    .trim()
    .toLowerCase()
    .pipe(z.email("Valid email is required")),
  password: z
    .string({ error: "Password must be at least 6 characters" })
    .min(6, "Password must be at least 6 characters"),
  phone: trimmedString("Phone"),
  industry: trimmedString("Industry"),
  website: optionalTrimmedString,
  location: trimmedString("Location"),
  description: optionalTrimmedString,
});

const firebaseLoginSchema = z.object({
  idToken: trimmedString("Firebase ID token"),
  role: z.enum(["admin", "influencer", "brand"]).optional(),
});

const firebaseRegisterSchema = z.object({
  idToken: trimmedString("Firebase ID token"),
  ...influencerProfileFields,
});

const loginSchema = z.object({
  email: z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim().toLowerCase()),
  password: z.string().optional().default(""),
  role: z.enum(["admin", "influencer", "brand"]).optional(),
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
export type RegisterBrandInput = z.infer<typeof registerBrandSchema>;
export type FirebaseRegisterInput = z.infer<typeof firebaseRegisterSchema>;

export const validateRegister = (raw: unknown): RegisterInput =>
  registerSchema.parse(raw ?? {});
export const validateRegisterBrand = (raw: unknown): RegisterBrandInput =>
  registerBrandSchema.parse(raw ?? {});
export const validateLogin = (raw: unknown) => loginSchema.parse(raw ?? {});
export const validateFirebaseLogin = (raw: unknown) =>
  firebaseLoginSchema.parse(raw ?? {});
export const validateFirebaseRegister = (raw: unknown): FirebaseRegisterInput =>
  firebaseRegisterSchema.parse(raw ?? {});
export const validateForgotPassword = (raw: unknown): string =>
  forgotPasswordSchema.parse(raw ?? {}).email;
export const validateResetPassword = (raw: unknown) =>
  resetPasswordSchema.parse(raw ?? {});

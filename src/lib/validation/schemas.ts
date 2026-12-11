import { z } from "zod";

const email = z.string().trim().toLowerCase().min(5).max(200).email("Enter a valid email address.");

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email,
  password: z.string().min(10).max(200),
});

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(10).max(200),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).nullable().optional(),
  avatarUrl: z.string().url().max(500).nullable().optional(),
  timezone: z.string().min(1).max(60).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});

export const createLinkSchema = z.object({
  url: z.string().trim().min(4).max(2048),
  title: z.string().trim().max(300).optional(),
  collectionId: z.string().min(1).max(40).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  slug: z.string().trim().max(32).optional(),
});

export const updateLinkSchema = z.object({
  title: z.string().trim().max(300).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  collectionId: z.string().min(1).max(40).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]).optional(),
  isFavorite: z.boolean().optional(),
  slug: z.string().trim().max(32).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
});

export const collectionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().trim().max(30).nullable().optional(),
});

export const tagSchema = z.object({
  name: z.string().trim().min(1).max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const reportSchema = z.object({
  linkId: z.string().min(1).max(40).optional(),
  type: z.enum(["BROKEN", "MALICIOUS", "SPAM", "OTHER"]),
  message: z.string().trim().min(5).max(1000),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateLinkInput = z.infer<typeof createLinkSchema>;

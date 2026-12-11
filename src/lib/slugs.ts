import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const RESERVED_SLUGS = new Set([
  "api", "admin", "login", "logout", "register", "dashboard", "s", "static",
  "assets", "settings", "analytics", "links", "collections", "new", "edit",
  "delete", "health", "about", "pricing", "docs", "support", "terms", "privacy", "_next",
]);

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]{2,31}$/;

export function generateSlug(length = 7): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}

export function validateCustomSlug(slug: string): string | null {
  const value = slug.trim().toLowerCase();
  if (value.length < 3) return "Use at least 3 characters.";
  if (value.length > 32) return "Use at most 32 characters.";
  if (!SLUG_PATTERN.test(value)) {
    return "Use lowercase letters, numbers, hyphens and underscores only.";
  }
  if (RESERVED_SLUGS.has(value)) return "That slug is reserved.";
  return null;
}

export function shortUrl(
  slug: string,
  base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
): string {
  return `${base.replace(/\/$/, "")}/s/${slug}`;
}

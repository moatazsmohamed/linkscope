import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  AUTH_SECRET: z.string().min(16).default("dev-only-secret-change-me-please"),
  CRON_SECRET: z.string().min(8).default("dev-cron-secret"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default("LinkScope <no-reply@linkscope.dev>"),
  FETCH_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  FETCH_TOTAL_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  FETCH_DNS_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  FETCH_MAX_BYTES: z.coerce.number().int().positive().default(524288),
  FETCH_MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(3),
  FETCH_BLOCKED_HOSTS: z.string().default(""),
});

export type Env = z.infer<typeof schema>;

/**
 * The defaults above exist so a fresh clone runs without a `.env`. In production
 * they would be a hole: `AUTH_SECRET` salts session tokens, the visitor hash and
 * every reset token, and `CRON_SECRET` is the only thing standing in front of the
 * health sweep. So a production start with either one missing refuses to boot
 * instead of quietly using a value that is published in this repository.
 */
const REQUIRED_IN_PRODUCTION = ["AUTH_SECRET", "CRON_SECRET"] as const;

export function validateEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ");
    throw new Error(`Invalid environment: ${missing}`);
  }

  if (source.NODE_ENV === "production") {
    const unset = REQUIRED_IN_PRODUCTION.filter((key) => !source[key]?.trim());
    if (unset.length > 0) {
      throw new Error(
        `Refusing to start in production without ${unset.join(" and ")}. ` +
          "The development defaults are public, so set a real value for each one.",
      );
    }
  }

  return parsed.data;
}

export const env = validateEnv();
export const blockedHosts = env.FETCH_BLOCKED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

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

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ");
  throw new Error(`Invalid environment: ${missing}`);
}

export const env = parsed.data;
export const blockedHosts = env.FETCH_BLOCKED_HOSTS.split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

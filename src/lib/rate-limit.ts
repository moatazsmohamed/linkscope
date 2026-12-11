import { ApiError } from "@/lib/http";
import { db } from "@/lib/db";

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ remaining: number; resetAt: Date }> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const resetAt = new Date(windowStart.getTime() + windowMs);

  const row = await db.rateLimit.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart, count: 1 },
    update: { count: { increment: 1 } },
  });

  if (row.count > limit) {
    const seconds = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
    throw new ApiError(429, "RATE_LIMITED", `Too many requests. Try again in ${seconds} seconds.`, {
      retryAfter: seconds,
    });
  }

  return { remaining: Math.max(0, limit - row.count), resetAt };
}

export async function pruneRateLimits(): Promise<number> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const result = await db.rateLimit.deleteMany({ where: { windowStart: { lt: cutoff } } });
  return result.count;
}

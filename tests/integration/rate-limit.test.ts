import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { pruneRateLimits, rateLimit } from "@/lib/rate-limit";

/** The limiter keeps its windows in Postgres, so the behaviour is proved there. */
const db = new PrismaClient();
const key = `it-rate-${Date.now()}`;

afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { startsWith: key } } });
  await db.$disconnect();
});

describe("rate limiting", () => {
  it("allows the calls under the limit and counts down", async () => {
    const first = await rateLimit(`${key}:a`, 2, 60);
    expect(first.remaining).toBe(1);
    const second = await rateLimit(`${key}:a`, 2, 60);
    expect(second.remaining).toBe(0);
    expect(second.resetAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("refuses the call over the limit with a retry hint", async () => {
    await rateLimit(`${key}:b`, 1, 60);
    await expect(rateLimit(`${key}:b`, 1, 60)).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      details: { retryAfter: expect.any(Number) },
    });
  });

  it("keeps two keys in separate windows", async () => {
    await rateLimit(`${key}:c`, 1, 60);
    await expect(rateLimit(`${key}:d`, 1, 60)).resolves.toMatchObject({ remaining: 0 });
  });

  it("prunes windows older than a day and leaves fresh ones alone", async () => {
    const stale = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await db.rateLimit.create({
      data: { key: `${key}:stale`, windowStart: stale, count: 3 },
    });

    await expect(pruneRateLimits()).resolves.toBeGreaterThanOrEqual(1);
    expect(await db.rateLimit.count({ where: { key: `${key}:stale` } })).toBe(0);
    expect(await db.rateLimit.count({ where: { key: `${key}:a` } })).toBe(1);
  });
});

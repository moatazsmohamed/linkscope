import { db } from "@/lib/db";
import { pruneRateLimits } from "@/lib/rate-limit";
import { cronUnauthorized, isAuthorizedCron } from "@/lib/cron";

export const dynamic = "force-dynamic";

async function rollup(): Promise<Response> {
  const now = new Date();
  const [sessions, tokens, limits, stats] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.token.deleteMany({ where: { expiresAt: { lt: now } } }),
    pruneRateLimits(),
    db.linkDailyStat.count({ where: { date: { gte: new Date(now.getTime() - 90 * 86400000) } } }),
  ]);

  return Response.json({
    prunedSessions: sessions.count,
    prunedTokens: tokens.count,
    prunedRateLimits: limits,
    statRows: stats,
  });
}

/** Vercel's cron scheduler calls this with GET (see src/lib/cron.ts). */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  return rollup();
}

export const POST = GET;

import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { pruneRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = request.headers.get("authorization");
  if (secret !== `Bearer ${env.CRON_SECRET}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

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

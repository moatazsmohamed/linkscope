import { db } from "@/lib/db";
import { handler, ok } from "@/lib/http";
import { requireAdmin } from "@/lib/auth/guards";

export const GET = handler(async () => {
  await requireAdmin();
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 29);

  const [users, links, clicks, broken, reports, signups] = await Promise.all([
    db.user.count({ where: { deletedAt: null } }),
    db.link.count({ where: { deletedAt: null } }),
    db.link.aggregate({ _sum: { clickCount: true } }),
    db.link.count({ where: { deletedAt: null, health: "BROKEN" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const perDay = new Map<string, number>();
  for (const user of signups) {
    const key = user.createdAt.toISOString().slice(0, 10);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }

  return ok({
    users,
    links,
    clicks: clicks._sum.clickCount ?? 0,
    broken,
    openReports: reports,
    signupsPerDay: Array.from(perDay.entries()).map(([date, count]) => ({ date, count })),
  });
});

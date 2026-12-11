import { db } from "@/lib/db";

export function rangeToDays(range: string | null): number {
  if (range === "90d") return 90;
  if (range === "7d") return 7;
  return 30;
}

function startDate(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - (days - 1));
  return date;
}

export async function overview(userId: string, days: number) {
  const from = startDate(days);
  const previousFrom = new Date(from);
  previousFrom.setUTCDate(previousFrom.getUTCDate() - days);

  const [current, previous, links, broken] = await Promise.all([
    db.linkDailyStat.aggregate({
      where: { link: { userId }, date: { gte: from } },
      _sum: { clicks: true, uniqueVisitors: true, bots: true },
    }),
    db.linkDailyStat.aggregate({
      where: { link: { userId }, date: { gte: previousFrom, lt: from } },
      _sum: { clicks: true },
    }),
    db.link.count({ where: { userId, deletedAt: null } }),
    db.link.count({ where: { userId, deletedAt: null, health: "BROKEN" } }),
  ]);

  const clicks = current._sum.clicks ?? 0;
  const before = previous._sum.clicks ?? 0;

  return {
    links,
    broken,
    clicks,
    uniques: current._sum.uniqueVisitors ?? 0,
    bots: current._sum.bots ?? 0,
    previousClicks: before,
    changePct: before === 0 ? null : Math.round(((clicks - before) / before) * 1000) / 10,
    days,
  };
}

export async function timeseries(userId: string, days: number) {
  const from = startDate(days);
  const rows = await db.linkDailyStat.groupBy({
    by: ["date"],
    where: { link: { userId }, date: { gte: from } },
    _sum: { clicks: true, uniqueVisitors: true },
    orderBy: { date: "asc" },
  });

  const byDay = new Map(
    rows.map((row) => [
      row.date.toISOString().slice(0, 10),
      { clicks: row._sum.clicks ?? 0, uniques: row._sum.uniqueVisitors ?? 0 },
    ]),
  );

  const series: Array<{ date: string; clicks: number; uniques: number }> = [];
  for (let i = 0; i < days; i += 1) {
    const day = new Date(from);
    day.setUTCDate(day.getUTCDate() + i);
    const key = day.toISOString().slice(0, 10);
    series.push({ date: key, ...(byDay.get(key) ?? { clicks: 0, uniques: 0 }) });
  }
  return series;
}

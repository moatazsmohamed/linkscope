import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import { formatNumber, formatRelative, healthStyle, hostOf } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const { user } = await requireUser();

  const [linkCount, broken, clickSum, uniques, recent, top] = await Promise.all([
    db.link.count({ where: { userId: user.id, deletedAt: null } }),
    db.link.count({ where: { userId: user.id, deletedAt: null, health: "BROKEN" } }),
    db.link.aggregate({ where: { userId: user.id }, _sum: { clickCount: true } }),
    db.link.aggregate({ where: { userId: user.id }, _sum: { uniqueClickCount: true } }),
    db.link.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, slug: true, title: true, destination: true, health: true, createdAt: true },
    }),
    db.link.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { clickCount: "desc" },
      take: 5,
      select: { id: true, slug: true, title: true, destination: true, clickCount: true },
    }),
  ]);

  const stats = [
    { label: "Links", value: formatNumber(linkCount) },
    { label: "Total clicks", value: formatNumber(clickSum._sum.clickCount ?? 0) },
    { label: "Unique visitors", value: formatNumber(uniques._sum.uniqueClickCount ?? 0) },
    { label: "Broken links", value: formatNumber(broken) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
          <p className="text-sm text-muted">Everything your links did, at a glance.</p>
        </div>
        <Link href="/dashboard/links" className="btn btn-primary">
          Add a link
        </Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="card p-4">
            <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold">{stat.value}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Recent links</h2>
          {recent.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No links yet. Add your first one from the Links page.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {recent.map((link) => {
                const style = healthStyle[link.health] ?? healthStyle.UNKNOWN!;
                return (
                  <li key={link.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{link.title ?? link.destination}</p>
                      <p className="truncate text-xs text-muted">
                        {hostOf(link.destination)} · {formatRelative(link.createdAt)}
                      </p>
                    </div>
                    <span
                      className="badge"
                      style={{ color: style.color, background: style.background }}
                    >
                      {style.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Most clicked</h2>
          {top.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Clicks will show up here once links are shared.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {top.map((link) => (
                <li key={link.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{link.title ?? link.destination}</p>
                    <p className="truncate text-xs text-muted">/s/{link.slug}</p>
                  </div>
                  <span className="text-sm font-semibold">{formatNumber(link.clickCount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { formatNumber, formatRelative, hostOf } from "@/lib/format";
import { BlockLinkAction, ReportAction, UserAction } from "@/components/admin-actions";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin();

  const [users, links, reports, activity, clicks, userCount, linkCount, brokenCount] =
    await Promise.all([
      db.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
          _count: { select: { links: true } },
        },
      }),
      db.link.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          slug: true,
          title: true,
          destination: true,
          health: true,
          status: true,
          user: { select: { email: true } },
        },
      }),
      db.report.findMany({
        where: { status: { in: ["OPEN", "REVIEWING"] } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, type: true, message: true, createdAt: true },
      }),
      db.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, action: true, createdAt: true },
      }),
      db.link.aggregate({ _sum: { clickCount: true } }),
      db.user.count({ where: { deletedAt: null } }),
      db.link.count({ where: { deletedAt: null } }),
      db.link.count({ where: { deletedAt: null, health: "BROKEN" } }),
    ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted">Platform health, users, links, reports and activity.</p>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Users", value: formatNumber(userCount) },
          { label: "Links", value: formatNumber(linkCount) },
          { label: "Clicks", value: formatNumber(clicks._sum.clickCount ?? 0) },
          { label: "Broken links", value: formatNumber(brokenCount) },
        ].map((stat) => (
          <div key={stat.label} className="card p-4">
            <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
            <p className="mt-2 text-2xl font-semibold">{stat.value}</p>
          </div>
        ))}
      </section>

      <section className="card overflow-hidden pb-4">
        <h2 className="px-5 pt-5 text-sm font-semibold uppercase tracking-wide text-muted">Users</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-2">Email</th>
                <th className="px-5 py-2">Role</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2">Links</th>
                <th className="px-5 py-2">Joined</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t">
                  <td className="px-5 py-2">{user.email}</td>
                  <td className="px-5 py-2">{user.role}</td>
                  <td className="px-5 py-2">{user.status}</td>
                  <td className="px-5 py-2">{user._count.links}</td>
                  <td className="px-5 py-2 text-muted">{formatRelative(user.createdAt)}</td>
                  <td className="px-5 py-2 text-right">
                    <UserAction userId={user.id} status={user.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card overflow-hidden pb-4">
        <h2 className="px-5 pt-5 text-sm font-semibold uppercase tracking-wide text-muted">
          Recent links
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted">
                <th className="px-5 py-2">Link</th>
                <th className="px-5 py-2">Owner</th>
                <th className="px-5 py-2">Health</th>
                <th className="px-5 py-2">Status</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {links.map((link) => (
                <tr key={link.id} className="border-t">
                  <td className="px-5 py-2">
                    <p className="truncate">{link.title ?? hostOf(link.destination)}</p>
                    <p className="truncate text-xs text-muted">/s/{link.slug}</p>
                  </td>
                  <td className="px-5 py-2 text-muted">{link.user.email}</td>
                  <td className="px-5 py-2">{link.health}</td>
                  <td className="px-5 py-2">{link.status}</td>
                  <td className="px-5 py-2 text-right">
                    <BlockLinkAction linkId={link.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Open reports</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {reports.length === 0 && <li className="text-muted">No open reports.</li>}
            {reports.map((report) => (
              <li key={report.id} className="border-b pb-3 last:border-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{report.type}</p>
                    <p className="text-xs text-muted">{report.message}</p>
                    <p className="mt-1 text-xs text-muted">{formatRelative(report.createdAt)}</p>
                  </div>
                  <ReportAction reportId={report.id} />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Activity</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {activity.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3">
                <span className="truncate">{entry.action}</span>
                <span className="shrink-0 text-xs text-muted">
                  {formatRelative(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

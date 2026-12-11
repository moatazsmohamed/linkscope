import { db } from "@/lib/db";
import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { rangeToDays } from "@/lib/stats";

const FIELDS = ["country", "device", "browser", "os", "referrerHost"] as const;
type Field = (typeof FIELDS)[number];

export const GET = handler(async (request: Request) => {
  const { user } = await requireUser();
  const url = new URL(request.url);
  const requested = url.searchParams.get("dimension") ?? "device";
  const field: Field = (FIELDS as readonly string[]).includes(requested)
    ? (requested as Field)
    : "device";
  const days = rangeToDays(url.searchParams.get("range"));

  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  from.setUTCDate(from.getUTCDate() - (days - 1));

  const rows = await db.click.groupBy({
    by: [field],
    where: { link: { userId: user.id }, occurredAt: { gte: from }, isBot: false },
    _count: { _all: true },
    orderBy: { _count: { [field]: "desc" } },
    take: 8,
  });

  return ok(
    rows.map((row) => ({
      value: (row[field] as string | null) ?? "unknown",
      count: row._count._all,
    })),
  );
});

import { db } from "@/lib/db";
import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";

export const GET = handler(async (request: Request) => {
  const { user } = await requireUser();
  const limit = Math.min(20, Number(new URL(request.url).searchParams.get("limit") ?? 5) || 5);

  const links = await db.link.findMany({
    where: { userId: user.id, deletedAt: null },
    orderBy: { clickCount: "desc" },
    take: limit,
    select: {
      id: true,
      slug: true,
      title: true,
      destination: true,
      clickCount: true,
      uniqueClickCount: true,
    },
  });

  const total = links.reduce((sum, link) => sum + link.clickCount, 0);
  return ok(
    links.map((link) => ({
      ...link,
      share: total === 0 ? 0 : Math.round((link.clickCount / total) * 1000) / 10,
    })),
  );
});

import { created, handler, list, pagination } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { createLink, enrichLink, listLinks } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";
import { createLinkSchema } from "@/lib/validation/schemas";

export const GET = handler(async (request: Request) => {
  const { user } = await requireUser();
  const url = new URL(request.url);
  const { page, perPage } = pagination(url);

  const result = await listLinks(user.id, {
    q: url.searchParams.get("q") ?? undefined,
    collectionId: url.searchParams.get("collectionId") ?? undefined,
    tag: url.searchParams.get("tag") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    health: url.searchParams.get("health") ?? undefined,
    favorite: url.searchParams.get("favorite") === "true",
    sort: (url.searchParams.get("sort") as "createdAt" | "clicks" | "title" | null) ?? "createdAt",
    order: (url.searchParams.get("order") as "asc" | "desc" | null) ?? "desc",
    page,
    perPage,
  });

  return list(result.items, {
    page: result.page,
    perPage: result.perPage,
    total: result.total,
    hasMore: result.hasMore,
  });
});

export const POST = handler(async (request: Request) => {
  const { user } = await requireUser();
  await rateLimit(`links:create:${user.id}`, 30, 3600);

  const body = createLinkSchema.parse(await request.json());
  const link = await createLink(user.id, body);
  const enriched = await enrichLink(link.id).catch(() => null);

  return created(enriched ?? link);
});

import { db } from "@/lib/db";
import { ApiError, created, handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { tagSchema } from "@/lib/validation/schemas";

export const GET = handler(async () => {
  const { user } = await requireUser();
  const tags = await db.tag.findMany({
    where: { userId: user.id },
    orderBy: { name: "asc" },
    include: { _count: { select: { links: true } } },
  });
  return ok(
    tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
      linkCount: tag._count.links,
    })),
  );
});

export const POST = handler(async (request: Request) => {
  const { user } = await requireUser();
  const body = tagSchema.parse(await request.json());
  const name = body.name.toLowerCase();

  const existing = await db.tag.findUnique({ where: { userId_name: { userId: user.id, name } } });
  if (existing) throw ApiError.conflict("That tag already exists.");

  const tag = await db.tag.create({
    data: { userId: user.id, name, color: body.color ?? "#64748b" },
  });
  return created({ ...tag, linkCount: 0 });
});

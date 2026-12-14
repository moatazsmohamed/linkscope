import { db } from "@/lib/db";
import { ApiError, created, handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { collectionSchema } from "@/lib/validation/schemas";

export const GET = handler(async () => {
  const { user } = await requireUser();
  const collections = await db.collection.findMany({
    where: { userId: user.id, deletedAt: null },
    orderBy: [{ isFavorite: "desc" }, { name: "asc" }],
    include: { _count: { select: { links: { where: { deletedAt: null, userId: user.id } } } } },
  });
  return ok(
    collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      description: collection.description,
      color: collection.color,
      icon: collection.icon,
      isFavorite: collection.isFavorite,
      linkCount: collection._count.links,
      createdAt: collection.createdAt,
    })),
  );
});

export const POST = handler(async (request: Request) => {
  const { user } = await requireUser();
  const body = collectionSchema.parse(await request.json());

  const duplicate = await db.collection.findFirst({
    where: { userId: user.id, name: body.name, deletedAt: null },
  });
  if (duplicate) throw ApiError.conflict("A collection with that name already exists.");

  const collection = await db.collection.create({
    data: {
      userId: user.id,
      name: body.name,
      description: body.description ?? null,
      color: body.color ?? "#14b8a6",
      icon: body.icon ?? null,
    },
  });
  return created({ ...collection, linkCount: 0 });
});

import { db } from "@/lib/db";
import { ApiError, handler, noContent, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { collectionSchema } from "@/lib/validation/schemas";

type Context = { params: Promise<{ id: string }> };

export const PATCH = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const body = collectionSchema.partial().parse(await request.json());

  const existing = await db.collection.findFirst({
    where: { id, userId: user.id, deletedAt: null },
  });
  if (!existing) throw ApiError.notFound("That collection does not exist.");

  const updated = await db.collection.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.icon !== undefined ? { icon: body.icon } : {}),
    },
  });
  return ok(updated);
});

export const DELETE = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const reassignTo = new URL(request.url).searchParams.get("reassignTo");

  const existing = await db.collection.findFirst({
    where: { id, userId: user.id, deletedAt: null },
  });
  if (!existing) throw ApiError.notFound("That collection does not exist.");

  // The replacement has to be one of this user's own live collections, and it
  // cannot be the one being deleted; otherwise the links would land in someone
  // else's collection or in a collection that no longer exists.
  if (reassignTo) {
    if (reassignTo === id) {
      throw ApiError.badRequest("Move the links to a different collection.");
    }
    const target = await db.collection.findFirst({
      where: { id: reassignTo, userId: user.id, deletedAt: null },
    });
    if (!target) throw ApiError.notFound("That collection does not exist.");
  }

  await db.$transaction([
    db.link.updateMany({
      where: { userId: user.id, collectionId: id },
      data: { collectionId: reassignTo ?? null },
    }),
    db.collection.update({ where: { id }, data: { deletedAt: new Date() } }),
  ]);

  return noContent();
});

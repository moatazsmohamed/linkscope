import { db } from "@/lib/db";
import { ApiError, handler, noContent, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { tagSchema } from "@/lib/validation/schemas";

type Context = { params: Promise<{ id: string }> };

export const PATCH = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const body = tagSchema.partial().parse(await request.json());

  const existing = await db.tag.findFirst({ where: { id, userId: user.id } });
  if (!existing) throw ApiError.notFound("That tag does not exist.");

  const updated = await db.tag.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name.toLowerCase() } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
    },
  });
  return ok(updated);
});

export const DELETE = handler(async (_request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const result = await db.tag.deleteMany({ where: { id, userId: user.id } });
  if (result.count === 0) throw ApiError.notFound("That tag does not exist.");
  return noContent();
});

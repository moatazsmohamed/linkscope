import { db } from "@/lib/db";
import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { updateProfileSchema } from "@/lib/validation/schemas";

export const GET = handler(async () => {
  const { user } = await requireUser();
  const [links, clicks] = await Promise.all([
    db.link.count({ where: { userId: user.id, deletedAt: null } }),
    db.link.aggregate({ where: { userId: user.id }, _sum: { clickCount: true } }),
  ]);
  return ok({ ...user, counts: { links, clicks: clicks._sum.clickCount ?? 0 } });
});

export const PATCH = handler(async (request: Request) => {
  const { user } = await requireUser();
  const body = updateProfileSchema.parse(await request.json());
  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.avatarUrl !== undefined ? { avatarUrl: body.avatarUrl } : {}),
      ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
    },
  });
  return ok({
    id: updated.id,
    name: updated.name,
    avatarUrl: updated.avatarUrl,
    timezone: updated.timezone,
  });
});

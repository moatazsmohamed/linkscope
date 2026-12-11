import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { requireAdmin } from "@/lib/auth/guards";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({ reason: z.string().trim().min(3).max(300) });

export const POST = handler(async (request: Request, context: Context) => {
  const { user: admin } = await requireAdmin();
  const { id } = await context.params;
  const { reason } = schema.parse(await request.json());

  const link = await db.link.findUnique({ where: { id } });
  if (!link) throw ApiError.notFound("That link does not exist.");

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.link.update({
      where: { id },
      data: { status: "PAUSED", healthReason: `Blocked by an admin: ${reason}` },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "admin.link.block",
        targetType: "link",
        targetId: id,
        metadata: { reason, destination: link.destination },
      },
    });
    return result;
  });

  return ok({ id: updated.id, status: updated.status });
});

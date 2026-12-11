import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { requireAdmin } from "@/lib/auth/guards";
import { revokeAllSessions } from "@/lib/auth/session";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  role: z.enum(["USER", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export const PATCH = handler(async (request: Request, context: Context) => {
  const { user: admin } = await requireAdmin();
  const { id } = await context.params;
  const body = schema.parse(await request.json());

  if (id === admin.id && body.status === "SUSPENDED") {
    throw ApiError.badRequest("You cannot suspend your own account.");
  }

  const target = await db.user.findUnique({ where: { id } });
  if (!target) throw ApiError.notFound("That user does not exist.");

  const updated = await db.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id },
      data: {
        ...(body.role ? { role: body.role } : {}),
        ...(body.status ? { status: body.status } : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: body.status === "SUSPENDED" ? "admin.user.suspend" : "admin.user.update",
        targetType: "user",
        targetId: id,
        metadata: { ...body },
      },
    });
    return user;
  });

  if (body.status === "SUSPENDED") await revokeAllSessions(id);

  return ok({ id: updated.id, email: updated.email, role: updated.role, status: updated.status });
});

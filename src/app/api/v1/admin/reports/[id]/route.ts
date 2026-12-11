import { z } from "zod";
import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { requireAdmin } from "@/lib/auth/guards";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  status: z.enum(["OPEN", "REVIEWING", "RESOLVED", "DISMISSED"]),
  resolutionNote: z.string().trim().max(500).optional(),
});

export const PATCH = handler(async (request: Request, context: Context) => {
  const { user: admin } = await requireAdmin();
  const { id } = await context.params;
  const body = schema.parse(await request.json());

  const report = await db.report.findUnique({ where: { id } });
  if (!report) throw ApiError.notFound("That report does not exist.");

  const settled = body.status === "RESOLVED" || body.status === "DISMISSED";

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.report.update({
      where: { id },
      data: {
        status: body.status,
        resolutionNote: body.resolutionNote ?? null,
        resolvedById: settled ? admin.id : null,
        resolvedAt: settled ? new Date() : null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "admin.report.update",
        targetType: "report",
        targetId: id,
        metadata: { status: body.status },
      },
    });
    return result;
  });

  return ok({ id: updated.id, status: updated.status });
});

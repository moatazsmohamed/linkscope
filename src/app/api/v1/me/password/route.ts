import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { revokeAllSessions } from "@/lib/auth/session";
import { changePasswordSchema } from "@/lib/validation/schemas";

export const POST = handler(async (request: Request) => {
  const { user, sessionId } = await requireUser();
  const body = changePasswordSchema.parse(await request.json());

  const record = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(body.currentPassword, record.passwordHash))) {
    throw ApiError.unauthenticated("Your current password is not correct.");
  }

  const problem = passwordProblem(body.newPassword);
  if (problem) {
    throw new ApiError(422, "VALIDATION_FAILED", problem, [
      { path: "newPassword", message: problem },
    ]);
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(body.newPassword) },
  });
  await revokeAllSessions(user.id, sessionId);
  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "auth.password_change",
      targetType: "user",
      targetId: user.id,
    },
  });

  return ok({ message: "Password updated. Other devices were signed out." });
});

import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { hashToken, revokeAllSessions } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validation/schemas";

export const POST = handler(async (request: Request) => {
  const body = resetPasswordSchema.parse(await request.json());
  await rateLimit(`reset:token:${body.token.slice(0, 12)}`, 10, 3600);

  const problem = passwordProblem(body.password);
  if (problem) {
    throw new ApiError(422, "VALIDATION_FAILED", problem, [{ path: "password", message: problem }]);
  }

  const token = await db.token.findUnique({ where: { tokenHash: hashToken(body.token) } });
  if (!token || token.type !== "PASSWORD_RESET" || token.usedAt || token.expiresAt < new Date()) {
    throw ApiError.badRequest("That reset link is invalid or has expired.");
  }

  await db.$transaction([
    db.user.update({
      where: { id: token.userId },
      data: { passwordHash: await hashPassword(body.password) },
    }),
    db.token.update({ where: { id: token.id }, data: { usedAt: new Date() } }),
  ]);
  await revokeAllSessions(token.userId);
  await db.auditLog.create({
    data: {
      actorId: token.userId,
      action: "auth.password_reset",
      targetType: "user",
      targetId: token.userId,
    },
  });

  return ok({ message: "Password updated. Sign in with your new password." });
});

import { db } from "@/lib/db";
import { ApiError, created, handler } from "@/lib/http";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { clientIp, createSession, hashIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation/schemas";

export const POST = handler(async (request: Request) => {
  const body = registerSchema.parse(await request.json());
  const ip = clientIp(request.headers) ?? "unknown";
  await rateLimit(`register:ip:${ip}`, 5, 3600);

  const problem = passwordProblem(body.password);
  if (problem) {
    throw new ApiError(422, "VALIDATION_FAILED", problem, [{ path: "password", message: problem }]);
  }

  const existing = await db.user.findUnique({ where: { email: body.email } });
  if (existing) throw ApiError.conflict("An account with that email already exists.");

  const user = await db.user.create({
    data: {
      email: body.email,
      name: body.name ?? null,
      passwordHash: await hashPassword(body.password),
      emailVerifiedAt: new Date(),
    },
  });

  await createSession(user.id, {
    userAgent: request.headers.get("user-agent"),
    ipHash: hashIp(ip, process.env.AUTH_SECRET ?? "dev"),
  });

  await db.auditLog.create({
    data: { actorId: user.id, action: "auth.register", targetType: "user", targetId: user.id },
  });

  return created({ id: user.id, email: user.email, name: user.name, role: user.role });
});

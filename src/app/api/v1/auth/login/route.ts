import { db } from "@/lib/db";
import { ApiError, handler, ok } from "@/lib/http";
import { verifyPassword } from "@/lib/auth/password";
import { clientIp, createSession, hashIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation/schemas";

export const POST = handler(async (request: Request) => {
  const body = loginSchema.parse(await request.json());
  const ip = clientIp(request.headers) ?? "unknown";
  const ipHash = hashIp(ip, process.env.AUTH_SECRET ?? "dev");

  await rateLimit(`login:ip:${ip}`, 10, 3600);
  await rateLimit(`login:email:${body.email}`, 5, 3600);

  const user = await db.user.findUnique({ where: { email: body.email } });
  const valid = user ? await verifyPassword(body.password, user.passwordHash) : false;

  if (!user || !valid) throw ApiError.unauthenticated("Email or password is incorrect.");
  if (user.status !== "ACTIVE" || user.deletedAt) {
    throw ApiError.forbidden("This account is suspended. Contact support.");
  }

  await createSession(user.id, { userAgent: request.headers.get("user-agent"), ipHash });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await db.auditLog.create({
    data: { actorId: user.id, action: "auth.login", targetType: "user", targetId: user.id, ipHash },
  });

  return ok({ id: user.id, email: user.email, name: user.name, role: user.role });
});

import { db } from "@/lib/db";
import { handler, noContent, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { revokeAllSessions } from "@/lib/auth/session";

export const GET = handler(async () => {
  const { user, sessionId } = await requireUser();
  const sessions = await db.session.findMany({
    where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true },
  });
  return ok(
    sessions.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      expiresAt: s.expiresAt,
      current: s.id === sessionId,
    })),
  );
});

export const DELETE = handler(async () => {
  const { user } = await requireUser();
  await revokeAllSessions(user.id);
  return noContent();
});

import { handler, noContent } from "@/lib/http";
import { clearSessionCookie, getSession, revokeSessionById } from "@/lib/auth/session";

export const POST = handler(async () => {
  const session = await getSession();
  if (session) await revokeSessionById(session.sessionId);
  await clearSessionCookie();
  return noContent();
});

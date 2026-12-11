import { handler, noContent } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { clearSessionCookie, revokeAllSessions } from "@/lib/auth/session";

export const POST = handler(async () => {
  const { user } = await requireUser();
  await revokeAllSessions(user.id);
  await clearSessionCookie();
  return noContent();
});

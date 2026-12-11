import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { enrichLink, getLinkForUser } from "@/lib/links";
import { rateLimit } from "@/lib/rate-limit";

type Context = { params: Promise<{ id: string }> };

export const POST = handler(async (_request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;

  await getLinkForUser(user.id, id);
  await rateLimit(`links:check:${id}`, 6, 60);

  return ok(await enrichLink(id));
});

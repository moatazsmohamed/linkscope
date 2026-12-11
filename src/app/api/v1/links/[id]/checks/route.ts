import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { linkHistory } from "@/lib/links";

type Context = { params: Promise<{ id: string }> };

export const GET = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const take = Math.min(50, Number(new URL(request.url).searchParams.get("take") ?? 20) || 20);
  return ok(await linkHistory(user.id, id, take));
});

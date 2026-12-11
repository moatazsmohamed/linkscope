import { handler, noContent, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { getLinkForUser, softDeleteLink, updateLink } from "@/lib/links";
import { updateLinkSchema } from "@/lib/validation/schemas";

type Context = { params: Promise<{ id: string }> };

export const GET = handler(async (_request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  return ok(await getLinkForUser(user.id, id));
});

export const PATCH = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const body = updateLinkSchema.parse(await request.json());
  return ok(await updateLink(user.id, id, body));
});

export const DELETE = handler(async (_request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  await softDeleteLink(user.id, id);
  return noContent();
});

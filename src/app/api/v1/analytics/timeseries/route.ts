import { handler, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { rangeToDays, timeseries } from "@/lib/stats";

export const GET = handler(async (request: Request) => {
  const { user } = await requireUser();
  const days = rangeToDays(new URL(request.url).searchParams.get("range"));
  return ok(await timeseries(user.id, days));
});

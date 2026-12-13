import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Shared guard for the two machine endpoints.
 *
 * Vercel invokes a cron job with a `GET` request and, when `CRON_SECRET` is set
 * on the project, attaches `Authorization: Bearer <CRON_SECRET>`. The handlers
 * therefore answer `GET`; a `POST` is kept so a human can run the same job with
 * curl. A constant-time compare keeps the header from leaking its value by
 * timing.
 */
export function isAuthorizedCron(request: Request): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  if (given.length !== wanted.length) return false;
  return timingSafeEqual(given, wanted);
}

export function cronUnauthorized(): Response {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}

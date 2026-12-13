import { db } from "@/lib/db";
import { enrichLink } from "@/lib/links";
import { brokenLinkEmail, sendMail } from "@/lib/mail";
import { cronUnauthorized, isAuthorizedCron } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 20;
const CONCURRENCY = 5;

async function sweep(): Promise<Response> {
  const started = Date.now();
  const due = await db.link.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      OR: [{ nextCheckAt: null }, { nextCheckAt: { lte: new Date() } }],
    },
    orderBy: { nextCheckAt: "asc" },
    take: BATCH,
    select: { id: true, title: true, destination: true, health: true, userId: true },
  });

  let broken = 0;
  const results: Array<{ id: string; health: string }> = [];

  for (let i = 0; i < due.length; i += CONCURRENCY) {
    const slice = due.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      slice.map(async (link) => {
        const updated = await enrichLink(link.id).catch(() => null);
        if (!updated) return null;

        if (updated.health === "BROKEN" && link.health !== "BROKEN") {
          broken += 1;
          await db.notification.create({
            data: {
              userId: link.userId,
              type: "link.broken",
              title: `"${updated.title ?? updated.destination}" is broken`,
              body: updated.healthReason ?? undefined,
              linkId: link.id,
            },
          });
          const owner = await db.user.findUnique({
            where: { id: link.userId },
            select: { email: true },
          });
          if (owner) {
            const mail = brokenLinkEmail(
              updated.title ?? updated.destination,
              updated.destination,
              updated.lastStatusCode,
            );
            await sendMail({ to: owner.email, ...mail }).catch(() => undefined);
          }
        }
        return { id: link.id, health: updated.health };
      }),
    );
    results.push(...settled.filter((entry): entry is { id: string; health: string } => entry !== null));
  }

  return Response.json({
    checked: results.length,
    broken,
    durationMs: Date.now() - started,
    results,
  });
}

/** Vercel's cron scheduler calls this with GET (see src/lib/cron.ts). */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  return sweep();
}

/** Manual runs: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" .../api/cron/health`. */
export const POST = GET;

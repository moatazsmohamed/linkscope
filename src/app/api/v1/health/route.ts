import { db } from "@/lib/db";

export async function GET() {
  const started = Date.now();
  let database = "ok";
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "down";
  }
  return Response.json(
    {
      status: database === "ok" ? "ok" : "degraded",
      db: database,
      uptime: Math.round(process.uptime()),
      latencyMs: Date.now() - started,
    },
    { status: database === "ok" ? 200 : 503 },
  );
}

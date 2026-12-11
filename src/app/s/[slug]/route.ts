import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { recordClick } from "@/lib/analytics";
import { clientIp } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

function notFoundPage() {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Link not found</title><meta name="robots" content="noindex"></head><body style="font-family:system-ui;padding:3rem;text-align:center"><h1 style="font-size:1.25rem">This link is not available</h1><p style="color:#64748b">It may have been deleted, paused or mistyped.</p></body></html>`,
    { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;

  const link = await db.link.findUnique({
    where: { slug },
    select: { id: true, destination: true, status: true, deletedAt: true, expiresAt: true },
  });

  if (!link || link.deletedAt || link.status !== "ACTIVE") return notFoundPage();
  if (link.expiresAt && link.expiresAt.getTime() < Date.now()) return notFoundPage();

  try {
    await recordClick({
      linkId: link.id,
      ip: clientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      referrer: request.headers.get("referer"),
      country: request.headers.get("x-vercel-ip-country"),
      region: request.headers.get("x-vercel-ip-country-region"),
      city: request.headers.get("x-vercel-ip-city"),
      searchParams: new URL(request.url).searchParams,
    });
  } catch (error) {
    console.error("[redirect] click not recorded", error);
  }

  return NextResponse.redirect(link.destination, {
    status: 302,
    headers: {
      "cache-control": "no-store, max-age=0",
      "x-robots-tag": "noindex",
    },
  });
}

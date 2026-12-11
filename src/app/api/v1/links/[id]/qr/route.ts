import QRCode from "qrcode";
import { handler } from "@/lib/http";
import { requireUser } from "@/lib/auth/guards";
import { getLinkForUser } from "@/lib/links";

type Context = { params: Promise<{ id: string }> };

export const GET = handler(async (request: Request, context: Context) => {
  const { user } = await requireUser();
  const { id } = await context.params;
  const link = await getLinkForUser(user.id, id);

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "png" ? "png" : "svg";
  const size = Math.min(1024, Math.max(128, Number(url.searchParams.get("size") ?? 512) || 512));
  const dark = url.searchParams.get("dark") ?? "#0d1520";
  const light = url.searchParams.get("light") ?? "#ffffff";
  const options = { width: size, margin: 2, color: { dark, light } };

  if (format === "png") {
    const buffer = await QRCode.toBuffer(link.shortUrl, { type: "png", ...options });
    return new Response(new Uint8Array(buffer), {
      headers: { "content-type": "image/png", "cache-control": "private, max-age=300" },
    });
  }

  const svg = await QRCode.toString(link.shortUrl, { type: "svg", ...options });
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml", "cache-control": "private, max-age=300" },
  });
});

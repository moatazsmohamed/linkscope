import { createHash } from "node:crypto";
import { db } from "@/lib/db";

function dailySalt(date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  return createHash("sha256").update(`${process.env.AUTH_SECRET ?? "dev"}:${day}`).digest("hex");
}

export function visitorHash(linkId: string, ip: string | null, userAgent: string | null): string {
  const material = [dailySalt(), linkId, ip ?? "no-ip", userAgent ?? "no-ua"].join("|");
  return createHash("sha256").update(material).digest("hex").slice(0, 32);
}

const BOT_PATTERN =
  /bot|crawler|spider|crawling|preview|slack|discord|telegram|whatsapp|facebookexternalhit|linkedinbot|twitterbot|embedly|pinterest|headless|lighthouse/i;

export function parseUserAgent(userAgent: string | null): {
  isBot: boolean;
  device: string;
  os: string;
  browser: string;
} {
  const ua = userAgent ?? "";
  const isBot = ua === "" || BOT_PATTERN.test(ua);

  const device = /mobile|iphone|android(?!.*tablet)/i.test(ua)
    ? "mobile"
    : /ipad|tablet/i.test(ua)
      ? "tablet"
      : "desktop";

  const os = /windows/i.test(ua)
    ? "Windows"
    : /android/i.test(ua)
      ? "Android"
      : /iphone|ipad|ios/i.test(ua)
        ? "iOS"
        : /mac os/i.test(ua)
          ? "macOS"
          : /linux/i.test(ua)
            ? "Linux"
            : "Other";

  const browser = /edg\//i.test(ua)
    ? "Edge"
    : /chrome|crios/i.test(ua)
      ? "Chrome"
      : /firefox|fxios/i.test(ua)
        ? "Firefox"
        : /safari/i.test(ua)
          ? "Safari"
          : "Other";

  return { isBot, device, os, browser };
}

function startOfUtcDay(date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export type ClickInput = {
  linkId: string;
  ip: string | null;
  userAgent: string | null;
  referrer: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  searchParams: URLSearchParams;
};

export async function recordClick(
  input: ClickInput,
): Promise<{ isUnique: boolean; isBot: boolean }> {
  const hash = visitorHash(input.linkId, input.ip, input.userAgent);
  const ua = parseUserAgent(input.userAgent);
  const day = startOfUtcDay();

  const seenToday = await db.click.findFirst({
    where: { linkId: input.linkId, visitorHash: hash, occurredAt: { gte: day } },
    select: { id: true },
  });
  const isUnique = !seenToday;

  let referrerHost: string | null = null;
  if (input.referrer) {
    try {
      referrerHost = new URL(input.referrer).hostname.replace(/^www\./, "");
    } catch {
      referrerHost = null;
    }
  }

  await db.$transaction([
    db.click.create({
      data: {
        linkId: input.linkId,
        visitorHash: hash,
        isUnique,
        isBot: ua.isBot,
        country: input.country,
        region: input.region,
        city: input.city,
        device: ua.device,
        os: ua.os,
        browser: ua.browser,
        referrerHost,
        referrerUrl: input.referrer,
        utmSource: input.searchParams.get("utm_source"),
        utmMedium: input.searchParams.get("utm_medium"),
        utmCampaign: input.searchParams.get("utm_campaign"),
      },
    }),
    db.link.update({
      where: { id: input.linkId },
      data: {
        clickCount: { increment: ua.isBot ? 0 : 1 },
        uniqueClickCount: { increment: isUnique && !ua.isBot ? 1 : 0 },
      },
    }),
    db.linkDailyStat.upsert({
      where: { linkId_date: { linkId: input.linkId, date: day } },
      create: {
        linkId: input.linkId,
        date: day,
        clicks: ua.isBot ? 0 : 1,
        uniqueVisitors: isUnique && !ua.isBot ? 1 : 0,
        bots: ua.isBot ? 1 : 0,
      },
      update: {
        clicks: { increment: ua.isBot ? 0 : 1 },
        uniqueVisitors: { increment: isUnique && !ua.isBot ? 1 : 0 },
        bots: { increment: ua.isBot ? 1 : 0 },
      },
    }),
  ]);

  return { isUnique, isBot: ua.isBot };
}

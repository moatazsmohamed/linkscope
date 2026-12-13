import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { recordClick } from "@/lib/analytics";
import { hashPassword } from "@/lib/auth/password";

/**
 * Click recording against a real Postgres: the counters, the daily aggregate and
 * the per-visitor uniqueness rule only exist in the database, so they are only
 * proved here.
 */
const db = new PrismaClient();
const email = `it-clicks-${Date.now()}@linkscope.test`;
let userId = "";
let linkId = "";

const humanUa =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const botUa = "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

function click(overrides: Partial<Parameters<typeof recordClick>[0]> = {}) {
  return recordClick({
    linkId,
    ip: "203.0.113.9",
    userAgent: humanUa,
    referrer: null,
    country: null,
    region: null,
    city: null,
    searchParams: new URLSearchParams(),
    ...overrides,
  });
}

beforeAll(async () => {
  const user = await db.user.create({
    data: { email, name: "Click test", passwordHash: await hashPassword("IntegrationTest1!") },
  });
  userId = user.id;
  const link = await db.link.create({
    data: {
      userId,
      slug: `clk${Date.now().toString(36)}`,
      destination: "https://example.com/click-test",
      domain: "example.com",
    },
  });
  linkId = link.id;
});

afterAll(async () => {
  await db.user.delete({ where: { id: userId } }).catch(() => undefined);
  await db.$disconnect();
});

describe("click recording", () => {
  it("counts the first visit as unique and the repeat as not", async () => {
    const first = await click();
    const second = await click();
    expect(first.isUnique).toBe(true);
    expect(second.isUnique).toBe(false);

    const link = await db.link.findUniqueOrThrow({ where: { id: linkId } });
    expect(link.clickCount).toBe(2);
    expect(link.uniqueClickCount).toBe(1);
  });

  it("keeps a bot out of the click and unique counters but still records it", async () => {
    await click({ ip: "198.51.100.4", userAgent: botUa });

    const link = await db.link.findUniqueOrThrow({ where: { id: linkId } });
    expect(link.clickCount).toBe(2);
    expect(link.uniqueClickCount).toBe(1);

    const bots = await db.click.count({ where: { linkId, isBot: true } });
    expect(bots).toBe(1);
  });

  it("keeps the raw address out of the row", async () => {
    const rows = await db.click.findMany({ where: { linkId }, select: { visitorHash: true } });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.visitorHash).toMatch(/^[0-9a-f]{32}$/);
      expect(row.visitorHash).not.toContain("203.0.113.9");
    }
  });

  it("normalises the referrer to a host and keeps the campaign parameters", async () => {
    await click({
      ip: "198.51.100.8",
      referrer: "https://www.google.com/search?q=linkscope",
      searchParams: new URLSearchParams({ utm_source: "newsletter", utm_medium: "email" }),
    });

    const row = await db.click.findFirstOrThrow({
      where: { linkId, utmSource: "newsletter" },
      select: { referrerHost: true, utmMedium: true },
    });
    expect(row.referrerHost).toBe("google.com");
    expect(row.utmMedium).toBe("email");
  });

  it("rolls the clicks into the daily aggregate the charts read", async () => {
    const stat = await db.linkDailyStat.findFirstOrThrow({ where: { linkId } });
    expect(stat.clicks).toBeGreaterThanOrEqual(3);
    expect(stat.uniqueVisitors).toBeGreaterThanOrEqual(2);
    expect(stat.bots).toBeGreaterThanOrEqual(1);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createLink, enrichLink, listLinks, softDeleteLink, updateLink } from "@/lib/links";
import { overview, timeseries } from "@/lib/stats";
import { recordClick } from "@/lib/analytics";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

/**
 * Runs against a real Postgres (the CI service container). The suite creates its
 * own user and cleans up after itself.
 */
const db = new PrismaClient();
const email = `it-${Date.now()}@linkscope.test`;
let userId = "";

beforeAll(async () => {
  const user = await db.user.create({
    data: {
      email,
      name: "Integration user",
      passwordHash: await hashPassword("IntegrationTest1!"),
    },
  });
  userId = user.id;
});

afterAll(async () => {
  await db.user.delete({ where: { id: userId } }).catch(() => undefined);
  await db.$disconnect();
});

describe("link lifecycle against Postgres", () => {
  it("creates a link with a generated slug, domain and tags", async () => {
    const link = await createLink(userId, {
      url: "https://example.com/integration-test",
      tags: ["Docs", "docs", "it"],
    });
    expect(link.slug).toMatch(/^[0-9a-zA-Z]{7}$/);
    expect(link.domain).toBe("example.com");
    expect(link.tags.map((tag) => tag.name).sort()).toEqual(["docs", "it"]);
  });

  it("refuses a private address with URL_NOT_ALLOWED", async () => {
    await expect(
      createLink(userId, { url: "http://169.254.169.254/latest/meta-data/" }),
    ).rejects.toMatchObject({ status: 422, code: "URL_NOT_ALLOWED" });
  });

  it("refuses a duplicate custom slug", async () => {
    const first = await createLink(userId, {
      url: "https://example.com/one",
      slug: "custom-slug",
    });
    expect(first.slug).toBe("custom-slug");
    await expect(
      createLink(userId, { url: "https://example.com/two", slug: "custom-slug" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("filters, updates and soft deletes", async () => {
    const link = await createLink(userId, {
      url: "https://example.org/searchable",
      title: "Find me",
    });
    const found = await listLinks(userId, { q: "Find me", page: 1, perPage: 10 });
    expect(found.items.some((item) => item.id === link.id)).toBe(true);

    const updated = await updateLink(userId, link.id, { isFavorite: true, tags: ["pinned"] });
    expect(updated.isFavorite).toBe(true);
    expect(updated.tags[0]?.name).toBe("pinned");

    await softDeleteLink(userId, link.id);
    const after = await listLinks(userId, { q: "Find me", page: 1, perPage: 10 });
    expect(after.items.some((item) => item.id === link.id)).toBe(false);
  });

  it("records clicks, aggregates them and keeps uniques per day", async () => {
    const link = await createLink(userId, { url: "https://example.net/clicked" });
    const base = {
      linkId: link.id,
      ip: "203.0.113.9",
      userAgent: "Mozilla/5.0 (Macintosh) Chrome/120",
      referrer: "https://google.com/search?q=x",
      country: "EG",
      region: null,
      city: null,
      searchParams: new URLSearchParams("utm_source=newsletter"),
    };

    const first = await recordClick(base);
    const second = await recordClick(base);
    const bot = await recordClick({ ...base, userAgent: "Slackbot-LinkExpanding" });

    expect(first.isUnique).toBe(true);
    expect(second.isUnique).toBe(false);
    expect(bot.isBot).toBe(true);

    const refreshed = await db.link.findUniqueOrThrow({ where: { id: link.id } });
    expect(refreshed.clickCount).toBe(2);
    expect(refreshed.uniqueClickCount).toBe(1);

    const stats = await overview(userId, 30);
    expect(stats.clicks).toBeGreaterThanOrEqual(2);
    expect(await timeseries(userId, 7)).toHaveLength(7);
  });

  it("rejects a malformed password hash and accepts a real one", async () => {
    const hash = await hashPassword("IntegrationTest1!");
    expect(await verifyPassword("IntegrationTest1!", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("anything", "scrypt$1$1$1$zz$zz")).toBe(false);
  });

  it("stores a health result even when the page cannot be read", async () => {
    const link = await createLink(userId, { url: "https://example.com/enrich" });
    const enriched = await enrichLink(link.id);
    expect(enriched).not.toBeNull();
    expect(["HEALTHY", "BROKEN", "BLOCKED", "RATE_LIMITED", "UNREACHABLE"]).toContain(
      enriched!.health,
    );
  }, 30000);
});

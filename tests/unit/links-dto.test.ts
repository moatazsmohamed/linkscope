import { describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://unit@127.0.0.1:5432/unit";

const { toDTO } = await import("@/lib/links");
const { appUrl } = await import("@/lib/app-url");

const row = {
  id: "link_1",
  slug: "abc1234",
  destination: "https://example.com/page",
  domain: "example.com",
  title: "Example",
  description: null,
  imageUrl: null,
  faviconUrl: null,
  siteName: null,
  status: "ACTIVE",
  isFavorite: true,
  note: "read later",
  metadataStatus: "READY",
  health: "HEALTHY",
  healthReason: null,
  lastStatusCode: 200,
  lastResponseTimeMs: 120,
  lastCheckedAt: new Date("2026-12-13T10:00:00Z"),
  clickCount: 12,
  uniqueClickCount: 9,
  createdAt: new Date("2026-12-12T10:00:00Z"),
  collectionId: null,
};

describe("the link a client receives", () => {
  it("builds the short URL from the current base URL", () => {
    const dto = toDTO(row);
    expect(dto.shortUrl).toBe(`${appUrl()}/s/abc1234`);
    expect(dto.slug).toBe("abc1234");
    expect(dto.destination).toBe("https://example.com/page");
    expect(dto.clickCount).toBe(12);
    expect(dto.uniqueClickCount).toBe(9);
    expect(dto.isFavorite).toBe(true);
  });

  it("flattens the join rows into plain tags", () => {
    const dto = toDTO({
      ...row,
      tags: [
        { tag: { id: "tag_1", name: "docs", color: "#14b8a6" } },
        { tag: { id: "tag_2", name: "work", color: "#f97316" } },
      ],
    });
    expect(dto.tags).toEqual([
      { id: "tag_1", name: "docs", color: "#14b8a6" },
      { id: "tag_2", name: "work", color: "#f97316" },
    ]);
  });

  it("sends an empty tag list when the link has none", () => {
    expect(toDTO(row).tags).toEqual([]);
  });

  it("never leaks the internal metadata error to the client", () => {
    const dto = toDTO({ ...row, metadataError: "ECONNREFUSED 10.0.0.1" } as typeof row);
    expect(JSON.stringify(dto)).not.toContain("ECONNREFUSED");
  });
});

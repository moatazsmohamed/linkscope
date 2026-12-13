import { afterEach, describe, expect, it, vi } from "vitest";
import { parseUserAgent, visitorHash } from "@/lib/analytics";

describe("user agent parsing", () => {
  it("reads a desktop Chrome visit", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    expect(parseUserAgent(ua)).toEqual({
      isBot: false,
      device: "desktop",
      os: "Windows",
      browser: "Chrome",
    });
  });

  it("reads an iPhone visit", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
    expect(parseUserAgent(ua)).toMatchObject({ isBot: false, device: "mobile", os: "iOS", browser: "Safari" });
  });

  it("separates a tablet from a phone", () => {
    const ua = "Mozilla/5.0 (Linux; Android 13; SM-T500 Tablet) AppleWebKit/537.36 Chrome/120.0 Safari/537.36";
    expect(parseUserAgent(ua)).toMatchObject({ isBot: false, device: "tablet", os: "Android" });
  });

  it("names Edge before Chrome, because its string contains both", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0";
    expect(parseUserAgent(ua).browser).toBe("Edge");
  });

  it("counts link previews and crawlers as bots", () => {
    expect(parseUserAgent("Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)").isBot).toBe(true);
    expect(parseUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)").isBot).toBe(
      true,
    );
    expect(parseUserAgent("facebookexternalhit/1.1").isBot).toBe(true);
  });

  it("treats a missing user agent as a bot, because it is not a browser", () => {
    expect(parseUserAgent(null).isBot).toBe(true);
    expect(parseUserAgent("").isBot).toBe(true);
  });
});

describe("visitor hashing", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is stable for the same visitor on the same link and day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-04T10:00:00Z"));
    const first = visitorHash("link_1", "203.0.113.9", "Mozilla/5.0");
    const again = visitorHash("link_1", "203.0.113.9", "Mozilla/5.0");
    expect(first).toBe(again);
    expect(first).toHaveLength(32);
  });

  it("separates two links, so one visitor is two people across links", () => {
    expect(visitorHash("link_1", "203.0.113.9", "Mozilla/5.0")).not.toBe(
      visitorHash("link_2", "203.0.113.9", "Mozilla/5.0"),
    );
  });

  it("rolls over with the day, so yesterday's visitor is not tracked into today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-04T23:59:00Z"));
    const before = visitorHash("link_1", "203.0.113.9", "Mozilla/5.0");
    vi.setSystemTime(new Date("2026-05-05T00:01:00Z"));
    const after = visitorHash("link_1", "203.0.113.9", "Mozilla/5.0");
    expect(before).not.toBe(after);
  });

  it("never puts the address itself in the value it stores", () => {
    const hash = visitorHash("link_1", "203.0.113.9", "Mozilla/5.0");
    expect(hash).not.toContain("203.0.113.9");
    expect(hash).toMatch(/^[0-9a-f]{32}$/);
  });
});

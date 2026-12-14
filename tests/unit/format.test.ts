import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatNumber,
  formatRelative,
  healthNote,
  healthStyle,
  hostOf,
} from "@/lib/format";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("numbers and dates", () => {
  it("groups thousands", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatNumber(0)).toBe("0");
  });

  it("formats a date and treats a missing one as never", () => {
    expect(formatDate("2026-12-17T12:00:00Z")).toBe("17 Dec 2026");
    expect(formatDate(new Date("2026-01-05T12:00:00Z"))).toBe("05 Jan 2026");
    expect(formatDate(null)).toBe("never");
    expect(formatDate(undefined)).toBe("never");
  });

  it("rounds relative time into the unit a person would say", () => {
    const now = Date.now();
    expect(formatRelative(new Date(now - 20 * 1000))).toBe("just now");
    expect(formatRelative(new Date(now - 5 * MINUTE))).toBe("5 min ago");
    expect(formatRelative(new Date(now - 3 * HOUR))).toBe("3 h ago");
    expect(formatRelative(new Date(now - 5 * DAY))).toBe("5 d ago");
    expect(formatRelative(null)).toBe("never");
  });

  it("falls back to the absolute date once a month has passed", () => {
    const old = new Date(Date.now() - 400 * DAY);
    expect(formatRelative(old)).toBe(formatDate(old));
  });
});

describe("hosts", () => {
  it("drops www and keeps subdomains", () => {
    expect(hostOf("https://www.example.com/a/b?c=1")).toBe("example.com");
    expect(hostOf("https://docs.example.com/start")).toBe("docs.example.com");
  });

  it("returns the input unchanged when it is not a URL", () => {
    expect(hostOf("not a url")).toBe("not a url");
  });
});

describe("health wording", () => {
  it("has a sentence for every status the row can show", () => {
    for (const status of Object.keys(healthStyle)) {
      expect(healthNote).toHaveProperty(status);
    }
  });

  it("says nothing extra about a healthy link", () => {
    expect(healthNote.HEALTHY).toBe("");
  });

  it("keeps every other note a plain sentence", () => {
    for (const [status, note] of Object.entries(healthNote)) {
      if (status === "HEALTHY") continue;
      expect(note.endsWith(".")).toBe(true);
      expect(note).not.toMatch(/ERR_|HTTP_|ENOTFOUND|EAI_AGAIN/);
    }
  });
});

import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, generateSlug, shortUrl, validateCustomSlug } from "@/lib/slugs";

describe("slug generation", () => {
  it("produces 7 url-safe characters", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generateSlug()).toMatch(/^[0-9a-zA-Z]{7}$/);
    }
  });

  it("does not repeat in a small sample", () => {
    const set = new Set(Array.from({ length: 500 }, () => generateSlug()));
    expect(set.size).toBe(500);
  });
});

describe("custom slug validation", () => {
  it("accepts a reasonable slug", () => {
    expect(validateCustomSlug("my-docs_2026")).toBeNull();
  });

  it("rejects reserved words", () => {
    expect(validateCustomSlug("admin")).toMatch(/reserved/i);
    expect(validateCustomSlug("API")).toMatch(/reserved/i);
  });

  it("rejects bad characters and lengths", () => {
    expect(validateCustomSlug("ab")).toMatch(/3 characters/i);
    expect(validateCustomSlug("has space")).toMatch(/lowercase/i);
    expect(validateCustomSlug("a".repeat(40))).toMatch(/32/);
  });

  it("reserves every route the app uses", () => {
    for (const word of ["api", "dashboard", "login", "s", "links"]) {
      expect(RESERVED_SLUGS.has(word)).toBe(true);
    }
  });
});

describe("short urls", () => {
  it("joins base and slug without a double slash", () => {
    expect(shortUrl("abc1234", "https://linkscope.app/")).toBe("https://linkscope.app/s/abc1234");
  });
});

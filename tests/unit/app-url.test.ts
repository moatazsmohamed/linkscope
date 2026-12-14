import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appUrl } from "@/lib/app-url";

const KEYS = ["NEXT_PUBLIC_APP_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL"] as const;
const saved = new Map<string, string | undefined>(KEYS.map((key) => [key, process.env[key]]));

function clearAll() {
  for (const key of KEYS) delete process.env[key];
}

beforeEach(clearAll);

afterEach(() => {
  for (const key of KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("the base URL short links and emails are built from", () => {
  it("prefers the configured public URL and trims a trailing slash", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://linkscope.dev/";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "linkscope-beryl.vercel.app";
    expect(appUrl()).toBe("https://linkscope.dev");
  });

  it("falls back to the production domain Vercel reports", () => {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "linkscope-beryl.vercel.app";
    process.env.VERCEL_URL = "linkscope-abc123.vercel.app";
    expect(appUrl()).toBe("https://linkscope-beryl.vercel.app");
  });

  it("falls back to the deployment URL on a preview", () => {
    process.env.VERCEL_URL = "linkscope-abc123.vercel.app";
    expect(appUrl()).toBe("https://linkscope-abc123.vercel.app");
  });

  it("uses localhost on a fresh clone", () => {
    expect(appUrl()).toBe("http://localhost:3000");
  });
});

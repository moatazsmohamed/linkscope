import { describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://unit@127.0.0.1:5432/unit";

const { validateEnv } = await import("@/lib/env");

const database = { DATABASE_URL: "postgresql://user:pass@localhost:5432/db" };

describe("environment validation", () => {
  it("lets a fresh clone run on the documented development defaults", () => {
    const parsed = validateEnv({ ...database, NODE_ENV: "development" });
    expect(parsed.AUTH_SECRET).toBe("dev-only-secret-change-me-please");
    expect(parsed.CRON_SECRET).toBe("dev-cron-secret");
    expect(parsed.FETCH_MAX_BYTES).toBe(524288);
  });

  it("refuses to start in production without a real AUTH_SECRET", () => {
    expect(() => validateEnv({ ...database, NODE_ENV: "production", CRON_SECRET: "real-cron-secret" })).toThrow(
      /AUTH_SECRET/,
    );
  });

  it("refuses to start in production without a real CRON_SECRET", () => {
    expect(() =>
      validateEnv({ ...database, NODE_ENV: "production", AUTH_SECRET: "a-real-auth-secret-value" }),
    ).toThrow(/CRON_SECRET/);
  });

  it("treats a blank production secret as missing", () => {
    expect(() =>
      validateEnv({
        ...database,
        NODE_ENV: "production",
        AUTH_SECRET: "a-real-auth-secret-value",
        CRON_SECRET: "   ",
      }),
    ).toThrow(/CRON_SECRET/);
  });

  it("accepts a production start with both secrets set", () => {
    const parsed = validateEnv({
      ...database,
      NODE_ENV: "production",
      AUTH_SECRET: "a-real-auth-secret-value",
      CRON_SECRET: "a-real-cron-secret",
    });
    expect(parsed.AUTH_SECRET).toBe("a-real-auth-secret-value");
  });

  it("reports a missing database URL by name", () => {
    expect(() => validateEnv({ NODE_ENV: "development" })).toThrow(/DATABASE_URL/);
  });

  it("coerces the numeric knobs and rejects a negative one", () => {
    const parsed = validateEnv({ ...database, NODE_ENV: "test", FETCH_MAX_REDIRECTS: "5" });
    expect(parsed.FETCH_MAX_REDIRECTS).toBe(5);
    expect(() => validateEnv({ ...database, NODE_ENV: "test", FETCH_MAX_BYTES: "-1" })).toThrow(
      /FETCH_MAX_BYTES/,
    );
  });
});

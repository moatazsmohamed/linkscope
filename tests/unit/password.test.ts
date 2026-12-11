import { describe, expect, it } from "vitest";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";

describe("password hashing", () => {
  it("verifies the right password and rejects the wrong one", async () => {
    const hash = await hashPassword("CorrectHorse9!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("CorrectHorse9!", hash)).toBe(true);
    expect(await verifyPassword("CorrectHorse9", hash)).toBe(false);
  });

  it("produces a different hash for the same password", async () => {
    const a = await hashPassword("CorrectHorse9!");
    const b = await hashPassword("CorrectHorse9!");
    expect(a).not.toBe(b);
  });

  it("rejects malformed stored hashes instead of throwing", async () => {
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
    expect(await verifyPassword("x", "scrypt$1$2$3$zz$zz")).toBe(false);
  });
});

describe("password policy", () => {
  it("requires length and variety", () => {
    expect(passwordProblem("short")).toMatch(/10 characters/);
    expect(passwordProblem("onlyletters")).toMatch(/Mix/);
    expect(passwordProblem("password123")).toMatch(/common/);
    expect(passwordProblem("Str0ng-Enough!")).toBeNull();
  });
});

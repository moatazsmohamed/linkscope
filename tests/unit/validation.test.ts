import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  collectionSchema,
  createLinkSchema,
  loginSchema,
  registerSchema,
  reportSchema,
  resetPasswordSchema,
  tagSchema,
  updateLinkSchema,
} from "@/lib/validation/schemas";

describe("account input", () => {
  it("normalises the email so the same person cannot register twice by case", () => {
    const parsed = registerSchema.parse({ email: "  Moataz@Example.COM ", password: "LongEnough12" });
    expect(parsed.email).toBe("moataz@example.com");
  });

  it("rejects a password shorter than ten characters", () => {
    expect(registerSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
  });

  it("rejects an address that is not an email", () => {
    expect(registerSchema.safeParse({ email: "not-an-email", password: "LongEnough12" }).success).toBe(false);
  });

  it("accepts a login with any non-empty password, because the check is the hash", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });

  it("requires a reset token long enough to be one of ours", () => {
    expect(resetPasswordSchema.safeParse({ token: "short", password: "LongEnough12" }).success).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ token: "a".repeat(43), password: "LongEnough12" }).success,
    ).toBe(true);
  });

  it("requires the current password when changing one", () => {
    expect(changePasswordSchema.safeParse({ newPassword: "LongEnough12" }).success).toBe(false);
  });
});

describe("link input", () => {
  it("accepts a normal link with tags", () => {
    const parsed = createLinkSchema.parse({
      url: " https://example.com/page ",
      tags: ["docs", "reading"],
      title: "Example",
    });
    expect(parsed.url).toBe("https://example.com/page");
    expect(parsed.tags).toEqual(["docs", "reading"]);
  });

  it("refuses a URL longer than the 2048 character policy", () => {
    const long = `https://example.com/${"a".repeat(2100)}`;
    expect(createLinkSchema.safeParse({ url: long }).success).toBe(false);
  });

  it("caps the tag list at twelve", () => {
    const tags = Array.from({ length: 13 }, (_, i) => `tag-${i}`);
    expect(createLinkSchema.safeParse({ url: "https://example.com", tags }).success).toBe(false);
    expect(createLinkSchema.safeParse({ url: "https://example.com", tags: tags.slice(0, 12) }).success).toBe(true);
  });

  it("only accepts the three link states it knows", () => {
    expect(updateLinkSchema.safeParse({ status: "PAUSED" }).success).toBe(true);
    expect(updateLinkSchema.safeParse({ status: "DELETED" }).success).toBe(false);
  });
});

describe("collection and tag input", () => {
  it("accepts a hex colour and refuses a colour name", () => {
    expect(collectionSchema.safeParse({ name: "Reading", color: "#1f8fff" }).success).toBe(true);
    expect(collectionSchema.safeParse({ name: "Reading", color: "blue" }).success).toBe(false);
  });

  it("keeps a tag name inside the column width", () => {
    expect(tagSchema.safeParse({ name: "a".repeat(31) }).success).toBe(false);
    expect(tagSchema.safeParse({ name: "a".repeat(30) }).success).toBe(true);
  });
});

describe("report input", () => {
  it("only accepts the four report types", () => {
    expect(reportSchema.safeParse({ type: "MALICIOUS", message: "It serves malware." }).success).toBe(true);
    expect(reportSchema.safeParse({ type: "WEIRD", message: "It serves malware." }).success).toBe(false);
  });

  it("asks for enough of a message to act on", () => {
    expect(reportSchema.safeParse({ type: "SPAM", message: "bad" }).success).toBe(false);
  });
});

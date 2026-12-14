import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://unit@127.0.0.1:5432/unit";
delete process.env.SMTP_HOST;

const { brokenLinkEmail, resetEmail, sendMail } = await import("@/lib/mail");

describe("the reset email", () => {
  it("carries the link, the deadline and what to do if it was not them", () => {
    const mail = resetEmail("https://linkscope.dev/reset-password/abc123");
    expect(mail.subject).toMatch(/reset/i);
    expect(mail.text).toContain("https://linkscope.dev/reset-password/abc123");
    expect(mail.text).toContain("30 minutes");
    expect(mail.text).toMatch(/ignore this email/i);
  });
});

describe("the broken link email", () => {
  it("names the link, the address and the status", () => {
    const mail = brokenLinkEmail("Docs", "https://example.com/docs", 404);
    expect(mail.subject).toContain("Docs");
    expect(mail.text).toContain("Docs");
    expect(mail.text).toContain("https://example.com/docs");
    expect(mail.text).toContain("404");
  });

  it("says so when the site never answered", () => {
    const mail = brokenLinkEmail("Docs", "https://example.com/docs", null);
    expect(mail.text).toContain("no response");
  });
});

describe("sending without SMTP configured", () => {
  it("logs what it would have sent instead of throwing", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(
      sendMail({ to: "demo@linkscope.dev", subject: "Hello", text: "Body" }),
    ).resolves.toBeUndefined();
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]?.[0]).toMatch(/no SMTP configured/);
    info.mockRestore();
  });
});

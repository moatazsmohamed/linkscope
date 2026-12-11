import { describe, expect, it } from "vitest";
import {
  UnsafeUrlError,
  isPublicAddress,
  parseUserUrl,
  resolvePublicTarget,
  safeFetch,
} from "@/lib/safe-fetch";

describe("URL syntax policy", () => {
  it("accepts a normal https URL", () => {
    expect(parseUserUrl("https://example.com/page?x=1").hostname).toBe("example.com");
  });

  it("rejects non-http schemes", () => {
    for (const url of ["ftp://example.com", "file:///etc/passwd", "javascript:alert(1)"]) {
      expect(() => parseUserUrl(url)).toThrow(UnsafeUrlError);
    }
  });

  it("rejects embedded credentials", () => {
    expect(() => parseUserUrl("https://user:pass@example.com")).toThrow(/credentials|username/i);
  });

  it("rejects unusual ports", () => {
    expect(() => parseUserUrl("http://example.com:22/")).toThrow(/port/i);
    expect(() => parseUserUrl("https://example.com:8443/")).not.toThrow();
  });

  it("rejects absurdly long URLs", () => {
    expect(() => parseUserUrl(`https://example.com/${"a".repeat(3000)}`)).toThrow(/long/i);
  });

  it("rejects metadata and localhost hostnames", () => {
    expect(() => parseUserUrl("http://metadata.google.internal/x")).toThrow(UnsafeUrlError);
    expect(() => parseUserUrl("http://localhost:3000/")).toThrow(UnsafeUrlError);
  });
});

describe("address classification", () => {
  const blocked = [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.5.4",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fc00::1",
    "fe80::1",
    "ff02::1",
    "2001:db8::1",
    "::ffff:169.254.169.254",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
  ];

  it.each(blocked)("blocks %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"])(
    "allows public address %s",
    (ip) => {
      expect(isPublicAddress(ip)).toBe(true);
    },
  );

  it("treats garbage as blocked", () => {
    expect(isPublicAddress("not-an-ip")).toBe(false);
  });
});

describe("resolving user URLs", () => {
  it("refuses a literal private IP without touching the network", async () => {
    await expect(resolvePublicTarget(new URL("http://169.254.169.254/latest/meta-data/"))).rejects.toThrow(
      /not public/i,
    );
    await expect(resolvePublicTarget(new URL("http://127.0.0.1:8080/"))).rejects.toThrow(/not public/i);
    await expect(resolvePublicTarget(new URL("http://[::1]/"))).rejects.toThrow(/not public/i);
  });

  it("safeFetch refuses the metadata endpoint end to end", async () => {
    await expect(safeFetch("http://169.254.169.254/latest/meta-data/")).rejects.toBeInstanceOf(
      UnsafeUrlError,
    );
  });

  it("safeFetch refuses a private hostname", async () => {
    await expect(safeFetch("http://10.0.0.5/")).rejects.toMatchObject({ reason: "private_address" });
  });
});

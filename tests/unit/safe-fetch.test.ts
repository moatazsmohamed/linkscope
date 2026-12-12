import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Agent, request as undiciRequest } from "undici";
import { describe, expect, it } from "vitest";
import {
  UnsafeUrlError,
  createLookup,
  isPublicAddress,
  parseUserUrl,
  resolvePublicTarget,
  safeFetch,
  type LookupAll,
} from "@/lib/safe-fetch";

async function listen(server: Server, port = 0): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return (server.address() as AddressInfo).port;
}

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
    expect(() => parseUserUrl("https://user:pass@example.com")).toThrow(/username and password/i);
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
    "64:ff9b:1::1",
    "64:ff9b:1:ffff::1",
    "100::1",
    "100::ffff:ffff:ffff:ffff",
    "2001::1",
    "2001:0:ffff:ffff::1",
    "2001:2::1",
    "2001:2:0:ffff::1",
    "2001:10::1",
    "2001:1f::1",
    "2001:20::1",
    "2001:2f::1",
    "3fff::1",
    "3fff:fff::1",
    "5f00::1",
    "fec0::1",
    "fec0:0:0:ffff::1",
  ];

  it.each(blocked)("blocks %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "2a00:1450:4001:81b::200e",
    "64:ff9b::808:808",
  ])(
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
      /private network/i,
    );
    await expect(resolvePublicTarget(new URL("http://127.0.0.1:8080/"))).rejects.toThrow(/private network/i);
    await expect(resolvePublicTarget(new URL("http://[::1]/"))).rejects.toThrow(/private network/i);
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

describe("pinned-address lookup", () => {
  type RawLookup = (host: string, options: unknown, cb: (...args: unknown[]) => void) => void;

  function ask(options: unknown, address: string, family: 4 | 6): Promise<unknown[]> {
    const lookup = createLookup({ address, family }) as unknown as RawLookup;
    return new Promise((resolve, reject) => {
      lookup("example.com", options, (error: unknown, ...rest: unknown[]) =>
        error ? reject(error) : resolve(rest),
      );
    });
  }

  it("returns a single address when Node asks for one", async () => {
    expect(await ask({ family: 0, hints: 0 }, "93.184.216.34", 4)).toEqual(["93.184.216.34", 4]);
  });

  it("returns an array when Node asks for every address", async () => {
    expect(await ask({ all: true, verbatim: true }, "93.184.216.34", 4)).toEqual([
      [{ address: "93.184.216.34", family: 4 }],
    ]);
  });

  it("keeps the address family in the array form", async () => {
    expect(await ask({ all: true }, "2606:4700:4700::1111", 6)).toEqual([
      [{ address: "2606:4700:4700::1111", family: 6 }],
    ]);
  });

  it("connects through the pinned address when autoSelectFamily asks for all", async () => {
    // Regression: answering the array form with a bare string made every
    // outbound request fail with ERR_INVALID_IP_ADDRESS before it was sent.
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("pinned");
    });
    const port = await listen(server);
    const dispatcher = new Agent({
      connect: { lookup: createLookup({ address: "127.0.0.1", family: 4 }) },
    });

    try {
      const response = await undiciRequest(`http://linkscope.test:${port}/`, { dispatcher });
      expect(response.statusCode).toBe(200);
      expect(await response.body.text()).toBe("pinned");
    } finally {
      await dispatcher.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("timeouts", () => {
  it("gives up when the resolver never answers", async () => {
    const never: LookupAll = () => undefined;
    await expect(
      resolvePublicTarget(new URL("https://slow.example/"), { timeoutMs: 40, lookup: never }),
    ).rejects.toMatchObject({ reason: "dns_failure" });
  });

  it("gives up on a request that never answers, within the whole-request budget", async () => {
    const server = createServer(() => undefined);
    // The URL policy only allows 80, 443, 8080 and 8443, so the hanging server
    // has to live on one of them.
    const port = await listen(server, 8080).catch(() => listen(server, 8443));
    const started = Date.now();

    try {
      await expect(
        safeFetch(
          `http://slow.example:${port}/`,
          { totalTimeoutMs: 400 },
          {
            resolve: async (url) => ({
              url,
              hostname: "slow.example",
              address: "127.0.0.1",
              family: 4,
            }),
          },
        ),
      ).rejects.toMatchObject({ reason: "timeout" });
      expect(Date.now() - started).toBeLessThan(3000);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("refuses before connecting when the budget is already spent", async () => {
    await expect(safeFetch("https://example.com/", { totalTimeoutMs: -1 })).rejects.toMatchObject({
      reason: "timeout",
    });
  });
});

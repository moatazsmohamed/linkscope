import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { extractMetadata } from "@/lib/metadata";

/**
 * Metadata extraction runs against a local server: the SSRF guard is given a
 * resolver that answers 127.0.0.1, so no request leaves the machine.
 */
type Page = { type: string; body: string; status?: number; location?: string };

const pages: Record<string, Page> = {
  "/full": {
    type: "text/html; charset=utf-8",
    body: `<!doctype html><html><head>
      <meta property="og:title" content="  A   spaced   title ">
      <meta property="og:description" content="The description a site publishes.">
      <meta property="og:image" content="/images/preview.png">
      <meta property="og:site_name" content="Example Co">
      <link rel="icon" href="/icon-32.png">
      <link rel="canonical" href="/canonical">
      </head><body><h1>Heading that loses to og:title</h1></body></html>`,
  },
  "/twitter": {
    type: "text/html",
    body: `<html><head><meta name="twitter:title" content="Twitter title">
      <meta name="twitter:description" content="Twitter description">
      <meta name="twitter:image" content="https://cdn.example.test/t.png">
      </head><body></body></html>`,
  },
  "/plain": {
    type: "text/html",
    body: `<html><head><title>Plain document title</title>
      <meta name="description" content="Plain description"></head><body></body></html>`,
  },
  "/empty-title": {
    type: "text/html",
    body: `<html><head><title>   </title></head><body><h1>Only a heading</h1></body></html>`,
  },
  "/no-favicon": {
    type: "text/html",
    body: `<html><head><title>No icon</title></head><body></body></html>`,
  },
  "/json": { type: "application/json", body: `{"title":"not html"}` },
  "/missing": { type: "text/html", body: `<html><head><title>Gone</title></head></html>`, status: 404 },
  "/long": {
    type: "text/html",
    body: `<html><head><meta property="og:title" content="${"a".repeat(400)}">
      <meta property="og:description" content="${"b".repeat(1200)}"></head></html>`,
  },
};

let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((request, response) => {
    const page = pages[new URL(request.url ?? "/", "http://localhost").pathname];
    if (!page) {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("missing");
      return;
    }
    response.writeHead(page.status ?? 200, {
      "content-type": page.type,
      ...(page.location ? { location: page.location } : {}),
    });
    response.end(page.body);
  });
  // The URL policy only allows ports 80, 443, 8080 and 8443, and the safe-fetch
  // suite uses the same two, so try both and wait for a busy one to free up.
  port = 0;
  const candidates = [8443, 8080, 8443, 8080, 8443, 8080];
  for (const candidate of candidates) {
    try {
      port = await new Promise<number>((resolve, reject) => {
        const onError = (error: NodeJS.ErrnoException) => reject(error);
        server.once("error", onError);
        server.listen(candidate, "127.0.0.1", () => {
          server.removeListener("error", onError);
          const address = server.address();
          resolve(typeof address === "object" && address ? address.port : candidate);
        });
      });
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  if (!port) throw new Error("no free port in the URL policy for the metadata test server");
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const deps = {
  resolve: async (url: URL) => ({
    url,
    hostname: url.hostname,
    address: "127.0.0.1",
    family: 4 as const,
  }),
};

function page(path: string) {
  return extractMetadata(`http://preview.test:${port}${path}`, deps);
}

describe("metadata extraction", () => {
  it("prefers Open Graph and collapses whitespace", async () => {
    const meta = await page("/full");
    expect(meta.title).toBe("A spaced title");
    expect(meta.description).toBe("The description a site publishes.");
    expect(meta.siteName).toBe("Example Co");
  });

  it("resolves relative assets against the page it read", async () => {
    const meta = await page("/full");
    expect(meta.imageUrl).toBe(`http://preview.test:${port}/images/preview.png`);
    expect(meta.faviconUrl).toBe(`http://preview.test:${port}/icon-32.png`);
    expect(meta.canonicalUrl).toBe(`http://preview.test:${port}/canonical`);
  });

  it("falls back to the Twitter card, then the document title, then the heading", async () => {
    expect((await page("/twitter")).title).toBe("Twitter title");
    expect((await page("/plain")).title).toBe("Plain document title");
    expect((await page("/empty-title")).title).toBe("Only a heading");
  });

  it("falls back to /favicon.ico when the page declares no icon", async () => {
    expect((await page("/no-favicon")).faviconUrl).toBe(`http://preview.test:${port}/favicon.ico`);
  });

  it("uses the hostname as the site name when the page does not set one", async () => {
    expect((await page("/plain")).siteName).toBe("preview.test");
  });

  it("reads nothing out of a response that is not HTML", async () => {
    const meta = await page("/json");
    expect(meta.title).toBeNull();
    expect(meta.description).toBeNull();
    expect(meta.imageUrl).toBeNull();
    expect(meta.contentType).toContain("application/json");
  });

  it("records the status it saw, so a dead page is still reported as dead", async () => {
    const meta = await page("/missing");
    expect(meta.statusCode).toBe(404);
    expect(meta.title).toBe("Gone");
  });

  it("trims the fields to the lengths the database allows", async () => {
    const meta = await page("/long");
    expect(meta.title).toHaveLength(300);
    expect(meta.title?.endsWith("...")).toBe(true);
    expect(meta.description).toHaveLength(1000);
  });
});

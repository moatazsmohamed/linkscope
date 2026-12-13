import * as cheerio from "cheerio";
import { safeFetch, type SafeFetchDeps } from "./safe-fetch";

export type ExtractedMetadata = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  siteName: string | null;
  canonicalUrl: string | null;
  finalUrl: string;
  statusCode: number;
  contentType: string;
};

/**
 * Collapse whitespace and keep the value inside `max` characters. The ellipsis
 * counts towards the limit: slicing to `max - 1` and then appending three dots
 * produced 302 characters for a 300 character field.
 */
function clean(value: string | undefined | null, max: number): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 3)).trimEnd()}...`;
}

function absolute(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Reads the Open Graph / Twitter / HTML metadata a page publishes
 * (docs/research.md 3.2). `deps` is for tests, which point the fetcher at a
 * local server instead of the internet.
 */
export async function extractMetadata(
  url: string,
  deps: SafeFetchDeps = {},
): Promise<ExtractedMetadata> {
  const response = await safeFetch(
    url,
    {
      accept: "text/html,application/xhtml+xml",
      maxBytes: 512 * 1024,
    },
    deps,
  );

  const base = response.finalUrl;
  const contentType = response.contentType;

  const result: ExtractedMetadata = {
    title: null,
    description: null,
    imageUrl: null,
    faviconUrl: null,
    siteName: null,
    canonicalUrl: null,
    finalUrl: base,
    statusCode: response.status,
    contentType,
  };

  if (!contentType.includes("html") || response.body.length === 0) return result;

  const $ = cheerio.load(response.body.toString("utf8"));
  const meta = (selector: string) => $(selector).attr("content")?.trim() || undefined;
  const text = (selector: string) => $(selector).first().text().trim() || undefined;

  // Each rung of the chain is tried only when the one above it is empty, so a
  // page with an empty <title> still gets the heading instead of nothing.
  result.title = clean(
    meta('meta[property="og:title"]') ?? meta('meta[name="twitter:title"]') ?? text("title") ?? text("h1"),
    300,
  );
  result.description = clean(
    meta('meta[property="og:description"]') ??
      meta('meta[name="twitter:description"]') ??
      meta('meta[name="description"]'),
    1000,
  );
  result.imageUrl = absolute(
    meta('meta[property="og:image:secure_url"]') ??
      meta('meta[property="og:image"]') ??
      meta('meta[name="twitter:image"]') ??
      $('link[rel="image_src"]').attr("href"),
    base,
  );
  result.siteName = clean(
    meta('meta[property="og:site_name"]') ?? new URL(base).hostname.replace(/^www\./, ""),
    120,
  );
  // The documented chain is <link rel="icon"> variants, then /favicon.ico.
  result.faviconUrl = absolute(
    $('link[rel="icon"]').first().attr("href") ??
      $('link[rel="shortcut icon"]').first().attr("href") ??
      "/favicon.ico",
    base,
  );
  result.canonicalUrl = absolute($('link[rel="canonical"]').attr("href"), base);

  return result;
}

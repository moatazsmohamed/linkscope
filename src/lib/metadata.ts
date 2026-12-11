import * as cheerio from "cheerio";
import { safeFetch } from "./safe-fetch";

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

function clean(value: string | undefined | null, max: number): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}...` : text;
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

/** Reads the Open Graph / Twitter / HTML metadata a page publishes (docs/research.md 3.2). */
export async function extractMetadata(url: string): Promise<ExtractedMetadata> {
  const response = await safeFetch(url, {
    accept: "text/html,application/xhtml+xml",
    maxBytes: 512 * 1024,
  });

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

  result.title = clean(
    meta('meta[property="og:title"]') ??
      meta('meta[name="twitter:title"]') ??
      $("title").first().text() ??
      $("h1").first().text(),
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
  result.faviconUrl = absolute(
    $('link[rel="icon"]').last().attr("href") ??
      $('link[rel="shortcut icon"]').attr("href") ??
      "/favicon.ico",
    base,
  );
  result.canonicalUrl = absolute($('link[rel="canonical"]').attr("href"), base);

  return result;
}

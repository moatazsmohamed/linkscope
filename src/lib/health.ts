import { safeFetch, UnsafeUrlError } from "./safe-fetch";

export type HealthResult = {
  health: "HEALTHY" | "BROKEN" | "BLOCKED" | "RATE_LIMITED" | "UNREACHABLE";
  reason: string | null;
  statusCode: number | null;
  responseTimeMs: number;
  finalUrl: string | null;
  redirects: string[];
  method: "HEAD" | "GET";
};

export function classify(status: number): { health: HealthResult["health"]; reason: string | null } {
  if (status >= 200 && status < 300) return { health: "HEALTHY", reason: null };
  if (status === 401 || status === 403) {
    return { health: "BLOCKED", reason: "The site refuses automated requests." };
  }
  if (status === 429) return { health: "RATE_LIMITED", reason: "The site is rate limiting checks." };
  if (status === 404 || status === 410) {
    return { health: "BROKEN", reason: `Page returned ${status}.` };
  }
  if (status >= 500) return { health: "BROKEN", reason: `Server error ${status}.` };
  if (status >= 300 && status < 400) {
    return { health: "BROKEN", reason: "Redirect loop or too many hops." };
  }
  return { health: "BROKEN", reason: `Unexpected status ${status}.` };
}

export async function checkLink(url: string): Promise<HealthResult> {
  const started = Date.now();

  try {
    let method: "HEAD" | "GET" = "HEAD";
    let response = await safeFetch(url, { method: "HEAD", accept: "*/*" });

    if ([400, 403, 404, 405, 501].includes(response.status)) {
      method = "GET";
      response = await safeFetch(url, {
        method: "GET",
        maxBytes: 2048,
        range: "bytes=0-1024",
        accept: "*/*",
      });
    }

    const { health, reason } = classify(response.status);
    return {
      health,
      reason,
      statusCode: response.status,
      responseTimeMs: Date.now() - started,
      finalUrl: response.finalUrl,
      redirects: response.redirects,
      method,
    };
  } catch (error) {
    const reason =
      error instanceof UnsafeUrlError
        ? error.message
        : error instanceof Error
          ? error.message
          : "The request failed.";
    return {
      health: "UNREACHABLE",
      reason,
      statusCode: null,
      responseTimeMs: Date.now() - started,
      finalUrl: null,
      redirects: [],
      method: "HEAD",
    };
  }
}

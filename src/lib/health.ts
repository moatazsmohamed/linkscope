import { safeFetch, UnsafeUrlError } from "./safe-fetch";

export type HealthResult = {
  health: "HEALTHY" | "BROKEN" | "BLOCKED" | "RATE_LIMITED" | "UNREACHABLE";
  /** Plain-language sentence safe to show in a table row. */
  reason: string | null;
  /** The technical message, kept for the details view and the logs. */
  detail: string | null;
  statusCode: number | null;
  responseTimeMs: number;
  finalUrl: string | null;
  redirects: string[];
  method: "HEAD" | "GET";
};

export function classify(status: number): { health: HealthResult["health"]; reason: string | null } {
  if (status >= 200 && status < 300) return { health: "HEALTHY", reason: null };
  if (status === 401 || status === 403) {
    return { health: "BLOCKED", reason: "This site blocks automated checks, so we cannot confirm it." };
  }
  if (status === 429) {
    return { health: "RATE_LIMITED", reason: "This site asked us to slow down. We will try again later." };
  }
  if (status === 404 || status === 410) {
    return { health: "BROKEN", reason: "The page is gone. The site says it no longer exists." };
  }
  if (status >= 500) {
    return { health: "BROKEN", reason: "The site is having problems right now, not the link." };
  }
  if (status >= 300 && status < 400) {
    return { health: "BROKEN", reason: "The link keeps redirecting and never settles." };
  }
  return { health: "BROKEN", reason: "The site answered in a way we do not understand." };
}

/** Turns a thrown error into a plain sentence plus the raw text for the details view. */
export function describeFailure(error: unknown): { reason: string; detail: string } {
  if (error instanceof UnsafeUrlError) {
    return { reason: error.message, detail: error.message };
  }

  const detail = error instanceof Error ? error.message : String(error);

  if (/timeout|timed out|ETIMEDOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|UND_ERR_CONNECT_TIMEOUT/i.test(detail)) {
    return { reason: "This site took too long to answer.", detail };
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo|dns/i.test(detail)) {
    return { reason: "We could not find that site. Check the address.", detail };
  }
  if (/ECONNREFUSED|ECONNRESET|socket hang up|EPIPE/i.test(detail)) {
    return { reason: "The site refused the connection.", detail };
  }
  if (/certificate|TLS|SSL/i.test(detail)) {
    return { reason: "The site's security certificate did not check out.", detail };
  }
  return { reason: "We could not reach that site.", detail };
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
      detail: reason ? `HTTP ${response.status}` : null,
      statusCode: response.status,
      responseTimeMs: Date.now() - started,
      finalUrl: response.finalUrl,
      redirects: response.redirects,
      method,
    };
  } catch (error) {
    const { reason, detail } = describeFailure(error);
    return {
      health: "UNREACHABLE",
      reason,
      detail,
      statusCode: null,
      responseTimeMs: Date.now() - started,
      finalUrl: null,
      redirects: [],
      method: "HEAD",
    };
  }
}

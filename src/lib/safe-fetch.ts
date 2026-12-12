import { isIP, type LookupFunction } from "node:net";
import { lookup as dnsLookup } from "node:dns";
import { Agent, request } from "undici";

/**
 * The single outbound-request boundary.
 *
 * Everything the product fetches from a user-supplied URL goes through here:
 * metadata extraction, health checks and the preview image proxy. The policy is
 * described in docs/research.md section 6.4 and defended by unit tests.
 */

export type BlockedReason =
  | "scheme"
  | "credentials"
  | "port"
  | "host"
  | "blocked_host"
  | "private_address"
  | "dns_failure"
  | "timeout"
  | "too_long";

export class UnsafeUrlError extends Error {
  reason: BlockedReason;

  constructor(reason: BlockedReason, message: string) {
    super(message);
    this.name = "UnsafeUrlError";
    this.reason = reason;
  }
}

export type SafeFetchResult = {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  finalUrl: string;
  redirects: string[];
  contentType: string;
  truncated: boolean;
};

export type SafeFetchOptions = {
  method?: "GET" | "HEAD";
  /** Per-socket budget: how long headers or a body chunk may stall. */
  timeoutMs?: number;
  /** Whole-request budget, redirects and DNS included. */
  totalTimeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
  userAgent?: string;
  range?: string;
};

const DEFAULT_TIMEOUT = Number(process.env.FETCH_TIMEOUT_MS ?? 5000);
const DEFAULT_MAX_BYTES = Number(process.env.FETCH_MAX_BYTES ?? 524288);
const DEFAULT_MAX_REDIRECTS = Number(process.env.FETCH_MAX_REDIRECTS ?? 3);
const DEFAULT_TOTAL_TIMEOUT = Number(process.env.FETCH_TOTAL_TIMEOUT_MS ?? 8000);
const DEFAULT_DNS_TIMEOUT = Number(process.env.FETCH_DNS_TIMEOUT_MS ?? 3000);
const ALLOWED_PORTS = new Set([80, 443, 8080, 8443]);

const BLOCKED_HOSTS = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
]);

function extraBlockedHosts(): string[] {
  return (process.env.FETCH_BLOCKED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return ((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!;
}

function inCidr4(ip: number, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ip & mask) === (ipv4ToInt(base) & mask);
}

const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPublicIpv4(ip: string): boolean {
  if (isIP(ip) !== 4) return false;
  const value = ipv4ToInt(ip);
  return !BLOCKED_V4.some(([base, bits]) => inCidr4(value, base, bits));
}

/** Expand an IPv6 address into its eight 16-bit groups, or null when malformed. */
export function expandIpv6(ip: string): number[] | null {
  let value = ip.trim();
  const zone = value.indexOf("%");
  if (zone !== -1) value = value.slice(0, zone);

  const lastColon = value.lastIndexOf(":");
  const tail = value.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (isIP(tail) !== 4) return null;
    const n = ipv4ToInt(tail);
    const hi = (n >>> 16) & 0xffff;
    const lo = n & 0xffff;
    value = `${value.slice(0, lastColon + 1)}${hi.toString(16)}:${lo.toString(16)}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tailParts = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tailParts.length;
  if (missing < 0) return null;
  const groups = [
    ...head,
    ...(halves.length === 2 ? Array.from({ length: missing }, () => "0") : []),
    ...tailParts,
  ];
  if (groups.length !== 8) return null;
  const parsed = groups.map((g) => Number.parseInt(g, 16));
  return parsed.some((g) => Number.isNaN(g)) ? null : parsed;
}

function embeddedV4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isPublicV6(groups: number[]): boolean {
  const g0 = groups[0]!;
  const g1 = groups[1]!;
  const zeroPrefix = groups.slice(0, 5).every((g) => g === 0);

  if (zeroPrefix && groups[5] === 0 && groups[6] === 0 && (groups[7] === 0 || groups[7] === 1)) {
    return false;
  }
  if (zeroPrefix && (groups[5] === 0xffff || groups[5] === 0)) {
    return isPublicIpv4(embeddedV4(groups[6]!, groups[7]!));
  }
  // 64:ff9b::/96 is NAT64 for the public internet; the 64:ff9b:1::/48 half is local use only.
  if (g0 === 0x64 && g1 === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) {
    return isPublicIpv4(embeddedV4(groups[6]!, groups[7]!));
  }
  if (g0 === 0x64 && g1 === 0xff9b && groups[2] === 0x0001) return false;
  // 100::/64 is the discard-only prefix.
  if (g0 === 0x0100 && groups.slice(1, 4).every((g) => g === 0)) return false;
  if ((g0 & 0xfe00) === 0xfc00) return false;
  if ((g0 & 0xffc0) === 0xfe80) return false;
  if ((g0 & 0xffc0) === 0xfec0) return false;
  if ((g0 & 0xff00) === 0xff00) return false;
  if (g0 === 0x5f00) return false;
  if ((g0 & 0xfff0) === 0x3ff0) return false;
  if (g0 === 0x2001) {
    if (g1 === 0x0db8) return false;
    if (g1 === 0x0000) return false;
    if (g1 === 0x0002 && groups[2] === 0) return false;
    if ((g1 & 0xfff0) === 0x0010) return false;
    if ((g1 & 0xfff0) === 0x0020) return false;
  }
  if (g0 === 0x2002) {
    return isPublicIpv4(embeddedV4(g1, groups[2]!));
  }
  return true;
}

/** True when the literal address is globally routable and therefore fetchable. */
export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPublicIpv4(ip);
  if (version === 6) {
    const groups = expandIpv6(ip);
    return groups ? isPublicV6(groups) : false;
  }
  return false;
}

export type ValidatedTarget = {
  url: URL;
  hostname: string;
  address: string;
  family: 4 | 6;
};

/** Syntax-level checks that need no network. */
export function parseUserUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (trimmed.length > 2048) {
    throw new UnsafeUrlError("too_long", "That link is too long. Try a shorter address.");
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new UnsafeUrlError("scheme", "That does not look like a web address. It should start with http:// or https://.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("scheme", "Only normal web links (http or https) can be checked.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("credentials", "Take the username and password out of the address, then try again.");
  }
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!ALLOWED_PORTS.has(port)) {
    throw new UnsafeUrlError("port", `That address uses port ${port}, which we do not check. Use a normal web link.`);
  }
  const host = url.hostname.toLowerCase();
  if (!host || host === "." || host.endsWith(".")) {
    throw new UnsafeUrlError("host", "That website name is not valid. Check the spelling.");
  }
  if (BLOCKED_HOSTS.has(host) || extraBlockedHosts().includes(host)) {
    throw new UnsafeUrlError("blocked_host", "That address points to an internal service, so we cannot open it.");
  }
  return url;
}

/**
 * Resolve the hostname and return only addresses that passed the policy.
 * The caller must connect to the returned address (never re-resolve) so a
 * DNS-rebinding answer cannot swap in a private address after validation.
 */
export type ResolvedAddress = { address: string; family: number };

export type LookupAll = (
  hostname: string,
  options: { all: true; verbatim: true },
  callback: (error: NodeJS.ErrnoException | null, addresses: ResolvedAddress[]) => void,
) => void;

export type ResolveOptions = {
  /** How long the resolver may take before the answer is treated as a failure. */
  timeoutMs?: number;
  /** Injected in tests; production always uses the real resolver. */
  lookup?: LookupAll;
};

function timeoutError(): UnsafeUrlError {
  return new UnsafeUrlError("timeout", "That website took too long to answer.");
}

function lookupAll(
  hostname: string,
  lookup: LookupAll,
  timeoutMs: number,
): Promise<ResolvedAddress[]> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new UnsafeUrlError("dns_failure", "That website took too long to look up. Try again in a moment."));
    }, Math.max(1, timeoutMs));
    timer.unref?.();

    lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(addresses);
    });
  });
}

export async function resolvePublicTarget(
  url: URL,
  options: ResolveOptions = {},
): Promise<ValidatedTarget> {
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (isIP(hostname)) {
    if (!isPublicAddress(hostname)) {
      throw new UnsafeUrlError("private_address", "That address is inside a private network, so we cannot open it.");
    }
    return { url, hostname, address: hostname, family: isIP(hostname) === 6 ? 6 : 4 };
  }

  let addresses: ResolvedAddress[];
  try {
    addresses = await lookupAll(
      hostname,
      options.lookup ?? (dnsLookup as unknown as LookupAll),
      options.timeoutMs ?? DEFAULT_DNS_TIMEOUT,
    );
  } catch (error) {
    if (error instanceof UnsafeUrlError) throw error;
    throw new UnsafeUrlError("dns_failure", "We could not find that website. Check the spelling and try again.");
  }

  if (addresses.length === 0) {
    throw new UnsafeUrlError("dns_failure", "That website name does not lead anywhere. Check the spelling.");
  }

  const blocked = addresses.filter((entry) => !isPublicAddress(entry.address));
  if (blocked.length > 0) {
    throw new UnsafeUrlError("private_address", "That website points to a private network address, so we cannot open it.");
  }

  const chosen = addresses[0]!;
  return {
    url,
    hostname,
    address: chosen.address,
    family: chosen.family === 6 ? 6 : 4,
  };
}

async function readCapped(body: AsyncIterable<Buffer>, maxBytes: number) {
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;
  for await (const chunk of body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (total + buf.length > maxBytes) {
      chunks.push(buf.subarray(0, maxBytes - total));
      truncated = true;
      break;
    }
    chunks.push(buf);
    total += buf.length;
  }
  return { buffer: Buffer.concat(chunks), truncated };
}

/**
 * The DNS answer handed to the socket, pinned to the address we already
 * validated so nothing can re-resolve behind the policy check.
 *
 * Node asks for one address by default but asks for an array when `all` is set,
 * which `autoSelectFamily` does by default since Node 20. Answering the wrong
 * shape aborts the connection with ERR_INVALID_IP_ADDRESS before a packet is
 * sent, which made every health check and metadata fetch fail in production.
 */
export function createLookup(target: { address: string; family: 4 | 6 }): LookupFunction {
  return ((
    hostname: string,
    options: unknown,
    callback: (...args: unknown[]) => void,
  ) => {
    void hostname;
    const wantsAll =
      typeof options === "object" &&
      options !== null &&
      (options as { all?: boolean }).all === true;

    if (wantsAll) {
      callback(null, [{ address: target.address, family: target.family }]);
      return;
    }
    callback(null, target.address, target.family);
  }) as unknown as LookupFunction;
}

function dispatcherFor(target: ValidatedTarget) {
  return new Agent({
    connect: { lookup: createLookup({ address: target.address, family: target.family }) },
  });
}

export type SafeFetchDeps = {
  /** Injected in tests so a hermetic server can stand in for the internet. */
  resolve?: (url: URL, options?: ResolveOptions) => Promise<ValidatedTarget>;
};

function isTimeoutLike(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code ?? "";
  return (
    error.name === "HeadersTimeoutError" ||
    error.name === "BodyTimeoutError" ||
    error.name === "ConnectTimeoutError" ||
    code === "UND_ERR_HEADERS_TIMEOUT" ||
    code === "UND_ERR_BODY_TIMEOUT" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    /timeout/i.test(error.message)
  );
}

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {},
  deps: SafeFetchDeps = {},
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
  const totalTimeoutMs = options.totalTimeoutMs ?? DEFAULT_TOTAL_TIMEOUT;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const resolveTarget = deps.resolve ?? resolvePublicTarget;

  const deadline = Date.now() + totalTimeoutMs;
  const remaining = () => deadline - Date.now();

  let current = parseUserUrl(rawUrl);
  const redirects: string[] = [];

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (remaining() <= 0) throw timeoutError();

    const target = await resolveTarget(current, {
      timeoutMs: Math.min(DEFAULT_DNS_TIMEOUT, Math.max(1, remaining())),
    });
    const dispatcher = dispatcherFor(target);
    const controller = new AbortController();
    const abortTimer = setTimeout(() => {
      controller.abort(timeoutError());
    }, Math.max(1, remaining()));
    abortTimer.unref?.();
    const hopTimeout = Math.max(1, Math.min(timeoutMs, remaining()));

    try {
      const response = await request(target.url, {
        method: options.method ?? "GET",
        dispatcher,
        signal: controller.signal,
        headersTimeout: hopTimeout,
        bodyTimeout: hopTimeout,
        headers: {
          "user-agent": options.userAgent ?? "LinkScopeBot/1.0 (+https://linkscope.app/bot)",
          accept:
            options.accept ?? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en;q=0.9",
          "accept-encoding": "identity",
          ...(options.range ? { range: options.range } : {}),
        },
      });

      const status = response.statusCode;
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(response.headers)) {
        headers[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : String(value ?? "");
      }

      if (status >= 300 && status < 400 && headers.location) {
        const next = new URL(headers.location, target.url);
        await response.body.dump();
        if (hop === maxRedirects) {
          throw new UnsafeUrlError("host", "That link bounces around too many times to check it.");
        }
        parseUserUrl(next.toString());
        redirects.push(next.toString());
        current = next;
        continue;
      }

      if (options.method === "HEAD") {
        await response.body.dump();
        return {
          status,
          headers,
          body: Buffer.alloc(0),
          finalUrl: target.url.toString(),
          redirects,
          contentType: headers["content-type"] ?? "",
          truncated: false,
        };
      }

      const { buffer, truncated } = await readCapped(
        response.body as AsyncIterable<Buffer>,
        maxBytes,
      );
      return {
        status,
        headers,
        body: buffer,
        finalUrl: target.url.toString(),
        redirects,
        contentType: headers["content-type"] ?? "",
        truncated,
      };
    } catch (error) {
      const reason = controller.signal.aborted ? controller.signal.reason : undefined;
      if (reason instanceof UnsafeUrlError) throw reason;
      if (error instanceof UnsafeUrlError) throw error;
      if (isTimeoutLike(error)) throw timeoutError();
      throw error;
    } finally {
      clearTimeout(abortTimer);
      await dispatcher.close().catch(() => undefined);
    }
  }

  throw new UnsafeUrlError("host", "That link bounces around too many times to check it.");
}

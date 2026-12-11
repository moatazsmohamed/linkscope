# LinkScope — Research Notes (Day 1)

> Scope: what comparable products do, how link metadata is extracted, how visits are
> measured, how broken links are detected, and what can go wrong when a server fetches
> URLs that users control. Every claim below is tied to a source listed at the end.

## 1. Method

Three questions drove the reading:

1. Which features are table stakes for a link intelligence product, and which are noise?
2. What is the smallest correct implementation of each feature (metadata, analytics, health)?
3. Where does this class of product usually break, in security and in operations?

Sources were product pages/pricing, official docs of the platforms we plan to deploy on,
and published security advisories for products that fetch user-supplied URLs.

## 2. Competitive landscape

| Product | Model | What they charge for | Features worth copying | What we deliberately skip |
| --- | --- | --- | --- | --- |
| Bitly | SaaS, closed | Tiers: Free, Core ($10/mo annual), Growth ($29/mo), Premium ($199/mo) | Branded short links, QR codes, click analytics, landing pages | Custom domains, enterprise SSO, ad attribution |
| Dub | SaaS, open-core | Paid tiers priced by new links/month (10K, 50K, unlimited) | Clean analytics UI, per-link click charts, password-protected links, QR | Affiliate/partner payouts, A/B testing, device/geo targeting |
| Short.io | SaaS | Free tier up to 1,000 branded links, then Hobby $5 / Pro $18 / Team $48 / Enterprise $148 per month | Folders (collections), link automation via API, custom domains | Deep links, bulk automation |
| Shlink | Self-hosted OSS | Free (you host) | Tags, custom slugs, visit stats with geo/browser/referrer, bot detection, IP anonymisation, REST API | Multi-domain, Mercure/RabbitMQ event streaming |
| TinyURL | SaaS, freemium | Free with ads, paid for custom aliases and analytics | Dead-simple shortening | Ads, alias marketplaces |

**What the market says a "link intelligence" product must have**

- A short link that is stable and editable (the destination can change without breaking the short URL).
- Per-link performance over time, not just a total counter.
- Organisation: collections/folders and tags are the two mechanisms every mature product ships.
- A QR code per link, downloadable.
- Health signal: is the destination still alive, and did it move?

**Where LinkScope differentiates** (and what the challenge brief rewards)

- Health is a first-class citizen: every link carries a check history, not a one-off status.
- Analytics are privacy-first by default: no raw IP storage, no third-party tracker.
- The outbound fetcher is hardened and documented as a security boundary, which most
  short-link products do not show.

**Positioning decision:** build the features above on free infrastructure and keep the
feature list short enough that every item is finished and explainable. Quality over count
is an explicit scoring criterion in the brief.

## 3. Extracting link metadata

### 3.1 The protocol

The Open Graph protocol defines the metadata a page can publish for rich previews. Four
properties are required for a page to be a valid graph object: `og:title`, `og:type`,
`og:image`, `og:url`, with `og:description` and the structured `og:image:*` properties
optional. ([ogp.me](https://ogp.me/))

### 3.2 Fallback chain we implement

1. `og:title` -> `twitter:title` -> `<title>` -> first `<h1>` -> hostname.
2. `og:description` -> `twitter:description` -> `<meta name="description">`.
3. `og:image` (resolve relative URLs against the final URL, after redirects) ->
   `twitter:image` -> `<link rel="image_src">`.
4. `og:site_name` -> hostname.
5. Favicon: `<link rel="icon">` variants -> `/favicon.ico`.

Rules that avoid the usual bugs:

- Parse the **final** URL after redirects, and resolve every relative asset against it.
- Read only the `<head>`: stop parsing once `</head>` is seen or a byte cap is hit
  (we cap the response body at 512 KB, see section 6).
- Decode HTML entities once; store text, never raw HTML.
- Trim and hard-cap stored strings (title 300, description 1000) so a hostile page cannot
  bloat the database.

### 3.3 Library choice

`cheerio` is a small server-side HTML parser with a jQuery-like API and no browser
dependency, which is enough for `<meta>` extraction. Heavier "metascraper"-style stacks pull
in dozens of per-site rules; for a 5-day build the fallback chain above is more predictable
and easier to explain in a code review.

### 3.4 Preview images

Remote images are **proxied** through our own endpoint (`/api/v1/preview?u=...`) rather than
hot-linked, for three reasons: the destination cannot set cookies or track the visitor
through our pages, mixed content and hotlink protection stop being our problem, and the
proxy becomes the single place where outbound requests are validated (same SSRF guard as
the metadata fetcher). The proxy only returns image content types, caps size, and never
follows a redirect to a non-public address.

## 4. Measuring visits

### 4.1 Where a click is counted

A visit is recorded on the **redirect handler**, before the `302`, in the same request.
Two write strategies were considered:

| Strategy | Pros | Cons |
| --- | --- | --- |
| Write a row to `clicks` synchronously, then redirect | Simple, no data loss, no queue | Adds one INSERT to the redirect latency budget |
| Queue the event, aggregate later | Fastest redirect | Needs a queue and a worker; loses events if the worker is down |

We chose the synchronous insert plus **pre-aggregated daily counters** (`link_daily_stats`),
updated with an atomic upsert. Dashboards read the aggregate table, so charts stay fast as
the click table grows. The raw `clicks` table keeps the detail needed for per-link drill-down
and is the source for recomputing aggregates.

### 4.2 Redirect status codes

- `302 Found` (temporary) is correct here: the destination can change, and browsers/CDNs must
  not cache the mapping. A `301` would let a browser remember an old destination after the
  user edits the link.
- `Cache-Control: no-store` on the redirect response, so analytics stay accurate.

### 4.3 Unique visitors without storing personal data

A raw IP is personal data and a liability. The established cookieless pattern is a
**daily-salted hash**:

```
visitor_hash = sha256(daily_salt || link_id || ip || user_agent)[0..32]
```

The salt rotates daily and is stored server-side, so the same visitor cannot be linked
across days, and the IP is consumed, never persisted. This is the approach documented by
privacy-focused analytics vendors and in tutorials for counting unique visitors in
Postgres. ([truestat](https://docs.truestat.io/privacy/how-visitors-are-counted),
[sitepoint](https://www.sitepoint.com/count-unique-visitors-without-cookies-tutorial/))

Consequences we accept and document in the UI:

- Unique counts are per-day, so a visitor who returns tomorrow counts twice (expected).
- No cross-site profiles, no fingerprinting, no third-party pixels.

### 4.4 Bots

Requests are flagged (`is_bot`) from the user agent and excluded from the default chart.
Shlink does the same and reports it as a feature; without it, previews and crawlers dominate
the numbers. ([shlink.io/features](https://shlink.io/features/))

### 4.5 Dimensions stored per click

Country/region/city come from the platform's edge geo headers (`x-vercel-ip-country` etc.)
with a graceful fallback to `unknown` in local development. Device class, browser family and
OS are derived from the user agent at write time; the raw UA string is not kept.
Referrer is reduced to its **host** (plus full URL when same-origin) to avoid storing query
strings that may carry tokens.

## 5. Detecting broken links

### 5.1 HEAD first, GET as fallback

`HEAD` is the cheap probe, but a meaningful share of servers answer `HEAD` differently from
`GET` (405/403/501, or a different status). The common, working recipe is: try `HEAD`, and on
those responses retry with a ranged `GET` (`Range: bytes=0-1024`) and close the body
immediately. ([HEAD vs GET for link checking](https://dev.to/linkbruno/head-vs-get-for-link-checking-head-is-faster-and-it-lies-more-than-youd-think-2fmd),
[broken-links](https://github.com/ksanyok/broken-links))

### 5.2 What counts as broken

| Result | Classification |
| --- | --- |
| 2xx | `HEALTHY` |
| 3xx chain ending in 2xx | `HEALTHY`, with `finalUrl` recorded (destination moved) |
| 3xx loop, or more than `FETCH_MAX_REDIRECTS` hops | `BROKEN` (`TOO_MANY_REDIRECTS`) |
| 404 / 410 | `BROKEN` |
| 401 / 403 | `BLOCKED` (reachable, but refuses us; not the user's fault) |
| 429 | `RATE_LIMITED`, retried with backoff |
| 5xx | `BROKEN` after one retry |
| timeout / DNS failure / TLS failure | `UNREACHABLE` |

Redirects are followed **manually**, one hop at a time, re-validating the target against the
SSRF policy on every hop (see section 6.4). `HEAD` is never used to follow a redirect blindly.

### 5.3 Scheduling

- A link is checked on creation, and on demand ("Check now" in the UI).
- Every active link is re-checked on a schedule by a background job: newest links first,
  at most N per run, with exponential backoff for hosts that keep failing.
- Alerts: a link that flips from `HEALTHY` to `BROKEN` raises an in-app notification
  (and an email if SMTP is configured).

**Free-tier constraint that shaped this:** Vercel Hobby cron jobs may only run **once per
day** ("Hobby accounts are limited to cron jobs that run once per day", and more frequent
expressions fail the deployment), with +-59 min scheduling precision.
([Vercel cron usage](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing))
So the scheduled sweep is a daily cron, and the UI offers manual checks; the job is written
so the same endpoint can be called more often by any external scheduler if the project moves
to a paid plan or to Cloudflare.

## 6. Security risks of processing external URLs

This is the risk area the brief singles out, and the one with the best public evidence.

### 6.1 The class of bug

Any feature that fetches a URL a user supplies is a server-side request forgery (SSRF)
surface: the server makes a request with **its own** network position. OWASP frames the two
cases as "the application can only reach identified, trusted applications" (allowlist
possible) and "the application can reach any external address" (allowlist impossible).
LinkScope is firmly in the second case, because users may submit any public URL.
([OWASP SSRF Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html))

### 6.2 Published incidents in exactly this feature

- **Basecamp, HackerOne #3445890 (Dec 2025).** `/unfurl_link` fetched any URL for OpenGraph
  data; the private-network guard blocked RFC1918/loopback but **not link-local**, so
  `169.254.0.0/16` (cloud metadata) and `fe80::/10` were reachable. The report notes the
  guard's `private_ip?` omitted `link_local?`, and that the fetch then issued the request to
  the link-local host. Triaged and fixed. ([report](https://hackerone.com/reports/3445890))
- **Trilium (GHSA-8h94-9q2r-jhqp, May 2026).** Link preview SSRF **via DNS rebinding after
  hostname validation**: the hostname was resolved and validated, then the HTTP client
  resolved it again and connected to a different address. The advisory also shows the same
  bypass through **redirect targets** and **favicon fetching**, and its fix is to "connect to
  a validated IP while preserving the original Host header and TLS SNI".
  ([advisory](https://github.com/TriliumNext/Trilium/security/advisories/GHSA-8h94-9q2r-jhqp))
- **Known/Idno (GHSA-fcrh-fqxh-6fx6, Mar 2026).** Unauthenticated SSRF through the URL
  unfurl endpoint, driven by a logic error in the API authentication flow.
  ([advisory](https://github.com/idno/idno/security/advisories/GHSA-fcrh-fqxh-6fx6))
- **Plane (CVE-2026-104977)** and **Link Preview JS (CVE-2026-61704)** are further SSRF
  entries in link-unfurling components, which shows the bug keeps recurring in the exact
  feature we are building. ([CVE-2026-61704](https://www.cve.org/CVERecord?id=CVE-2026-61704),
  [Rapid7](https://www.rapid7.com/db/vulnerabilities/cve-2026-104977/))

### 6.3 What the OWASP cheat sheet requires in our case

Paraphrased from the cheat sheet's "Case 2" guidance, which applies when the allowlist
approach is impossible:

1. Validate the **URL** strictly: allowed schemes (`http`/`https` only), no embedded
   credentials, sane port allowlist, length cap, normalised before comparison.
2. Resolve the hostname to **all** A and AAAA records and check each address against a
   blocked-range policy.
3. **Bind the connection to a validated IP**: a second, unchecked DNS lookup between
   validation and connection defeats the check ("Domain allowlisting alone does not prevent
   DNS rebinding. Validate the resolved destination IP addresses ... then ensure the HTTP client
   connects only to validated addresses").
4. **Disable automatic redirect following** and re-apply the policy on every hop, because an
   allowed host can redirect to a blocked one.
5. Do not forward the user's URL components blindly: rebuild the request from validated parts.
6. Apply the same policy to retries and fallbacks.
7. Treat the cloud metadata endpoints as a hard deny: AWS `169.254.169.254` and
   `fd00:ec2::254`, GCP `metadata.google.internal`, Azure `169.254.169.254`.
8. **Normalise before comparing**: an IPv4-mapped IPv6 address (`::ffff:169.254.169.254`) or
   a NAT64 address (`64:ff9b::a9fe:a9fe`) reaches the same host and slips past a check that
   only matches IPv4 strings.
9. Treat resolver failures and empty answers as findings, not as "public".

Additional context on DNS rebinding as an attack class: the OWASP WSTG describes how a page
on an attacker domain can re-resolve to a private address between checks
([WSTG](https://wstg.owasp.org/latest/15-Client-side/19-DNS_Rebinding/)); a practical write-up
of the same defence ("resolve once, validate, pin the address for the connection") is the
`safeFetch` pattern ([blog.uniauth.id](https://blog.uniauth.id/dns-rebinding-safe-http-client)).

### 6.4 The design we will implement

```
user URL
   |
   +- 1. syntax: scheme http/https, <=2048 chars, no userinfo, port in {80,443,8443} or default
   +- 2. hostname: reject literals that are IPs unless the IP is public and allowed
   +- 3. DNS: resolve A + AAAA (dns.lookup all:true) -> classify every address
   |        blocked: 0.0.0.0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12,
   |                 192.0.0/24, 192.0.2/24, 192.168/16, 198.18/15, 198.51.100/24,
   |                 203.0.113/24, 224/4, 240/4, 255.255.255.255,
   |                 ::1, ::, fc00::/7, fe80::/10, ff00::/8, 2001:db8::/32,
   |                 64:ff9b::/96 (NAT64), ::ffff:0:0/96 (IPv4-mapped)
   +- 4. connect: custom undici Agent `connect.lookup` returns ONLY the validated
   |        address -> Host header and TLS SNI keep the original hostname
   +- 5. request: GET, no cookies, no auth, UA "LinkScopeBot/1.0", Accept text/html
   +- 6. limits: 5s timeout, 512 KB body cap, redirects followed manually (<=3),
   |        every hop re-enters step 1-4
   +- 7. parse: cheerio, text only, no script execution, output strings capped
```

Everything in that pipeline lives in one module (`src/lib/safe-fetch.ts`) so it can be unit
tested in isolation and reviewed once, and every other feature (metadata, health checks,
image proxy) calls it instead of `fetch`.

### 6.5 The rest of the threat model

| Threat | Vector | Mitigation |
| --- | --- | --- |
| SSRF (above) | metadata/health fetch | the pipeline in 6.4 |
| Stored XSS via metadata | a page's `og:title` contains HTML/JS | store text, escape on render, never `dangerouslySetInnerHTML`; CSP |
| Open redirect abuse / phishing | attacker shortens a malicious URL to hide it | link preview shows the destination host prominently; report flow; admin blocklist; `noindex` on redirects |
| DoS through the fetcher | many links to slow hosts | per-user rate limits, fetch timeout, concurrency cap in the job runner |
| Resource exhaustion | huge HTML bodies, decompression bombs | byte caps, content-type checks, no decompression of unknown encodings |
| Analytics poisoning | bots inflating click counts | bot flagging, daily-salted dedupe, no public click API |
| Session theft | XSS, leaked cookie | httpOnly + Secure + SameSite=Lax, opaque tokens hashed at rest, rotation on login, revoke-all |
| Credential stuffing | login endpoint | rate limit per IP and per account, uniform error messages, per-user-salted hashing |
| Enumeration | signup/reset endpoints | generic "if that address exists, we sent a link" responses |
| Slug squatting / collisions | short code generation | random 7-char base62 + unique constraint + retry loop; reserved words list |
| Data loss | accidental delete | soft delete (`deletedAt`) + admin restore |

## 7. Auth and session decisions (research inputs)

- **Password storage:** a memory-hard, per-user-salted hash. Argon2id is the modern default;
  bcrypt (cost >= 12) is acceptable and has no native build step, which matters on serverless.
  Node's built-in `crypto.scrypt` is a zero-dependency fallback with the same properties.
- **Session model:** an opaque random token in an httpOnly cookie, stored **hashed** in the
  database, beats a self-contained JWT for this product: logout, "sign out everywhere",
  admin suspension and role changes take effect immediately, and there is no key-rotation
  problem. JWTs would only pay off for stateless horizontal scale we do not need.
- **Password reset:** single-use token, 32 random bytes, stored hashed, 30-minute expiry,
  invalidated on use and on password change; the response never reveals whether an account
  exists.
- **CSRF:** the cookie is `SameSite=Lax`, mutations are JSON-only `POST/PATCH/DELETE` with an
  `Origin` check; no cross-site form posts are accepted.

## 8. Platform limits that constrain the architecture

| Limit | Value | Consequence for LinkScope |
| --- | --- | --- |
| Vercel Hobby deployments | 100 per day, 1 concurrent build | batch commits; a single push deploys once ([Vercel limits](https://vercel.com/docs/limits)) |
| Vercel Hobby cron | once per day, +-59 min | daily health sweep + manual "check now" ([docs](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)) |
| Vercel function duration | 300 s max (default and max on Hobby) | background job must process links in bounded batches |
| Vercel Hobby + Git orgs | cannot connect a Hobby project to an org-owned repo | personal repo it is |
| Neon free | 100 projects, 1 GB storage/project, 100 CU-hours/project/month, scale-to-zero after 5 min | fine for a demo; pooled connection string + `connection_limit=1` ([Neon FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)) |

## 9. Decisions this research produced

| # | Decision | Why |
| --- | --- | --- |
| R1 | Own redirect handler (`/s/:slug`) instead of a third-party shortener | analytics and health belong to us; no vendor lock-in |
| R2 | `302` + `no-store`, never `301` | editable destinations must not be cached |
| R3 | Daily-salted visitor hash, no raw IPs | privacy by design, defensible in review |
| R4 | Aggregated daily stats table alongside raw clicks | fast dashboards without losing detail |
| R5 | `HEAD` then ranged `GET` fallback | many servers lie on `HEAD` |
| R6 | Manual redirect following with per-hop SSRF revalidation | the documented bypass in real advisories |
| R7 | One hardened `safe-fetch` module for every outbound request | single reviewable boundary |
| R8 | Opaque DB-backed sessions over JWT | instant revocation, simpler threat model |
| R9 | Daily cron + on-demand checks | free-tier cron is once per day |
| R10 | Metadata from `og:` -> `twitter:` -> HTML fallbacks | most pages publish one of these; no per-site rules |

## 10. Sources

1. OWASP — Server Side Request Forgery Prevention Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
2. OWASP WSTG — Testing for DNS Rebinding — https://wstg.owasp.org/latest/15-Client-side/19-DNS_Rebinding/
3. HackerOne #3445890 — Basecamp link unfurling SSRF (link-local bypass) — https://hackerone.com/reports/3445890
4. Trilium advisory GHSA-8h94-9q2r-jhqp — link preview SSRF via DNS rebinding — https://github.com/TriliumNext/Trilium/security/advisories/GHSA-8h94-9q2r-jhqp
5. idno/idno advisory GHSA-fcrh-fqxh-6fx6 — unauthenticated SSRF via URL unfurl — https://github.com/idno/idno/security/advisories/GHSA-fcrh-fqxh-6fx6
6. CVE-2026-61704 — Link Preview JS — https://www.cve.org/CVERecord?id=CVE-2026-61704
7. Rapid7 — CVE-2026-104977 (Plane link unfurling SSRF) — https://www.rapid7.com/db/vulnerabilities/cve-2026-104977/
8. Open Graph protocol — https://ogp.me/
9. Bitly pricing — https://bitly.com/pages/pricing/
10. Dub — https://dub.co/ and pricing https://dub.co/pricing
11. Shlink features — https://shlink.io/features/
12. Short.io pricing — https://short.io/pricing
13. Vercel — Cron Jobs usage and pricing — https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing
14. Vercel — Limits — https://vercel.com/docs/limits
15. Neon — Free plan limits and quotas — https://neon.com/faqs/free-plan-limits-and-quotas
16. TrueStat — How visitors are counted (daily-salted hash) — https://docs.truestat.io/privacy/how-visitors-are-counted
17. SitePoint — Count unique visitors without cookies in Express and Postgres — https://www.sitepoint.com/count-unique-visitors-without-cookies-tutorial/
18. "HEAD vs GET for link checking" — https://dev.to/linkbruno/head-vs-get-for-link-checking-head-is-faster-and-it-lies-more-than-youd-think-2fmd
19. ksanyok/broken-links — HEAD with GET fallback, redirect following — https://github.com/ksanyok/broken-links
20. "Building a DNS-Rebinding-Safe HTTP Client" — https://blog.uniauth.id/dns-rebinding-safe-http-client

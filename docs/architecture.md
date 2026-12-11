# LinkScope — Architecture

## 1. Stack decision

The brief leaves the stack open and asks for the reasons. The team's existing experience is
Next.js + TypeScript + Prisma, and the challenge rewards a real backend and a real database,
so the decision starts from that baseline and then justifies each piece.

| Layer | Choice | Alternatives considered | Why this one |
| --- | --- | --- | --- |
| Framework | **Next.js 15 (App Router), React 19, TypeScript strict** | Vite + Express + React; SvelteKit; NestJS + separate SPA | One deployable unit, one language, server components for the dashboard shell, and route handlers give us a real REST API under `/api/v1`. A separate Express API doubles deploy, CORS and env plumbing for no scoring benefit. |
| Database | **PostgreSQL 15+ on Neon (free)** | Supabase Postgres; TiDB; SQLite; MongoDB | Relational shape (users -> links -> clicks) with real constraints, aggregates and indexes. Neon free gives serverless-friendly Postgres with branching, and Prisma's pooled/direct URL split works with it. SQLite cannot be shared by serverless functions. |
| ORM | **Prisma 6** | Drizzle; raw `pg`; Kysely | Type-safe client generated from one schema file, migrations as reviewable SQL, and an ERD we can hand to the docs. Drizzle is lighter but the team already knows Prisma and its migration workflow is easier to demonstrate. |
| Styling | **Tailwind CSS 4 + hand-written component primitives** | shadcn/ui copy-in components; MUI; Chakra | The brief forbids a copied template; hand-built primitives keep every component explainable. Tailwind keeps design tokens in one place, which is what dark/light needs. |
| Charts | **Recharts** | Chart.js; visx; ECharts | Declarative React components, responsive containers, no canvas lifecycle to manage. |
| Validation | **Zod** | Yup; io-ts; manual checks | One schema per endpoint, parsed at the boundary, types inferred from the schema so the handler cannot drift from the contract. |
| Auth | **Own session layer: `crypto.scrypt` hashes + opaque session tokens stored hashed** | Auth.js (NextAuth); Clerk; JWT-only; Lucia | See section 5. No third-party auth vendor, no template, full control, and revocation is a row update. |
| Outbound HTTP | **undici with a custom `connect.lookup` + manual redirects** | `fetch`; axios; got | The only client that lets us pin the validated IP at connect time, which is the difference between an SSRF check and an SSRF fix (docs/research.md 6.3). |
| HTML parsing | **cheerio** | metascraper; node-html-parser; regex | Server-side, jQuery-like, no browser, enough for `<meta>` extraction. |
| QR codes | **qrcode** (server-side SVG/PNG) | client-side `qrcode.react` | Generating on the server keeps the payload out of the client bundle and lets us cache the image. |
| Email | **nodemailer over SMTP, console transport in development** | Resend; SendGrid | Zero vendor account needed for the demo; any SMTP provider works in production. |
| Tests | **Vitest + Testing Library + a live-DB integration suite** | Jest; Playwright-only | Fast unit tests for the security-critical modules, integration tests against a real Postgres for the API. |
| Hosting | **Vercel (Hobby) + Neon** | Cloudflare Workers/Pages + D1; Render; Fly.io | Free, one push deploys, edge geo headers give us country without a GeoIP database, cron built in. |
| CI | **GitHub Actions: typecheck, lint, unit tests, prisma validate, build** | none | Every push proves the repo builds, which is also the deploy gate. |

### Why not a template

The brief forbids a project copied from a template. Nothing here is generated from a starter:
the schema, the API surface, the session layer, the fetch guard and the UI primitives are
written for this project, and the research document explains each decision they follow.

## 2. System overview

```mermaid
graph TB
  subgraph Client["Browser"]
    UI["Dashboard (React 19 / Server Components)"]
    Charts["Recharts panels"]
  end

  subgraph Edge["Vercel edge"]
    MW["middleware: auth + security headers"]
  end

  subgraph App["Next.js application"]
    RH["Route handlers /api/v1/*"]
    RD["Redirect handler /s/[slug]"]
    SC["Server components"]
    JOBS["Background jobs (cron + on-demand)"]
  end

  subgraph Core["Domain modules"]
    AUTH["auth: sessions, hashing, reset"]
    LINKS["links: CRUD, slugs, collections, tags"]
    INTEL["intelligence: metadata + health"]
    STATS["analytics: click ingest + aggregates"]
    ADMIN["admin: users, reports, audit"]
    SF["safe-fetch (SSRF-guarded outbound client)"]
  end

  DB[("PostgreSQL (Neon)<br/>users, links, clicks, stats, jobs")]
  MAIL["SMTP provider"]

  UI --> MW --> SC
  Charts --> RH
  MW --> RH
  RH --> AUTH
  RH --> LINKS
  RH --> INTEL
  RH --> STATS
  RH --> ADMIN
  RD --> STATS
  RD --> DB
  SC --> DB
  JOBS --> INTEL
  AUTH --> DB
  LINKS --> DB
  STATS --> DB
  ADMIN --> DB
  INTEL --> SF --> Internet[("External websites")]
  AUTH --> MAIL
  INTEL --> MAIL
```

### Runtime boundaries

- **Public, unauthenticated:** `/s/[slug]` (redirect + click), `/login`, `/register`,
  `/forgot-password`, `/reset-password/[token]`, `/api/v1/health` (liveness).
- **Authenticated user:** `/dashboard/**`, `/api/v1/links/**`, `/api/v1/collections/**`,
  `/api/v1/tags/**`, `/api/v1/analytics/**`, `/api/v1/me/**`.
- **Admin only:** `/admin/**`, `/api/v1/admin/**`.
- **Machine:** `/api/cron/*` guarded by `Authorization: Bearer CRON_SECRET`.

## 3. Request flows

### 3.1 Creating a link

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as POST /api/v1/links
  participant V as Zod validation
  participant G as safe-fetch guard
  participant D as Postgres
  U->>A: url, title?, collectionId?, tags[]
  A->>V: parse body
  V-->>A: typed input or 422 with field errors
  A->>G: validate URL (scheme, host, DNS, IP policy)
  G-->>A: allowed (pinned addresses) or 400 blocked_reason
  A->>D: insert link (slug generated, unique retry)
  A->>G: fetch metadata with limits
  G-->>A: title/description/image/siteName or timeout
  A->>D: update link + link_check row
  A-->>U: 201 with the link
```

Metadata fetch failures never fail the create request: the link is saved with
`metadataStatus = PENDING|FAILED` and a retry action.

### 3.2 A click

```mermaid
sequenceDiagram
  participant V as Visitor
  participant R as GET /s/:slug
  participant D as Postgres
  V->>R: request (UA, referer, edge geo headers)
  R->>D: SELECT link WHERE slug AND deletedAt IS NULL
  D-->>R: link or null
  alt missing or paused
    R-->>V: 404 page, no click recorded
  else active
    R->>R: visitor_hash = sha256(daily_salt, linkId, ip, ua)
    R->>D: INSERT click + UPSERT link_daily_stats
    R-->>V: 302 Location: destination, Cache-Control: no-store
  end
```

The click insert and the counter upsert run in one transaction; a failure to record the click
must not block the redirect, so the redirect is issued even if the write throws (logged, and
the aggregate is recomputable from raw clicks).

### 3.3 Health sweep

```mermaid
sequenceDiagram
  participant C as Vercel Cron (daily)
  participant J as POST /api/cron/health
  participant Q as Postgres
  participant G as safe-fetch
  C->>J: Authorization: Bearer CRON_SECRET
  J->>Q: SELECT links due for a check (batch, oldest first)
  loop each link, concurrency 5
    J->>G: HEAD then GET fallback, 5s timeout
    G-->>J: status, finalUrl, timing
    J->>Q: INSERT link_check + UPDATE link health
  end
  J->>Q: raise notifications for HEALTHY -> BROKEN flips
  J-->>C: checked, broken, durationMs
```

## 4. Code layout

```
src/
  app/
    (public)/           landing, login, register, forgot/reset password
    (dashboard)/        authenticated shell: overview, links, collections, analytics, settings
    admin/              admin shell: users, links, reports, activity
    s/[slug]/route.ts   redirect + click recording
    api/v1/             REST endpoints (links, collections, tags, analytics, me, admin)
    api/cron/           health sweep, aggregate rollup
  components/
    ui/                 primitives (button, input, dialog, table, toast, skeleton...)
    charts/             recharts wrappers
    links/              link card, preview, health badge, QR dialog
  lib/
    db.ts               Prisma client singleton (pooled URL)
    auth/               session, password, tokens, guards
    safe-fetch.ts       SSRF-guarded outbound client (the security boundary)
    metadata.ts         og/twitter/html extraction on top of safe-fetch
    health.ts           link check classification
    analytics.ts        click ingest, visitor hash, aggregates
    slugs.ts            short-code generation + reserved words
    rate-limit.ts       Postgres fixed-window limiter
    validation/         Zod schemas shared by API and forms
    mail.ts             SMTP transport with console fallback
  types/                shared DTO types
prisma/
  schema.prisma
  migrations/
tests/
  unit/                 safe-fetch, slugs, health classification, password hashing
  integration/          API against a real Postgres
```

Rules the team follows: route handlers stay thin (parse, authorize, call a domain module,
serialise); domain modules never import React; `safe-fetch` is the only module allowed to
call the network.

## 5. Authentication and session design

**Registration.** Email + password (min 10 chars, checked against a small common-password
list), name optional. Password hashed with `crypto.scrypt(password, salt, 64)` using a
16-byte random salt, stored as `scrypt$N$r$p$salt$hash` so parameters can be raised later
without breaking old hashes. The first registered account is promoted to `ADMIN` only through
an env flag or a seed script, never by request payload.

**Login.** Compare with `crypto.timingSafeEqual`. On success: create a session row with a
32-byte random token, store `sha256(token)` only, set the cookie
`ls_session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=30d`. On password change
or reset, all sessions for that user are revoked.

**Session read.** `getSession()` (server-only) reads the cookie, hashes it, loads the session
and user in one query, checks `expiresAt` and `revokedAt`, and slides expiry forward at most
once per hour to avoid a write per request.

**Guards.** `requireUser()` and `requireAdmin()` in `lib/auth/guards.ts` throw typed errors
that the route wrapper turns into `401` / `403`. Middleware only redirects unauthenticated
page requests; API authorization is enforced in the handler (defence in depth, and middleware
cannot see the database).

**Forgot password.** Always answers `202` with the same message. If the account exists, a
single-use token (32 bytes, stored hashed, 30-minute expiry) is mailed as
`/reset-password/<token>`. Tokens are invalidated on use and on password change.

**Profile.** Name, avatar URL, timezone, default collection; email change requires the current
password and sends a confirmation to the new address.

## 6. Security architecture (defence in depth)

| Layer | Control |
| --- | --- |
| Transport | HTTPS only; HSTS in production; `Secure` cookies |
| Headers | CSP, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` |
| Input | Zod at every boundary; body size limit; unknown fields stripped |
| AuthN | scrypt hashes, opaque hashed session tokens, rotation, revoke-all |
| AuthZ | every query scoped by `userId`; admin routes check role server-side; no client-supplied ownership |
| Outbound | `safe-fetch` policy: scheme/port allowlist, DNS classification, IP pinning at connect, manual redirects, byte and time caps |
| Abuse | Postgres rate limiter on auth, create-link and redirect-miss paths; per-user quotas |
| Output | React escaping, no raw HTML, metadata sanitised to text, preview images proxied |
| Data | raw IPs never stored; visitor hashes daily-salted; soft delete; audit log for admin actions |
| Secrets | env vars only, `.env` git-ignored, `.env.example` documents shape not values |

## 7. Deployment topology

```mermaid
graph LR
  Dev["push to main"] --> CI["GitHub Actions: typecheck, lint, test, build"]
  CI -->|green| Vercel["Vercel build and deploy"]
  Vercel --> Prod["linkscope.vercel.app"]
  Prod -->|pooled URL| Neon[("Neon Postgres")]
  Cron["Vercel Cron (daily)"] --> Prod
  Prod -->|migrate on build| Neon
```

- **Migrations** run in the build step against `DIRECT_URL` (`prisma migrate deploy`); the app
  connects with the pooled `DATABASE_URL`.
- **Secrets** live in Vercel project env vars: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`,
  `CRON_SECRET`, SMTP settings, `NEXT_PUBLIC_APP_URL`.
- **Health endpoints:** `GET /api/v1/health` returns status, db and version, and is used by
  uptime checks; cron endpoints are separate so a monitor can never trigger work.

## 8. Non-goals for this build

Named explicitly so scope stays honest:

- Custom domains for short links (one shared domain, path-prefixed `/s/`).
- Team workspaces / shared ownership; every link belongs to one user.
- Geo/device targeting, A/B rotation, affiliate payouts.
- Real-time streaming analytics; the dashboard refreshes on load.
- Mobile apps; the UI is responsive web only.

## 9. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Neon free compute suspends after 5 min idle | first request slow | pooled connection, retry on cold start, documented |
| Vercel Hobby deploy cap (100/day) | blocked deploys near deadline | batch commits, deploy from CI only on green main |
| Target sites answering 403 or 429 | wrong "broken" verdict | classify as BLOCKED or RATE_LIMITED, retry with backoff |
| Prisma cold-start latency | slow dashboard | aggregates precomputed, indexes on hot paths, no N+1 |
| Team parallel work on one schema | migration conflicts | one migration owner per day, schema changes in their own PR |

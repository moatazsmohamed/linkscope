# LinkScope

**Smart link intelligence: one place to save, shorten, check and measure the links you care about.**

LinkScope is not another URL shortener. It stores a link, extracts its metadata, gives it a
short URL and a QR code, watches whether the destination is still alive, and shows who clicked
it and when, with analytics that never store an IP address.

Built for the Software Team Challenge (12-17 December 2026).

**Live:** https://linkscope-beryl.vercel.app

## Status

| Day | Scope | State |
| --- | --- | --- |
| 1 | Research, architecture, database design, API contract, repo setup | done |
| 2 | Foundation: auth, sessions, app shell | done |
| 3 | Core: links, collections, tags, metadata, QR | done |
| 4 | Advanced: analytics, health checks, admin, tests | done |
| 5 | Deployment, docs, demo | done, live on Vercel + Neon |

## Live demo

The app runs on Vercel with a Neon Postgres database, seeded with 6 links and 90 days of
click history.

| | |
| --- | --- |
| URL | https://linkscope-beryl.vercel.app |
| Demo user | `demo@linkscope.dev` / `DemoUser123!` |
| Admin user | `admin@linkscope.dev` / `LinkScope-Admin-2026!` |

These are throwaway accounts for the challenge. Do not reuse the passwords anywhere else.

## Screenshots

All captured from the live deployment at 1440x900.

**Landing page (light)**
![Landing page in light theme](docs/screenshots/01-landing-light.png)

**Landing page (dark)**
![Landing page in dark theme](docs/screenshots/02-landing-dark.png)

**Dashboard overview**: totals, 30-day click chart, most clicked links, health alerts.
![Dashboard overview](docs/screenshots/03-dashboard-overview.png)

**Links**: search, filters, short URLs, health, favourite, edit.
![Links page](docs/screenshots/04-links.png)

**Collections**: links grouped, with counts and per-collection click totals.
![Collections page](docs/screenshots/05-collections.png)

**Analytics**: daily, weekly and monthly clicks, uniques, and breakdowns by country, device,
browser and referrer.
![Analytics page](docs/screenshots/06-analytics.png)

**Settings**: profile, password change, active sessions, sign out everywhere.
![Settings page](docs/screenshots/07-settings.png)

**Admin**: platform stats, user management, link monitoring.
![Admin page](docs/screenshots/08-admin.png)

The 90-second walkthrough script is in [docs/demo.md](docs/demo.md).

## Features

- **Accounts** — register, sign in, forgot/reset password, profile, session management,
  sign out everywhere, role-based access.
- **Link management** — add a link, get a short URL, edit the destination, archive, delete and
  restore, collections, tags, notes, favourites, search, filter and sort.
- **Link intelligence** — title, description, preview image, site name and favicon extracted
  from the page; HTTP status and health history; broken-link detection with an alert.
- **Analytics** — total links and clicks, unique visitors per day, top links, daily, weekly
  and monthly charts, and a breakdown by country, device, browser and referrer.
- **Admin** — user management, platform statistics, link monitoring, abuse reports, audit log.
- **QR codes** — every link, downloadable as SVG or PNG.
- **Dark and light themes**, responsive layout, keyboard-friendly forms, real loading, empty
  and error states.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 6 · PostgreSQL
(Neon) · Zod · Recharts · qrcode · Vitest · Vercel.

The reasoning behind each choice, including the alternatives that were rejected, is in
[docs/architecture.md](docs/architecture.md).

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/SUBMISSION.md](docs/SUBMISSION.md) | The challenge deliverables, where each one lives, and the verification evidence |
| [docs/research.md](docs/research.md) | Competitors, metadata extraction, click measurement, broken-link detection, SSRF threat model, sources |
| [docs/architecture.md](docs/architecture.md) | Stack decision, diagrams, request flows, auth design, security layers, deployment |
| [docs/schema.md](docs/schema.md) | ERD, table-by-model, invariants, index rationale, migrations |
| [docs/api.md](docs/api.md) | REST API v1 contract: envelopes, errors, every endpoint |
| [docs/team-plan.md](docs/team-plan.md) | Roles, daily gates, issue map, definition of done |
| [docs/testing.md](docs/testing.md) | What is tested, how CI runs it, what is not covered |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Neon, Vercel, cron, seed and post-deploy verification |
| [docs/demo.md](docs/demo.md) | Demo script: what to open, in what order, and what it proves |

## Project structure

```
src/
  app/
    (public)/        landing page and auth screens
    (dashboard)/     authenticated app: overview, links, collections, analytics, settings
    admin/           admin dashboard
    s/[slug]/        the redirect handler (records the click, then 302s)
    api/v1/          REST API
    api/cron/        background jobs (health sweep, rollups)
  components/        UI primitives, charts, link components
  lib/               auth, db, safe-fetch, metadata, health, analytics, slugs, mail
prisma/              schema and migrations
tests/               unit and integration tests
docs/                the documents above
```

## Getting started

```bash
npm install
cp .env.example .env      # fill DATABASE_URL, DIRECT_URL, AUTH_SECRET, CRON_SECRET
npx prisma migrate dev
npx prisma db seed
npm run dev               # http://localhost:3000
```

Demo accounts created by the seed:

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@linkscope.dev | LinkScope-Admin-2026! |
| User | demo@linkscope.dev | DemoUser123! |

These exist only in the seeded demo database; change or remove them before any real use.

## Scripts

| Command | What it does |
| --- | --- |
| npm run dev | development server |
| npm run build | production build |
| npm start | run the production build |
| npm run lint | ESLint |
| npm run typecheck | TypeScript, no emit |
| npm test | unit tests (Vitest) |
| npm run test:integration | API tests against a real Postgres |
| npm run db:migrate | apply migrations |
| npm run db:seed | seed demo data |

## Tests and CI

**169 unit tests in 15 files**, **22 integration tests in 4 files** against a real Postgres,
and an 18-check end-to-end smoke script. GitHub Actions runs the whole thing on every push
to `main` and every pull request: a Postgres 16 service container, `prisma migrate deploy`,
typecheck, lint, the Vitest suite, a production build, the seed, then the smoke script
against `next start`. What each suite covers, and what is deliberately not covered, is in
[docs/testing.md](docs/testing.md).

## Security notes

- Every outbound request to a user-supplied URL goes through `src/lib/safe-fetch.ts`: scheme
  and port allowlist, DNS resolution of A and AAAA records, blocked private, loopback,
  link-local, CGNAT, multicast and cloud-metadata ranges (including IPv4-mapped and NAT64
  forms), the validated IP pinned at connect time to defeat DNS rebinding, manual redirect
  following with per-hop revalidation, a 5-second timeout and a 512 KB body cap.
- No raw IP addresses are stored. Visitor identity is a daily-salted hash.
- Sessions are opaque tokens, stored hashed, revocable server-side.

Details and sources: [docs/research.md](docs/research.md).

## License

Private project. All rights reserved.

## Known limitations

- The deployment is a single Vercel project promoted by hand, not a git-linked pipeline:
  merging to `main` does not publish, a deploy is run on request. That is deliberate for the
  challenge, and the first thing to change for real use.
- The scheduled health sweep runs once a day because that is the Hobby plan's limit;
  the "Check" button on each link covers the rest.
- Browser-level UI tests are not in the suite yet; the API is covered end to end.

## Architecture at a glance

```
Browser -> Next.js App Router -> route handlers -> domain modules -> Prisma -> Postgres
                |                                      |
                +-> /s/[slug] redirect -> click record  +-> safe-fetch -> external sites
```

`safe-fetch` is the only module allowed to make an outbound request, and every URL the
user supplies passes through it before any network call.

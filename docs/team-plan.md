# LinkScope — Team Plan (5 days)

Deadline: **17 December 2026**. Start: 12 December 2026. Five working days, one deliverable
per day, one review gate per day.

## 1. How the work is split

Five roles, each owning a slice of the codebase end to end. This is a **planning model, not a
roster**: the roles are how the work was cut into owned areas, daily deliverables and review
gates, and one person carried all five slices through the five days. The table below records
who is accountable for each slice, not a list of teammates.

| Role | Owns (code paths) | Delivers | Load |
| --- | --- | --- | --- |
| **Lead / Backend** | `src/app/api/**`, `src/lib/auth/**`, `src/lib/safe-fetch.ts` | API contract, auth, session, security review, merge authority | 100% |
| **Frontend** | `src/app/(dashboard)/**`, `src/components/**` | Dashboard shell, link CRUD UI, forms, empty/loading/error states, dark/light | 100% |
| **Data / API** | `prisma/**`, `src/lib/analytics.ts`, `src/lib/health.ts` | Schema, migrations, seed, analytics queries, health classification | 100% |
| **QA / Testing** | `tests/**`, `.github/workflows/ci.yml` | Unit and integration tests, bug reports, testing report, regression pass | 100% |
| **Docs / Design** | `docs/**`, `README.md`, screenshots | Design tokens and screens, docs, API docs, screenshots, demo script | 80% |

Accountability:

| Role | Accountable | Status in this build |
| --- | --- | --- |
| Lead / Backend | Moataz Mohamed (project lead) | held by the lead: API contract, auth, security review, merge authority |
| Frontend | Moataz Mohamed | planned slice, delivered by the lead |
| Data / API | Moataz Mohamed | planned slice, delivered by the lead |
| QA / Testing | Moataz Mohamed | planned slice, delivered by the lead |
| Docs / Design | Moataz Mohamed | planned slice, delivered by the lead |

If the plan is handed to a real team, the four non-lead rows are the slots to fill: each one
is a directory boundary, a daily gate and a review responsibility, so a new owner can take a
slice without touching anyone else's files. Nothing in the build depends on a name that is
not written here.

**Rules that keep five people out of each other's way**

1. One owner per directory. A change outside your directory needs the owner's review.
2. One migration owner per day (Data/API). Schema changes land as their own PR, never mixed
   with feature code.
3. The API contract in docs/api.md is frozen on Day 1. A change needs a note in the PR and a
   heads-up in the group, because the frontend is built against it.
4. safe-fetch is changed only by the Lead, with a test that proves the blocked ranges.
5. Nothing merges to main without a green CI run and one approving review.

## 2. Branch and commit workflow

- main is protected: no direct pushes, PR required, CI must pass.
- Branches: feat/<area>-<short>, fix/<area>-<short>, docs/<topic>.
- Commit style: conventional prefixes (feat, fix, docs, test, chore), a subject under 72
  characters, and a body that says why when the change is not obvious.
- One logical change per commit. A review reads the diff of the commit, not the whole PR.
- The PR template asks for what changed, how it was tested, screenshots for UI, and the
  issue it closes.

## 3. Day by day

### Day 1 — Research and planning (12 Dec)

| Owner | Task | Output |
| --- | --- | --- |
| Lead | Competitor and technical research | docs/research.md |
| Lead | Stack decision, diagrams, flows | docs/architecture.md |
| Data/API | Data model | prisma/schema.prisma, docs/schema.md |
| Lead | API contract | docs/api.md |
| Lead | Repo, issues, CI skeleton | GitHub issues, workflow file |
| All | Read the four docs before Day 2 starts | - |

Gate: the four documents are merged and whoever takes a slice can explain the SSRF policy
before touching code.

### Day 2 — Foundation (13 Dec)

| Owner | Task |
| --- | --- |
| Lead | Next.js scaffold, env handling, Prisma client, migration 001, session layer |
| Lead | /api/v1/auth/* (register, login, logout, logout-all, forgot, reset) |
| Frontend | Design tokens, dark/light switch, app shell (sidebar, topbar), auth pages |
| Frontend | Form primitives, toast, empty, loading and error states |
| Data/API | Seed script with demo users and links |
| QA | CI green: typecheck, lint, unit tests, prisma validate, build |

Gate: register, log in, log out and reset a password against the real database.

### Day 3 — Core links (14 Dec)

| Owner | Task |
| --- | --- |
| Lead | safe-fetch, metadata extraction, health check on create |
| Lead | /api/v1/links CRUD, search, filter, sort, pagination |
| Data/API | Collections and tags endpoints, slug generation and collision retry |
| Frontend | Links list, create and edit dialogs, filters, link card with preview |
| Frontend | Collections page, tag chips, QR dialog |
| QA | Integration tests for links CRUD and the SSRF guard |

Gate: a link can be created, edited, searched, tagged and deleted from the UI.

### Day 4 — Advanced (15 Dec)

| Owner | Task |
| --- | --- |
| Lead | Click recording on /s/:slug, visitor hashing, daily aggregates |
| Data/API | Analytics queries and rollup job, health sweep endpoint |
| Frontend | Analytics dashboard with charts, per-link analytics page |
| Frontend | Admin dashboard: users, links, reports, activity |
| QA | Rate-limit tests, health classification tests, responsive pass |

Gate: charts show real clicks from a real redirect; the admin can suspend a user.

### Day 5 — Finalisation (16-17 Dec)

| Owner | Task |
| --- | --- |
| Lead | Code review pass, security review, deploy to Vercel and Neon, cron setup |
| QA | Full regression, testing report (docs/testing.md), bug fixes |
| Docs | README, API docs, screenshots, demo script and recording |
| All | Rehearse the demo, confirm every claim in the docs is true |

Gate: live URL works, demo account works, every documented feature is functional.

## 4. Issue map

| Day | Issues |
| --- | --- |
| 1 | research, architecture, schema, API contract, repo setup, CI skeleton |
| 2 | scaffold, prisma migrate, session layer, auth endpoints, auth UI, app shell, seed, CI |
| 3 | safe-fetch, metadata, links API, collections API, tags API, links UI, QR, SSRF tests |
| 4 | click tracking, analytics API, analytics UI, health sweep, admin API, admin UI, rate limits |
| 5 | deployment, cron, testing report, README and API docs, screenshots, demo video |

## 5. Definition of done

A feature is done when:

1. It works against the real database, not a mock.
2. The endpoint has a Zod schema and returns the documented envelope.
3. There is at least one test covering the happy path and one covering the failure path.
4. The UI has loading, empty and error states.
5. It is documented in docs/api.md or the README if it is user-facing.
6. It is deployed and reachable on the live URL.

## 6. Daily rhythm

- Morning: 15-minute sync, each owner states what they will close today.
- Midday: PRs up for review, CI green.
- Evening: gate check against the day's deliverable, issues closed or re-scoped, one summary
  message in the group with what shipped and what slipped.
- Anyone blocked for more than 30 minutes says so immediately; the lead reassigns.

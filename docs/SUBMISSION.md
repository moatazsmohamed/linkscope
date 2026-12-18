# Submission: LinkScope

One page to hand to the evaluator: the deliverables, where each one lives, and the evidence
that it works.

Challenge: Software Team Challenge, Software Development Team.
Build window: 12 to 17 December 2026. Live since 12 December 2026.

## 1. The deliverables

| # | Deliverable | Where |
| --- | --- | --- |
| 1 | Live website | <https://linkscope-beryl.vercel.app> |
| 2 | GitHub repository | <https://github.com/moatazsmohamed/linkscope> |
| 3 | Research document | [docs/research.md](research.md), competitors, metadata extraction, click measurement, broken links, SSRF threat model, every claim sourced |
| 4 | System architecture | [docs/architecture.md](architecture.md), stack decision with the alternatives that were rejected, request flows, auth design, security layers, deployment |
| 5 | Database schema | [docs/schema.md](schema.md) with the ERD and index rationale; the source of truth is [prisma/schema.prisma](../prisma/schema.prisma) |
| 6 | API documentation | [docs/api.md](api.md), the REST v1 contract: envelopes, error codes, every endpoint, and a table of what is not in this build |
| 7 | UI/UX screenshots | [docs/screenshots/](screenshots/), eight screens captured from the live deployment at 1440x900, light and dark |
| 8 | Testing report | [docs/testing.md](testing.md), what each suite covers, what is deliberately not covered, and how CI runs it |
| 9 | Team contributions | [docs/team-plan.md](team-plan.md), the five roles, the code paths each one owns, and the daily gates |

The challenge also asks for a short demo video. It is not part of this submission; the
walkthrough script and the order of screens are in [docs/demo.md](demo.md).

Supporting documents: [README](../README.md), [deployment guide](DEPLOYMENT.md),
[contributing](../CONTRIBUTING.md).

## 2. Demo accounts

The seeded demo and admin accounts are created by `prisma/seed.ts`. Their
emails and passwords are deliberately not published here: the seed reads
`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` and `SEED_DEMO_EMAIL` /
`SEED_DEMO_PASSWORD` from the environment, and the credentials are shared
privately with the judges.
The demo user owns seven links across three collections with roughly 90 days of click history,
so every chart has real data behind it. The admin account is the only one with the `ADMIN`
role; `/admin` answers `403` for every other account.

These are throwaway accounts on seeded demo data. Do not reuse the passwords anywhere else.
The admin account can see every account on the deployment, so its password must be rotated
before the deployment is used for anything real.

## 3. Verification evidence

Every line below was run against the live deployment and the repository on 16 December 2026.

| Check | Result |
| --- | --- |
| `GET /api/v1/health` | `200 {"status":"ok","db":"ok"}` |
| `POST /api/v1/auth/login` with the demo account | `200`, session cookie issued |
| `GET /api/v1/me` with that session | `200`, 7 links, 1866 clicks |
| `GET /api/v1/analytics/overview?range=30d` | `200`, 548 clicks, 387 unique visitors in 30 days |
| `GET /api/v1/admin/stats` as the demo user | `403`, role check holds |
| `GET /api/v1/admin/stats` as the admin | `200`, 4 users, 7 links, 1866 clicks |
| `GET /api/cron/health` without the secret | `401` |
| `GET /api/cron/rollup` without the secret | `401` |
| Last health sweep recorded in the database | 14 December 2026, 03:01 UTC |
| CI, latest run on `main` (41aebd4) | green, 2m 11s, 24 runs on the repository |

Test totals from the same tree: **169 unit tests in 15 files**, **22 integration tests in 4 files**
against a real Postgres, and an **18-check end-to-end smoke script**. Details in
[testing.md](testing.md).

## 4. Run it locally

```bash
git clone https://github.com/moatazsmohamed/linkscope.git
cd linkscope
npm install
cp .env.example .env          # fill DATABASE_URL, DIRECT_URL, AUTH_SECRET, CRON_SECRET
npx prisma migrate dev
npx prisma db seed
npm run dev                   # http://localhost:3000
```

`npm test` runs the unit suite with no database, `npm run test:integration` needs a Postgres
`DATABASE_URL`, and `npm run test:e2e <url>` drives a running deployment.

## 5. What this build does not include

The build is deliberately smaller than the API document was at the start. `docs/api.md` ends
with a table of the endpoints that were planned and dropped (email verification, import and
export, a preview proxy, an `Idempotency-Key` header), each with the reason. The README lists
the three known limitations of the deployment itself: it is promoted by hand rather than by a
git pipeline, the free plan runs the health sweep once a day, and there are no browser-level UI
tests yet.

## 6. Repository access

The repository is private. The owner grants evaluator access when the submission is sent.

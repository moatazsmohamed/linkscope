# Testing report

## How the suite runs

| Layer | Command | Environment |
| --- | --- | --- |
| Unit | `npm run test:unit` | Node, no database, no network |
| Integration | `npm run test:integration` | a real Postgres (`DATABASE_URL`) |
| End-to-end | `npm run test:e2e http://localhost:3000` | a running server + database |

CI (`.github/workflows/ci.yml`) starts a Postgres 16 service container, runs
`prisma migrate deploy`, then typecheck, lint, `npm test` (the whole Vitest suite, unit and
integration), build, seed, and finally the end-to-end smoke script against `next start`. A
red run blocks the deploy.

Current totals: **169 unit tests in 15 files**, **22 integration tests in 4 files**,
**18 end-to-end checks**.

## What is covered

### Unit tests

`tests/unit/safe-fetch.test.ts` covers the security boundary:

- accepts a normal https URL; rejects `ftp`, `file`, `javascript` schemes
- rejects embedded credentials, disallowed ports, URLs longer than 2048 characters
- rejects `metadata.google.internal` and `localhost`
- blocks 39 non-public addresses: `0.0.0.0`, `10/8`, `100.64/10`, `127/8`,
  `169.254.169.254`, `172.16/12`, `192.168/16`, `198.18/15`, multicast, broadcast,
  `::1`, `::`, `fc00::/7`, `fe80::/10`, `ff02::/8`, `2001:db8::/32`,
  `::ffff:169.254.169.254` (IPv4-mapped), `64:ff9b::a9fe:a9fe` (NAT64), `2002:7f00:1::` (6to4),
  `64:ff9b:1::/48` (local-use NAT64), `100::/64` (discard), `2001::/32` (Teredo), `2001:2::/48`
  (benchmarking), `2001:10::/28` and `2001:20::/28` (ORCHID), `3fff::/20` (documentation),
  `5f00::/16` (segment routing), `fec0::/10` (deprecated site-local)
- allows `8.8.8.8`, `1.1.1.1`, `93.184.216.34`, `2606:4700:4700::1111`,
  `2001:4860:4860::8888`, `2a00:1450:4001:81b::200e`, `64:ff9b::808:808`
- refuses a literal private address before any network call, and refuses
  `http://10.0.0.5/` end to end with reason `private_address`
- the pinned-address lookup answers both shapes Node can ask for: one address, and the
  array `autoSelectFamily` asks for with `all: true` (a regression test connects through a
  local server, because answering the array form with a bare string fails every outbound
  request with `ERR_INVALID_IP_ADDRESS` before a packet is sent)
- timeouts: a resolver that never answers gives up as `dns_failure`, a server that never
  answers gives up as `timeout` inside the whole-request budget, and a spent budget is
  refused before connecting

`tests/unit/metadata.test.ts` runs extraction against a local server and pins the documented
fallback chain: Open Graph beats the Twitter card, which beats `<title>`, which beats `<h1>`
(an empty `<title>` no longer wins over the heading); relative image, icon and canonical URLs
resolve against the final URL; a page with no icon falls back to `/favicon.ico`; a non-HTML
response yields no fields; the status is recorded; and every field is trimmed to the length
the API promises. That last test caught a real off-by-two: the truncation slice produced 302
characters for a 300 character field.

`tests/unit/cron.test.ts` drives both cron route handlers with a mocked database: no
`Authorization` header is refused, a wrong secret is refused without touching the database,
the `GET` Vercel's scheduler sends returns 200, a manual `POST` still works, a link that just
broke produces one notification and one email, an already-broken link produces none, and one
link that cannot be checked does not stop the sweep.

`tests/unit/analytics.test.ts` covers user-agent parsing (desktop, iPhone, Android tablet,
Edge-before-Chrome, Slack and Googlebot previews, a missing user agent treated as a bot) and
the visitor hash (stable within a day, different per link, rolled over at midnight UTC, never
containing the address).

`tests/unit/http.test.ts` covers the response envelopes, the error mapping (ApiError keeps
its status, a Zod failure becomes 422 with field paths, an unexpected error becomes a 500
that does not echo the internal message), and pagination clamping.

`tests/unit/validation.test.ts` covers the Zod schemas the routes share: email normalisation,
password length, the twelve-tag cap, link states, hex colours, tag width and report types.

`tests/unit/stats.test.ts` covers range parsing, the timeseries filling days with no clicks,
and the overview's change percentage, including the divide-by-zero case.

`tests/unit/health.test.ts` covers the wording the dashboard shows: a 403 is named as a site
that blocks automated checks, a 429 as rate limiting, a 404 as a page that no longer exists,
and a raw technical message (an `ERR_INVALID_IP_ADDRESS`-style string) is kept in the detail
field while the row shows a plain sentence.

`tests/unit/slugs.test.ts`: 7-character url-safe codes, 500 samples without a
collision, custom-slug validation, reserved words, short-URL joining.

`tests/unit/password.test.ts`: scrypt round trip, different hashes for the same
password, malformed stored hashes rejected (this test caught a real bug: an empty
digest compared equal to an empty derivation), password policy messages.

`tests/unit/env.test.ts`: a fresh clone runs on the development defaults, and a production
start without a real `AUTH_SECRET` or `CRON_SECRET` refuses to boot instead of using the
values published in this repository.

`tests/unit/format.test.ts` pins the numbers and dates the dashboard prints (thousands
grouping, `17 Dec 2026`, `just now` / `5 min ago` / `3 h ago` / `5 d ago`, the absolute date
once a month has passed, `www.` dropped from hosts) and holds the wording table together:
every health status the row can render has a sentence, a healthy link gets none, and no note
leaks a raw `ERR_` or `EAI_AGAIN` string at the user.

`tests/unit/app-url.test.ts` fixes the order the base URL is resolved in, because short
links and reset emails are built from it: the explicit public URL wins and its trailing
slash is trimmed, then Vercel's production domain, then the preview deployment URL, then
`localhost:3000` on a fresh clone.

`tests/unit/mail.test.ts`: the reset email carries the link and the 30-minute deadline and
says what to do if it was not you; the broken-link email names the link, the address and
the status, and says `no response` when the site never answered; with no SMTP configured a
send logs what it would have sent instead of throwing.

`tests/unit/links-dto.test.ts`: the object a client receives keeps the short URL, the
counts and the favourite flag, flattens join rows into plain tags, sends an empty tag list
when there are none, and never carries the internal metadata error.

### Integration tests (real Postgres)

`tests/integration/links.test.ts` creates its own user and removes it afterwards:

- creates a link with a generated slug, cached domain and de-duplicated tags
- refuses `http://169.254.169.254/...` with `422 URL_NOT_ALLOWED`
- refuses a duplicate custom slug with `409`
- search finds a link by title, an update changes tags and favourite, a soft delete
  removes it from the list
- three clicks (two identical visitors plus one bot) produce `clickCount = 2`,
  `uniqueClickCount = 1`, a daily aggregate row and a 7-point timeseries
- password hashing round trip against the real column
- `enrichLink` stores a health classification even when the page cannot be read

`tests/integration/analytics.test.ts` proves the counting rules where they actually live, in
the database: the first visit is unique and the repeat is not, a bot is recorded but left out
of the click and unique totals, no row contains the address, the referrer is reduced to a
host and the UTM parameters survive, and the clicks roll into the daily aggregate the charts
read.

`tests/integration/rate-limit.test.ts` proves the limiter against Postgres: calls under the
limit count down, the call over it is refused with a `retryAfter`, two keys keep separate
windows, and pruning removes windows older than a day while leaving fresh ones alone.

`tests/integration/collections.test.ts` is the cross-tenant suite. It creates two users and
runs the real route handlers with the session swapped between them: a link cannot be filed
into another user's collection (`404`, and the link stays where it was), a collection cannot
be deleted with someone else's collection as its `reassignTo` (`404`, nothing moves and
nothing is soft-deleted), a collection cannot be reassigned into itself (`400`), moving links
to another of the user's own collections still works (`204`), and a collection's link count
ignores a row that points at it from another user. Four of these six fail against the code
before the fix, which is how the gap was found.

### End-to-end smoke (`tests/e2e/smoke.mjs`)

Registers an account, reads `/me`, creates a link, is refused a metadata URL, follows
`/s/:slug` (302 with `no-store`), sees the click in analytics, downloads a QR, logs out,
and gets `401` afterwards; an unknown slug returns `404`; the health endpoint reports the
database; and the cron endpoint answers `GET` with `401` instead of `405`, which is the check
that would have caught the scheduler calling a `POST`-only handler.

## What is not covered yet

| Gap | Why | Plan |
| --- | --- | --- |
| Browser-level UI tests | no Playwright budget in the 5-day window | add a three-scenario Playwright run if time allows |
| Live third-party metadata | targets are third-party and flaky | extraction is exercised through `enrichLink` on example.com; the fallback chain is unit tested against a local server |
| Load and concurrency | out of scope for the challenge | documented as a non-goal |
| Email delivery | no SMTP provider is configured on the deployment | the mail path is exercised with a stubbed transport |

## Manual checks during the build

- `npm run typecheck` and `npm run lint` clean on every commit
- `npm run build` produces every route without warnings
- the SSRF refusal is verified through the API, not only in unit tests
- the migration is generated from the schema and applied by CI on a fresh database
- the login rate limit was verified against the live deployment with a forged
  `X-Forwarded-For`: the header does not move the counter, because Vercel replaces it with
  the real client address

# Testing report

## How the suite runs

| Layer | Command | Environment |
| --- | --- | --- |
| Unit | `npm run test:unit` | Node, no database |
| Integration | `npm run test:integration` | a real Postgres (`DATABASE_URL`) |
| End-to-end | `npm run test:e2e http://localhost:3000` | a running server + database |

CI (`.github/workflows/ci.yml`) starts a Postgres 16 service container, runs
`prisma migrate deploy`, then typecheck, lint, unit tests, build, seed, and finally the
end-to-end smoke script against `next start`. A red run blocks the deploy.

## What is covered

### Unit tests (79 assertions)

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

`tests/unit/health.test.ts` covers the wording the dashboard shows: a 403 is named as a site
that blocks automated checks, a 429 as rate limiting, a 404 as a page that no longer exists,
and a raw technical message (an `ERR_INVALID_IP_ADDRESS`-style string) is kept in the detail
field while the row shows a plain sentence.

`tests/unit/slugs.test.ts`: 7-character url-safe codes, 500 samples without a
collision, custom-slug validation, reserved words, short-URL joining.

`tests/unit/password.test.ts`: scrypt round trip, different hashes for the same
password, malformed stored hashes rejected (this test caught a real bug: an empty
digest compared equal to an empty derivation), password policy messages.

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

### End-to-end smoke (`tests/e2e/smoke.mjs`)

Registers an account, reads `/me`, creates a link, is refused a metadata URL, follows
`/s/:slug` (302 with `no-store`), sees the click in analytics, downloads a QR, logs out,
and gets `401` afterwards; an unknown slug returns `404`.

## What is not covered yet

| Gap | Why | Plan |
| --- | --- | --- |
| Browser-level UI tests | no Playwright budget in the 5-day window | add a three-scenario Playwright run if time allows |
| Live third-party metadata | targets are third-party and flaky | extraction is exercised through `enrichLink` on example.com; the classifier is unit tested |
| Load and concurrency | out of scope for the challenge | documented as a non-goal |
| Screenshots | the app has not been deployed yet (publishing waits for approval) | capture after the first approved deploy |

## Manual checks during the build

- `npm run typecheck` and `npm run lint` clean on every commit
- `npm run build` produces every route without warnings
- the SSRF refusal is verified through the API, not only in unit tests
- the migration is generated from the schema and applied by CI on a fresh database

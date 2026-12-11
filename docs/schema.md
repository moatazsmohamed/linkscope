# LinkScope — Database Schema

Source of truth: [`prisma/schema.prisma`](../prisma/schema.prisma). This document explains the
model, the invariants the database enforces, and why the indexes exist.

## 1. Entity relationship diagram

```mermaid
erDiagram
  User ||--o{ Session : "has"
  User ||--o{ Token : "has"
  User ||--o{ Collection : "owns"
  User ||--o{ Link : "owns"
  User ||--o{ Tag : "owns"
  User ||--o{ Notification : "receives"
  User ||--o{ Report : "files"
  User ||--o{ AuditLog : "acts"
  Collection ||--o{ Link : "groups"
  Link ||--o{ LinkTag : "tagged with"
  Tag ||--o{ LinkTag : "labels"
  Link ||--o{ Click : "receives"
  Link ||--o{ LinkDailyStat : "aggregated into"
  Link ||--o{ LinkCheck : "checked by"
  Link ||--o{ Report : "reported in"
```

## 2. Tables

### User
Identity and role. `email` is unique and stored lower-cased by the application.
`passwordHash` holds `scrypt$N$r$p$salt$hash` so hashing parameters can be raised later
without invalidating existing passwords. `status` gates access (`SUSPENDED` blocks login and
API), `deletedAt` supports soft deletion for GDPR-style erasure requests after the grace
period. The first account is promoted to `ADMIN` by a seed script, never by the API.

### Session
One row per signed-in device. `tokenHash` is `sha256(cookie token)`; the raw token exists
only in the user's cookie. `revokedAt` implements "sign out everywhere" and is set on
password change/reset and on admin suspension. `lastSeenAt` is slid at most hourly.

### Token
Single-use, expiring tokens for `PASSWORD_RESET` and `EMAIL_VERIFY`. Stored hashed, with
`usedAt` marking consumption. Expired rows are pruned by the daily job.

### Collection
User-defined folder. `@@unique([userId, name])` stops duplicates; `deletedAt` keeps links
when a collection is removed (`onDelete: SetNull` on `Link.collectionId`).

### Tag / LinkTag
Free-form labels with a join table that carries `assignedAt`. Composite primary key
`@@id([linkId, tagId])` makes double-tagging impossible; `@@index([tagId])` supports
"all links with tag X".

### Link
The core entity. Notable columns:

| Column | Meaning |
| --- | --- |
| `slug` | globally unique short code, base62, 7 chars, reserved words rejected |
| `destination` | the URL the user submitted, normalised (lower-cased scheme/host, punycode) |
| `domain` | cached hostname, used for filtering and the admin blocklist |
| `title`, `description`, `imageUrl`, `faviconUrl`, `siteName` | extracted metadata, capped in length |
| `metadataStatus` / `metadataError` | `PENDING` -> `READY` or `FAILED` with a reason, so the UI can offer a retry |
| `health` / `healthReason` | latest classification (`HEALTHY`, `BROKEN`, `BLOCKED`, `RATE_LIMITED`, `UNREACHABLE`) |
| `lastStatusCode`, `lastResponseTimeMs`, `lastCheckedAt` | last probe result, shown as a badge |
| `nextCheckAt` | when the sweep should pick the link up again (backoff for repeated failures) |
| `consecutiveFailures` | drives exponential backoff and the "still broken" alert |
| `clickCount`, `uniqueClickCount` | denormalised totals for list views (recomputable from `Click`) |
| `deletedAt` | soft delete; redirects for soft-deleted links return 404 |

### Click
Append-only event log. `id` is a `BigInt` because this table grows fastest.
`visitorHash` is `sha256(daily_salt || linkId || ip || user_agent)` truncated, never the IP.
`isUnique` marks the first visit of that hash on that day for that link; `isBot` flags
crawler/preview traffic. Geo columns come from edge headers; `device`/`os`/`browser` are
derived from the UA at write time, and the raw UA is not stored.

### LinkDailyStat
Pre-aggregated counters keyed by `(linkId, date)`. The dashboard reads this table for every
chart; `Click` remains the source of truth and can rebuild it. `byCountry`, `byDevice` and
`byReferrer` are JSON maps of dimension -> count for the top values.

### LinkCheck
History of probes: method used, classification, status code, latency, final URL after
redirects, the redirect chain as JSON, and the error when the probe failed. Kept for the
per-link health timeline and for debugging "why did this flip to broken".

### Report
User-submitted abuse/broken-link reports. `status` moves `OPEN -> REVIEWING -> RESOLVED or
DISMISSED`; `resolvedById` and `resolutionNote` record the admin decision, and the matching
`AuditLog` row is written in the same transaction.

### AuditLog
Every admin mutation and every security-relevant user action (password change, session
revoke, link deletion). `actorType` distinguishes a human from a background job. `ipHash`
is the daily-salted hash, never the IP.

### Notification
In-app notifications: link went broken, link recovered, report resolved. `readAt` drives the
unread badge.

### Job
Durable queue used by background work (`METADATA_FETCH`, `HEALTH_CHECK`, `AGGREGATE_ROLLUP`).
Rows are claimed with `status = RUNNING` plus `lockedAt`, so two cron invocations cannot
process the same job. `attempts`/`maxAttempts` bound retries; `lastError` keeps the reason.

### RateLimit
Fixed-window counters keyed by `(key, windowStart)`, e.g. `login:ip:1.2.3.4:2026-12-12T10:05`.
Chosen over Redis to keep the stack on one free service; old windows are deleted by the
daily job.

### PlatformSetting
Small key/value table for operational switches: blocked domains, global fetch kill switch,
maintenance banner.

## 4. Invariants

1. Every `Link`, `Collection` and `Tag` row has a `userId`; no API path can read or write a
   row without that predicate.
2. `slug` is unique across the whole table, because the redirect route resolves by slug alone.
3. `Click` rows are never updated; corrections happen by inserting compensating rows and
   rebuilding `LinkDailyStat`.
4. Deleting a user cascades sessions, tokens, links, clicks, stats, checks, notifications and
   tags; reports and audit rows are kept with a null actor (`SetNull`) so history survives.
5. `Link.clickCount` is a cache. A scheduled reconciliation compares it with
   `LinkDailyStat` sums and logs a warning on drift.

## 5. Index rationale

| Index | Query it serves |
| --- | --- |
| Link(userId, createdAt desc) | dashboard list, newest first, cursor pagination |
| Link(userId, collectionId) | collection page |
| Link(userId, health) | broken-link filter and health counters |
| Link(nextCheckAt) | sweep picks the next batch without scanning the table |
| Link(domain) | admin blocklist lookup and same-site grouping |
| Click(linkId, occurredAt desc) | per-link drill-down and 7/30/90-day windows |
| Click(linkId, visitorHash, occurredAt) | unique-visitor check inside a day |
| LinkDailyStat(date) | platform-wide daily totals for the admin dashboard |
| LinkCheck(linkId, checkedAt desc) | health timeline for one link |
| Session(tokenHash) unique | every authenticated request |
| Session(expiresAt) | pruning expired sessions |
| Job(status, runAt) | worker claim query |
| Report(status, createdAt) | admin report queue |
| AuditLog(action, createdAt desc) | activity feed filtered by action |

## 6. Migration strategy

- `prisma migrate dev --name <change>` locally creates a reviewable SQL file under
  `prisma/migrations/`; that SQL is what gets reviewed in the PR, not the schema diff alone.
- Production runs `prisma migrate deploy` in the Vercel build step against `DIRECT_URL`.
- Destructive changes (dropping a column, narrowing a type) go through a two-step deploy:
  add the new shape and backfill, then remove the old one in a later commit. This keeps the
  previous deployment working while the migration runs.
- Seed data (`prisma/seed.ts`) creates a demo admin, a demo user, three collections, six
  links with metadata and 90 days of synthetic clicks, so the dashboard is never empty for a
  reviewer or a screenshot.

## 7. Representative queries

Top links for a user over the last 30 days, straight from the aggregate table:

```sql
SELECT l.id, l.slug, l.title, SUM(s.clicks) AS clicks, SUM(s.unique_visitors) AS uniques
FROM "LinkDailyStat" s
JOIN "Link" l ON l.id = s."linkId"
WHERE l."userId" = $1 AND l."deletedAt" IS NULL AND s.date >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY l.id
ORDER BY clicks DESC
LIMIT 10;
```

Unique-visitor check while recording a click (insert only when the hash is new that day):

```sql
INSERT INTO "Click" ("linkId", "visitorHash", "isUnique", "isBot", "occurredAt")
SELECT $1, $2, NOT EXISTS (
  SELECT 1 FROM "Click"
  WHERE "linkId" = $1 AND "visitorHash" = $2
    AND "occurredAt" >= date_trunc('day', now())
), $3, now();
```

Links due for a health check:

```sql
SELECT id, destination FROM "Link"
WHERE "deletedAt" IS NULL AND status = 'ACTIVE'
  AND ("nextCheckAt" IS NULL OR "nextCheckAt" <= now())
ORDER BY "nextCheckAt" NULLS FIRST
LIMIT 25;
```

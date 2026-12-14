# LinkScope — REST API v1

Base path: `/api/v1`. All requests and responses are JSON (`Content-Type: application/json`)
except the QR endpoint, which returns an image.

This document describes what the code in `src/app/api` actually does. Every row below was
checked against the handler it names; section 10 lists the endpoints from the original
contract that were **not** built, so nothing here is a promise the app does not keep.

## 1. Conventions

**Success envelope**

```json
{ "data": { }, "meta": { "requestId": "req_01H..." } }
```

**List envelope**

```json
{ "data": [ ], "meta": { "page": 1, "perPage": 20, "total": 134, "hasMore": true, "requestId": "req_..." } }
```

**Error envelope**

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "One or more fields are invalid.",
    "details": [{ "path": "url", "message": "Must be a public http(s) URL." }],
    "requestId": "req_01H..."
  }
}
```

**Status codes:** `200` ok, `201` created, `204` no content, `400` malformed request,
`401` not signed in, `403` wrong role or not the owner, `404` not found, `409` conflict
(duplicate slug, collection name or tag name), `422` validation failed or URL refused,
`429` rate limited (with `Retry-After` in the body), `500` unexpected.

**Auth:** session cookie `ls_session` (httpOnly, `sameSite=lax`, 30 days, sliding
`lastSeenAt`). The admin surface additionally requires `role = ADMIN`. The two cron
endpoints use `Authorization: Bearer <CRON_SECRET>` instead of a session.

**Pagination:** `?page=1&perPage=20` on list endpoints, `perPage` capped at 100. The links
list also takes `sort` (`createdAt`, `clicks`, `title`) and `order` (`asc`, `desc`).

**Rate limits** (fixed windows, stored in Postgres, counted per key):

| Endpoint | Limit |
| --- | --- |
| `POST /auth/login` | 10/hour per IP and 5/hour per email |
| `POST /auth/register` | 5/hour per IP |
| `POST /auth/forgot-password` | 5/hour per IP and 3/hour per email |
| `POST /auth/reset-password` | 10/hour per token prefix |
| `POST /links` | 30/hour per user |
| `POST /links/:id/check` | 6/minute per link |

## 2. Auth and account

| Method | Path | Auth | Body | Result |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | none | `{ name?, email, password }` | 201 user + session cookie |
| POST | `/auth/login` | none | `{ email, password }` | 200 user + session cookie |
| POST | `/auth/logout` | session | - | 204, cookie cleared, session revoked |
| POST | `/auth/logout-all` | session | - | 204, every session revoked |
| POST | `/auth/forgot-password` | none | `{ email }` | 200 always, same body, reset link mailed when the account exists |
| POST | `/auth/reset-password` | none | `{ token, password }` | 200, all sessions revoked |
| GET | `/me` | session | - | 200 profile + counts |
| PATCH | `/me` | session | `{ name?, avatarUrl?, timezone? }` | 200 profile |
| POST | `/me/password` | session | `{ currentPassword, newPassword }` | 200, other sessions revoked |
| GET | `/me/sessions` | session | - | 200 active sessions, `current` flags the caller |
| DELETE | `/me/sessions` | session | - | 204, every session revoked |

`email` is trimmed and lower-cased before it is stored or looked up. `password` is 10 to
200 characters; the reset token is 20 to 200 characters and expires after 30 minutes.
Login answers the same 401 for an unknown address and a wrong password, and spends the same
time doing it.

## 3. Links

| Method | Path | Body / query | Result |
| --- | --- | --- | --- |
| GET | `/links` | q, collectionId, tag, status, health, favorite, sort, order, page, perPage | list |
| POST | `/links` | url, title?, collectionId?, tags[], note?, slug? | 201 link (metadata and first health result inline) |
| GET | `/links/:id` | - | link with tags and collection |
| PATCH | `/links/:id` | title?, description?, collectionId?, note?, status?, isFavorite?, slug?, tags[] | updated link |
| DELETE | `/links/:id` | - | 204 soft delete |
| POST | `/links/:id/check` | - | 200 fresh health result (6/minute per link) |
| GET | `/links/:id/checks` | take (default 20, max 50) | check history, newest first |
| GET | `/links/:id/qr` | format=svg\|png, size=128..1024, dark, light | image |

Validation rules for `url`: http or https, at most 2048 characters, no embedded credentials,
port 80/443/8080/8443 only, hostname must resolve to a public address
(docs/research.md 6.4). A refused URL returns 422 with `code: "URL_NOT_ALLOWED"` and a
`details[0].reason` of `scheme`, `credentials`, `port`, `host`, `blocked_host`,
`private_address`, `dns_failure`, `timeout` or `too_long`.

Validation rules for a user-chosen `slug`: 3 to 32 characters, `[a-z0-9-_]`, not in the
reserved list (`api`, `admin`, `login`, `dashboard`, `s`, `static`, ...), unique. Without
one, a 7-character code is generated.

`collectionId` on `POST /links` and `PATCH /links/:id` must be one of the caller's own live
collections; anything else answers `404 NOT_FOUND` and the link is left untouched. `null`
unfiles the link.

## 4. Collections and tags

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/collections` | - | list with link counts |
| POST | `/collections` | name, description?, color?, icon? | 201, 409 on duplicate name |
| PATCH | `/collections/:id` | name?, description?, color?, icon? | 200 |
| DELETE | `/collections/:id` | `?reassignTo=<collectionId>` | 204, links moved or unassigned, never deleted |

`reassignTo` must be another of the caller's own live collections. An unknown or foreign id
answers `404` and nothing is deleted; the collection being deleted answers `400`. Link counts
on `GET /collections` are scoped to the caller, so a row that points at a collection from
another account cannot inflate it.
| GET | `/tags` | - | list with usage counts |
| POST | `/tags` | name, color? | 201, 409 on duplicate |
| PATCH | `/tags/:id` | name?, color? | 200 |
| DELETE | `/tags/:id` | - | 204, join rows removed |

## 5. Analytics

| Method | Path | Query | Result |
| --- | --- | --- | --- |
| GET | `/analytics/overview` | range=7d\|30d\|90d (default 30d) | links, broken, clicks, uniques, bots, previous window and change percentage |
| GET | `/analytics/timeseries` | range | one point per day: date, clicks, uniques |
| GET | `/analytics/top-links` | range, limit (default 5, max 20) | links by clicks with `share` |
| GET | `/analytics/breakdown` | dimension=country\|device\|browser\|os\|referrerHost, range | up to 8 values with counts |

Every endpoint is scoped to the session user. Bot traffic is counted separately and left out
of click and unique totals. No endpoint returns a visitor hash or an IP address: the hash is
salted with `AUTH_SECRET` and the current UTC day, so it cannot be followed across days.

## 6. Admin

| Method | Path | Body or query | Result |
| --- | --- | --- | --- |
| GET | `/admin/stats` | - | users, links, clicks, broken share, signups per day |
| PATCH | `/admin/users/:id` | role?, status? | 200, audit-logged, sessions revoked on suspend, self-suspend refused |
| POST | `/admin/links/:id/block` | reason (3..300) | 200, link paused, audit-logged |
| PATCH | `/admin/reports/:id` | status, resolutionNote? | 200, audit-logged |

## 7. Public and machine endpoints

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| GET | `/s/:slug` | none | 302 to the destination with the click recorded, `no-store`; 404 when the link is unknown, paused, deleted or expired |
| GET | `/api/v1/health` | none | status, db, uptime, latency; 503 when the database is down |
| GET or POST | `/api/cron/health` | Bearer `CRON_SECRET` | runs the health sweep for up to 20 due links, returns counts |
| GET or POST | `/api/cron/rollup` | Bearer `CRON_SECRET` | prunes expired sessions, reset tokens and rate-limit windows |

Vercel's cron scheduler invokes a job with `GET` and attaches the `CRON_SECRET` header
itself. The `POST` form exists so the same job can be run by hand:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://linkscope.vercel.app/api/cron/health
```

## 8. Example: create a link

```bash
curl -X POST https://linkscope-beryl.vercel.app/api/v1/links \
  -H 'Content-Type: application/json' \
  -H 'Cookie: ls_session=<token>' \
  -d '{"url":"https://nextjs.org/docs","tags":["docs"]}'
```

The response carries the generated slug and short URL, the extracted metadata, the first
health result and the tag list, so the UI can render the card without a second request.

## 9. Versioning

`/api/v1` is frozen for the challenge. Breaking changes go to `/api/v2`; additive fields may
appear in v1 at any time, and clients must ignore unknown fields.

## 10. In the original contract, not in this build

The API contract was frozen on day 1 and the five days did not cover all of it. These are
deliberately absent rather than half-built, and the UI does not call them:

| Planned | Why it is not here |
| --- | --- |
| `POST /auth/verify-email` | email verification needs a sending domain; the demo has no mail provider configured |
| `POST /links/:id/restore`, `POST /links/:id/refresh-metadata` | soft delete and metadata re-extraction exist in `src/lib/links.ts`; only the routes are missing |
| `POST /links/import`, `GET /links/export` | batch import and export were the first thing cut on day 4 |
| `GET /analytics/links/:id` | per-link analytics is shown on the link card, not as its own endpoint |
| `GET /admin/users`, `GET /admin/links`, `GET /admin/reports`, `GET /admin/activity` | the admin page reads these tables through server components; only the mutations are exposed as JSON |
| `GET/PATCH /admin/settings` | there is no platform settings model in the schema |
| `GET /api/v1/preview` | preview images are rendered from the stored `imageUrl`; no proxy was built |
| `Idempotency-Key` on POST | not implemented; duplicates are prevented by the unique slug and the create rate limit |

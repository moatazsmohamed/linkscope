# LinkScope — REST API v1

Base path: `/api/v1`. All requests and responses are JSON (`Content-Type: application/json`)
except the QR endpoints, which return an image.

## 1. Conventions

**Success envelope**

```json
{ "data": { }, "meta": { "requestId": "req_01H..." } }
```

**List envelope**

```json
{ "data": [ ], "meta": { "page": 1, "perPage": 20, "total": 134, "hasMore": true } }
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

**Status codes:** `200` ok, `201` created, `204` no content, `400` malformed, `401` not
signed in, `403` wrong role or not the owner, `404` not found, `409` conflict (duplicate
slug/collection name), `422` validation failed, `429` rate limited (with `Retry-After`),
`500` unexpected.

**Auth:** session cookie `ls_session`. The admin surface additionally requires
`role = ADMIN`. Cron endpoints use `Authorization: Bearer <CRON_SECRET>` instead.

**Pagination:** `?page=1&perPage=20` (max 100) on lists, plus `?cursor=` on the links list for
stable infinite scroll ordered by `createdAt desc, id desc`.

**Idempotency:** `POST` endpoints accept an optional `Idempotency-Key` header; a repeated key
within 10 minutes returns the first response instead of creating a duplicate.

## 2. Auth

| Method | Path | Auth | Body | Result |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | none | `{ name?, email, password }` | 201 user + session cookie |
| POST | `/auth/login` | none | `{ email, password }` | 200 user + session cookie |
| POST | `/auth/logout` | session | - | 204, cookie cleared, session revoked |
| POST | `/auth/logout-all` | session | - | 204, every session revoked |
| POST | `/auth/forgot-password` | none | `{ email }` | 202 always, same body |
| POST | `/auth/reset-password` | none | `{ token, password }` | 200, all sessions revoked |
| POST | `/auth/verify-email` | none | `{ token }` | 200 |
| GET | `/me` | session | - | 200 profile + counts |
| PATCH | `/me` | session | `{ name?, avatarUrl?, timezone? }` | 200 |
| POST | `/me/password` | session | `{ currentPassword, newPassword }` | 200, other sessions revoked |
| DELETE | `/me` | session | `{ password }` | 202 scheduled deletion |
| GET | `/me/sessions` | session | - | 200 active sessions |

Rate limits: login 10/hour per IP and 5/hour per email; register 5/hour per IP;
forgot-password 3/hour per email. Every limit returns 429 with `Retry-After`.

## 3. Links

| Method | Path | Body / query | Result |
| --- | --- | --- | --- |
| GET | /links | q, collectionId, tag, status, health, favorite, sort, order, page, perPage, cursor | list |
| POST | /links | url, title?, collectionId?, tags[], note? | 201 link (metadata inline or PENDING) |
| GET | /links/:id | - | link with tags, collection, health |
| PATCH | /links/:id | title?, description?, collectionId?, note?, status?, isFavorite?, slug? | updated link |
| DELETE | /links/:id | - | 204 soft delete |
| POST | /links/:id/restore | - | 200 |
| POST | /links/:id/check | - | 200 fresh health result (1/min per link) |
| POST | /links/:id/refresh-metadata | - | 200 re-extracted metadata |
| GET | /links/:id/checks | page, perPage | check history |
| GET | /links/:id/qr | format=svg or png, size=256 or 512 | image |
| POST | /links/import | links[] (max 100) | 202 batch result |
| GET | /links/export | format=json or csv | file download |

Validation rules for `url`: http or https, length <= 2048, no embedded credentials, hostname
must resolve to a public address (docs/research.md 6.4). A blocked URL returns 422 with
`code: "URL_NOT_ALLOWED"` and a `reason` of `private_address`, `scheme`, `port` or
`blocked_host`.

Validation rules for a user-chosen `slug`: 4-32 chars, `[a-z0-9-_]`, not in the reserved list
(`api`, `admin`, `login`, `dashboard`, `s`, `static`, ...), unique.

## 4. Collections and tags

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | /collections | - | list with link counts |
| POST | /collections | name, description?, color?, icon? | 201, 409 on duplicate name |
| PATCH | /collections/:id | name?, description?, color?, icon?, isFavorite? | 200 |
| DELETE | /collections/:id | reassignTo query param | 204, links kept or moved |
| GET | /tags | - | list with usage counts |
| POST | /tags | name, color? | 201, 409 on duplicate |
| PATCH | /tags/:id | name?, color? | 200 |
| DELETE | /tags/:id | - | 204, join rows removed |

## 5. Analytics

| Method | Path | Query | Result |
| --- | --- | --- | --- |
| GET | /analytics/overview | range=7d,30d,90d or from+to | totals, uniques, bot share, delta vs previous period |
| GET | /analytics/timeseries | range, bucket=day,week,month | array of date, clicks, uniques |
| GET | /analytics/top-links | range, limit | top links by clicks with share |
| GET | /analytics/breakdown | dimension=country,device,browser,os,referrer, range | value counts |
| GET | /analytics/links/:id | range | one link: series, breakdowns, health timeline |

All analytics endpoints read `LinkDailyStat` and `Click`, are scoped to the session user, and
never expose raw visitor hashes.

## 6. Admin

| Method | Path | Body or query | Result |
| --- | --- | --- | --- |
| GET | /admin/stats | - | users, links, clicks, broken share, signups per day |
| GET | /admin/users | q, status, role, page | user list with counts |
| PATCH | /admin/users/:id | role?, status? | 200, audit-logged, sessions revoked on suspend |
| DELETE | /admin/users/:id | - | 204 soft delete |
| GET | /admin/links | q, health, domain, page | every link on the platform |
| POST | /admin/links/:id/block | reason | 200, link paused, domain optionally blocklisted |
| GET | /admin/reports | status, page | report queue |
| PATCH | /admin/reports/:id | status, resolutionNote | 200, audit-logged |
| GET | /admin/activity | action, actorId, page | audit log feed |
| GET | /admin/settings | - | platform switches |
| PATCH | /admin/settings | key, value | 200 |

## 7. Public and machine endpoints

| Method | Path | Auth | Result |
| --- | --- | --- | --- |
| GET | /s/:slug | none | 302 to destination, click recorded; 404 if unknown or paused |
| GET | /api/v1/health | none | status, db, version, uptime |
| POST | /api/cron/health | Bearer CRON_SECRET | runs the health sweep, returns counts |
| POST | /api/cron/rollup | Bearer CRON_SECRET | recomputes aggregates, prunes sessions and rate-limit windows |
| GET | /api/v1/preview | none, rate limited | proxied preview image for a validated public URL |

## 8. Example: create a link

```bash
curl -X POST https://linkscope.vercel.app/api/v1/links \
  -H 'Content-Type: application/json' \
  -H 'Cookie: ls_session=<token>' \
  -d '{"url":"https://nextjs.org/docs","tags":["docs"]}'
```

The response carries the generated slug and short URL, the extracted metadata, the health
result and the tag list, so the UI can render the card without a second request.

## 9. Versioning

/api/v1 is frozen for the challenge. Breaking changes go to /api/v2; additive fields may
appear in v1 at any time, and clients must ignore unknown fields.

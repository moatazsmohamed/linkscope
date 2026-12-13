# Deploying LinkScope

Everything here runs on free tiers. Nothing needs a card.

## 1. Database (Neon, free)

1. Create a project at neon.tech.
2. Copy the **pooled** connection string into `DATABASE_URL` (it contains `-pooler`).
3. Copy the **direct** connection string into `DIRECT_URL` (used by migrations).

Free plan limits: 1 GB storage per project, 100 CU-hours per month, compute suspends
after 5 minutes idle. ([Neon limits](https://neon.com/faqs/free-plan-limits-and-quotas))

## 2. Vercel project

```bash
npm i -g vercel
vercel link
vercel env add DATABASE_URL production
vercel env add DIRECT_URL production
vercel env add AUTH_SECRET production      # openssl rand -base64 32
vercel env add CRON_SECRET production      # openssl rand -hex 24
vercel env add NEXT_PUBLIC_APP_URL production   # https://<project>.vercel.app
vercel --prod
```

Migrations are applied before the first deploy and after every schema change:

```bash
DATABASE_URL="<direct url>" DIRECT_URL="<direct url>" npx prisma migrate deploy
```

The build itself only runs `prisma generate && next build`. Keeping migrations out of the
build means a database hiccup cannot block a deploy, and two concurrent builds cannot
fight over the migration advisory lock.

## 3. Cron

`vercel.json` registers two daily jobs (Hobby allows one run per day per job):

| Path | Schedule | What it does |
| --- | --- | --- |
| /api/cron/health | 0 3 * * * | checks up to 20 links that are due, records history, alerts on new breakage |
| /api/cron/rollup | 30 3 * * * | prunes expired sessions, reset tokens and rate-limit windows |

Both require `Authorization: Bearer $CRON_SECRET`; Vercel sends it automatically for its
own cron invocations when `CRON_SECRET` is set.

Vercel invokes a cron job with **GET**, so both handlers export `GET` (and `POST` for manual
runs). A `POST`-only handler answers `405` to the scheduler and the job silently never runs:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://<project>.vercel.app/api/cron/health   # expect 401
curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://<project>.vercel.app/api/cron/health | jq
```

## 4. Seed the demo data (recommended before the demo)

```bash
DATABASE_URL="<direct url>" npx prisma db seed
```

Creates `admin@linkscope.dev / AdminDemo123!` and `demo@linkscope.dev / DemoUser123!`
with six links and 90 days of clicks.

## 5. Verify after deploy

```bash
curl -s https://<project>.vercel.app/api/v1/health | jq
node tests/e2e/smoke.mjs https://<project>.vercel.app
```

The smoke script registers a throwaway account, creates a link, follows the redirect,
checks that the click reached analytics, refuses a metadata-address URL, and asserts that the
cron endpoint answers `GET` with `401` rather than `405`.

## 6. Email (optional)

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM` to send
password resets and broken-link alerts. With no SMTP configured the app logs the email
instead of sending it, which is fine for a demo.

## 7. Rollback

`vercel rollback <deployment-url>` returns to the previous deployment. Migrations are
additive by policy (docs/schema.md section 6), so a rollback does not need a database
revert.

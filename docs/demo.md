# Demo script

A 90-second walkthrough of the live deployment. Same order works in a recording or in person.

| Time | Screen | What to show | What it proves |
| --- | --- | --- | --- |
| 0:00 | `/` | The landing page, then flip the theme toggle | Public page, dark/light themes, no login needed |
| 0:10 | `/login` | Sign in as the demo user | Session auth, redirect to the dashboard |
| 0:20 | `/dashboard` | Totals, the 30-day click chart, most clicked links, the health card | Real data from the database, not fixtures |
| 0:35 | `/dashboard/links` | Search a term, filter by collection, copy a short URL | Search, filters, short links |
| 0:50 | `/dashboard/links` | Open a link's detail: metadata, QR, health history, tags, note | Metadata extraction, QR codes, health checks |
| 1:05 | `/s/<slug>` | Open a short link in a new tab, then come back to analytics | Click recording through the redirect |
| 1:15 | `/dashboard/analytics` | Daily/weekly/monthly chart, uniques, country and device breakdown | Aggregated analytics with no stored IPs |
| 1:30 | `/admin` | Sign in as the admin user, show users, links and platform stats | Role-based access, admin surface |

## What the demo accounts contain

- `demo@linkscope.dev` has 5 links across 3 collections, tags, notes, and roughly 90 days of
  click history, so the charts have something to draw.
- `admin@linkscope.dev` is the only account with the `ADMIN` role; the `/admin` page returns
  403 for everyone else.

Both are seeded throwaway accounts. The seed script is `prisma/seed.ts`.

## If you are recording it

1. Use a 1440x900 window so the layout matches the screenshots in the README.
2. Wait for the charts to finish animating before you move on, or the recording looks broken.
3. Keep the URL bar visible at least once so the live domain is on screen.
4. Do not sign out of the admin account on camera unless you plan to sign back in: the admin
   page is the last screen.

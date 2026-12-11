# Contributing to LinkScope

## Before you start

Read `docs/architecture.md` and `docs/api.md`. The API contract is frozen: if a task needs a
different shape, open an issue and say so before writing code.

## Workflow

1. Pick an open issue and assign yourself.
2. Branch from `main`: `feat/links-filter`, `fix/login-rate-limit`, `docs/api-examples`.
3. Commit in logical steps with conventional messages (`feat:`, `fix:`, `docs:`, `test:`,
   `chore:`). Explain the why in the body when it is not obvious.
4. Open a PR against `main`. Fill the template: what changed, how it was tested, screenshots
   for UI, `Closes #<issue>`.
5. CI must be green and one reviewer must approve before merge.
6. Squash only when the branch history is noise; otherwise keep the commits.

## Code rules

- TypeScript strict, no `any` in new code.
- Every API boundary parses its input with a Zod schema; no unvalidated body reaches Prisma.
- Every database query that returns user data filters by `userId` (or checks `role = ADMIN`).
- Components do not fetch with ad-hoc URLs; they call the typed client in `src/lib/api-client.ts`.
- No new dependency without a line in the PR explaining why the standard library or an
  existing dependency does not cover it.
- Do not touch `src/lib/safe-fetch.ts` without the lead's review and a test that proves the
  blocked ranges still hold.

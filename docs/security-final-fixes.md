# Final security fixes

## Runtime database role

Production startup checks membership in every tracker table owner role through PostgreSQL's `pg_has_role(..., 'MEMBER')`. This conservatively rejects direct ownership and owner-role memberships, including paths where privileges can be assumed through role switching. The PGlite regression grants a nonadministrative, non-inheriting runtime role membership in a nonadministrative tracker table owner role and verifies startup rejects it. The existing regression still accepts a restricted role with ordinary data access grants.

## Workspace rediscovery

A renewal conflict from the current identity triggers one session-change event for the shared renewal. The client invalidates pending renewal work, clears private queries and the expected workspace, then checks the browser's current session. The original private operation receives the conflict from renewal. A browser regression replaces the account cookies without notifying the open tab, removes the new access cookie, and attempts a write from the stale workspace. It verifies one fenced refresh conflict, one successful refresh during rediscovery, and no replay of the write.

The client bounds the server-derived access deadline by both monotonic and wall-clock elapsed time. The offline-resume check can lock private data when wall time advances while browser timers pause. The existing clock-skew regression exercises a device clock already ahead of the server when access is issued.

## Verification

Before the fixes, the database regression found that the owner-role member was accepted, the stale-write browser regression found that the tab remained on the old account, and the paused-timer regression found that the offline workspace remained visible.

- `pnpm exec vitest run apps/api/src/test/security.test.ts` passed all six tests using disposable PGlite.
- `pnpm --filter @tracker/web build` passed TypeScript and the Vite production build.
- `pnpm exec playwright test tests/e2e/session.spec.ts` passed all 18 desktop and mobile checks.

These checks used a disposable database and localhost browser server. The production Supabase role configuration and deployed Cloudflare Pages-to-Render path remain unverified.

# Access and refresh sessions

Login and registration return the same session shape as `GET /api/v1/auth/me`
and `POST /api/v1/auth/refresh`. The `expiresAt` field is the access JWT
expiration, at most 15 minutes after issue. The `refreshExpiresAt` field is
the session family's fixed expiration, at most seven days from login.
The refresh endpoint uses the application's Origin check and auth rate
limit. It returns 401 for absent, invalid, expired, or reused credentials.

The existing access cookie is accompanied by `__Host-tracker_refresh` on
HTTPS. Both cookies are host-only, HttpOnly, SameSite=Lax, and scoped to `/`.
Loopback HTTP development uses `tracker_dev_session` and
`tracker_dev_refresh`. Legacy 24-hour access JWTs require a fresh sign-in.

The refresh credential combines a session selector with 32 random bytes.
PostgreSQL persists a SHA-256 hash and a consumption timestamp. Rotation
locks the session row, consumes the current credential, and inserts its
replacement inside one transaction. Reuse of a consumed credential commits
family revocation before returning 401. An unknown secret for a real selector
leaves the family active. Logout clears both cookies and atomically revokes
every family identified by a valid access JWT or recognized refresh credential.
An optional `X-Workspace-Id` fences refresh and logout across account changes.
A recognized active credential for a different workspace returns
`409 SESSION_CHANGED` before rotating, revoking, or setting cookies.

## Files

- `packages/contracts/src/index.ts` defines the two expiration fields.
- `apps/api/src/modules/auth/service.ts` issues and verifies credentials and
  implements rotation, logout, and access enforcement.
- `apps/api/src/modules/auth/routes.ts` registers the refresh endpoint.
- `apps/api/src/db/schema.ts` and `apps/api/src/db/store.ts` enforce one active
  refresh token per session and implement transactional state changes.
- `apps/api/src/db/migrations/0001_refresh_tokens.sql` adds the refresh table
  with a cascading session foreign key, indexes, and an explicit public
  privilege revoke. The migration journal and schema snapshot include the new
  revision.
- `apps/api/src/modules/auth/refresh.test.ts`, `apps/api/src/test/api.test.ts`,
  and `apps/api/src/test/security.test.ts` exercise the HTTP contract against
  disposable PGlite.

## Deployment and verification

Apply the migration before starting the new API. The restricted runtime
database role needs SELECT, INSERT, and UPDATE on `tracker.refresh_tokens`
in addition to its existing grants. API readiness checks access to the new
table. The implementation work used disposable PGlite with the real
migration journal. The additive migration has also been applied to the configured
Supabase database; local readiness returned 200. No live test account was created.

- `pnpm --filter @tracker/api db:generate --name refresh_tokens` generated the
  additive migration. The public privilege revoke was added during review.
- `pnpm --filter @tracker/contracts build` and API and contracts type checks
  passed.
- Biome passed on the changed TypeScript files.
- The auth, API, and security suite passed all 28 tests after mixed-cookie
  logout was added.
- `pnpm test` passed all 65 tests across ten files, including both
  stale-workspace regressions.

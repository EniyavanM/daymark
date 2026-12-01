# Verification record

Verified on 2026-12-01 using Node 24.22.1 and pnpm 10.23.0 on Windows.

| Check                                             | Result             |
| ------------------------------------------------- | ------------------ |
| Biome formatting and recommended lint             | Passed             |
| Strict TypeScript checks                          | Passed             |
| Vitest contracts, PostgreSQL and edge proxy tests | 67 passed          |
| Production web and API build                      | Passed             |
| Playwright desktop Chromium                       | 21 passed          |
| Playwright mobile Chromium emulation              | 21 passed          |
| Dependency audit                                  | 0 findings         |
| Exact configured-secret scan of browser assets    | 9 files, 0 matches |

Browser tests exercise registration and existing-account login, task and food CRUD,
reload persistence, calendar history and popup selection, week totals, midnight,
cross-tab account changes, logout failures and retries, session expiry while
offline, persistent connection errors, manifest metadata and private cache exclusion.
The added journeys cover one refresh across concurrent tabs after access-cookie
expiry, unchanged family expiry, device clock skew, aborted old authentication,
stale private responses, workspace-fenced logout, and preserved logout intent on
retry/reload. Real browsers use the production web build and a disposable database.
Final regressions also cover a stale private write during switched-account access
expiry, safe rediscovery without replaying that write, and offline expiry when
wall time advances while browser timers pause. The production role gate rejects
membership in tracker table owner roles. Scoped final review found no remaining
actionable defects in the amended code.

Database tests apply and replay the real Drizzle migration journal on disposable
PGlite PostgreSQL instances. They verify password hashes, JWT-cookie flags, Origin
checks, session expiry/revocation, workspace isolation, rejected stale identities,
input/date boundaries, seven-day aggregation, readiness and API rate limiting.
Authentication tests also cover 15-minute JWT claims, hash-only refresh storage,
transactional single-use rotation, replay revocation, unknown token guesses,
seven-day absolute expiry, expired-access logout and mixed-credential revocation.
Edge tests exercise a mocked fetch boundary, body limits, private-header replacement,
redirect rejection, two separate Set-Cookie headers, no-store and upstream timeout.
PGlite verifies the SQL and transaction logic; it does not reproduce independent
networked PostgreSQL connections under load.

Screenshots under `docs/screenshots/` contain generated test accounts and entries.
The live Supabase Session pooler connection was verified on 2026-12-01 after the
user supplied local environment configuration. Supabase's CA was obtained from
the official dashboard's configured certificate URL and configured locally with
certificate and hostname verification enabled. The Drizzle migrations were applied
successfully; `/ready` returned 200. A sign-in request for deliberately nonexistent
credentials returned the expected 401 `INVALID_CREDENTIALS`, verifying the live
database-backed authentication path without creating a test account.
The additive `0001_refresh_tokens` migration was applied to the configured live
Supabase database. Local `/ready` and the web app returned 200, and refresh with
no credentials returned 401 `UNAUTHENTICATED` with `Cache-Control: no-store`.

The app runs at `http://127.0.0.1:5174`; its sign-in screen was visually confirmed.
Cloudflare Pages/Render deployment, GitHub CI execution, successful login using a user's real account,
and installation on a physical phone have not been verified.

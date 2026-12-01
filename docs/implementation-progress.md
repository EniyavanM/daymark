# Implementation ledger — plan: docs/superpowers/plans/2026-12-01-daily-tracker.md

Design approved by user on 2026-12-01. Native execution continues under the original
implementation authorization; no additional approval for the same work is needed.

Environment: Node 24.22.1; no existing Git repository or application. Use the named
workspace directly. Network package downloads require sandbox escalation.

Pre-flight: Task 1 contracts feed Tasks 2–4; request/response schema validation is
shared. Task 2 createApp accepts an injected store for real PostgreSQL test engines.
Task 3 static runtime feeds Task 5 production browser tests. No interface conflict.

Decision: Use PGlite for disposable tests and PostgreSQL for production — the same
SQL migration is exercised without requiring production credentials; external
Supabase connectivity still needs separate verification.

Task 1: complete — pnpm workspace installed; six contract/date tests pass and
contracts compile with strict TypeScript. Dependency versions pinned in lockfile.

Task 2: complete — twelve HTTP/PostgreSQL integration tests pass, including private
workspace CRUD, Origin rejection, cookie attributes, password hashes, expiry,
logout revocation and seven-day counts. Auth tests use the production cookie flags.

Task 3: complete — 1,330 source-pinned couplets imported with retained license;
two deterministic selection tests pass. Production server, migration runner and
static serving implemented. Supabase network/TLS requires external credentials.

Tasks 4–5: complete — production-build desktop and mobile journeys pass. Sandbox
local socket access is restricted; Playwright required escalated loopback access.
Official Chromium was installed for these tests.

Task 6: complete — fresh read-only whole-project review performed; significant
findings reproduced and corrected, with regression coverage described below.

## Review fixes

- Preserved the subscribed session query while removing private cache data; real
  browser registration, login and logout now update the visible screen.
- Added cross-tab account coordination and expected-workspace request guards;
  browser switching tests and server stale-identity rejection tests pass.
- Failed logout now locks the workspace across reload with a retry control.
- Session responses include authoritative expiry; cached private screens lock
  at expiry even offline. Connection failures no longer cause a retry loop.
- Hosted PostgreSQL connections verify TLS certificates in both development and
  production, with optional provider CA support. Configuration tests pass.
- Readiness probes application tables and rejects an unmigrated database.
- Consistent supported tracking dates are 1900–2100; historical lookbacks still
  work at the lower bound. Midnight behavior updates both selection and Today.
- Tests now apply the Drizzle migration journal and verify replay. Browser tests
  cover real login, popup-calendar selection and authenticated PWA cache exclusions.
- API rate limits exclude static/health routes. Disposable browser tests use
  separate higher limits; a dedicated integration test verifies production-style
  throttling. No security feature is disabled in the production configuration.

## Final verification

- `pnpm check`: passes with no lint or formatting diagnostics.
- `pnpm typecheck`: passes for packages, applications and test tooling.
- `pnpm test`: 28 tests pass against contracts and disposable PostgreSQL.
- `pnpm build`: produces the React app, Fastify runtime, manifest, icons and
  static-only service worker.
- `pnpm test:e2e`: 18 tests pass, nine desktop and nine mobile.
- Desktop and mobile dashboard screenshots inspected; no horizontal mobile overflow.

## External setup

No external service was provisioned or published. Supabase credentials, live TLS
connectivity, Render deployment and physical-device installation require the
user's configured environment. The normal app uses PostgreSQL; disposable preview
data is deliberately temporary. No Git repository existed, so no commit, push or
merge was performed. No review findings remained deferred at that checkpoint.

## Security upgrade and selected free deployment

The later user requirement replaces the original 24-hour session with 15-minute
access JWTs and rotating refresh credentials in fixed seven-day families. The
backend stores only hashes, commits replay revocation, and supports logout after
access expiry. The browser serializes renewal and preserves logout workspace
intent across reload. Review fixes added guards before stale-tab refresh/logout.

The selected deployment is now Cloudflare Pages static/PWA + Pages API Function +
Render Free Fastify + Supabase Free. The Function keeps cookie requests on one
origin, enforces body limits and no-store, and authenticates to Render with a
private secret and verified platform IP. Production requires this secret and a
restricted runtime database identity. Provider setup is in `docs/deployment.md`.

The refresh migration was applied to the existing Supabase database using the
user-configured migration login. Verified TLS remains enabled. Local `/ready`
returned 200, web returned 200, and cookie-free refresh returned 401/no-store.
No user data was read or live test account created for these checks.

Checkpoint verification: 66 Vitest tests and 30 Playwright checks passed; types,
lint, production builds and a zero-finding dependency audit were verified. The
exact browser asset scan found no configured secrets. Final review requested two
additional regressions: recovery from a switched expired account and rejection
of runtime membership in a tracker table owner role. The final fix wave and its
scoped review are tracked in `docs/security-final-fixes.md` and
`docs/security-review-final.md`. These records supersede earlier session and
deployment descriptions.

Final security checkpoint: both review findings and offline expiry after paused
timers are fixed and passed scoped re-review. The final full run passed 67 Vitest
tests, 34 Playwright checks (17 desktop and 17 mobile), strict types, production
build and Biome. Nine generated browser assets contained no configured secrets;
dependency audit reported zero advisories. No actionable review findings remain
open. Real provider deployment and restricted production role setup remain the
operator steps documented in the deployment guide.

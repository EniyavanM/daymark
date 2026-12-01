# Final security review

## Pages proxy specification and quality

The reviewed source meets the proxy requirements. It fixes the HTTPS destination, replaces internal identity headers, bounds forwarded body bytes, rejects redirects, and preserves each cookie separately. Both gateway errors and upstream responses carry no-store. Fastify authenticates the proxy and validates its client IP before using that address for rate limiting.

## Whole-change security and quality

Changes requested for two account and privilege boundaries.

- **P2 · Account recovery can repeatedly refresh against the old workspace.** At `apps/web/src/app/use-session.ts:143`, the session-changed handler calls retry while the prior workspace is still expected. When a resumed tab displays A and shares B’s expired access cookie and valid refresh cookie, the session lookup receives 401 and the fenced refresh receives 409. That dispatches another session-changed event during recovery. Clear the stale identity and cached private data before a single fresh session lookup. Never retry the originating mutation against B.
- **P2 · The production role check accepts membership in the table owner role.** At `apps/api/src/db/store.ts:44`, the ownership test compares only the login name. A runtime login with permission to assume a nonadministrative role that owns tracker tables passes both ownership and administrative-membership checks, despite having access to owner-level operations. Check effective membership in tracker table owner roles and cover this configuration in a role-gate regression test.

The access lifetime, fixed family expiration, stored refresh hashes, row lock and reuse revocation, workspace-fenced logout retry, CSRF checks and no-store headers are present in the reviewed source. Real PostgreSQL concurrency and the deployed Cloudflare Pages-to-Render path remain unverified.

## Scoped re-review after fixes

- **Workspace recovery — ADDRESSED.** A shared renewal emits one conflict notification. Recovery clears the old workspace and its cached data before looking up the current account. The original mutation receives the conflict and exits.
- **Database owner-role membership — ADDRESSED.** The production gate checks membership in each tracker table owner role, including indirect membership.
- **Expiry after device sleep — ADDRESSED.** The client now bounds the remaining access lifetime using elapsed wall time and monotonic time. A paused monotonic clock during sleep can no longer extend the offline deadline when wall time advances.

No new actionable findings emerged from these changes. The implementation report records six passing security tests and 18 passing desktop and mobile session checks. This re-review inspected the source without rerunning them. Real PostgreSQL concurrency, the deployed Supabase role configuration, and the live Cloudflare Pages-to-Render path remain unverified.

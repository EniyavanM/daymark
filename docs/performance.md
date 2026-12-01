# Smoother session checks

Focus and visibility events previously removed every private query and replaced
the dashboard with the opening screen before checking the session. Returning to
the tab could discard unfinished input and refetch entries, insights and Kurals.

Background checks now reuse a session checked within 30 seconds. Concurrent checks
share TanStack Query's in-flight session request. The dashboard stays mounted, and
queries remain cached when the workspace is unchanged. Account-change events,
logout and offline access expiry still clear private data. An actual account
change retires the old workspace before the new session is published. Manual
retry and expired access can force a fresh check.

After a successful access-token renewal, session lookup uses the returned session
instead of immediately making another identical GET request. Private mutations
retain their workspace fence and are not replayed into a switched account.

The chart was already lazy-loaded; this change does not alter chart loading,
hosting, database configuration or token lifetimes. It targets avoidable network
work and dashboard remounts, without claiming a measured production latency gain.

Regression coverage holds a background session request while sending a burst of
focus/visibility events. It verifies exactly one request and retention of an
unfinished task draft. The test failed against the original production build.

Verification: 67 Vitest tests and 36 Playwright checks passed, including both
desktop and mobile focus regressions, account isolation, renewal, offline expiry
and PWA private-cache exclusion. Strict types, lint and the production frontend
build passed. Existing server and Wrangler formatting was normalized so the
repository lint gate passes; their runtime behavior was unchanged.

## Checklist action feedback

Previously a checklist mutation waited for its write and then for both entries
and insights GET requests before releasing the controls. The UI showed the old
checkbox/list state during that entire interval.

Pending checkbox, add and delete actions now render immediately within their
checklist, with an explicit Saving status. On failure, the pending view disappears
and the confirmed list is restored; draft input and errors remain available.
Pending feedback never enters the shared cache, avoiding snapshot rollback races
between simultaneous task and food saves.

Successful responses update the exact user/date entries cache directly. In-flight
reads of that key are canceled first, and session/workspace checks prevent late
mutation responses from recreating private cache after logout or account changes.
Weekly insights refresh in the background without delaying the checklist.

Browser regressions hold writes in flight to verify immediate feedback and failed
save rollback, and count entries requests to verify that successful creation no
longer triggers an entries refetch. Reload verifies actual database persistence.
The checkbox and creation tests failed against the original build before the fix.

If another local application occupies the default test port, set
`TRACKER_TEST_PORT=4176` for Playwright and its disposable test server. Normal
development and production ports are unchanged.

# Daily productivity features

The user approved implementing all six proposed features, end-to-end tests, and
CI/CD rollout on 2026-12-02. No new dependencies or paid services are required.

- Carry-forward: choose a source date before the selected target date and select
  unfinished tasks. Copy names into the target, incomplete and without reminders.
  Preserve originals and completion history. Atomic operations and provenance keys
  prevent concurrent/repeated copying of the same source; equivalent names already
  in the destination are skipped. Maximum 100 selected tasks per request.
- Templates: save the selected day's task/food names as a named routine (maximum
  30 items, 20 routines per workspace); apply to any selected date. Applying resets
  completion/reminders and skips existing names and previously applied items.
  Templates persist with the account and can be deleted. No automatic scheduling.
- Focus: 25-minute task timer, pause/resume/reset and an optional 5-minute break.
  Use wall-clock deadlines to recover after a suspended tab. The timer is local,
  does not mark tasks complete, stops when its task disappears/completes, and is
  cleared on date/account changes. No claim of closed-app alarms or saved history.
- Progress calendar: show one month of daily counts with a completion colour and
  an explicit accessible percentage/count for each day. Empty days are distinct
  from zero completion. Clicking a day opens its checklist. Respect date bounds.
- Theme: system/light/dark, immediate and persisted as a non-private device
  preference. React to system theme changes in system mode. Include forms,
  checklists, calendars, chart surfaces, focus/error/disabled states.
- CSV: authenticated date-range export (up to 366 days, up to 10,000 rows) of task
  and food history. Stable chronological order, proper quoting, spreadsheet formula
  injection mitigation, UTF-8 Tamil support, and no-store responses. Reject larger
  exports explicitly instead of silently truncating them.

Use workspace-scoped API/store methods, Zod contracts, existing query identity
fences, and additive reviewed migrations before dependent code deploys. Templates
live in a bounded JSONB workspace column, so no extra table grants or service is
needed. Internal copy provenance is never included in public entry responses.
UI mutations fence other entry controls and refresh affected private queries.
Do not persist private task content or timer selections in browser storage.

The reviewed template payload limit is 64 KiB for POST /api/v1/templates in both
Fastify and Pages, covering the worst-case JSON escaping within the item limits.
All other request limits remain 16 KiB. Template quota failures use HTTP 422 so
they cannot be mistaken for an account-switch conflict.

Test authorization, duplicate/concurrent copy/apply, preserved history, invalid
ranges/limits, CSV safety, empty/error/offline states, timer clocks, theme changes,
responsive layouts, and account isolation. Retain old PWA entry response support.

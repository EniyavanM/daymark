# Checklist search and filters

Status: approved on 2026-12-02, including implementation, tests, and CI/CD rollout.
The user subsequently selected the recommended reminder option provided it adds
no paid service.

## Intent

Improve daily checklist use as task and food lists grow. The user requested
application improvements without selecting a specific feature. Search and
completion filters are the proposed first increment, not confirmed requirements.

## Approaches

- Search and completion filters: use entries already loaded for the selected
  date. Immediate feedback, no additional requests, schema changes, dependencies,
  or services. Recommended engineering choice for this increment.
- Recurring tasks and carrying unfinished tasks forward: reduce repetitive entry,
  but require decisions about scheduling, duplicates, date boundaries, and history.
  Defer until the user selects those behaviors.

## Proposed behavior

Each task and food checklist has its own search field and All / To do / Done
filters. Search ignores case and surrounding whitespace and combines with the
selected completion filter. All is the default. Search and filters change only
the visible rows; saved entries, completion totals, and charts retain their full
selected-day meaning.

Show a distinct no-matches state with a way to clear the search and filter.
Keep adding and editing available, preserve drafts while filtering, and explain
that a newly added entry may be hidden by the current filter. Switching dates
resets these controls, matching the current checklist remount behavior.

Use the existing components, design tokens, keyboard-accessible controls, and
optimistic mutation behavior. Do not persist search terms or filters outside
component state. Do not add offline writes, scheduling, priorities, bulk changes,
or new infrastructure in this increment, apart from the reminders below.

## Task reminders

Save an optional reminder timestamp with each task using the existing PostgreSQL
database. Users choose a date/time explicitly labeled in their device's local
time; the API stores UTC. Food entries do not accept reminder schedules. Add an
optional schedule/remove action to task rows. Completing or deleting a task
removes it from due reminders.

An authenticated, workspace-scoped due-reminder endpoint supplies an in-app
panel across selected dates. Check it roughly once per minute while the app is
visible and online, and after scheduling, completion, or dismissal. Dismissal
clears the schedule and persists. Never render the panel outside an authenticated
workspace. Explain that reminders appear inside Daymark while it is open; no
closed-app, OS push, email, SMS, paid scheduler, or extra service is included.

Apply the additive nullable-column migration before releasing dependent code.
Preserve existing rows and restrict scheduling and all reminder operations to the
authenticated workspace. Keep secrets and migration credentials out of CI logs.

Existing installed PWAs strictly validate entry responses. The new client opts
into reminder metadata with `Accept: application/vnd.daymark.entries-v2+json`;
entry responses without this opt-in retain their original fields. Other API
response shapes and security rules remain unchanged.

## Verification

Verify search and completion filters together, no-matches reset, unchanged totals,
draft preservation, date changes, and task/food independence on desktop and mobile.
Run repository lint, types, unit tests, production build, and browser tests before
reporting completion. Existing authentication and authorization checks remain
part of the regression suite.

# Checklist Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Deliver local checklist search/filters and persistent in-app task reminders, tested and deployed through existing CI/CD.

**Architecture:** Keep search/filter state local to each checklist. Extend entry contracts and PostgreSQL with a nullable reminder timestamp; use workspace-authorized routes and a visible-page polling panel. Use the existing UI and deployment topology.

**Tech Stack:** React, TypeScript, TanStack Query, Zod, Fastify, Drizzle, PostgreSQL, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-checklist-usability-design.md`

## Global Constraints

- No new dependency, paid service, background scheduler, or browser permission.
- Search and filters do not change saved data or daily/weekly totals.
- Reminders appear inside the authenticated app while open; times are selected in device time and stored in UTC.
- Apply only the additive reviewed migration before code rollout; retain existing data and runtime role restrictions.

## Review Focus

- Filtering during editing preserves the rename draft.
- Completion under a To do filter removes the row without changing total semantics.
- Date/account switches do not carry private drafts or reminder panels into another workspace.
- Reminder completion, deletion, dismissal, and save failures show authoritative server results.
- Empty reminder values clear schedules; malformed dates and another workspace's IDs fail safely.

### Task 1: Checklist search and completion filters

**Files:** `apps/web/src/features/daily-tracker/Checklist.tsx`, `apps/web/src/styles/index.css`, `tests/e2e/checklist-improvements.spec.ts`.

**Interfaces:** Consumes existing `Entry[]`; produces local visible rows without changing `EntryChange` or API interfaces.

- [x] Add browser tests for combined case-insensitive search and status filters, unchanged counts, separate food controls, draft preservation and date reset. Run before implementation; expect missing search controls.
- [x] Implement local search/filter controls, no-matches/reset state and active-filter add guidance. Keep editing draft state on filter changes.
- [x] Build and run the new browser tests on desktop/mobile; expect all passing. Commit the feature.

### Task 2: Persisted, authorized task reminders

**Files:** `packages/contracts/src/index.ts`, `apps/api/src/db/{schema,store}.ts`, reviewed Drizzle migrations, `apps/api/src/modules/entries/routes.ts`, `apps/api/src/modules/entries/reminders.test.ts`, `apps/web/src/lib/api.ts`, `apps/web/src/features/daily-tracker/{Checklist,TrackerPage,ReminderPanel}.tsx`, `tests/e2e/checklist-improvements.spec.ts`.

**Interfaces:** Add `Entry.reminderAt: string | null`, optional update `reminderAt`, `api.reminders(signal?)`, and authenticated `GET /api/v1/reminders` returning due incomplete task entries. Store timestamps as UTC and normalize database Dates at the store boundary. Existing create calls remain compatible.

- [x] Write integration tests for persistence/reload, due/future/completed/deleted schedules, clearing, invalid timestamps, food rejection, and cross-workspace authorization. Run and observe failures.
- [x] Add the nullable timestamp migration/schema, contract, store serialization and authorization-preserving routes. Verify integration tests pass.
- [x] Add browser tests for scheduling, removal, due panel across selected dates, dismissal, completing due items, save errors and account isolation. Run and observe missing reminder UI failures.
- [x] Implement the task-row reminder editor and due panel, UTC conversions, visible/online minute polling and query invalidation. Keep metadata out of service-worker caches and localStorage.
- [x] Run lint, types, full unit suite, production build and desktop/mobile browser suite. Commit working reminders and document the open-app limitation.

### Task 3: Review and CI/CD rollout

**Interfaces:** Consumes the tested additive migration and validated feature branch; produces a verified production release through existing `deploy.yml`.

- [x] Obtain a fresh whole-branch review, fix important findings with regression checks, and record results.
- [x] Apply only the reviewed additive database migration with the existing migration connection; verify the new column and legacy access without printing data or credentials.
- [ ] Fast-forward the approved release onto main, push, and follow CI/CD through validation, Render, Pages, and public smoke checks.
- [ ] Verify the production reminder route remains authenticated and no-store, and report actual results and limitations.

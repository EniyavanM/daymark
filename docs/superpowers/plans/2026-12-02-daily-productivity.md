# Daily Productivity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver carry-forward, templates, focus timer, progress calendar, themes, and CSV export with tests and CI/CD rollout.

**Architecture:** Extend the existing Fastify monolith/store and browser-safe Zod contracts. New feature components compose inside TrackerPage; no service or dependency additions. Apply additive workspace JSONB and entry provenance migrations before code deployment.

**Tech Stack:** React, TypeScript, Fastify, Drizzle, PostgreSQL, TanStack Query, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-daily-productivity-design.md`

## Global constraints

- Preserve private workspace/auth/session boundaries and old entry responses.
- No private browser persistence, paid service, or automatic task scheduling.
- Copies reset completion/reminders and leave source history unchanged.
- Templates: 20 per workspace, 30 items each; copy: 100 IDs; export: 366 days/10,000 rows.

## Review focus

- Concurrent requests must not duplicate copied/applied entries.
- Delayed mutations and account/date switches must not publish stale private data.
- Background timer drift must not incorrectly restart completed timers.
- Exported names beginning with spreadsheet formulas must remain inert.
- System theme and accessible calendar counts must work on mobile and desktop.

### Task 1: Persistence and authorized API

Files: contracts, db schema/store, new productivity store/routes/CSV helper,
API app registration, reviewed migration, integration tests.

- [x] Write failing tests for copy/apply idempotency, history, workspace isolation,
      limits, progress ranges and CSV quoting/formula protection. Observe failures.
- [x] Add bounded contracts, transactional persistence and additive migration.
      Expose carry/template CRUD/apply, month progress, ranged export endpoints.
- [x] Run integration and contract tests, check migration/snapshot agreement.

### Task 2: Six feature interfaces

Files: DailyTools, FocusTimer, ProgressCalendar, HistoryExport, ThemeControl,
TrackerPage, API client, global styles and browser tests.

- [x] Add browser tests for copy/template persistence, timer pause/break/reset,
      calendar navigation/counts, theme persistence/system changes and CSV download.
      Observe missing controls before implementation.
- [x] Implement focused components with accessible state/errors/empty/offline
      behavior, scoped query keys and coordinated mutation guards.
- [x] Run lint/types/unit/build and desktop/mobile end-to-end tests.

### Task 3: Review and release

- [x] Obtain independent whole-change review and fix important findings with
      deterministic regressions. Run full suite after fixes.
- [x] Apply reviewed additive migration, verify schema without printing user data.
- [ ] Commit and fast-forward to main, push through existing CI/CD, observe final
      validation/API/Pages success and production smoke checks.
- [ ] Report feature behavior, actual checks, and limits.

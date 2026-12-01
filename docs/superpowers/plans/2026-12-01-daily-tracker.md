# Daily Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Build the approved private daily task and food tracker with calendar history, charts, daily Thirukkural, authentication, and mobile installation.

**Architecture:** A pnpm workspace contains React/Vite web, a Fastify modular monolith, shared browser-safe Zod contracts, and shared TypeScript configuration. Fastify serves the production web build and persists to Supabase PostgreSQL through Drizzle. PostgreSQL integration tests use disposable PGlite databases with the same migrations.

**Tech Stack:** The full user-selected stack in `CLAUDE.md`; jose for JWTs, postgres.js for production connections, Biome for formatting/lint, PGlite for isolated test databases.

**Spec:** `docs/superpowers/specs/2026-12-01-daily-tracker-design.md`

## Global Constraints

- One private workspace per account; no collaboration or workspace switching.
- New days start empty, with no implicit carry-over.
- Use Asia/Kolkata as the initial workspace time zone.
- Store password hashes only, never plaintext passwords.
- Never persist authentication tokens in localStorage or IndexedDB.
- Cache the static application shell only; exclude all API routes.
- Use the prescribed stack and one public origin for production.
- Do not provision or publish external services without the required account setup.

## Review Focus

- Date parsing must reject impossible days and handle leap years without time-zone shifts.
- Missing or hostile Origin headers must fail before cookie-authenticated mutations.
- Guessed entry IDs and insight ranges must never cross workspace boundaries.
- Logout, expiry, and network failure must not leave another account's data visible.
- Calendar navigation, empty charts, midnight rollover, and offline states must remain usable on mobile.

## Execution and environment

The user's original implementation request and design approval authorize execution.
Implement natively in this session, then obtain one fresh whole-project review.
The workspace is a new project without Git metadata, so no existing branch needs
worktree isolation. Keep a durable progress record at `docs/implementation-progress.md`.
Do not create commits until a repository exists; do not push or deploy.

### Task 1: Shared contracts and date behavior

**Files:** Root `package.json`, `pnpm-workspace.yaml`, `biome.json`, `vitest.config.ts`; `packages/config/tsconfig.base.json`; `packages/contracts/{package.json,tsconfig.json,src/index.ts,src/index.test.ts}`.

**Interfaces:** Export `dateSchema`, `credentialsSchema`, `createEntrySchema`, `updateEntrySchema`, `entrySchema`, `sessionSchema`, `insightSchema`, `kuralSchema`, `Entry`, `EntryKind`, `Session`, `Insight`, `Kural`, `shiftDay(day, delta)`, `todayInZone(zone, now?)`, `rolloverDay(selected, previousToday, nextToday)`.

- [x] Configure workspace and install pinned compatible dependencies with pnpm.
- [x] Write failing tests: reject `2026-02-30`, accept `2028-02-29`, trim names, reject empty updates and unknown fields, normalize emails, shift year boundaries, resolve Kolkata dates, preserve historical selection on rollover.
- [x] Run `pnpm test` and observe missing contracts/date implementations fail.
- [x] Implement browser-safe schemas and pure date utilities; run `pnpm test` for green.

### Task 2: PostgreSQL persistence and authenticated API

**Files:** `apps/api/src/db/{schema.ts,store.ts,migrations/0000_initial.sql}`, `plugins/config.ts`, `modules/auth/{service.ts,routes.ts}`, `modules/entries/routes.ts`, `modules/insights/routes.ts`, `app.ts`, `lib/errors.ts`, `test/{database.ts,api.test.ts}`.

**Interfaces:** `createApp({store, config, now?})` returns a Fastify instance; `createStore(db)` exposes workspace-scoped persistence. The session contract returns `{user:{id,email},workspace:{id,timeZone}}`. Entry contracts use `{id,day,kind,name,completed}`. Config supplies origin, JWT secret, environment, and optional static directory.

- [x] Write failing HTTP integration tests for registration (201), login, cookies, hashes, duplicate email (409), invalid input (400), absent session (401), hostile/missing origin (403), session expiry and revocation, private workspace CRUD, seven-day totals, unknown dates, zero-entry days, and unknown API paths.
- [x] Run `pnpm test` and observe missing API behavior fail.
- [x] Implement migrations, Drizzle persistence, Argon2id hashing, jose JWTs with DB sessions, origin checks, rate limits, safe errors and response schemas.
- [x] Run the entire Vitest suite, checking the persistence and cross-account assertions.

### Task 3: Daily Thirukkural and production runtime

**Files:** `modules/kurals/{data.json,service.ts,service.test.ts,routes.ts}`, `server.ts`, `db/migrate.ts`, `drizzle.config.ts`, `.env.example`, `THIRD_PARTY_NOTICES.md`.

**Interfaces:** `dailyKural(day)` returns a validated `Kural` deterministically from an attributed, redistributable dataset. API serves `/api/v1/kurals/daily?date=...`. Runtime validates environment before listening; migrations run explicitly.

- [x] Verify an authoritative source and redistribution rights before importing Tamil and English text.
- [x] Test stable date-based selection, adjacent-day progression and attribution; observe RED, implement, then GREEN.
- [x] Implement TLS production PostgreSQL, graceful shutdown, environment validation, readiness and static serving with API-safe fallback.
- [x] Verify API/static fallback behavior with Fastify integration tests.

### Task 4: Accessible frontend and account isolation

**Files:** `apps/web/{package.json,index.html,vite.config.ts,components.json}`, `src/{main.tsx,app/App.tsx,styles/index.css}`, `components/ui/{button.tsx,input.tsx}`, `features/auth/AuthPage.tsx`, `features/daily-tracker/{TrackerPage.tsx,Checklist.tsx}`, `features/calendar/DateNavigation.tsx`, `features/insights/CompletionChart.tsx`, `lib/{api.ts,use-day.ts}`.

**Interfaces:** Credentialed same-origin API client validates responses with shared schemas; query keys include account identity and date; reusable checklist accepts kind, entries, date and mutation callbacks.

- [x] Write Playwright journeys before UI implementation: register, add task and food, toggle/rename/delete, calendar history, reload persistence, charts, logout/login as another account, mobile layout, validation and network failure.
- [x] Run the browser suite against the first minimal shell and observe missing sign-in/tracker UI failures.
- [x] Implement auth, responsive shell, daily kural, date navigation, reusable checklists, TanStack Query mutations and Recharts with textual counts.
- [x] Test rollover pure logic in Task 1 and visibility behavior here; preserve historical dates, prevent offline writes, clear queries after logout.
- [x] Run Vitest, type checking, build and browser journeys for green.

### Task 5: Installable PWA and deployment configuration

**Files:** `apps/web/public/{icon-192.png,icon-512.png,icon.svg}`, `src/features/install/InstallButton.tsx`, `render.yaml`, `.github/workflows/ci.yml`, `playwright.config.ts`, `scripts/test-server.ts`, `README.md`.

**Interfaces:** Production Vite build emits manifest and service worker with static-only precache; API responses remain network-only and no-store. Render builds workspace and starts API with supplied PORT. CI runs frozen install and appropriate checks using disposable databases.

- [x] Test manifest, installability metadata, service-worker API exclusion, offline shell and disabled writes with Playwright production-build journeys.
- [x] Implement PWA configuration, icons, browser-specific installation guidance, and static-only caching.
- [x] Add exact setup, migration, testing and deployment instructions without claiming provisioned services or guaranteed free hosting.
- [x] Run `pnpm check`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` and record results.

### Task 6: Whole-project review and delivery

**Files:** All implementation; `docs/implementation-progress.md`; `CLAUDE.md` verified command section.

- [x] Request one independent review against the approved spec and Review Focus.
- [x] Reproduce significant findings with failing tests, fix them, then run the green suite.
- [x] Update plan status, developer commands, external setup limitations, and verification evidence.
- [x] Deliver the working local project with exact run commands; leave external secrets and deployment to configured accounts.

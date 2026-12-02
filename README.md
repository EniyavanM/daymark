# Daymark

A private daily task and food tracker. Add a name, check it off, and return to any
day through the calendar. Includes seven-day completion charts, a daily Tamil
Thirukkural with English verse meaning, and an installable mobile PWA.

Daily planning tools can copy selected unfinished tasks from an earlier date into
the selected day and save a day's task/meal names as a reusable template. Originals
are preserved; copies start incomplete without reminders. Repeated copy/apply
requests skip equivalent names and existing copy provenance. Deleting a copied
entry permits deliberately copying/applying it again. Save up to 20 templates of
30 items each; template deletion leaves previously created entries intact.

The focus timer provides 25-minute task sessions, pause/resume/reset, and optional
5-minute breaks. It uses a wall-clock deadline after a suspended tab resumes; it
does not create an OS alarm, save private timer history, or mark tasks complete.
Changing the day/account or completing/deleting the selected task clears it.

The progress calendar shows task/food completion for each day of a selected month.
Choose a day to open its checklist. CSV export supports an ordered range of up to
366 days and 10,000 entries; choose a smaller range if the limit is reached. UTF-8
names are preserved and formula-like values receive a leading apostrophe for
spreadsheet safety. Export responses are authenticated and never cached.

System/light/dark theme is available before and after login. Only this non-private
device preference is stored in the browser. No paid service or dependency was added.

Existing deployments must apply the reviewed `0003_daily_productivity.sql` through
`pnpm db:migrate` with their migration connection before releasing these features.
It adds workspace JSONB template storage and a nullable internal entry provenance
key plus a unique index. Existing entries and API response shapes are preserved.
The template POST route alone accepts up to 64 KiB to support full Unicode/escaped
JSON routines; the normal API and Pages proxy request limit remains 16 KiB.

Each checklist includes search and All / To do / Done filters; totals and charts
still cover all entries for the selected date. Task reminders are saved with your
account. Choose a reminder in your device's local time; the server stores UTC.
The Task reminders panel checks for due, unfinished tasks across dates about once
a minute while Daymark is open, visible, and online. Complete or dismiss reminders
there. This is an in-app feature: it does not send push, email, SMS, or closed-app
notifications and does not add a paid service.

Before deploying reminder support to an existing database, apply the reviewed
`0002_task_reminders.sql` migration with the migration-owner connection using
`pnpm db:migrate`. It adds a nullable timestamp, a partial index, and a task-only
constraint without replacing existing data. Runtime connections remain restricted;
the API readiness check requires the reminder column before serving the new code.

## Structure

```text
apps/web             React + Vite frontend, feature components, shadcn/ui primitives
apps/api             Fastify modular monolith and production entry point
  src/modules        Authentication, entries, insights, and daily Thirukkural
  src/db             Drizzle schema, SQL migrations, workspace-scoped persistence
packages/contracts   Shared browser-safe Zod API contracts and date utilities
packages/config      Strict TypeScript configuration
functions/api        Cloudflare Pages HTTPS proxy for same-origin API cookies
tests/e2e            Desktop and mobile Playwright journeys
scripts              Disposable PostgreSQL test server and icon generation
docs                 Requirements, approved design, implementation plan and progress
.claude/rules        Architecture, code-quality and security instructions
```

Use Node 24 LTS and pnpm 10.23.0 (pinned through `packageManager`). Run `corepack
enable` if pnpm is not already available. Dependencies use one workspace lockfile.

## Run locally with PostgreSQL

1. Run `pnpm install --frozen-lockfile`.
2. Copy `.env.example` to `.env` at the repository root.
3. Set `DATABASE_URL` to a development PostgreSQL database or the server-side
   connection string for your Supabase project. Never use the public Supabase API
   URL or put credentials in `VITE_` variables. Replace `JWT_SECRET` with a random
   secret; the example includes a generation command.
4. Run `pnpm --filter @tracker/contracts build` and `pnpm db:migrate`.
5. Run `pnpm dev`, then open [localhost:5173](http://localhost:5173).

The web dev server proxies `/api` to Fastify on port 3000. The development cookie
is intentionally distinct from the production `__Host-` cookie. Use
`WEB_ORIGIN=http://localhost:5173` and visit that exact origin; mutation origin
checks reject a different host or port.

Vite reads the root `.env`: its host and port follow `WEB_ORIGIN`, and its API
proxy follows `PORT`. It fails explicitly if the frontend port is occupied instead
of silently choosing another origin. For example, set
`WEB_ORIGIN=http://127.0.0.1:5174` when another app already uses port 5173. Open that
exact URL. In development, the API port does not serve a stale production frontend.

For a disposable local PostgreSQL instance using Docker:

```sh
docker run --name daymark-dev -e POSTGRES_USER=tracker -e POSTGRES_PASSWORD=development-only -e POSTGRES_DB=tracker -p 127.0.0.1:5432:5432 -d postgres:18-alpine
```

Use `postgresql://tracker:development-only@localhost:5432/tracker` locally. The
example intentionally publishes the database to loopback only. Production uses
TLS; do not reuse these example credentials.

## Verify and preview without production credentials

```sh
pnpm --filter @tracker/contracts build
pnpm check
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Vitest and Playwright use disposable, in-process PGlite PostgreSQL databases, the
real Drizzle queries, and the reviewed migration. No production data or credentials
are involved. Browser tests start their own API serving the production web build
at `http://127.0.0.1:4173`. For a temporary interactive preview, run
`pnpm exec tsx scripts/test-server.ts` after `pnpm build`; accounts and entries in
this preview disappear when the process stops. The normal app requires PostgreSQL.

Other commands: `pnpm format` applies Biome formatting and safe fixes;
`pnpm db:generate` generates a Drizzle migration for reviewed schema changes.
Commit the migration and metadata together. `pnpm db:migrate` applies migrations
explicitly; application startup never performs a migration.

## Behavior and security

- Each account receives one private workspace. All entry and insight queries are
  scoped to its authenticated identity; client-supplied workspace IDs are rejected.
- New calendar days start empty. Older dates remain intact. The initial workspace
  time zone is Asia/Kolkata. Selected dates are kept in the URL.
- Supported checklist dates are 1900-01-01 through 2100-12-31, enforced by shared
  contracts, the calendar, date input and navigation buttons.
- Charts show counts for the seven days ending on the selected date, including
  empty dates. A text table supplies the same daily data as the chart.
- Passwords are hashed with Argon2id. JWTs are signed using jose and stored only in
  HttpOnly cookies, Secure in production, SameSite=Lax, with no Domain attribute.
- Access JWTs expire after 15 minutes. Protected refresh cookies rotate on use
  within an absolute seven-day session lifetime; only refresh hashes are stored.
  Reusing a previously used refresh token revokes its entire session family.
  Logout revokes the family even after access expiry and clears both cookies.
  Password reset, email verification, MFA and shared workspaces are not included.
- Account changes propagate across tabs, and private requests include an expected
  workspace identity to reject stale-tab writes after a cookie changes. The UI
  locks at session expiry even offline. A failed logout stays locked across reload
  with a retry control until revocation or an expired session is confirmed.
- Browser mutations require the exact configured Origin, including registration
  and login. The app uses one public origin in production. CORS is not enabled.
- API responses are `no-store`. The service worker precaches static assets only.
  Offline use supports the app shell, with writes disabled and no offline queue.
- Install from a supported browser's install menu; on iOS use Safari's Share →
  Add to Home Screen. Browser support and an HTTPS deployment determine availability.
- Thirukkural selection is deterministic by the selected calendar date, cycling
  through all 1,330 couplets. See `THIRD_PARTY_NOTICES.md` for source and license.

## Free Cloudflare Pages, Render and Supabase deployment

Follow [the deployment guide](docs/deployment.md) for the selected GitHub +
Cloudflare deployment, and [GitHub Actions setup](docs/github-actions.md) for CI/CD.
The hosting layout uses
Cloudflare Pages frontend + Render Free API + Supabase Free database setup.
Use the provided HTTPS hostnames; a purchased domain is unnecessary. The repository
includes the Pages API Function, static security headers and Render Blueprint.
No GitHub push or external deployment has been performed.

1. Create your Supabase PostgreSQL project and obtain a backend database connection
   string. Prefer an appropriate pooler endpoint where direct networking is
   unavailable; prepared statements are disabled for pooler compatibility.
   Hosted connections verify TLS certificates in development and production.
   If the provider requires its own CA, set `DATABASE_CA_CERT` to its trusted PEM
   certificate, using literal `\n` between lines. Do not disable verification.
2. Run migrations with an appropriately privileged database identity. The `tracker`
   schema is private and must stay outside Supabase's exposed API schemas. Never
   grant its usage to `anon` or `authenticated` client roles.
3. For the runtime, use a dedicated server-only PostgreSQL login with USAGE on
   schema `tracker` and SELECT/INSERT/UPDATE/DELETE on its tables. Do not use the
   database administrator or a Supabase service-role browser key in the client.
4. Push to your chosen GitHub repository, create the Pages project and deploy
   Render from `render.yaml`. Render's `WEB_ORIGIN` is the exact Pages HTTPS origin.
   Set the private `ORIGIN_PROXY_SECRET` in both Render and Pages, and Pages'
   `API_ORIGIN` to Render's HTTPS origin. Keep database/JWT secrets only in Render.
5. Apply `pnpm db:migrate` as an explicit operator-controlled release step before
   routing traffic to a release requiring schema changes. Keep the migration
   credentials separate from the runtime database credentials. A paid deployment
   can use a dedicated release job; the free configuration does not assume one.
6. Check `/ready`, register an account, and verify persistence across a restart.

Free-tier availability, sleeping, quotas and database retention are provider
policies, not guarantees made by this app. Review current provider terms before
deploying. Supabase networking, production TLS and Render deployment require your
account setup and must be verified in that environment.

Fastify requires the private origin-proxy secret in production and only uses the
client IP supplied through that authenticated edge path. Caller-supplied forwarded
headers are never blindly trusted. Limits are in memory for one API process; use
a shared limiter before scaling to multiple processes. Free-tier quotas and cold
starts apply. Real-host deployment verification remains an operator step.

# Daily tracker development instructions

## Project context

Build the application specified by the user with clear boundaries, reusable
components, and maintainable code. Make decisions with the care expected of a
senior software engineer: explain material tradeoffs, keep scope focused, and
verify behavior before claiming completion.

Requirements source: https://chatgpt.com/share/6b0e4f2b-a630-83ec-9151-2eee915289aa

The conversation was accessed on 2026-12-01. The user's messages confirm a personal
daily task and food tracker with checkboxes, calendar history, charts, mobile
installation, a daily Thirukkural and meaning, secure login, and separate private
workspaces. Prior assistant response bodies were not visible in the shared page.
The user separately supplied the technology choices below in this chat.

## Confirmed technology stack

| Area             | Selection                          |
| ---------------- | ---------------------------------- |
| Package manager  | pnpm                               |
| Architecture     | Monorepo and modular monolith      |
| Frontend         | React, Vite, TypeScript            |
| Backend          | Fastify, TypeScript, ES modules    |
| Database         | Supabase PostgreSQL                |
| ORM              | Drizzle ORM                        |
| Validation       | Zod                                |
| Authentication   | Custom JWT authentication          |
| Password hashing | Argon2id                           |
| Token storage    | Secure HttpOnly cookies            |
| Server state     | TanStack Query                     |
| Styling          | Tailwind CSS and shadcn/ui         |
| Charts           | Recharts                           |
| Calendar         | React DayPicker                    |
| PWA              | vite-plugin-pwa                    |
| Testing          | Vitest and Playwright              |
| Deployment       | Cloudflare Pages + Render Free API |
| Version control  | GitHub                             |

Use established JWT signing and verification libraries; do not implement custom
cryptographic primitives. Store password hashes only, never plaintext passwords.
See `docs/requirements.md` and
`docs/superpowers/specs/2026-12-01-daily-tracker-design.md` for requirements and the
approved design. The user approved the design on 2026-12-01; implementation is
tracked in `docs/superpowers/plans/2026-12-01-daily-tracker.md`.

The later security requirements supersede the original session proposal: access
JWTs last at most 15 minutes; opaque refresh tokens rotate transactionally within
a fixed seven-day family lifetime. Store only refresh hashes, revoke the family
on known-token reuse, and preserve workspace guards during renewal and logout.
See `docs/security.md` and the security/free-deployment plan for current behavior.
The selected free topology is GitHub → Cloudflare Pages frontend/API proxy →
Render Free Fastify → Supabase PostgreSQL. Follow `docs/deployment.md` for the
required private proxy secret, exact HTTPS origin and restricted runtime role.

## Read first

- Follow `AGENTS.md` and all files in `.claude/rules/`.
- Inspect existing source, configuration, and dependencies before changing them.
- Use the user's specified stack. Record unresolved choices before installing
  dependencies or generating framework-specific folders.
- Keep these instructions aligned with the actual application as it develops.

## Proposed folder structure

This is the proposed structure for the confirmed stack. Create application
directories with working functionality after design approval, rather than empty
placeholder modules. Keep the API a single deployable application.

```text
<project>/
  CLAUDE.md
  AGENTS.md
  .claude/
    rules/
      architecture.md
      code-quality.md
      security.md
  docs/
    requirements.md
    superpowers/specs/
  apps/
    web/
      src/
        app/              # routes, providers, application shell
        features/         # auth, daily-tracker, calendar, insights
        components/
          ui/             # shadcn/ui primitives
          layout/         # shared navigation and page layouts
        lib/              # API client, dates, query configuration
        styles/           # Tailwind entry and design tokens
    api/
      src/
        app.ts            # testable Fastify application factory
        server.ts         # process startup and graceful shutdown
        modules/          # auth, workspaces, entries, insights, kurals
        plugins/          # config, database, cookies, security
        db/               # Drizzle schema and reviewed migrations
        lib/              # shared server utilities
  packages/
    contracts/src/        # browser-safe Zod API schemas and inferred types
    config/               # shared TypeScript and tooling configuration
  tests/
    e2e/                  # Playwright user journeys
    edge/                 # Pages proxy boundary tests
  functions/api/          # Cloudflare Pages same-origin API proxy
  pnpm-workspace.yaml
  pnpm-lock.yaml
```

Colocate Vitest tests with the feature they exercise. Keep server configuration,
password handling, database access, and JWT secrets out of the browser package.

## Implementation workflow

1. Capture confirmed requirements, stack, and acceptance criteria.
2. Explain the proposed architecture and folder structure in the project context.
3. Implement a working end-to-end feature before expanding abstractions.
4. Reuse existing components and extract shared behavior when there is real reuse.
5. Validate input and enforce permissions at trusted boundaries.
6. Run applicable formatting, linting, type checking, tests, and build commands.
7. Report the implemented behavior, verification results, and remaining limitations.

## Commands

Use Node 24 LTS and the package-manager version pinned in `package.json`.

- Install dependencies: `pnpm install --frozen-lockfile`.
- Build shared contracts before first development run: `pnpm --filter @tracker/contracts build`.
- Develop: `pnpm dev` (requires root `.env` and a migrated PostgreSQL database).
- Apply reviewed migrations explicitly: `pnpm db:migrate`.
- Check formatting and lint: `pnpm check`; apply safe fixes: `pnpm format`.
- Type-check: `pnpm typecheck`.
- Unit and disposable PostgreSQL integration tests: `pnpm test`.
- Production build: `pnpm build`; production start: `pnpm start`.
- Browser tests: `pnpm exec playwright install chromium`, then `pnpm test:e2e`.
- Disposable preview: `pnpm exec tsx scripts/test-server.ts` after building.

The normal application uses Supabase/PostgreSQL. The test server uses disposable
PGlite and loses preview data on shutdown. Never substitute that test server for
production persistence. See `README.md` for environment and deployment setup.

Supported checklist dates are 1900-01-01 through 2100-12-31. Keep the shared bounds,
URL parsing, date input, calendar and navigation buttons consistent. The seven-day
insight lookback can include the last days of 1899 when selecting the lower bound.

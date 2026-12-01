# Daily tracker design

Status: approved by the user on 2026-12-01.

## Intent and scope

Replace the unsatisfactory Notion setup with a small personal application: choose
a day, name tasks and foods, and check them off. Show history, completion trends,
and a daily Thirukkural. Support private accounts and mobile installation. Use the
exact stack in `CLAUDE.md`. `docs/requirements.md` separates confirmed requirements
from engineering proposals.

First release includes registration/login/logout, private workspace provisioning,
daily checklist CRUD, calendar navigation, seven-day completion charts, a daily
couplet with meaning, and an installable PWA. No collaboration, nutrition database,
notifications, recurring templates, offline writes, or third-party identity provider
is proposed. Keep the food flow as simple as the task flow.

## Approaches

The user selected a pnpm monorepo with a modular monolith and separate React and
Fastify applications. Use that structure: one API deployment with feature modules,
one web build, shared browser-safe Zod contracts. Microservices would introduce
unnecessary service boundaries for this product. A browser-only database application
would replace the user's explicit Fastify and custom cookie-authentication choices.
These alternatives are excluded by the confirmed architecture rather than offered
as open technology choices.

## Proposed screen and behavior

```text
Daily tracker                          Profile / Sign out
Thirukkural: Tamil couplet + meaning + source

< Previous      Tuesday, 1 December      Next >   [Calendar]

Tasks                       Food
[ ] Read                    [x] Breakfast
[x] Walk                    [ ] Fruit
[Task name] [Add]           [Food name] [Add]

Seven-day completion: tasks / food / completed and total counts
```

Use a responsive two-column checklist on larger screens and stacked sections on
mobile. Provide labeled inputs, semantic checkboxes, accessible calendar controls,
visible focus states, loading/error/empty states, and text summaries alongside
charts. Shared checklist rendering takes an entry kind and callbacks; feature
components own data fetching. Use shadcn/ui primitives and Tailwind design tokens.

One account owns one private workspace. New days start empty, with no implicit
carry-over. Create dated entries as needed rather than scheduling daily database
jobs. Store each entry's day as PostgreSQL `date`, independent of timestamps. Use
Asia/Kolkata as the initial workspace time zone. On initial load, local midnight,
and return to a visible tab, update the active date only if the user was viewing
today; preserve intentionally selected historical dates. Keep the selected day
in a URL date parameter. Recompute the daily couplet when the day changes.

## Repository and boundaries

Use the proposed tree in `CLAUDE.md`: `apps/web`, `apps/api`,
`packages/contracts`, and `packages/config`. Web features cover authentication,
daily tracking, calendar, and insights. API modules cover auth, workspaces,
entries, insights, and kurals. Keep Fastify routes thin: parse input, authenticate,
call use cases, return documented results. Business logic lives in module services;
Drizzle access lives in explicit persistence functions where needed. Avoid generic
repositories or dependency injection frameworks without a concrete need.

Shared contracts define Zod schemas and inferred request/response types. Do not
export database schemas, database handles, or secrets to web consumers. TanStack
Query owns remote state, keyed by session identity and selected date/range. Clear
the query cache when changing accounts or logging out. Start with confirmed
mutation responses and invalidate affected date and insight queries; do not add
optimistic state until rollback behavior is tested.

## Persistence

- `users`: UUID primary key, normalized unique email, Argon2id password hash,
  created/updated timestamps. Never persist plaintext passwords or log them.
- `workspaces`: UUID primary key, unique owner user ID, IANA time zone, timestamps.
  Create the account and workspace in a single database transaction.
- `entries`: UUID primary key, workspace ID, day (`date`), kind (`task` or `food`),
  trimmed nonempty name (maximum 200 characters), completion boolean defaulting
  false, created/updated timestamps. Index `(workspace_id, day, kind)`.
- `sessions`: UUID primary key used as JWT session ID, user ID, expiry timestamp,
  revoked timestamp. Check the session on authenticated requests so logout can
  revoke an otherwise valid token. A single short-lived login session is sufficient
  for the first release; the original proposal used 24 hours without refresh.
  The user's later security requirement supersedes that choice: access JWTs last
  15 minutes, refresh tokens rotate within a fixed seven-day family lifetime,
  and replay revokes the family. See the security and deployment plan.

Use Supabase as hosted PostgreSQL through server-side Drizzle access, not Supabase
Auth. Restrict application tables to a private database schema and a server-only
database role with required privileges; do not expose tables to public client API
roles. Use TLS connections and reviewed migrations. Document connection/pooling
choices against the selected deployment environment before release.

Every query for private data must include the authenticated workspace owner or
derived workspace ID. Never select an entry solely by its user-supplied ID. Return
404 for entries absent from the authenticated workspace, including another user's
IDs. Counts are computed from authorized rows and include zero-entry days in the
requested seven-day range; show those as no entries, not 100% completion.

## API surface

Use a versioned `/api/v1` prefix with Zod validation for bodies, parameters, query
dates, and responses. Return consistent error codes and safe field-level messages.

- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`.
- `GET /auth/me`: authenticated account and private workspace summary.
- `GET /entries?date=YYYY-MM-DD`: task and food entries for one date.
- `POST /entries`: create with day, kind, and name.
- `PATCH /entries/:id`: update name and/or completion; kind/day remain fixed.
- `DELETE /entries/:id`: delete within the authenticated workspace.
- `GET /insights?endDate=YYYY-MM-DD`: seven daily completed/total counts per kind.
- `GET /kurals/daily?date=YYYY-MM-DD`: deterministic daily selection with attribution.
- Public health/readiness endpoints with no credentials or internal details.

Return 201 on creation, 204 on successful deletion/logout, 400 on invalid input,
401 for unauthenticated requests, 409 for duplicate registration, and 429 for rate
limits. Do not expose SQL errors, stack traces, passwords, hashes, or JWT secrets.

## Authentication and security

Use Argon2id through an established library with parameters chosen from current
security guidance and measured on the deployment target. Use an established JWT
library with a fixed algorithm allowlist, issuer/audience checks, expiry, and session
ID. Never implement signing primitives. Rate-limit authentication endpoints and
apply bounded input sizes; return generic invalid-login errors.

Production auth cookie: Secure, HttpOnly, SameSite=Lax, path `/`, no Domain
attribute, and a lifetime no longer than the JWT. Clear with matching attributes.
Use a clearly separate non-Secure development cookie only on localhost. Validate
the Origin header against the configured web origin on all browser mutations,
including login and registration; reject missing/untrusted origins for these
browser-only routes. Never perform state changes through GET requests.

Prefer one public origin in production: Fastify serves the built Vite app and API
from a Render web service. This simplifies cookie and CSRF behavior; it is a
proposal, not a user-specified deployment topology. In development, proxy `/api`
from Vite to Fastify. Do not enable wildcard credentialed CORS.

On logout revoke the session and clear the cookie; clear web query state even if
the server is unavailable, while explicitly reporting that server logout could
not be confirmed. Require re-authentication after session expiry. HTTPS is required
in production; trust proxy settings must match Render rather than blindly trusting
all forwarded headers.

## Daily Thirukkural

Select from a versioned local dataset containing canonical number, Tamil couplet,
meaning, attribution, and license/source metadata. Choose the daily entry by an
explicit calendar-date ordinal modulo dataset length; document that selection is
date-based rather than random. Select Tamil text plus an English meaning for the
initial UI as an engineering default. Verify redistribution rights and text
accuracy before including a dataset. Do not fabricate missing meanings. If that
source cannot be verified, show an honest unavailable state and report this as an
unfinished requirement, not a complete feature.

## PWA and deployment

Use vite-plugin-pwa with a web manifest, suitable icons, theme colors, and standalone
display. Cache the static application shell only. Exclude all API routes and
private responses from service-worker caching. Offline mode explains that sign-in,
saving, and historical data require a connection; disable writes and avoid an
unreliable offline queue. Installation is optional; the app works as a normal
responsive website. Offer installation only when supported by the browser.

Build the web and API from the pnpm workspace, serve web assets from Fastify, bind
to Render's supplied port, and run reviewed migrations as an explicit release
step. Keep migrations separate from each server startup. Use environment examples
with placeholders. The actual accounts, secrets, domain, and repository remain
external setup. Verify current free-tier limits before promising zero ongoing
cost; Render and Supabase were selected by the user, not provisioned by this doc.

## Validation and completion criteria

Use Vitest for Zod contracts, date/rollover logic, deterministic couplet selection,
authentication, authorization, and completion aggregation. Fastify integration
tests must exercise cookies, origin checks, session expiry/revocation, duplicate
email handling, and guessed cross-workspace entry IDs. Database integration tests
must use a disposable PostgreSQL instance and reviewed migrations, never production
credentials. Use Playwright for register/login, date-specific task/food CRUD,
calendar history, mobile layout, chart summaries, and logout. Verify manifest and
service-worker cache exclusions using a production build.

Run formatting/lint, strict type checking, relevant tests, and the production build.
Record actual results and any external verification blocked by missing services.
Do not claim full implementation until the application runs and its required
checks pass. Dependency versions and exact pnpm commands are builder choices to be
verified against current official documentation and the installed runtime.

## Decisions left to the builder

Choose compatible dependency versions, JWT library, router, icon package, exact
design tokens, chart presentation, migration naming, error-code names, and local
test database tooling. Use the prescribed stack and maintain these boundaries.
The proposed private-workspace model, empty new days, seven-day charts, initial
time zone, session lifetime, and one-origin deployment are visible defaults for
the user's design review.

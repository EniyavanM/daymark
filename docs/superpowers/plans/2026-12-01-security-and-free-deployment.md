# Security and Free Deployment Implementation Plan

> **For agentic workers:** Use the parallel agent workflow for the independent backend authentication and edge proxy modules; the parent integrates frontend renewal, security guards, tests and documentation.

**Goal:** Complete the requested security controls and prepare the user-selected GitHub + Cloudflare Pages + Render Free API + Supabase Free deployment.

**Authorization:** User selected Cloudflare Pages with the existing Render backend and explicitly requested short-lived access tokens plus refresh-token rotation/revocation. This extends the original approved authentication design; it does not authorize paid services or publication to accounts not yet configured.

**Architecture:** The PWA remains React/Vite. A Pages Function proxies `/api/*` to Render over verified HTTPS, injects an origin-only shared secret and a platform-supplied client IP, and forces no-store. Fastify accepts proxied API traffic only when the configured secret matches and uses that authenticated client IP for rate limits. Database and password hashing stay on the Node backend.

## Decisions

- Access JWTs last 15 minutes; refresh-session families last at most 7 days from login.
- Refresh cookies contain an opaque random secret plus session selector, with HttpOnly/Secure/SameSite=Lax settings and root path. Only SHA-256 token hashes are persisted.
- Refresh tokens rotate transactionally on each successful use. Reuse of a known used refresh token revokes its entire session family. Unknown token guesses do not revoke a legitimate family.
- Logout revokes the family using either valid access authentication or a recognized refresh token, including when access has expired, and clears both cookies.
- The browser serializes same-origin renewal with Web Locks when available and a same-tab promise, retries a request once, and cancels stale requests across account changes.
- No live administrative role changes, Cloudflare settings, GitHub pushes or paid resources are made automatically. The operator must provision a restricted runtime identity before production; startup enforces this.

## Tasks

- [x] Backend: write failing PostgreSQL-compatible rotation/reuse/revocation tests; add reviewed migration, hashed refresh token store, 15-minute JWTs and refresh endpoint.
- [x] Edge: write bounded-body/secret/header/redirect/cache proxy tests; implement a lightweight Pages Function with no database credentials and static security headers.
- [x] Frontend: implement single-flight renewal, current-session response fencing, access-expiry refresh and offline locking; add browser renewal regression.
- [x] Integrate: wire authenticated edge-origin enforcement before throttling, use verified edge IPs only, and cover missing/forged origin headers with HTTP tests.
- [x] Verify: lint, strict types, disposable PostgreSQL tests, production build, browser tests, dependency audit and exact secret scan of web assets.
- [x] Apply the non-destructive auth migration to the already authorized database, refresh local services through their source watchers, and document the operator's remaining free-tier setup steps and security limits.

## Boundaries

Backend implementer owns contracts, auth service/routes, database schema/store/migration and auth tests. Edge implementer owns `functions/`, Pages static metadata/build preparation and isolated proxy tests. Parent owns API app/config/server integration, frontend, root scripts, documentation and final verification. Avoid editing other owners' files.

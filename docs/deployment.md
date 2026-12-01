# Free deployment: GitHub + Cloudflare Pages + Render + Supabase

The selected layout is browser → Cloudflare Pages `/api/*` Function → Render
Fastify API → Supabase PostgreSQL. Static assets and the PWA come from Pages.
The Function keeps cookies on the Pages hostname, authenticates to Render using
a private shared secret, and forwards Cloudflare's verified client IP for limits.
No cloud deployment or GitHub push has been performed by this implementation.

## Free plans and limits

Use GitHub Free, Cloudflare Pages/Workers Free, Render Free and Supabase Free.
Use the supplied `*.pages.dev` and `*.onrender.com` HTTPS hostnames; a purchased
domain is unnecessary. Do not enable paid upgrades or add-ons.

Pages static requests are free and unlimited; Function requests share Workers
Free's 100,000 daily request allowance. `_routes.json` limits Functions to `/api/*`.
Render Free sleeps after 15 idle minutes and can take about a minute to wake;
bandwidth/build quotas apply. This is appropriate for a personal/hobby app, with
no availability guarantee. Supabase Free has a 500 MB database limit and may pause
after one inactive week. Export backups and monitor each provider's usage.

## 1. Prepare GitHub

Create an empty repository in your own account. This folder currently has no Git
repository. Review `.gitignore`, then run:

```sh
git init -b main
git add .
git status --short
git diff --cached --name-only
git commit -m "Build Daymark daily tracker"
git remote add origin YOUR_GITHUB_REPOSITORY_URL
git push -u origin main
```

Verify `.env`, credentials, local caches, dependencies and generated builds are
absent from the staged list. The included GitHub Actions workflow verifies code
and browser tests. Deployment credentials belong in provider settings, never Git.

## 2. Prepare the database runtime identity

The local database identity has administrative capabilities. Keep it for reviewed
migrations; do not use it as the production runtime login.

1. In Supabase SQL Editor, review and run `scripts/provision-runtime-role.sql` as
   the migration identity. It creates `daymark_runtime` with NOLOGIN, schema usage
   and CRUD permissions, without administrative privileges or table ownership.
2. Set a fresh private password using the provider SQL Editor or interactive
   psql `\password daymark_runtime`. Then enable `ALTER ROLE daymark_runtime LOGIN;`.
3. Copy your project's **Session pooler** URI from Supabase Connect. Use the login
   `daymark_runtime.PROJECT_REF` and URL-encode the new password, retaining the
   project's exact host, port and database. Put this URI only into Render.
4. Keep the private `tracker` schema outside Supabase's exposed Data API schemas.
   Do not grant schema usage to `anon` or `authenticated`.
5. Run reviewed `pnpm db:migrate` using the local migration identity before
   releasing schema changes. The runtime never migrates automatically. Render
   Free has no pre-deploy command. Future tables need runtime grants; the role
   template configures default grants for tables created by the migration owner.

Production startup rejects administrative flags, ownership and administrative
memberships. Fix the login if this guard rejects startup; do not disable it.
Hosted PostgreSQL uses verified TLS and the provider CA where necessary.

## 3. Reserve the Pages project and deploy Render Free

In Cloudflare, create a **Pages** project connected to the GitHub repository.
Choose the final project name to learn its `https://PROJECT.pages.dev` origin.
The app can build before API settings exist, but API calls fail closed until both
providers are configured. Keep the production branch `main` and repository root.

Create Render's **Free** Node web service using the checked-in `render.yaml`.
Build: `corepack enable && pnpm install --frozen-lockfile --prod=false && pnpm build`.
Start: `pnpm start`. Health path: `/ready`. Render supplies `PORT`.

| Render variable       | Value                                                             |
| --------------------- | ----------------------------------------------------------------- |
| `NODE_ENV`            | `production`                                                      |
| `NODE_VERSION`        | `24.22.1`                                                         |
| `DATABASE_URL`        | Restricted runtime Session pooler URI                             |
| `DATABASE_CA_CERT`    | Trusted Supabase CA PEM, actual newlines or literal `\n`          |
| `JWT_SECRET`          | Fresh random value; Blueprint can generate it                     |
| `WEB_ORIGIN`          | Exact `https://PROJECT.pages.dev`, no trailing slash              |
| `ORIGIN_PROXY_SECRET` | Private random value of at least 32 characters, shared with Pages |

Generate secrets locally using Node crypto, for example
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
Use different values for JWT signing and the origin proxy secret. Keep both in
provider secret settings. Never prefix a secret with `VITE_`.

## 4. Configure Cloudflare Pages

Use Node 24 and pnpm 10.23.0. Set `NODE_VERSION=24.22.1` and
`PNPM_VERSION=10.23.0` in Pages build settings. The build command is
`pnpm build:pages`, output directory **`apps/web/dist`**, root **repository root**.
The root `functions/` directory must be deployed with the project.
Set the Pages Functions production compatibility date to **2026-12-01** (at least
2024-11-11) so outbound fetch supports `cache: "no-store"`. No Node compatibility
package is required by this Function.

Add production Function bindings:

| Pages setting         | Value                                                            |
| --------------------- | ---------------------------------------------------------------- |
| `API_ORIGIN`          | Exact `https://YOUR-API.onrender.com`, no path or trailing slash |
| `ORIGIN_PROXY_SECRET` | Encrypted secret, same private value as Render                   |

Do not put database credentials or `JWT_SECRET` in Pages. No browser API URL is
needed: the browser always requests its own `/api/*` path. Redeploy after changing
bindings. Keep preview environments disconnected from the production API; exact
Origin checks reject arbitrary preview hostnames. Use separate isolated backend
and database credentials if previews need authentication.

The Function sends an origin-only header and platform-supplied client IP.
Render rejects API requests missing either authenticated value before throttling.
`/health` and `/ready` remain reachable by Render's health checks and disclose no
credentials or user data. Fastify never blindly trusts X-Forwarded-For.

No DNS zone or custom certificate is needed for the supplied hostnames. If adding
a custom domain later, update Render `WEB_ORIGIN` to that exact Pages origin and
verify the certificate. Never use a broad Cache Everything rule for APIs.

## 5. Verify the deployed application

1. Render `/ready` returns 200. Opening Render `/api/v1/auth/me` directly returns
   403, including percent-encoded API paths. Pages `/api/v1/auth/me` returns 401
   when signed out. A cold start may require waiting and retrying.
2. Open the Pages HTTPS URL. Register, add an entry, sign out, sign in and reload.
   Confirm the entry persists. Check that another account has a separate workspace.
3. Production cookies are `__Host-tracker_session` and `__Host-tracker_refresh`,
   both HttpOnly, Secure, SameSite=Lax, Path=/ and no Domain attribute. Access JWT
   expiry is 15 minutes; refresh expiry is at most 7 days from sign-in.
4. Delete only the access cookie in developer tools, then reload. Sign-in should
   recover through one refresh call, replacing the refresh cookie. Sign-out must
   clear both cookies and revoke the entire server session family.
5. Confirm private responses are `Cache-Control: no-store`; private data is absent
   from Cache Storage. Check CSP, HTTPS, no mixed content and valid certificates.
6. Install from a supported phone browser. iOS: Safari Share → Add to Home Screen.
   The offline shell opens; private data and writes are unavailable offline after
   access expiry. Physical-device installation requires a deployed HTTPS origin.

## Operations and scope

Run the repository checks and `pnpm audit` before releases. The rate limiter is
in-memory for one API process; use a shared limiter before horizontal scaling.
Retain expired/used refresh records until the family's maximum expiry so replay
detection works. Operator maintenance can remove expired sessions and their
cascading refresh records; no scheduled cleanup is installed.

This release has no password reset, email verification or MFA. Provider accounts
should use MFA. The protections and local tests are not a penetration-test
certification; the deployment checks above must be performed on the real hosts.

## Official references (checked 2026-12-01)

- [Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [Pages Function routing](https://developers.cloudflare.com/pages/functions/routing/)
- [Pages Function pricing](https://developers.cloudflare.com/pages/functions/pricing/)
- [Pages Function secrets](https://developers.cloudflare.com/pages/functions/bindings/#secrets)
- [Render Free](https://render.com/docs/free)
- [Render deploys](https://render.com/docs/deploys)
- [Supabase pricing](https://supabase.com/pricing)
- [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles)

# Security controls checked on 2026-12-01

The requested controls are implemented in source and covered by local tests.
Production security also depends on completing the deployment settings in
[the deployment guide](deployment.md). No external deployment has been performed.

| Requested control               | Implementation and evidence                                                                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Short-lived access tokens       | HS256 JWTs expire after at most 15 minutes; issuer, audience, algorithm, subject, session and age are verified. Legacy 24-hour JWTs are rejected.                                                                                 |
| Refresh rotation and revocation | Random 256-bit refresh credentials, SHA-256 hashes only in PostgreSQL, transactionally consumed once. Known-token replay revokes the family; unknown guesses do not revoke it. Family expiry stays fixed at seven days.           |
| Protected cookies               | Both cookies use HttpOnly, SameSite=Lax, Path=/ and no Domain. HTTPS/production uses Secure and `__Host-` names. Loopback HTTP development has distinct non-Secure cookie names.                                                  |
| CSRF protection                 | Every mutation, including login, refresh and logout, requires the exact configured Origin. Missing, null and foreign origins are rejected. SameSite=Lax adds browser protection.                                                  |
| Login rate limiting             | Ten login attempts per IP per minute, with separate registration/refresh limits and a global API limit. Canonical route matching covers percent-encoded paths. Production uses only the IP authenticated through the Pages proxy. |
| Workspace authorization         | Every private query and mutation uses the server-authenticated workspace. Optional expected-workspace guards reject stale-tab writes, refresh and logout before changing state. Logout intent survives retry/reload.              |
| Password hashes only            | Argon2id hashes are persisted; passwords are never returned, stored in browser storage or logged. Database and JWT secrets remain server-only.                                                                                    |

Logout revokes the family through access or a recognized refresh credential,
including after access expiry. It clears both cookies. Browser renewals serialize
using Web Locks across tabs where supported and a single promise within each tab.
Requests retry once after successful renewal. Failed renewal locks private data;
offline access expiry also clears the visible private cache. Browsers without
Web Locks may require signing in again after simultaneous multi-tab expiry;
reuse detection remains strict.

## Configurations, secrets and encryption

Production requires an HTTPS bare `WEB_ORIGIN`, private signing and proxy secrets,
and a restricted PostgreSQL runtime role. Startup rejects administrator flags,
tracker-table ownership, owner-role membership and administrative memberships. The local migration role
has elevated capabilities and must not be used as Render's runtime login.

Hosted PostgreSQL connections verify TLS certificates and hostnames, using the
provider CA where necessary. Pages-to-Render requests use HTTPS; secrets and the
verified client IP travel only on that authenticated origin path. Direct API access
without the private proxy header is refused. Forwarded headers are not blindly
trusted. `/health` and `/ready` reveal no user or configuration data.

CSP, HSTS, frame denial and MIME-sniffing protection cover the API and Pages static
assets. Input is validated with Zod; Drizzle parameterizes database queries. API
responses are no-store. The PWA precaches static assets only. Exact scans of the
production web assets found no configured JWT secret, database URI or password.

## Verification and remaining deployment work

See [verification results](verification.md) for command results and test counts.
The dependency audit currently reports zero advisories. These checks establish
specific behavior; they are not a guarantee against every security vulnerability.

Before publication, configure the restricted database role, provider secrets,
HTTPS origins and Pages Function compatibility date. Verify cookies, private-cache
exclusion and direct-origin rejection on the deployed hosts. Independent PostgreSQL
load/concurrency testing and physical-device installation have not been performed.

Limits use memory in one API process; scaling requires a shared rate limiter.
There is no email verification, password reset, MFA, registration challenge or
scheduled expired-session cleanup. Keep consumed refresh hashes until their
family expires so replay detection remains effective, then remove expired families
through reviewed operator maintenance. Free hosting has quotas and cold starts.

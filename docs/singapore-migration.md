# Singapore migration status

The requested migration uses `.github/workflows/singapore.yml`: prepare creates a
single `daymark-singapore` Free service using the current service's environment,
then checks readiness. Cutover verifies the Free Singapore target and patches
only Pages' production `API_ORIGIN` before publishing Pages. Oregon is retained.
No database is migrated. Runtime credentials are copied within the protected
runner without being printed or stored as artifacts.

The Free Singapore service is `srv-dc7fubt9fdbs7394jg0g`, at
`https://daymark-singapore.onrender.com`. Preparation passed readiness on
2026-12-02. Cutover workflow run `46813774125` passed, and the production site
at `https://daymark-91m.pages.dev` now uses this service. The database remains
the existing Supabase database.

Render's immutable global pnpm path prevented `corepack enable` during build.
Builds now use `corepack pnpm` directly. The runtime launches the compiled API
with `node apps/api/dist/server.js`; readiness passed after removing the pnpm
startup wrapper. The Blueprint records these verified Singapore commands.

The GitHub `production` environment's `RENDER_SERVICE_ID` selects Singapore.
`RENDER_PREVIOUS_SERVICE_ID` retains Oregon's ID for rollback. The Render API key
has the service permissions required for provisioning and deployment. Never
print or commit the key or copied environment values.

Production smoke checks verified readiness (200), the frontend (200), and
signed-out session handling (401 with `Cache-Control: no-store`). Direct API
access without the origin proxy secret remains blocked (403 `PROXY_REQUIRED`).
The Blueprint records the Singapore service name and region. Oregon remains
available for rollback; removing it is a separate operator decision.
Both Free services consume the workspace's shared free-instance hours while active.

The deployment helper accepts the existing hook only when its service ID matches
the selected service. A different target uses the Render API, preventing the old
Oregon hook from deploying the wrong service after migration.

Pages uses the root `wrangler.jsonc` as configuration source of truth. Its `vars`
records the non-secret Singapore `API_ORIGIN`; dashboard-only configuration can
be replaced on deployment. The proxy secret remains a Cloudflare secret. Both
deployment workflows check the public frontend and signed-out API after publish
so a missing proxy binding fails deployment verification.

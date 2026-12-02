# Singapore migration status

The requested migration uses `.github/workflows/singapore.yml`: prepare creates a
single `daymark-singapore` Free service using the current service's environment,
then checks readiness. Cutover verifies the Free Singapore target and patches
only Pages' production `API_ORIGIN` before publishing Pages. Oregon is retained.
No database is migrated. Runtime credentials are copied within the protected
runner without being printed or stored as artifacts.

The Free Singapore service is `srv-dc7fubt9fdbs7394jg0g`, at
`https://daymark-singapore.onrender.com`. Preparation passed readiness on
2026-12-02. The database remains the existing Supabase database.

Render's immutable global pnpm path prevented `corepack enable` during build.
Builds now use `corepack pnpm` directly. The runtime launches the compiled API
with `node apps/api/dist/server.js`; readiness passed after removing the pnpm
startup wrapper. The Blueprint records these verified Singapore commands.

Update the GitHub `production` environment's `RENDER_API_KEY` with a Render key
that can create services (`services.read_write`), read/copy the source service's
environment, and create/read deployments for the new service. Do not paste the
key into chat or commit it. Then rerun preparation.

After readiness succeeds, update `RENDER_SERVICE_ID` to the verified target ID,
run cutover with that ID, and verify the production API and signed-out refresh.
Update the Blueprint to the Singapore service name/region after creation. Keep
Oregon until cutover verification; removing it is a separate operator decision.
Both Free services consume the workspace's shared free-instance hours while active.

The deployment helper accepts the existing hook only when its service ID matches
the selected service. A different target uses the Render API, preventing the old
Oregon hook from deploying the wrong service after migration.

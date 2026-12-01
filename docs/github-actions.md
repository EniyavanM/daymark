# GitHub Actions CI and CD

CI validates pushes and pull requests: formatting, types, PostgreSQL and edge
tests, production build and desktop/mobile browser tests. It saves validated web
assets for deployment. Production CD runs on main pushes or manual dispatch from
main, only when the repository variable `DEPLOY_ENABLED` equals `true`.

CD runs the reusable CI workflow, deploys that exact commit to Render, waits for
its deployment to become live, then uploads the tested web artifact and the same
commit's root Pages Functions. Deployment jobs serialize and do not cancel a
running production release. A failed API deployment blocks the frontend release.
There is no automatic rollback across providers; inspect the failed release and
redeploy the previous compatible commit if needed.

Create a GitHub environment named `production`. Configure these settings under
Settings → Secrets and variables → Actions (or the production environment):

| Kind                | Name                       | Value                                                       |
| ------------------- | -------------------------- | ----------------------------------------------------------- |
| Secret              | `RENDER_DEPLOY_HOOK_URL`   | Render service Settings → Deploy Hook                       |
| Secret              | `RENDER_API_KEY`           | Render API key used to read deployment status               |
| Variable            | `RENDER_SERVICE_ID`        | Target `srv-...` service ID                                 |
| Secret              | `CLOUDFLARE_API_TOKEN`     | Token scoped to the intended account, Pages Edit permission |
| Secret              | `CLOUDFLARE_ACCOUNT_ID`    | Cloudflare account ID                                       |
| Variable            | `CLOUDFLARE_PAGES_PROJECT` | Existing Pages project name, production branch main         |
| Repository variable | `DEPLOY_ENABLED`           | Set `true` only after all setup is complete                 |

Follow [hosting setup](deployment.md) first. Keep database/JWT/proxy secrets in
the provider runtime settings. GitHub needs deployment credentials only.
Configure Pages production compatibility date and bindings as documented there.
The repository's `wrangler.jsonc` records the Pages output directory and
compatibility date without storing any secrets.
Disable Pages Git automatic production and preview builds, and disable Render
automatic deployment (`autoDeployTrigger: off` in the Blueprint). Otherwise a
provider could deploy before tests finish. The GitHub runner uploads through
Wrangler; the root Functions directory is included alongside the tested assets.

Apply reviewed database migrations using the migration identity before enabling
a release requiring them. This workflow intentionally does not give GitHub the
database administrator password or run migrations with the runtime identity.
Use backward-compatible schema changes for the sequential API/frontend rollout.

The existing CI workflow also runs on main pushes, so an enabled CD run performs
its own validation in addition to normal CI. This costs extra private-repository
Actions minutes. Monitor GitHub included minutes and provider free-tier quotas;
no paid service is created by these files. Actual deployment remains disabled
until settings and credentials are supplied.

References: [Cloudflare CI upload](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/),
[Render deploy hooks](https://render.com/docs/deploy-hooks).

# Cloudflare Pages API proxy

The root `functions/api/[[path]].ts` handler sends `/api/*` to the exact HTTPS
origin configured in the `API_ORIGIN` binding. The browser continues to use the
Pages hostname for API requests and host-scoped cookies. The proxy preserves the
browser's `Origin` for the Fastify CSRF check, forwards the application request
headers, and replaces both internal identity headers with the private
`ORIGIN_PROXY_SECRET` binding and Cloudflare's `CF-Connecting-IP`. Fastify validates
the origin secret and the IP address.

The handler caps request bodies at 16 KiB. It checks `Content-Length` early and
counts streamed bytes before forwarding. Upstream fetches use a 65-second timeout
to accommodate Render cold starts. Redirect responses produce a generic gateway
error without sending the browser any redirect headers or cookies. Each upstream
`Set-Cookie` on an allowed response remains a separate header. All proxy responses
send `Cache-Control: no-store`.

Use a Pages compatibility date of 2024-11-11 or later for the upstream
`cache: "no-store"` option. The build copies `apps/web/public/_routes.json`
and `apps/web/public/_headers` into `apps/web/dist`. The routing file invokes
Functions for `/api/*`. The static headers include same-origin CSP with inline
styles for UI components, HSTS, MIME-sniffing protection and frame blocking.
See the [deployment guide](./deployment.md) for bindings and smoke tests.
[Cloudflare cache compatibility](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#enable-cache-no-store-http-standard-api)

## Local verification

- `pnpm exec vitest run tests/edge` passed all 18 tests with a mocked upstream.
- `pnpm exec biome check functions tests/edge apps/web/public/_routes.json` passed.
- `pnpm exec tsc -p tsconfig.tools.json --noEmit` passed.
- `pnpm build:pages` passed. The output included both Pages metadata files and
  the generated service worker.

Live Pages routing, Render cold starts and browser cookie handling across the
deployed services still require the deployment smoke tests.

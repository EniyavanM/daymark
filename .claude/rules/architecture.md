# Architecture and component boundaries

- Use the confirmed stack in `CLAUDE.md`. Keep `apps/web` and `apps/api` separate
  packages in one pnpm workspace; keep the API one modular deployable service.
- Share browser-safe Zod contracts through `packages/contracts`. Never export
  database clients, server environment variables, JWT secrets, or password logic
  from packages imported by the frontend.
- Use TanStack Query for remote state and explicit invalidation after mutations.
  Use Drizzle for PostgreSQL persistence and reviewed migrations.
- Enforce workspace ownership on every data operation using the authenticated
  server identity. Do not trust a client-supplied workspace ID as authorization.
- Never persist authentication tokens in localStorage or IndexedDB, or cache
  private API responses in the PWA service worker.
- Organize domain behavior by feature; keep application entry points focused on
  routing and composition.
- Keep business rules independent of UI rendering and framework request handlers
  where that separation improves clarity and testability.
- Feature modules may depend on shared infrastructure and UI. Shared modules must
  not depend on feature implementations. Avoid circular imports.
- Prefer explicit imports and small public interfaces between features.
- Start with direct, readable implementations. Introduce services, repositories,
  interfaces, or factories only when they solve a concrete boundary or reuse need.
- Keep feature-specific UI inside its feature. Promote a component to shared UI
  when it has a stable, general responsibility and real consumers.
- Build components around clear responsibilities and explicit inputs. Prefer
  composition to large components controlled by many unrelated boolean props.
- Keep local UI state local. Introduce global state only for demonstrated shared
  ownership; avoid duplicating server state in multiple stores.
- Centralize external access and configuration behind clear adapters. Keep
  persistence details out of presentation components.
- If a UI is required, use consistent design tokens and accessible primitives.
  Support responsive layouts, keyboard navigation, and loading, empty, error,
  success, and disabled states where relevant.
- Select infrastructure and deployment architecture from confirmed requirements;
  do not add services merely to populate a folder structure.

# Code quality and verification

- Use the selected stack's idioms and formatter. Keep naming consistent with the
  domain and prefer explicit, readable code over clever shortcuts.
- Enable strict type checking when the selected language supports it. Avoid
  bypassing checks with untyped escape hatches or suppressed errors.
- Validate untrusted runtime input even when compile-time types are present.
- Keep functions focused and side effects visible. Extract duplication when it
  represents the same responsibility, not merely similar-looking lines.
- Handle failures deliberately. Do not swallow exceptions or return fake success;
  give callers actionable errors without exposing internal details.
- Comments should explain intent, constraints, and non-obvious tradeoffs. Remove
  stale comments and temporary debug output.
- Add tests for business rules, regressions, authorization boundaries, and critical
  workflows. Prefer observable behavior over implementation-detail assertions.
- Avoid redundant tests for static instructions or trivial reversible edits.
- Keep tests deterministic; use explicit clocks and controlled external boundaries
  where needed. Do not require production credentials for local tests.
- Run the repository's applicable lint, type, test, and build checks after code
  changes. Report skipped or blocked checks and their reason accurately.
- Document exact setup commands, environment variable names, and migration steps
  once implemented. Do not claim a command passed without observing its result.

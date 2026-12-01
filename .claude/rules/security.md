# Security and data handling

- Never commit credentials, access tokens, private keys, or production data.
  Document variable names with placeholder values in an environment example file
  when an application actually needs configuration.
- Read secrets only on trusted server boundaries. Never expose them through
  browser bundles, client-prefixed environment variables, logs, or error messages.
- Validate and normalize external input at the boundary. Use parameterized queries
  or safe ORM APIs rather than constructing executable queries from input.
- Enforce authentication and resource-level authorization on the server for every
  protected operation. Hiding controls in a UI is not access control.
- Use established authentication and cryptographic libraries when required. Avoid
  custom password storage, token signing, or cryptographic schemes.
- Apply CSRF protection for cookie-authenticated mutations and configure cookies,
  CORS, and security headers to match the application's actual deployment model.
- Render untrusted text safely. Sanitize intentionally supported rich HTML with an
  established sanitizer rather than passing raw content to HTML sinks.
- Keep logs useful while excluding secrets and unnecessary personal information.
- Introduce dependencies deliberately, maintain the chosen lockfile, and address
  relevant security findings without disabling verification controls.
- Preserve the 15-minute access and fixed seven-day refresh-family limits. Rotate
  refresh credentials atomically; persist hashes only and revoke known-token
  replay. Keep consumed hashes until family expiry. Serialize browser renewal and
  fence account changes before any private mutation, refresh or logout side effect.
- Require the private Pages origin secret and validate the authenticated client IP
  before production API throttling. Never trust arbitrary forwarding headers.
  Production database logins must neither own tracker tables nor be able to assume
  an owner/administrator role. Keep migration credentials separate from runtime.

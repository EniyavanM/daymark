# GitHub deployment implementation

Use the existing approved Pages + Render architecture and pnpm stack.

- [x] Make CI reusable, retain tested web assets, and bound job time.
- [x] Add main-only, explicitly enabled production deployment with sequential API
      and frontend jobs and serialized releases.
- [x] Request the exact validated Render commit and poll its deployment ID to live
      before publishing Pages assets plus Functions.
- [x] Document provider credentials, runtime bindings, migration prerequisites,
      automatic-deployment settings and private-repository Actions quotas.
- [x] Check formatting and script syntax. Live execution requires provider secrets.

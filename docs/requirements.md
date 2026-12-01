# Daily tracker requirements

## Evidence

Source: https://chatgpt.com/share/6b0e4f2b-a630-83ec-9151-2eee915289aa
Accessed 2026-12-01. The user's messages were visible; the prior assistant's
response bodies were not. The technology stack was supplied directly in this chat
and is recorded in `../CLAUDE.md`.

## Confirmed requirements

- A simple application intended to run without ongoing cost where possible.
- For each date, enter task names and mark each complete or incomplete.
- For each date, enter food names and mark whether each was completed that day.
- Show the current day automatically and allow calendar-based tracking by date.
- Provide charts and mobile installation as a PWA.
- Show a daily Thirukkural and its meaning at the top of the page.
- Provide account registration and login with separate user workspaces.
- Use JWTs in secure HttpOnly cookies and Argon2id password hashing.
- Never persist plaintext passwords. Password hashes must be stored for login.
- Use the confirmed stack, Render for deployment, and GitHub for version control.

## Proposed first-release decisions

These are engineering proposals, not statements of additional user requirements.

- One private workspace per account; no collaboration or workspace switching.
- Day rollover opens a new date with empty lists; past entries remain intact.
  Recurring templates and automatic copying of yesterday's items are deferred.
- Support adding, toggling, renaming, and deleting task and food entries.
- Charts show task and food completion over the last seven days ending on the
  selected date; food tracking is a checklist, not a nutrition or calorie model.
- Default account time zone to Asia/Kolkata; use the workspace time zone for date
  boundaries. Historical dates remain explicit calendar dates.
- PWA installation and static offline shell; no offline edits in the first release.
- Use verified Tamil couplets with attributed, licensed meanings. Do not invent
  translations or assume a modern commentary may be redistributed.

## Verification targets

- Two accounts cannot read or mutate each other's entries, including guessed IDs.
- Saving or toggling an entry persists across reload and stays on its chosen date.
- Calendar navigation and day rollover do not overwrite historical entries.
- Charts match stored completed and total entry counts for each date.
- Registration persists only an Argon2id hash; JWT cookies are HttpOnly and Secure
  in production; logout revokes the session.
- Authenticated API responses are not stored by the service worker.
- Keyboard users and mobile users can complete the core checklist workflow.

## External setup and unresolved evidence

Deployment is not authorized by a choice of deployment provider alone. Credentials,
a Supabase project, a Render account, and a GitHub repository have not been supplied.
Verify current free-plan availability and limits before claiming no-cost hosting.
A source-pinned Thirukkural dataset is bundled with its Apache-2.0 license and
historic English verse translation; see `../THIRD_PARTY_NOTICES.md`.

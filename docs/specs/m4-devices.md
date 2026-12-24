# M4 device control spec (Orbit 1.1)

> History. The living spec is [docs/SPEC.md](../SPEC.md).

Status: 24 December 2026. Planned after 1.0. Cards T11–T14 in
[ROADMAP.md](../../ROADMAP.md), tracked in [BOARD.md](../../BOARD.md).

## Problem and who it is for

Today a member can be signed in on more than one device, but the app does not
show it. Settings has **Sign out of this device** and **Create a new key**.
Signing out other devices is possible only by making a new sign-in key, which
also invalidates the key the member wrote down. A member who loses a phone or
signs in on a shared computer cannot tell which devices still have access, and
cannot end one without changing their key.

This is for the member who uses Orbit on a phone and a laptop, and for the
member who wants to remove one device after losing it or lending it. It fits
the existing rules: up to six seats, no owner role, the random key is the
account, no passwords, no analytics.

## In scope

- A short label, a client kind, an opaque public session id and a last-seen
  time for each session row (migration step 3).
- A **Signed-in devices** list in Settings: label, sign-in date, last seen
  time and a **This device** marker.
- Rename the current device (for example "B1NDL's laptop").
- **Sign out** one other device, and **Sign out other devices** with one
  confirm. Neither touches the sign-in key.
- A push subscription is linked to the session that created it, so signing a
  device out removes its subscriptions too.
- The session list is added to `export.json`.
- Privacy note, operations note, changelog and release checklist updates.

## Out of scope

- Passkeys, TOTP, passwords or any second login factor.
- Signing out a device from another device's session without its own token
  (each request acts on the signed-in member's own sessions only).
- Remote wipe of local data on the other device. The other device gets 401 on
  its next request and its client signs out and clears its local token and
  snapshot, as it does now when removed.
- Device location, IP address or full user-agent storage.
- Session history or an audit log.
- Changes to member removal, reserved seats, invite links or the realtime room.
- Any change to the 1.0 gate, any app code in this docs-only turn, or tests
  in `test/smoke.mjs` from this turn.

## User-facing behaviour

### Settings → Signed-in devices

1. Settings has a **Signed-in devices** row above **Sign-in key**. It opens a
   sheet that loads `GET /api/sessions`.
2. Each row shows the label, **This device** for the current session, the
   sign-in date and the last seen time ("Last seen 2 hours ago", or "Last seen
   just now"). Rows are ordered with the current device first, then by last
   seen, newest first.
3. The current device row has a **Rename** action. It opens a small input with
   the current label, a 40-character limit, **Cancel** and **Save**. Saving
   calls `PATCH /api/sessions/:id` and refreshes the list. A failed save shows
   the same plain error style as the other Settings rows.
4. Every other device row has a **Sign out** action. It asks: `Sign out
   "<label>"? That device will need your sign-in key to come back.` On
   confirm it calls `DELETE /api/sessions/:id`. Cancel sends no request.
5. When there is at least one other device, the sheet shows **Sign out other
   devices**. It asks: `Sign out all other devices? Only this device will stay
   signed in. Your sign-in key still works.` On confirm it calls
   `POST /api/sessions/signout-others`.
6. If the member has no sign-in key, **Sign out** and **Sign out other
   devices** are blocked with the same guard as T10 sign-out: "Make a sign-in
   key first. You need it to come back." No request is sent. **Rename** still
   works. The server does not need this guard; it is client copy.
7. The current device signs out only through the existing **Sign out of this
   device** row, not from the list.

### Other devices after sign-out

- The signed-out device's next API call returns 401. Its existing client flow
  then clears the local token and snapshot and shows the gate. Push
  subscriptions for that session are gone, so no new push is sent to it.
- The signed-out device can return with the member's sign-in key, like any
  new device. The seat and the key do not change.

### Device label on this device

- The client builds a short label once at session creation (for example
  `iPhone · Safari`, `Android · Chrome`, `Windows · Edge`, `Mac · Safari`,
  `Orbit Now`). If it cannot tell, it uses `This device`.
- The label is sent as `device` in the body of `POST /api/circle`,
  `POST /api/join`, `POST /api/signin` and `POST /api/rejoin`, and stored on
  the new session row. Existing sessions without a label show `Device` until
  the member renames them.
- No full user agent, IP address or location is sent or stored for the list.

## Data model and migration

Migration step 3, name `device sessions`, in `src/migrations.ts` after step 2
(`safer invite links`). Never edit steps 1 or 2.

Change to `sessions`:

| Column | Type | Meaning |
| --- | --- | --- |
| `id` | `TEXT` | Opaque public session id, 16 random bytes base64url (22 chars). Not a credential. |
| `label` | `TEXT` | Short device label, 1–40 characters. `NULL` on backfilled rows. |
| `client` | `TEXT` | `web`, `mini` or `desktop`. Default `web` when missing. |
| `last_seen_at` | `INTEGER` | Last authenticated request time in ms, updated at most once per hour per session. |

Change to `subs`:

| Column | Type | Meaning |
| --- | --- | --- |
| `session_id` | `TEXT` | Public id of the session that created the subscription. `NULL` for old rows. |

Migration statements:

- Add the five columns only when missing, using the same
  `pragma_table_info` check as the baseline step, so a rerun is safe (D1 has
  no `ADD COLUMN IF NOT EXISTS`).
- `CREATE UNIQUE INDEX IF NOT EXISTS sessions_id ON sessions(id)`.
- `CREATE INDEX IF NOT EXISTS subs_session ON subs(session_id)`.
- Backfill existing rows:
  `UPDATE sessions SET id = lower(hex(randomblob(16))) WHERE id IS NULL OR id = ''`,
  `UPDATE sessions SET last_seen_at = created_at WHERE last_seen_at IS NULL`,
  `UPDATE sessions SET client = 'web' WHERE client IS NULL`.
- The existing `members.token_hash` legacy anchor and `sessions.token_hash`
  stay as they are. The raw token and its hash are never returned by any API.
- Old sessions keep working with no label; they show as `Device` in the list
  and can still be signed out.
- Old push subscriptions keep `session_id = NULL`. They still work and are
  still removed on leave, removal and circle delete. They are not removed by
  a device sign-out because the server cannot tell which device they belonged
  to. New subscriptions get the current session's id.

No change to the D1 row limit for a six-seat circle: sessions are capped by
the existing one-year expiry and the 30/hour sign-out limit.

## API routes

All routes are under the existing `/api/*` gate: `APP_SECRET` must be set
(else 503), same-origin check for mutating routes, strict security headers,
JSON body reads capped at 4 kB. "Session" auth means the existing bearer token
or `orbit_session` cookie.

| Method | Path | Auth | Rate limit | Behaviour |
| --- | --- | --- | --- | --- |
| `GET` | `/api/sessions` | Session | None (read, like `/api/me`) | Returns `{ sessions: [{ id, label, client, createdAt, lastSeenAt, current }] }` for the signed-in member only, current first, then `lastSeenAt` newest first. Never returns `token_hash` or the token. |
| `PATCH` | `/api/sessions/:id` | Session | 30/hour per member (`session-rename:<memberId>`) | Body `{ label }`. Cleans the label (trim, 1–40 chars, no control chars or `<>`), updates the member's own session row. Unknown or other-member id returns 404 `not_found`. Returns `{ ok: true, session }`. |
| `DELETE` | `/api/sessions/:id` | Session | 30/hour per member (`session-end:<memberId>`) | Deletes the member's own session row and its `subs` rows (`subs.session_id = id`). Rotates the legacy `members.token_hash` anchor when it matches that session, as sign-out does. Unknown or other-member id returns 404 `not_found`. If the id is the current session, clears the session cookie like `DELETE /api/session/cookie`. Returns `{ ok: true }`. |
| `POST` | `/api/sessions/signout-others` | Session | 10/hour per member (`session-end-others:<memberId>`) | Deletes every session row for the member except the current one, and the `subs` rows linked to those sessions. Leaves the current session, its subscriptions, `recovery_hash` (the sign-in key) and the key's hash untouched. Returns `{ ok: true, signedOut: n }`. |

Changes to existing routes (no new route, limits unchanged):

- `POST /api/circle`, `POST /api/join`, `POST /api/signin` and
  `POST /api/rejoin` accept an optional `device` label and write `id`,
  `label`, `client` and `last_seen_at` into the new session row. Use one
  shared session-insert helper; do not edit each insert by hand.
- `GET /api/me` and `GET /api/boot` do not change shape. `GET /api/export`
  adds `sessions` in `export.json` with the same fields as
  `GET /api/sessions`, no hashes.
- `POST /api/push/subscribe` stores the current session's public id in
  `subs.session_id` on insert and on conflict update.
- Auth records `last_seen_at` at most once per hour per session (one guarded
  `UPDATE sessions SET last_seen_at = ? WHERE token_hash = ? AND (last_seen_at IS NULL OR last_seen_at < ?)`,
  run in the existing auth batch or after the response with `waitUntil` where
  a batch is not already used). Do not add a D1 round trip to every request.
- Rate-limit keys follow the existing `allow()` and
  `allowBySessionStmt()` patterns and the `attempts` table. Member rate-limit
  counters are already cleared on leave, seat release, expired-seat cleanup
  and circle delete.

Error codes use the existing `fail()` shape: `unauthorized` 401,
`rate_limited` 429, `not_found` 404, `invalid_label` 400, `method_not_allowed`
405.

## Security and privacy constraints

- **Every new mutating route is rate-limited and has a 429 test**: `PATCH
  /api/sessions/:id` (30/hour), `DELETE /api/sessions/:id` (30/hour) and
  `POST /api/sessions/signout-others` (10/hour). A 429 returns before any
  write, so a denied call changes no session, subscription or sign-in key.
- **Ownership only.** Every route filters by the authenticated member id in
  the same guarded statement. Another member's session id and an unknown id
  both return 404, not 403, so ids cannot be probed. A session id is not a
  bearer token and grants no access by itself.
- **No secret in a response.** Responses never include a token, token hash,
  `recovery_hash` or legacy anchor. Export includes no hashes either.
- **Same-origin and CSRF.** The new mutating routes use the same `sameOrigin`
  check as all other mutating routes; a foreign `Origin` returns 403.
- **Strict CSP stays as it is.** No new script, style, image, font or connect
  origin. All client changes live in the existing `app.ts` and `styles.css`
  with the same hashed boot style and no inline script. The build `_headers`
  file and the `/sw.js` app CSP do not change.
- **No analytics.** No new network call, no third-party host, no logging of
  labels or tokens. Labels and session lists are shown only to the owning
  member and are never posted to the realtime room or another member.
- **No extra identifiers.** Store only the short client-built label, client
  kind and timestamps. Do not store IP address, full user agent or geolocation
  for a session.
- **Bounded input.** Label: trimmed, 1–40 characters, control characters and
  `<>` rejected; 4 kB body cap stays. Session id: 22 base64url characters.
  Reject anything else with 404 or 400 before a write.
- **Push follows the session.** Deleting a session deletes its rows in `subs`,
  so a signed-out or lost device gets no further push from that session.
  Existing subscriptions with `session_id = NULL` are a recorded limit.
- **Privacy note must match.** Update `docs/PRIVACY.md` in the same change:
  device label, client kind, last seen time and session-linked push
  subscriptions are stored for the signed-in member; the list is included in
  export; signing out a device removes its subscriptions. The generated
  `/privacy` page and Settings sheet are rebuilt by `bun run build`; never
  hand-edit `dist/public/privacy.html`.
- **Budget.** The app bundle is 49.8 kB gzip against a 50 kB budget. The new
  Settings sheet must be small; if it cannot fit, the owner must decide whether
  to move the budget in `scripts/build.mjs` before the build passes.

## Acceptance criteria

1. Migration step 3 runs after step 2 on a fresh and a v0.9.0-shaped database,
   records version 3 in `schema_migrations`, backfills an `id`, `last_seen_at`
   and `client` on every session, and a second run is a no-op.
2. `GET /api/sessions` returns only the signed-in member's sessions, marks
   exactly the current session, and contains no token or hash.
3. A renamed device shows the new label after reload and in the list.
4. Signing out one device returns 200, its next request returns 401, its push
   rows are gone, the member's other sessions still return 200 and the
   sign-in key still signs in.
5. `POST /api/sessions/signout-others` returns 200, all other sessions return
   401, the current session returns 200 and the sign-in key stays valid.
6. Unknown and other-member session ids return 404 and change nothing.
7. Every new mutating route returns 429 after its limit and has a 429 test;
   the first allowed call and one `429` are both asserted.
8. `export.json` includes the member's session list with no hashes.
9. Settings shows the list, **This device**, rename, per-device **Sign out**
   and **Sign out other devices**; the no-key guard blocks sign-out actions.
10. `bun run check` and `bun run board check` pass; gzip budgets pass or the
    owner has approved a new budget in writing.

## Tests to add

- `test/migrations.mjs`: step 3 upgrade from step 2 with existing sessions and
  subscriptions; backfill of `id`, `last_seen_at` and `client`; unique
  `sessions_id` index; rerun is a no-op; `schema_migrations` records version 3
  with name `device sessions`.
- `test/features.mjs`: session list shape and current marker; no hashes in
  responses; rename valid, invalid, foreign and unknown ids; sign out one
  device revokes only that session and removes only its push rows; sign out
  others keeps current session, its push rows and the sign-in key; new session
  from create, join, sign-in and rejoin has an id and label; legacy session
  without label shows `Device`; export includes sessions without hashes;
  `429` checks for `PATCH /api/sessions/:id`, `DELETE /api/sessions/:id` and
  `POST /api/sessions/signout-others` (with the allowed count and one 429).
- `test/smoke.mjs` (another chat owns this file now; schedule after it lands):
  Settings bundle contains the **Signed-in devices** copy and the no-key
  guard, and the security headers on the new routes (covered by the existing
  header checks if they enumerate `/api/*` paths).

## Rough order of work

1. Review this spec and settle the owner choices below.
2. Migration step 3 and its migration tests.
3. Shared session insert (public id, label, client, last_seen), label cleaner,
   auth last-seen throttle, `subs.session_id` and `/api/push/subscribe`.
4. API routes with ownership guards and rate limits, then feature checks and
   the three 429 tests.
5. Export `sessions` and Settings **Signed-in devices** sheet (list, rename,
   per-device sign-out, sign-out others, no-key guard).
6. Update `docs/PRIVACY.md`, `docs/OPERATIONS.md`, `docs/RELEASE.md`,
   `CHANGELOG.md` and ROADMAP/BOARD progress, then run `bun run check`,
   `bun run board check`, and a preview check on a test circle.

## Choices for the owner

- **App bundle budget.** The app is 49.8 kB of a 50 kB gzip budget. Either keep
  the sheet very small or raise the app budget in `scripts/build.mjs` before
  T12. This spec does not change the budget.
- **Current device in the list.** This spec allows `DELETE /api/sessions/:id`
  on the current session id (clears the cookie), but the UI keeps using the
  existing **Sign out of this device** row. The other choice is to refuse
  deleting the current id with 409.
- **Old push subscriptions.** Old rows have no session link and stay until
  leave, removal or push says gone. If old devices must stop getting push on
  device sign-out, the owner can decide to drop old subscriptions once and ask
  members to turn notifications on again.
- **Passkeys.** Still listed as later work, not part of M4. Decide separately
  whether passkeys fit the "no passwords, key is the account" rule.

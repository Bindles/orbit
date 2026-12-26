# Orbit board

Kanban view of [ROADMAP.md](ROADMAP.md): one card per roadmap item, moved across
five columns. Scope, priority, size and done-when stay in ROADMAP.md; this file
says where each card is now. `bun run board check` fails if the two disagree.

Columns: Backlog → Ready → Doing → Review → Done.

- `bun run board` lists the cards by column.
- `bun run board move T1 done` moves a card.
- `bun run board check` fails if a card is missing, duplicated, or differs from
  ROADMAP.md on priority, size or done-when.

## Backlog

### V5 — Release candidate and 1.0
- milestone: M3
- priority: P0
- size: M
- done-when: Feature freeze. Full checks, migration test, restore drill and preview sign-off pass. Production is backed up first. Deploy, verify an old session, tag `v1.0.0`, publish notes and watch for 48 hours.
- next: Start only when the other release-gate cards are done.

## Ready

### T20 — Native fallback decision
- milestone: M6
- priority: P0
- size: S
- done-when: The M5 acceptance bar is recorded on Nick's Android phone with the preview build hash; if it passes, keep the PWA and record the decision, and if it fails or any main screen takes over one second, start the native Android fallback with the named trigger.
- next: After the preview deploy, run the M5 phone test list on Nick's Android phone, record pass/fail with the build hash, and choose keep PWA or start the native fallback.

### R1 — Git baseline
- milestone: M0
- priority: P0
- size: S
- done-when: Repository is initialized. Ignore `desktop/target/`, screenshots and other generated files. First commit is tagged `v0.9.0`.
- next: Retag `v0.9.0` on the first commit, or record the release-record tag as accepted.

### R4 — Operations note
- milestone: M0
- priority: P0
- size: S
- done-when: One private note lists preview and production URLs, site ID, storage bindings, secret locations, owners, and rotation steps. No secret values in the repo.
- next: Fill the owner names in `docs/OPERATIONS.md`; backup steps wait for R5.

### R5 — Backup and restore drill
- milestone: M0
- priority: P0
- size: M
- done-when: D1 export and an independent R2 object copy are scheduled. Restoring D1 and media to preview is tested. If an independent media copy is not possible, record the accepted media RPO in writing. RPO (most data we can lose) and RTO (time to restore) are written down.
- next: Export D1, restore it on preview, decide where R2 copies live, and write RPO/RTO in `docs/OPERATIONS.md`.
- note: Partial in builds `2781f81a24` and `db6c4af0c0` (26 December 2026): owner-only bounded circle backup/restore (room, active members, messages, moments; 256 KiB manifest, 1,000 messages, 200 moments, 6 members) and R2 saved copies for rollback are built and tested locally, and now include circle R2 media bytes under a 25 MiB media cap per backup/content copy (over cap refused with `media_too_large`; missing media reported). No schedule or preview restore drill yet, RPO/RTO still unset.

### U4 — Push on/off control
- milestone: M2
- priority: P1
- size: S
- done-when: Settings has a working toggle that subscribes and unsubscribes this device, plus the test action. Denied and unsupported states are clear.
- next: Add a real state toggle beside the current "Turn on notifications" button.

### U5 — Accessibility pass
- milestone: M2
- priority: P0
- size: M
- done-when: Every Settings control has a label. Core flows meet WCAG 2.2 AA for contrast, keyboard, focus, 200% zoom, target size and reduced motion. An axe check runs in CI. 320 px width works.
- next: Audit Settings labels and contrast, then add the axe check to `bun run check`.

### U7 — Device matrix
- milestone: M2
- priority: P0
- size: M
- done-when: Test and record: iOS installed PWA (16.4+), Android Chrome with share target, Windows Chrome and Edge, macOS Safari. Cover install, push, offline launch, reconnect and the 320 px layout.
- next: Run the flows on each named device and record the results in docs.

### V3 — Health and alerts
- milestone: M3
- priority: P1
- size: S
- done-when: `/api/health` reports version and build. A 5xx alert and an uptime probe are live. Logs never hold message bodies, tokens or push endpoints.
- next: Set up the uptime probe and alert on the preview and production URLs.

### V4 — Security and dependency review
- milestone: M3
- priority: P0
- size: M
- done-when: CSP, headers, session and key flow, secret scan and dependency audit are reviewed. No open P0 or P1 defect.
- next: Run the dependency audit and any remaining secret scan; the CSP, headers and route-role review is recorded in `docs/SECURITY.md`.
- note: 26 December 2026 trust pass fixed owner-only invite management and added owner-only backup/restore/rollback plus circle-scoped write/leave guards with tests; findings in `docs/SECURITY.md`. Dependency audit still open.

## Doing

### R6 — Release and rollback checklist
- milestone: M0
- priority: P0
- size: S
- done-when: Preview → verify → production → verify is written. Keeping the last build and rolling back is tested.
- next: Run the rollback drill on preview and record the result in `docs/RELEASE.md`.
- note: `docs/RELEASE.md` is written; in-app settings/content rollback is built and tested locally (build `2781f81a24`), but the preview/build rollback drill is not run.

### T6 — Complete leave cleanup
- milestone: M1
- priority: P0
- size: M
- done-when: Self-leave and removal-with-delete remove the member's R2 originals and every thumbnail, reactions, moments and asks aimed at them. Message delete removes its original and every thumbnail too. The last member leaving deletes the circle. An orphan check returns zero.
- next: Build the orphan check (D1 media keys against R2 objects) and run it on preview.
- note: Cleanup paths have tests; last leave and circle delete sweep every R2 object under the circle's media and thumbnail prefixes and clear member-seat rate-limit counters. A local check confirmed a never-attached upload was gone after circle delete (not asserted in smoke). The orphan check and large-scale thumbnail deletion are not tested.

### V2 — Performance and install budget
- milestone: M3
- priority: P1
- size: S
- done-when: The build fails over set gzip budgets (for example app 50 kB, shell 75 kB). Lighthouse and installability checks run on preview.
- next: Run Lighthouse and installability checks on preview.
- note: The build fails over gzip budgets: app 50 kB, client total 75 kB, Worker 30 kB. Local build `f8cbf423df` is 49.8 kB app, 71.1 kB client total, 27.6 kB Worker (T10 adds 0.1 kB gzip to the app, 0.2 kB under the 50 kB budget). The polish pass makes the service worker install reload only `/` and `/mini` and revalidate the other 13 shell URLs through the HTTP cache; a local fresh-profile server log showed `app.js`, `styles.css` and `icon-192.png` return `304 Not Modified` during install (about 245 kB less downloaded) with all 15 URLs still cached.

## Review

### T3 — Versioned migrations
- milestone: M1
- priority: P0
- size: M
- done-when: A schema version table records each migration. A test upgrades a production-like copy with legacy members and sessions, and asserts that a signed-out legacy token stays invalid. Boot no longer guesses.
- next: Read `schema_migrations` on the preview D1 (version 1, version 2 and `applied_at`) from the Sites D1 console or an authenticated Wrangler query; the preview boot migration already ran without error.
- note: Preview build `8b55878a5b` (local build `f8cbf423df` has the same migration code): `src/migrations.ts` holds numbered steps and `schema_migrations` records version, name and applied time. Boot reads the table and runs only pending steps; a normal cold start runs no DDL, and only step 1 inspects columns once when adopting a pre-migration database. `dc8a877741` reads the version in one D1 query on a normal cold start and creates the table only when the read reports `no such table`; all 12 migration checks and a fresh local D1 boot pass. Version 1 adopts fresh, very old and v0.9.0 production-shaped databases once, adds missing columns and indexes, and backfills legacy sessions. Version 2 (`safer invite links`) adds the `invites` table and its circle index. Twelve migration checks in `test/migrations.mjs` use in-memory copies with fixed DDL: old-database upgrade through version 2, v0.9.0 adoption, active legacy token gets a session, signed-out legacy token stays invalid, no-op rerun, lost version record recovery, recorded newer version stops older code, and concurrent first boots record one row per step. A legacy-shaped temporary local D1 migrated by the real local Worker let an active legacy token sign in (200) and kept a signed-out token at 401. Local build `512046680d` recorded version 1 on boot; `cefc403f58` added step 2 on the existing local D1. Preview builds `60e9cb70c7` and `fa17b3076c` booted the migration path without error; `POST /api/invites` works (21 Dec live check), so step 1 and step 2 ran and `migrate()` recorded versions 1 and 2; the preview D1 rows were not read directly (no preview D1 query access from the local session). Production runs `b636be1c3a` without migrations.

### T1 — Headers on every response
- milestone: M1
- priority: P0
- size: M
- done-when: CSP with hashes or a nonce and no unsafe inline script, HSTS in production, nosniff, frame, referrer and permissions headers are on HTML, JS, WASM and media. The shell, mini and signed media URLs still work.
- next: Confirm the headers on production after the production deploy; preview `fa17b3076c` passed the header check and the browser pass, preview `dc8a877741` passed a header spot check, and preview `8b55878a5b` carries the app CSP on `/sw.js`, `app.js?v=8b55878a5b` with an ETag, and `VERSION = 'orbit-8b55878a5b'`; local `f8cbf423df` adds Worker-path `/sw.js` CSP smoke checks.
- note: Local build `512046680d`: Worker sets headers on API and client-route responses; generated `_headers` covers existing static files, including the static privacy page and its CSS. CSP allows only same-origin scripts and the boot style by hash. Smoke checks cover shell, mini, bundles, manifest, privacy page and CSS, signed media, API and HSTS on HTTPS. Preview live check on `60e9cb70c7` (21 Dec 2026): CSP (`script-src 'self'`, no unsafe inline script, boot style by hash), HSTS, nosniff, frame, referrer and permissions headers on `/`, `/mini`, `/app.js`, `/mini.js`, `/styles.css`, `/mini.css`, `/manifest.webmanifest`, `/sw.js`, `/privacy`, `/privacy.css` and `/api/health` (API CSP `default-src 'none'`). Preview host bug fixed in `fa17b3076c`: the Worker serves static files there, and `secure()` gave `/sw.js` the plain `default-src 'none'` CSP, which bound the service worker and blocked its fetches; `/sw.js` now gets the app CSP (with `connect-src 'self'`), and a smoke check requires it. Live check on `fa17b3076c`: `/sw.js` carries the app CSP, the shell loads `app.js?v=fa17b3076c` and `sw.js` is `orbit-fa17b3076c`; in a browser the service worker cached all 15 shell URLs, `/privacy` loaded with the worker active, and the invite gate worked online. Local build `dc8a877741`: `secure()` reuses the parsed request URL (no second URL parse per response); preview `/sw.js` on `dc8a877741` still carries the app CSP with `connect-src 'self' https: ws: wss:`, and a fresh incognito tab loaded the gate with the worker active and all 15 shell URLs cached. Live spot check on `8b55878a5b`: `/sw.js` carries the app CSP with `VERSION = 'orbit-8b55878a5b'` and `RELOAD = new Set(['/', '/mini'])`; `/app.js?v=8b55878a5b` returns `ETag` and `Cache-Control: public, max-age=0, must-revalidate`; a fresh incognito tab on preview showed `app.js?v=8b55878a5b` with the worker active and all 15 shell URLs cached. Local build `f8cbf423df` (not deployed): the CSP strings and response headers live in `src/security.ts`, shared with the generated `_headers` in `scripts/build.mjs`; the smoke check calls the Worker's `secure()` with `/sw.js` as the preview host does, and a focused check fails if `/sw.js` gets `default-src 'none'`.

### T7 — Export and delete circle
- milestone: M1
- priority: P0
- size: M
- done-when: A member can export their profile, visible messages, moments and actual media files, not only expiring links. The last member can delete the circle after a confirm. Tests cover both.
- next: Verify the export download and delete-circle confirm on a real phone.
- note: Local build `512046680d`: `GET /api/export` streams a zip (`src/zip.ts`) with `export.json`, `README.txt` and original media read once via `head()` plus `get()`; Settings has **Export my data** and **Delete the circle** (last member only, after confirm). `DELETE /api/circle` sweeps every R2 object under the circle's media and thumbnail prefixes, member rate-limit counters and all circle and member rows. Smoke checks parse the zip, compare original bytes and test refusal, success, revocation, invite-code loss and media removal; a local browser run exported and deleted a test circle. Preview live check on `60e9cb70c7` (21 Dec 2026, HTTP only): export returned a zip with `README.txt`, `export.json` (build `60e9cb70c7`, profile, circle, two members, messages, moments) and the original PNG bytes for both members, with a deleted message left out; delete circle from a foreign origin returned 403, was refused (409) while a second member was active, then succeeded for the last member; both sessions returned 401, export 401, media 404, and the join code and invite link 404. The test circle was deleted. Browser pass on preview `fa17b3076c` (22 Dec 2026): Settings footer showed `Orbit 0.9.0 · build fa17b3076c`; **Export my data** returned 200, made a 1,429-byte `application/zip` download (`orbit-Browser-Pass-Circle-2026-12-22.zip`) and showed "Export ready"; **Delete the circle** showed the confirm text, Cancel sent no request (`/api/me` still 200), and Confirm deleted the circle (200), returned to the gate, cleared token and snapshot, and the old token returned 401 on `/api/me` and `/api/export`. The test circle was deleted.

### T8 — Privacy note
- milestone: M1
- priority: P0
- size: S
- done-when: In-app link and README explain: data is readable by the server, where it lives, who processes it (Cloudflare and push services), retention, push endpoints, who sees phone numbers, no analytics, rights (access, export, deletion), the lost-key rule and a contact or complaint route.
- next: Name the contact owner in `docs/OPERATIONS.md` and review the note before 1.0.
- note: Local build `512046680d`: `docs/PRIVACY.md` is the single source. The build generates the static `/privacy` page (no JavaScript) and `privacy.css`, injects the same sections into the Settings sheet, and the gate and Settings link to the page. The service worker leaves `/privacy` to the network. README has a shorter summary. Preview live check on `60e9cb70c7` (21 Dec 2026): `/privacy` and `/privacy.html` return the static page (200, HTML, no script) with security headers. The earlier preview build `cefc403f58` exposed a redirect loop: the preview asset layer redirects `/privacy.html` to `/privacy`, which is the same Worker route. `60e9cb70c7` adds `src/privacy.ts`, follows that same-origin redirect once, and adds a smoke check for direct serve, one redirect and a repeated redirect. Browser pass on preview `fa17b3076c` (22 Dec 2026): the gate **Privacy note** link opened `/privacy` (200, all sections, `privacy.css`, no app script, no loop) with the service worker controlling the tab, and **Back to Orbit** returned to the gate; Settings → **Privacy note** opened the in-app sheet with the same sections.

## Done

### U3 — Moments and asks control
- milestone: M2
- priority: P1
- size: S
- done-when: The creator can edit or delete a moment. The asker can cancel an ask. Unanswered asks expire after 7 days. Tests cover each.
- note: Done in local build `41620ab88e` (not deployed). Creators get Edit and Del on their moments (PATCH/DELETE `/api/moments/:id`; non-creators 403; shared 60/hour limit); the asker gets Cancel ask on unanswered asks (existing delete route; cannot be answered after); unanswered asks older than 7 days stop showing on boot, message pages and export while answered asks stay. Trim bank before U3: `<template id="tables">` lift for nine lookup tables, untested copy trims and small helpers bought 327 B gzip on `app.js` (49,659 → 49,332 B; proof spare 5 → 332 B) and 22 B on client total; U3 added 225 B gzip (final app 49,557 B, 1,643 B under cap, 107 B above proof floor; total 76,719 B; Worker 29,601 B). 252 feature checks (15 new), proof 6/6 and 18 e2e flows pass.

### U2 — Offline text outbox
- milestone: M2
- priority: P1
- size: M
- done-when: A pending text survives reload. It retries with the same `clientId` on reconnect. No duplicates. A failed send has a clear state and Retry.
- note: Done in local build `9c076cbb94` (not deployed). Text sent offline stays pending in the chat and the offline snapshot; reload restores it with the same clientId and reconnect flushes once (online event plus a retry timer). Failed sends show the error line and Retry; Worker dedupe blocks copies. 237 feature checks, proof and 18 e2e flows pass.

### U1 — Failed upload retry
- milestone: M2
- priority: P1
- size: M
- done-when: A failed photo or voice upload keeps the bubble, the file and the caption with a Retry button. It survives closing the sheet. Tested offline.
- note: Done in local build `66e5e74c3b` (not deployed). Failed photo and voice bubbles keep the blob preview, caption and a Retry button in memory; closing a sheet keeps them; offline Retry keeps the bubble; online Retry uploads and confirms. 236 feature checks, proof and 17 e2e flows pass.

### U6 — App update path
- milestone: M2
- priority: P1
- size: S
- done-when: A new deploy shows "Update available" in the app. Old caches are deleted. A deploy-to-deploy test passes.
- note: Done in local check; `test/m6.mjs` checks deploy-to-deploy old cache cleanup and the Update available Reload line; feature built with M5 T17.

### V1 — Windows shell decision
- milestone: M3
- priority: P1
- size: S or L
- done-when: Default: label the shell "preview" for 1.0. If it must ship, add a signed installer, update path and remove localhost auto-open from the release build.
- note: Done in commit `72a5fcc`; desktop window title and shortcut description say Orbit Preview; `test/m6.mjs` covers both labels.

### T32 — Locate cards
- milestone: M7
- priority: P1
- size: S
- done-when: Locate lists consenting members' last known spots as small cards with the label, person and updated time, alongside the existing map pin; spots stay reciprocal, hide when sharing is off or the spot is stale, and never show a trail. Unit, API and browser checks cover the cards, order, labels and off state.
- note: Done in local build `294cf98fe6` (not deployed). Locate button and sheet lists fresh reciprocal spots as cards with label, person, updated time and Map link; own spot label save; off state; 235 feature, 17 M7 checks, proof and 16 e2e flows pass.

### T31 — Device checkup cards
- milestone: M7
- priority: P1
- size: M
- done-when: The circle's first active member is the admin. Migration step 5 adds `members.device`; `GET/POST/DELETE /api/checkup` reads, stores and clears device cards with battery level, charging, storage free, connection type, app version, last seen time and notification permission. A member sees only their own card; the admin sees all shared cards. Settings → Privacy has a **Device checkup** switch, off by default, that asks consent before sharing and deletes the card when turned off; each member can open their own card and the admin dashboard lists all active members' cards with **Not shared** when off. Fields the browser cannot read show **Not readable** instead of guessing. Unit, API and browser checks cover consent, fields, admin/member visibility, clearing and the rate limit.
- note: Done in local build `c9b6edb739` (not deployed). Migration step 5 adds `members.device`; `GET/POST/DELETE /api/checkup`; consent switch off by default; own card sheet; admin Device cards; 21 migration, 229 feature, 15 M7 checks, proof and 15 e2e flows pass.

### T30 — Admin dashboard
- milestone: M7
- priority: P1
- size: M
- done-when: The circle's first active member is the admin (Nick as creator). Settings shows **Admin dashboard** to the admin only: one sheet sets the circle colour scheme from the Midnight, Dawn, Grove and Tide presets and shows the short decisions log of admin changes. Saving stores the scheme on the circle, applies it live to open members, and makes it the default on launch without reinstalling; members can still pick Atmosphere on their own device or use the circle scheme. Non-admins get 403 and no entry. Unit, API and browser checks cover the role, screen, scheme, log and override.
- note: Done in local build `54334b7b97` (not deployed). First active member is admin; migration step 4 adds `circles.admin`; `GET/POST /api/admin` (403 `not_admin`, 400 `invalid_atmo`, 30 saves/hour per member) stores the scheme and publishes a `circle` event; `/api/me` and `/api/boot` carry `circle.atmo`; Settings shows **Admin dashboard** to the admin only (Midnight, Dawn, Grove, Tide; Recent changes log of at most eight); Atmosphere follows the circle colour with a per-device override and **Use circle**. `test/migrations.mjs` 20 checks, `test/features.mjs` +8 (218), `test/m7.mjs` +2 (13), e2e 14/14 flows, proof 6/6, `bun run check` 436 checks and `bun run board check` (42 cards) pass. App gzip 49,377 B / 51,200 B (287 B above the proof floor); client total 76,445 B / 76,800 B; Worker 30,649 B / 30,720 B.

### T29 — Notification routing and controls
- milestone: M7
- priority: P1
- size: M
- done-when: Push alert taps route to the right target: a message opens the chat room, an ask opens the room with the Where-are-you cue, a spark opens Play, and Reply focuses the composer. Settings has **Mute this room** and **Quiet hours** (22:00–07:00 local, off by default), saved per push subscription; muted devices get no chat alerts and quiet hours hold all alerts except asks and test sends. Unit, API and browser checks cover the routing, controls and rules.
- note: Done in local build `fe6db59580` (not deployed). `pushSkip` in `src/push.ts` holds the mute and 22:00–07:00 device-time quiet rules; the Worker stores `preview`, `muted`, `quiet` and a clamped `tz` per subscription and routes asks to `/?where=1` and sparks to `/?view=play`; the service worker and `focusRoom` handle the room, where cue, Play and Reply composer in place. Settings → Notifications adds **Mute this room** and **Quiet hours** (off by default). `test/m7.mjs` 11/11, features 210 (1 more), settings e2e flow toggles both switches, and a new e2e routing flow brings the suite to 13/13 in Chromium, Firefox and WebKit. App gzip 49,383 B / 51,200 B (281 B above the proof floor), client total 74.6 kB, Worker 30,593 B; board check 41 cards.

### U8 — Honest platform docs
- milestone: M2
- priority: P1
- size: S
- done-when: README states push actions and limits per platform, the browser baseline and the Windows shell status. No claim outruns a tested device.
- next: Done: README states the browser baseline, per-platform push limits and actions, and the preview-only Windows shell (25 December 2026).
- note: Settings notification copy matched README in build `d9c12c20ca`; the README **Platform support and limits** section and **Preview only** Windows shell label were added on 25 December 2026 with 1 more `test/m6.mjs` check (17). No app change; build stays `d9c12c20ca`.

### R2 — One check command and CI
- milestone: M0
- priority: P0
- size: M
- done-when: `bun run check` starts the local server, resets limits, runs typecheck, build and all tests. CI runs it on every change.
- next: Done: CI ran `bun run check` on GitHub Actions and passed in run `51735578325` on `29486ae`.
- note: `bun run check` runs typecheck, build, a local server, rate-limit reset and all suites. The fresh-database `test:reset` failure in run `51735182683` is fixed in `29486ae`; the next run on `29486ae` passed all steps.

### T28 — Unified toasts
- milestone: M7
- priority: P1
- size: S
- done-when: All toasts share one style and short text (48 characters at most), sit above the composer and the keyboard, and never stack more than two; unit checks cover the rules and a browser check passes.
- note: Done in local build `b6d03c390e` (not deployed). `src/client/toast.ts` holds the rules; `toast()` uses them, drops the oldest before a third, fades with one `.out` class and sits 8 px above the composer dock, with a keyboard lift. `test/m7.mjs` 5/5, e2e 12/12 in Chromium, Firefox and WebKit, `bun run check` 416 checks and proof 6/6 pass. App gzip 49,431 B / 51,200 B; client total 74.4 kB; Worker 29.8 kB.

### T19 — Android proof and bundle budget
- milestone: M5
- priority: P0
- size: S
- done-when: On Nick's Android phone the installed app has a real home screen icon, opens with no browser bar, the back button works, notifications arrive with the app closed and the app opens offline with the last messages; the app gzip budget decision (50 kB or raised in writing) is recorded and checks pass.
- next: After the preview deploy, run the M5 phone test list on Nick's Android phone and record pass/fail with the build hash; then start T20 (native fallback decision).
- note: Done in local build `f7a60f52c9` (not committed or deployed); M5 Android feel is done locally and the next milestone is M6 — Native fallback decision (T20, Ready). `test/proof.mjs` (`bun run test:proof`) passes 6/6 in one run: app gzip 49,938 B / 51,200 B (50 kB budget kept, 1,262 B under), 18 shell cache entries with no API or token URLs, manifest fields, share target, service worker registration and offline fallback. Typecheck, build, 19 migration, 179 feature, 148 smoke (`test/smoke.mjs` untouched) and proof checks pass; client total 70.4 kB, Worker 29.2 kB. Local cached launch on `f7a60f52c9` at 390×844: `orbit:painted` 25.9–27.6 ms from navigation start (`orbit:boot` 16.3–17.6 ms; no layout-shift entries); `/api/boot` finished after paint. A cold launch with cached data paints the local snapshot at once, removes the boot overlay and reconciles `/api/boot` in place; with the server unreachable it stayed on 12 cached rows at 27.5 ms with the offline line, send disabled and the draft kept. Speed/polish sweep: gate no longer waits for `/api/config` before drawing; ring hidden at 620 px height or less (320×568 now has a 253 px conversation feed); remaining controls under 44 px raised to at least 44 px across room, Settings, sheets, palette and emoji tray. Preview deploy note and ordered phone test list are in `docs/RELEASE.md`; preview needs `VAPID_JWK`, the built Worker and `deploy.json`. No phone check yet; M5 close-out awaits the preview deploy and Nick's acceptance bar.

### T18 — Android push and share target
- milestone: M5
- priority: P0
- size: M
- done-when: An installed Android app receives Web Push with the app closed; notification permission is asked only after a user action; notifications can be turned on and off per device (with U4); sharing text or images from another app opens Orbit to start a message, if cheap.
- next: Use U4 for the per-device toggle, then verify installed Android push and text share on the phone.
- note: Done in local build `86d8a3e682` (not committed or deployed). Settings now has one plain **Notifications** switch. It asks for browser permission only when the member turns it on; permission is never requested on load or on a timer. Turning it on subscribes with the server VAPID key, sends `POST /api/push/subscribe` with the current session and shows **Send a test notification**; turning it off calls `POST /api/push/unsubscribe`, removes the browser subscription and hides the test button. Denied, unsupported and no-VAPID states show plain text and a disabled switch. Sign-out removes the local browser subscription. Push rows linked to sessions are now also deleted when a session signs out, rotates keys, or expires, and push fan-out/test only sends to linked subs whose session still exists; legacy subs with no session link still work. The manifest share target and service worker share handler stay for text, links and images; a direct Worker hit on `/share` redirects to the app (`/?share_error=1` for POST) instead of an asset 404, and shared content stays a draft in the sheet until the member taps share. Feature tests cover the Worker share path, session-linked subscribe, invalid subscribe, unsubscribe keeping other devices, sign-out cleanup and the existing push 429 limits. Typecheck, build (app 48.7 kB gzip, 49,827 B, 1,373 B under budget; client 70.4 kB; Worker 29.2 kB), 179 feature checks, 148 smoke checks and board check pass; test/smoke.mjs untouched. Not checked in a browser or on Nick's phone.

### T17 — Offline shell and update path
- milestone: M5
- priority: P0
- size: M
- done-when: The service worker serves the cached shell offline and clears old caches on a new version; a plain "You are offline" bar shows and the last messages stay visible read-only; a new deploy shows an update path. Tests cover the cache version and offline state.
- next: Add the offline bar, read-only state and update row on the existing service worker cache.
- note: Done in local build `526668c682` (not committed or deployed). The service worker shell cache now holds 18 versioned URLs: the existing 15 plus `/icon-maskable.png`, `/widget-maskable.png` and `/favicon.png`. A launch still serves the cached shell at once and refreshes it in the background; offline it serves the cached shell and the app paints the last chat from the local snapshot before `/api/boot`. Cache Storage stays versioned (`orbit-<build>`) and small; old `orbit-*` caches are deleted on activate only after the new shell is complete, and `/api/*` is never cached, so no device tokens or sessions enter Cache Storage. The app now treats `navigator.onLine === false` or a fetch network error as offline: one quiet line above the composer says "You are offline. Messages send when you are back online.", the send button is disabled with the short reason "Offline — sending is off", signal tiles and photo/voice actions are disabled, and text, edit, ask, spark, pulse, photo and voice sends are blocked before any optimistic bubble. Draft text stays in the box; no failed-send toast or stuck bubble appears. When the connection returns, the bar hides and the room reconciles. A new worker that takes over an already controlled page fires `controllerchange` and shows one small "Update available." line with a Reload button; a first install shows nothing, and the draft is written on pagehide before reload. Typecheck, build (app 48.2 kB gzip, 49,340 B, 1,860 B under budget; client 69.8 kB; Worker 29.0 kB), 174 feature checks, 148 smoke checks and board check pass; test/smoke.mjs untouched. Not checked in a browser or on Nick's phone.

### T16 — Android back and native feel
- milestone: M5
- priority: P0
- size: M
- done-when: Safe area insets and 100dvh keep the shell clear of the notch and gesture bar; the back button closes an overlay then goes back a view and leaves the app only from the root; touch feedback has no grey tap flash or control text selection; refresh, sticky composer and bottom nav (if chosen) behave on the phone.
- next: T17 offline shell and update path.
- note: Done in local build `8a73549331` (not committed or deployed). Fixed bottom nav with Chat, People, Moments, Play and Settings; active view marked with aria-current; big touch targets; safe-area bottom padding; composer sits above the nav and above the keyboard; People/Settings top icons removed; refresh button added in the top bar (runs reconcile, short busy spin, keeps draft and does not reload). Sheet stack keeps hidden parent sheets: Android back closes menus/palette/emoji/lightbox first, then pops child sheets back to their parent (Settings → Signed-in devices → Settings, People → person → People), then closes the root sheet, then leaves the app from Chat only. Close button/scrim closes all layers. Native feel: grey tap flash stays off, controls do not select text, buttons have active press states, sheets slide up from the bottom, momentum scrolling on stage/sheet/palette, 100dvh and safe areas, nav follows the keyboard offset, ambient colours calmer and shared type-scale variables for the main chrome. Speed: no new first-paint work; cached snapshot path unchanged. The Settings privacy sheet now lazy-fetches the static /privacy page instead of embedding about 2.5 kB gzip in app.js. Typecheck, build (app 48.0 kB gzip, 1,985 B under budget; client 69.4 kB; Worker 29.0 kB), 174 feature checks and board check pass; test/smoke.mjs untouched. Not checked in a browser or on Nick's phone.

### T15 — Install and home screen
- milestone: M5
- priority: P0
- size: S
- done-when: Chrome on Android offers an install prompt from a user action and Settings has an "Add to home screen" hint; the installed app shows the Orbit icon (192, 512 and maskable), standalone display, theme and background colours and a matching splash, with no browser bar.
- next: T16 Android back and native feel (bottom nav chosen; speed rule in spec).
- note: Done in local build `08e9daa660` (not committed or deployed). Manifest (standalone, #07060c, 192/512/maskable, share target, shortcuts), head manifest link, theme-color, apple-touch-icon (180×180) and Android/iOS meta tags were already in place and checked. Icons are regenerated from the existing mark as 256-colour indexed PNGs: icon-192 9.7 kB (was 33.7), icon-512 27.2 kB (was 138.9), icon-maskable 23.6 kB (was 111.6), apple-touch-icon 8.8 kB (was 27.9), widget icons similar; splashes unchanged. Settings shows an "Add to home screen" sentence only when not installed (iOS, Android, desktop wording); native install prompt and install card are unchanged. Shell uses 100dvh (html, body and .app) with safe-area top and bottom padding; cached snapshot paints before /api/boot, the boot overlay is removed at once when cached data exists, and the boot spinner is gone. Removed the obsolete Chrome <84 flex-gap probe and .no-flexgap CSS to stay inside 50 kB. Typecheck, build (app 49.8 kB gzip, 135 B under budget; client 70.9 kB; Worker 29.0 kB), 174 feature checks and board check pass; test/smoke.mjs untouched. Not checked in a browser or on Nick's phone.

### T11 — Device session records
- milestone: M4
- priority: P0
- size: M
- done-when: Each sign-in session has an opaque public id, a short device label, a client kind and a last-seen time; migration step 3 backfills existing sessions and links new push subscriptions to their session. No API returns a token or token hash.
- note: Done in local build `e6e247a0b7` (not committed or deployed). Migration step 3 `device sessions` adds `sessions.id`, `label`, `client`, `last_seen_at` and `subs.session_id`, backfills old rows and links new push subscriptions to their session. The shared session insert sets a 22-character public id, label, client and first last-seen time; `last_seen_at` updates at most once per hour. 19 migration checks pass.

### T12 — Signed-in devices in Settings
- milestone: M4
- priority: P1
- size: M
- done-when: Settings lists every signed-in device with its label, sign-in date, last seen time and a "This device" marker. The member can rename this device. The list is included in `export.json`.
- note: Done in local build `e6e247a0b7` (not committed or deployed). Settings has a **Signed-in devices** row above **Sign-in key** that opens a sheet fed by `GET /api/sessions`: current device first, then newest last seen, with label, client, sign-in date, relative last seen ("Active now", "2 hours ago") and a **This device** badge. The current device can be renamed inline (1–40 characters, no control characters or `<>`), and the list refreshes after each change. The gate and rejoin send a short fixed-word device label. `export.json` includes the session list. The sheet and its 320 px layout were not checked in a browser.

### T13 — Sign out one device
- milestone: M4
- priority: P1
- size: M
- done-when: A member can sign out another signed-in device after a confirm. That device's next request returns 401, its push subscriptions are removed, and other sessions and the sign-in key keep working. Unknown or other-member ids return 404.
- note: Done in local build `e6e247a0b7` (not committed or deployed). Each other device row has **Sign out** with a confirm; success shows `Signed out <label>`. `DELETE /api/sessions/:id` removes that session and its push subscriptions, returns 404 for unknown or foreign ids, and is limited to 30/hour with a 429 check. The UI blocks sign-out without a sign-in key.

### T14 — Sign out other devices
- milestone: M4
- priority: P1
- size: S
- done-when: A member can sign out every other signed-in device with one confirm. The current session and the sign-in key keep working. The action is rate-limited and has a 429 test.
- note: Done in local build `e6e247a0b7` (not committed or deployed). **Sign out other devices** asks for confirmation with the count, then shows `Signed out N devices. This device stays signed in.` and refreshes the list. `POST /api/sessions/signout-others` keeps the current session, its push rows and the sign-in key, and is limited to 10/hour with a 429 check.

### T10 — No-key state stays visible
- milestone: M1
- priority: P1
- size: S
- done-when: Settings keeps a "No sign-in key" badge until a key exists. The one-time offer can return after 7 days. Sign-out stays blocked without a key.
- note: Done in build `8b55878a5b` (live on preview; not committed or in production). Settings shows a **No sign-in key** badge beside the Sign-in key label while the member has no key; the badge hides when a key is made from the sheet or found on the `/api/me` refresh. The one-time offer for members who joined before keys returns after 7 days (`src/client/key-nudge.ts`; an old `'1'` flag counts as due) and stops once a key exists. Sign-out stays blocked without a key: the button shows "Make a sign-in key first. You need it to come back." and sends no request. Three smoke checks cover the 7-day rule and the badge and blocked-sign-out text in the app bundle. Local browser check on `8b55878a5b` (test member's key cleared in local D1): the offer showed, **Not now** closed it, a reload within 7 days showed none, an 8-day-old stored time showed it again; the badge showed in Settings; sign-out was blocked with no confirm and the session kept; creating a key showed the confirm and the 19-character key sheet; afterwards the badge was hidden, `/api/me` reported `hasKey: true`, and a reload showed no offer. Preview check on `8b55878a5b` (fresh incognito tab, member with a key, test circle deleted): the gate loaded, the service worker was active with all 15 shell URLs cached in `orbit-8b55878a5b`, no offer showed, and Settings showed the badge hidden with **Create a new key** and "A key is saved". Not tested on preview: the keyless state (no preview D1 access). The browser tool's real mouse clicks did not reach the page this session, so the local UI steps used DOM `.click()` in the page.

### T9 — Safer invites
- milestone: M1
- priority: P1
- size: M
- done-when: Invite links are one-time or expire in 24 hours. A full circle shows no invite actions. The readable code can still be rotated for in-person joins.
- note: Done in build `60e9cb70c7` (live on preview; not committed or in production); stays in 1.0 as P1 (decided 20 Dec 2026). People makes one-time or 24-hour links (`POST /api/invites`, opened as `/?invite=...`); tokens are stored only as hashes and expire in 24 hours. The claim, seat check, member row, session and system line commit in one guarded D1 batch: a one-time link works once, racing joins never pass six seats, and a refused join does not spend a one-time link. Expired rows clear on the next link creation for that circle; links are deleted with the circle, on last leave and on a raced last-two leave. A dead `?invite=` link switches the gate to code entry. A full circle hides invite actions in People and the command palette and returns `circle_full`; the readable code stays for in-person joins and still rotates. Feature checks cover both link modes, expiry by local clock backdating, unknown links, rotation, full-circle refusal, link limits, invite cleanup and racing one-time and last-seat joins; smoke checks the service-worker reload of `?invite=` windows. Preview live check on `60e9cb70c7`: a one-time link was created with a 24-hour expiry, joined a second member, and its second use returned 404; the invite link returned 404 after the test circle was deleted. Browser pass on preview `fa17b3076c` (22 Dec 2026): `/?invite=<dead token>` showed the invite gate (invite-link field and **Use the code instead**); that button dropped the query and showed the code field; submitting a dead link returned 404, showed the invalid-link message, dropped `?invite` and switched to code entry with the name kept. Hidden invite actions on a full circle were not viewed in a browser.

### T2 — Rate limits on every write
- milestone: M1
- priority: P0
- size: S
- done-when: Existing limits stay. Add per-member limits to the routes that lack one: messages, reactions, edits, pins, deletes, asks, moments, state, place, profile, read receipts, push, leave, member removal, rejoin links and seat release. Every mutating API route is rate-limited and covered by a `429` test.
- note: Done in build `60e9cb70c7` (live on preview; not committed or in production). Every mutating API route has a limit and a `429` test. New checks cover circle create/delete, join, sign-in, rejoin, invite code rotation, invite link creation, member removal, rejoin links, seat release, tone assist, media upload, message edit/delete/answer/pin, moments add/done, place (POST and DELETE), profile name/phone/note, push subscribe/unsubscribe/test, realtime tickets, leave, key rotation, session cookie renewal and sign-out; messages, state and reactions were already covered. Leave and seat release pre-fill the local counter because a successful call removes the seat, and sign-out rotates 31 real sessions; all other checks send real bursts. The 20 December 2026 review set the rule to one `429` test for every mutating route (matches the 1.0 gate). Preview live check on `60e9cb70c7` covered invite creation/join, export and delete circle; the full `429` suite runs in the local check.

### R3 — Real versioning
- milestone: M0
- priority: P0
- size: S
- done-when: Version is `0.9.0`. Settings and `/api/health` show version and build hash. `CHANGELOG.md` starts.
- note: Done; keep version and build in sync on every release.

### T4 — Remove a member
- milestone: M1
- priority: P0
- size: L
- done-when: Any member can remove another after a confirm. Removal revokes sessions, subscriptions and stale places at once, posts a system line, and reserves the seat for 30 days (or releases it sooner). A second option removes and deletes their content. Tests cover both.
- note: Live in production `b636be1c3a`; realtime room rotation and simultaneous-removal serialization are in local build `512046680d`.

### T5 — Re-admit a member
- milestone: M1
- priority: P0
- size: M
- done-when: While the seat is reserved, a remaining member creates a one-time link that restores the same identity. Used or expired links fail. After 30 days the seat is purged; past messages stay as "Former member" unless content was deleted.
- note: Live in production `b636be1c3a`; rejoin reload and expiry checks are covered by tests.

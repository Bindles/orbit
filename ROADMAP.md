# Orbit — Roadmap to 1.0

Status: 24 December 2026; roadmap decisions reviewed 20 December 2026; T9 and T2 done 21 December 2026; browser pass and service-worker CSP fix 22 December 2026; polish and speed pass 22 December 2026; T10 done 22 December 2026; Worker-path `/sw.js` CSP smoke checks 22 December 2026; M4 device control (T11–T14) done 24 December 2026 in local build `e6e247a0b7`, not deployed; M5 Android feel (T15–T19) done 24 December 2026 in local build `f7a60f52c9` (M5 done; local commits done `d3507aa`–`8b640b7`, deploy pending; phone acceptance pending); M5.1 polish done 24 December 2026 in local build `30eb29fdef` (local commit `8dd034b`); M5.2 slow-link robustness done 24 December 2026 in local build `49494bd6a7` (app gzip 50,848 B / 51,200 B; local commit `72cbef9`; deploy pending; real phone check still pending); M5.3 reliability and room to grow done 24 December 2026 in local build `1444ffb66c` (app gzip 49,263 B / 51,200 B, 1,937 B under budget; local commit `5109036`; M5 local commits done, deploy pending); M6 spec committed 24 December 2026 in `9f3f9b6`; T24 back/overscroll (`384825e`), T25 cached offline page/cold start (`ac5ad9b`), T22 share target fields/edge cases (`e45e92e`) and T23 shortcuts/badge (`82a2a2d`) committed 24 December 2026; T26 phone-run prep (rewritten `docs/PHONE_TEST.md`, new `docs/DEPLOY.md`, local build rehearsal) done 24 December 2026 in local build `f6c4ccda82` (app gzip 49,384 B / 51,200 B, 1,803 B under; cold start median 58.6 ms; no deploy; preview deploy and phone run still pending); next milestone M6 — Native fallback decision; M7 started 25 December 2026: T28 unified toasts done in local build `b6d03c390e` (one style, 48-character text, above the composer and keyboard, at most two; not deployed); push action copy in Settings and its tests now match README per platform in local build `d9c12c20ca` (not deployed); `29486ae` boots the local Worker before `test:reset` so CI works on a fresh database, and GitHub `Check` run `51735578325` passed on `29486ae` (25 December 2026); U8 honest platform docs done 25 December 2026 (README baseline, push limits per platform, preview-only Windows shell; no app change, build stays `d9c12c20ca`; not deployed); T29 notification routing and controls done 25 December 2026 in local build `fe6db59580` (tap routing to room, where cue, Play and Reply composer; Mute this room; Quiet hours off by default 22:00–07:00 device time; not deployed); T30 admin dashboard done 25 December 2026 in local build `54334b7b97` (first active member is admin; circle colour presets with live apply and change log; member override; not deployed); T31 device checkup cards done 25 December 2026 in local build `c9b6edb739` (opt-in Device checkup switch off by default with consent sheet; own card in This device; admin Device cards; migration step 5 adds members.device; not deployed); T32 locate cards done 25 December 2026 in local build `294cf98fe6` (Locate button and sheet show fresh reciprocal spots as cards with label, person, updated time and Map link; optional own spot label; off state; not deployed); U1 failed upload retry done 25 December 2026 in local build `66e5e74c3b` (failed photo or voice uploads keep the bubble, blob preview, caption and Retry in memory; offline Retry keeps it; closing a sheet keeps it; not deployed); U2 offline text outbox done 25 December 2026 in local build `9c076cbb94` (offline text queues in the snapshot, survives reload and flushes once with the same clientId on reconnect; failed send shows Retry; not deployed); U3 moments and asks control done 25 December 2026 in local build `41620ab88e` (creator edit/delete for moments; asker cancel; unanswered asks expire after 7 days; pre-U3 trim bank bought 327 B proof room; not deployed).
Production runs `b636be1c3a` (version `0.9.0`, built
from `136bb4f`). Preview runs `8b55878a5b` (published 22 December at 23:44 UTC;
built from HEAD `3829152` plus uncommitted changes). Local build `f8cbf423df`
adds the Worker-path `/sw.js` CSP smoke checks on top of `8b55878a5b` and is
not deployed yet. `8b55878a5b` adds safer invite links (one-time or 24-hour, stored
hashed, claimed in one guarded D1 batch), schema migration step 2 (`invites`),
a `429` test for every mutating route, strict security headers on every
response, a data export zip, last-member circle delete with full R2 prefix
sweeps, one privacy note (`docs/PRIVACY.md`) rendered as a static `/privacy`
page and in Settings, message rate-limit tests, versioned schema migrations
recorded in a `schema_migrations` table and build-time gzip budgets.
Preview build `60e9cb70c7` passed 49 live HTTP checks and deleted its test
circle: headers on the shell, mini, assets, `/privacy`, `sw.js` and
`/api/health`; the static `/privacy` and `/privacy.html` pages; test circle
create, one-time invite join (reuse 404), media upload, messages, a moment;
export zips for two members with the original photo bytes and a deleted
message left out; delete-circle refusal (409) while a second member was
active, foreign origin 403, then last-member delete with both sessions revoked
and media, join code and invite link gone. `fa17b3076c` fixes the
service-worker CSP on the preview host (`/sw.js` now gets the app CSP) and
passed a browser pass: the gate (dead invite link falls back to code entry),
**Use the code instead**, the `/privacy` link and page, the Settings Privacy
note, Settings **Export my data** (zip download and "Export ready"), and the
**Delete the circle** confirm (cancel and confirm; old session 401); the test
circle was deleted. The preview boot ran the migration path without error and
step 2 is in use (`POST /api/invites` works); the preview D1
`schema_migrations` rows were not read directly (no preview D1 query access
from the local session). `dc8a877741` adds a polish and speed pass on top of
`fa17b3076c`: the service worker install reloads only `/` and `/mini` and
lets the HTTP cache revalidate the other 13 shell URLs, `migrate()` reads the
schema version in one D1 query on a normal cold start, and `secure()` reuses
the parsed URL. `bun run check` on `dc8a877741` passed 315 checks (12
migration, 160 feature, 143 smoke); a fresh incognito tab on preview
`dc8a877741` loaded the gate with the service worker active and all 15 shell
URLs cached. `8b55878a5b` closes T10 on top of that: Settings keeps a **No
sign-in key** badge until a key exists, the one-time offer for members who
joined before keys returns after 7 days (and stops once a key exists), and
sign-out stays blocked without a key. `bun run check` on `8b55878a5b` passed
318 checks (12 migration, 160 feature, 146 smoke); local and preview checks
passed (below). Local build `f8cbf423df` moves the Worker security headers and
CSP strings to `src/security.ts` (shared with the generated `_headers`), calls
the Worker's `secure()` with `/sw.js` in the smoke test as the preview host
does, and adds a focused check that fails if `/sw.js` gets `default-src 'none'`;
`bun run check` on `f8cbf423df` passed 320 checks (12 migration, 160 feature,
148 smoke), but the build is not deployed to preview. The first deploy of the tree, `cefc403f58` (04:08
UTC), exposed a `/privacy` redirect loop on the preview asset layer;
`60e9cb70c7` follows that redirect once (`src/privacy.ts`). Earlier preview
builds `77c83fd785` (19 live checks on 18 December) and `eb2470aa30` are no
longer live. Local build `512046680d` builds on `8af1adacf9` (immediate
realtime room rotation on removal, one shared rotation with a 50 ms late-join
window, tickets waiting only while a removal is in flight, reload of open
rejoin links on the cached 0.9.0 shell, batched join/rejoin/remove D1 work and
deferred first-paint layout probes) and adds the security headers, export zip,
circle delete, privacy note, message rate-limit tests, versioned migrations
and gzip budgets. None of these builds is committed. The
`v0.9.0` tag points to the earlier baseline that built `d419a21dc1`. Production
`b636be1c3a` already contains the removal/rejoin changes from `77c83fd785` plus
the first performance pass, but not builds `77c83fd785`, `8af1adacf9`,
`512046680d`, `cefc403f58`, `60e9cb70c7`, `fa17b3076c`, `dc8a877741`, `8b55878a5b` or `f8cbf423df`. `BOARD.md` tracks every roadmap item as a kanban card
(`bun run board`); `bun run board check` fails if a card drifts from ROADMAP.md.
The 20 December 2026 review settled the invite model (D4: T9 stays in 1.0 as
P1), the browser baseline (D5: no Firefox), the 429 rule (T2: one test per
mutating route) and the Android question (D7: stay with the PWA).

M5.2 slow-link robustness (local build `49494bd6a7`, 24 December 2026) adds
photo and voice retry without a second upload, pending bubbles, a gradient
image placeholder with a reserved fallback box, a 512-entry height-cache cap,
audio cleanup, and shared in-flight boot/ticket/resync requests for slow wake.
Delayed-fetch browser checks (the preview tool has no real network throttle)
covered pending sends, retries, a 2,100-message scroll pass (max 22 rows, DOM
274, 0 active blob URLs), 10 sheet and 10 lightbox cycles, and a simulated
60-second hide/wake (one socket, one message copy, draft and scroll kept).
Typecheck, build, 19 migration, 179 feature, 148 smoke, M5.1 8/8, M5.2 2/2,
proof 6/6 and board 39 cards pass. Committed locally in `72cbef9`; not deployed.
Preview deploy and Nick's phone acceptance remain pending.

M5.3 reliability and room to grow (local build `1444ffb66c`, 24 December 2026)
trims the app to 49,263 B gzip (1,937 B under the 50 kB budget; client total
73.3 kB): the SVG icon set and static prompt decks moved to the cached HTML
shell, the unused `.wrap` CSS rule went away, and the proof script now requires
at least 1.5 kB headroom. It adds a top-level error boundary with a Reload
button that keeps the draft, a private Settings self-check with five Pass/Fail
lines (version, worker, service worker, push state, session age), a 96 KiB
snapshot cap, a 2 MB shell-cache cap, and a confirmed **Clear local data**
button. `test/m5-3.mjs` adds 5 unit checks; browser checks covered the error
boundary, self-check output with no token or partner data, and clear-data
cancel/confirm. Typecheck, build, 19 migration, 179 feature, 148 smoke, M5.1
8/8, M5.2 2/2, M5.3 5/5, proof 6/6 and board 39 cards pass. Committed locally
in `5109036`; not deployed. Preview deploy and Nick's phone acceptance remain
pending. Screenshots are in `docs/screens/m5/` and the five-minute phone sheet
is `docs/PHONE_TEST.md`.

M6 T24 and T25 (local commits `384825e` and `ac5ad9b`, 24 December 2026) add
the sheet back order fix and overscroll containment that blocks the browser
refresh trap, plus the branded cached offline page with one **Try again**
action. Cold start from the cached shell to a painted cached chat at 390×844
offline measured 57.7, 58.6 and 64.2 ms (median 58.6 ms; `orbit:boot`
34.7–42.2 ms), with 11 cached rows and the offline line. M6 T22 (`e45e92e`)
and T23 (`82a2a2d`) cover share target fields and the empty-title,
very-long-link, image-only and no-text cases, rename the first shortcut to
**New message** (`/?reply=1`) and keep **Moments** (`/?view=moments`), gate
shortcuts on a fresh server boot so they cannot open from a stale snapshot,
and keep the badge count/clear rule. T26 prep (24 December 2026) rewrites
`docs/PHONE_TEST.md` as a 12-step numbered run sheet with results, env-safe
`docs/DEPLOY.md` as the preview deploy runbook, and rehearses the build
locally: build `f6c4ccda82`, `test/m6.mjs` 11 checks, app gzip 49,384 B /
51,200 B (1,803 B under), client total 74.3 kB, Worker 29.2 kB, typecheck,
build, all tests and proof pass. Local post-checks match build `f6c4ccda82` on
`/api/health`, `/api/config` and `/sw.js`. The M6 spec is committed in
`9f3f9b6`; no push or deploy. Preview deploy and the phone run remain pending
for T21/T26; T22/T23 still need a phone share-sheet and launcher/badge check.

`package.json`, `desktop/Cargo.toml` and `desktop/Cargo.lock` now say `0.9.0`;
`1.0.0` is reserved for the release gate. The app works and is deployed. The
gap to 1.0 is mostly trust, data care, release discipline and proof on real
devices.

## What 1.0 means

1.0 is the first release we can recommend to a friend who is not technical,
with no warnings except the limits we document.

1.0 is true when:

- a member can get back in after a lost phone or a lost key;
- leaving or removing a member removes their data and media;
- the circle can be backed up, restored and exported;
- every write is rate-limited and every response carries a strict security policy;
- the app works on the phones and computers we name;
- a release can be repeated and rolled back from version control;
- a plain privacy note matches what the code does.

1.0 does not add new social features, native apps or end-to-end encryption.

## Where Orbit is today

Shipped and live:

- Private circles of up to six people, with presence, messages, voice notes,
  photos and thumbnails, one-tap signals, moments, sparks, asks and a status note.
- Phone numbers with one-tap calling, shared places, vCard and calendar export.
- Installable PWA, Orbit Now mini surface, Web Push, share target on Android.
- Rate limits on content and account writes. Leaving removes the member's R2
  originals and thumbnails, moments, reactions and asks; the last member
  deletes the circle. Photo delete removes originals and thumbnails too.
- Local build `f8cbf423df` (not committed; preview runs `8b55878a5b`):
  `bun run check` passes with 320 checks (12 migration, 160 feature, 148 smoke), typecheck,
  build, `bun run board check`, a 49.8 kB gzip app bundle (under the 50 kB
  budget), a 71.1 kB gzip client total and a 27.6 kB gzip Worker. The
  build fails if app passes 50 kB, client total 75 kB or Worker 30 kB gzip.
  Carries the `8af1adacf9` measurements: local REST medians (two runs) join
  24.8 → 15.6–15.9 ms, rejoin 25.9–26.4 → 15.3–19.8 ms, remove 26.7–28.5 →
  19.5–22.0 ms; after 60 rapid sends the first ticket waited 0.92 s and all 10
  succeeded instead of failing at 1.55 s with 503; local browser with 60
  messages snapshot-less paint 103.7 → 95.5 ms, warm snapshot paint 39.3 →
  32.0 ms, hydrate-to-paint 11.7 → 7.5 ms. This build adds a strict CSP
  (same-origin scripts, no unsafe inline script, boot style by hash), HSTS over
  HTTPS, nosniff, frame, referrer and permissions headers on static files
  (`_headers`), API and client-route responses; a zip export (`src/zip.ts`)
  that reads each R2 original once as a stream via `head()` plus a single
  `get()`; last-member circle delete and last leave sweeping every R2 object
  under the circle's media and thumbnail prefixes, plus member rate-limit
  counters; a static `/privacy` page with no script, built from
  `docs/PRIVACY.md` together with the Settings sheet sections; a sign-out rate
  limit and message 429 tests; gzip build budgets; versioned D1 migrations in
  `src/migrations.ts` with a `schema_migrations` version table and twelve
  migration checks in `test/migrations.mjs` (in-memory copies of old, fixed
  v0.9.0 and fresh schemas, plus a legacy-shaped database migrated by the real
  local Worker and D1); safer invite links (one-time or 24-hour, stored
  hashed, one guarded D1 batch) with migration step 2 (`invites`) and a `429`
  test for every mutating route; the privacy helper that follows the preview
  host's `/privacy.html` → `/privacy` redirect once; the `/sw.js` app CSP so
  the service worker can fetch on the preview host; a browser pass covering
  the gate, `/privacy`, Settings export and the delete-circle confirm; a
  board check that compares priority, size and done-when with ROADMAP.md; and
  a polish and speed pass: the service worker install reloads only `/` and
  `/mini` and lets the HTTP cache revalidate the other 13 shell URLs (local
  fresh-profile server log: `app.js`, `styles.css` and `icon-192.png` returned
  `304 Not Modified` during install, about 245 kB less downloaded, and all 15
  URLs were cached), `migrate()` reads the version in one D1 query when the
  table exists, `secure()` reuses the parsed request URL and a smoke check
  covers the install requests; T10 adds a **No sign-in key** badge in Settings
  until a key exists, a 7-day return for the one-time offer
  (`src/client/key-nudge.ts`) that stops once a key exists, and a blocked
  sign-out without a key, with three smoke checks.
  Recorded checks: preview build `60e9cb70c7` passed 12 migration, 160 feature
  and 141 smoke checks (313) and 49 live HTTP checks; preview build
  `fa17b3076c` passed 314 checks (12 migration, 160 feature, 142 smoke) and
  the browser pass; local and preview build `dc8a877741` passed 315 checks (12
  migration, 160 feature, 143 smoke) and a preview gate and service-worker
  cache check; build `8b55878a5b` passed 318 checks (12 migration, 160 feature,
  146 smoke), a local browser check of the no-key state (key cleared in local
  D1) and a preview check on a member with a key (gate, service-worker cache,
  badge hidden). Local build `f8cbf423df` passed 320 checks (12 migration, 160
  feature, 148 smoke), including the Worker-path `/sw.js` CSP checks; the
  focused check failed when `/sw.js` was temporarily given `default-src 'none'`.
  The browser tool's real mouse clicks did not reach the page
  during the T10 local check, so those UI steps used DOM `.click()` in the
  page. Version and build hash show in `/api/health`,
  `/api/config`, `/api/boot` and Settings.
- Performance passes tested on earlier preview builds (`b297102a08`,
  `d91f499fc0` and `eb2470aa30`; none is live now): fewer D1 round trips per
  request, guarded atomic rate limits, cached media signatures, background
  realtime publish with ordered event groups, progressive Catmull-Rom thumbnails
  and reused transcript rows while scrolling. A second pass checks the schema
  once per cold start,
  skips it on health/config/media, batches auth, rate limit and writes, and cuts
  client listeners and eager audio. Preview medians on `b297102a08` (from
  `b636be1c3a`): boot 189.6 → 111.5 ms, history 187.5 → 106.9 ms, send 298.0 →
  117.7 ms, react 385.4 → 207.0 ms, state 380.5 → 114.6 ms, read 294.0 →
  113.8 ms, ticket 231.4 → 144.2 ms, PNG upload 527.5 → 445.9 ms, JPEG upload
  608.7 → 557.7 ms (noisy). A third pass (`d91f499fc0`) makes react one D1
  round trip with a capped body read, batches leave reads and deletes around the
  R2 cleanup with scoped queries, reuses full bytes for thumbnail fallback and
  starts `/api/boot` before snapshot read and paint. Preview react fell from
  207.0 to 120.7–128.6 ms (1.6–1.7× faster); cleanup single-call samples were
  251.3 and 524.6 ms (earlier runs 218.7–245.4 ms, median 245.4 vs 445.7
  baseline, 1.8× faster). Other routes ran 2–14% slower than the earlier
  baseline in both runs, consistent with network drift. Cleanup build
  `eb2470aa30` shares rate-limit SQL and the realtime retry helper, removes
  redundant leave/media and stream branches plus the profiling-only
  `orbit:stream` measure, and keeps the same round trips (local: boot 8.0, send
  11.0, react 10.5 ms, cleanup 9.8 ms). The 8x speed and 4x lightness aims were
  not reached; Worker gzip is 22.9 kB and client 67.3 kB. Those builds are not
  live now: preview runs `8b55878a5b`, while local `f8cbf423df` keeps the
  performance code and `8af1adacf9`'s realtime room rotation, concurrent
  removal serialization, rejoin reload fixes and fourth network/render pass,
  and adds the security headers, export zip, circle delete, privacy note,
  message rate-limit tests, gzip budgets, safer invite links, full `429`
  coverage, the privacy redirect fix, the service-worker CSP fix, the
  polish and speed pass (install reuses the HTTP cache for non-HTML shell
  files, one D1 query for migrations on a normal cold start, one URL parse per
  response), T10 (no-key badge, 7-day offer, blocked sign-out) and the
  Worker-path `/sw.js` CSP smoke checks.
- Member removal, reserved seats and one-time re-admit links are live in
  production build `b636be1c3a`: any member can remove another member (keep
  history or delete their messages), the seat stays reserved for 30 days, a
  one-time link restores the same identity and key, and a reserved seat can be
  released early. A full circle hides invite actions and shows reserved seats
  in its place. That build includes these removal changes plus the first
  performance pass. Preview `8b55878a5b` adds the later work on top of these
  removal changes; local `f8cbf423df` adds the Worker-path `/sw.js` CSP smoke
  checks.
- Local Git repository tagged `v0.9.0`, `.gitignore` for generated files,
  `CHANGELOG.md`, `docs/OPERATIONS.md`, `docs/RELEASE.md`, `docs/PRIVACY.md`,
  the `BOARD.md` kanban with `bun run board` and a GitHub Actions workflow for
  `bun run check`.
- A Windows shell in `desktop/`.

Not ready for 1.0:

- The repository is public on GitHub and CI runs `bun run check` on push to
  `main` (run `51735578325` on `29486ae` passed). The rollback drill is not
  tested, and no authenticated check ran on production.
- A signed-in member who loses both key and devices still needs another member
  to remove them and send a one-time rejoin link.
- No orphan-media check yet. Backup and restore for D1 and R2 is not set up,
  and RPO/RTO are not recorded.
- Security headers, export, delete circle, the privacy note, safer invite
  links (one-time or 24-hour) and full `429` coverage are in local build
  `f8cbf423df`, live on preview only as `8b55878a5b` (uncommitted; production
  stays `b636be1c3a`). A 49-check live preview run on `60e9cb70c7` passed for headers,
  the static `/privacy` and `/privacy.html` pages, a test circle, one-time
  invite join, media, messages, moments, export for both members and
  last-member circle delete; the test circle was deleted. `fa17b3076c` fixes
  the service-worker CSP on the preview host. A browser pass on `fa17b3076c`
  passed for the gate (dead invite link falls back to code entry; **Use the
  code instead**), the `/privacy` link and page, the Settings Privacy note,
  **Export my data** (zip download and "Export ready") and the **Delete the
  circle** confirm (cancel and confirm; old session 401); the test circle was
  deleted. `dc8a877741` adds the polish and speed pass; a fresh incognito tab
  on preview `dc8a877741` loaded the gate with the service worker active and
  all 15 shell URLs cached, and `/sw.js` still carries the app CSP. `8b55878a5b`
  closes T10: Settings keeps a **No sign-in key** badge until a key exists, the
  one-time offer returns after 7 days, and sign-out stays blocked without a
  key; a local browser check with a keyless member and a preview check on a
  member with a key passed. The keyless state was not tested on preview.
  Preview boot ran the migration path without error and step 2
  (`invites`) is in use, but the preview D1 `schema_migrations` rows were not
  read directly and no pre-deploy preview session was available to test. Still
  needed: a real-device pass, a browser check of hidden invite actions on a
  full circle, and a migration trial on a production-like copy.
  The leave and seat-release `429` tests pre-fill the local counter because a
  successful call removes the seat; every other mutating route is tested with
  real requests.
- Settings labels, contrast and zoom are not audited. No browser or device test
  matrix is recorded.
- The Windows shell is labelled preview only in the README; it has no
  installer, signing or update path. It can open a local server when one is
  running.

## Principles

- **Private by default.** Six seats. No analytics, ads, remote fonts or tracking.
- **Simple.** No passwords, email service, OAuth or extra setup. Two people
  should be able to start a circle in under a minute.
- **Small.** No framework. Keep the bundle budget and the single-worker shape.
- **Honest.** State limits in plain words. Do not claim encryption, deletion or
  notification support the code does not provide.
- **Boring releases.** Preview first, verify, then production. Keep the last
  good build ready.

## Milestones

Times are indicative for one developer at about 60% time. Each milestone is a
gate, not a date. Total: about 12–14 weeks including buffer.

### M0 — Safety net (about 1 week)

Make every change testable, recoverable and repeatable.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| R1 | Git baseline | P0 | S | Repository is initialized. Ignore `desktop/target/`, screenshots and other generated files. First commit is tagged `v0.9.0`. |
| R2 | One check command and CI | P0 | M | `bun run check` starts the local server, resets limits, runs typecheck, build and all tests. CI runs it on every change. |
| R3 | Real versioning | P0 | S | Version is `0.9.0`. Settings and `/api/health` show version and build hash. `CHANGELOG.md` starts. |
| R4 | Operations note | P0 | S | One private note lists preview and production URLs, site ID, storage bindings, secret locations, owners, and rotation steps. No secret values in the repo. |
| R5 | Backup and restore drill | P0 | M | D1 export and an independent R2 object copy are scheduled. Restoring D1 and media to preview is tested. If an independent media copy is not possible, record the accepted media RPO in writing. RPO (most data we can lose) and RTO (time to restore) are written down. |
| R6 | Release and rollback checklist | P0 | S | Preview → verify → production → verify is written. Keeping the last build and rolling back is tested. |

Exit: CI is green, the restore drill passed, and the baseline is tagged.

Progress (22 Dec 2026): R1 partial: repository, ignores and tag `v0.9.0` exist,
but the tag points at a release-record commit, not the first commit. R2 partial:
`bun run check` works locally (320 checks on `f8cbf423df`: 12 migration, 160
feature, 148 smoke) and `bun run board check` passes; the CI
workflow has not run on GitHub (25 December 2026 update: CI ran and passed in
run `51735578325` on `29486ae`, after `29486ae` fixed the fresh-database
`test:reset` failure seen in run `51735182683`). R3 done: version `0.9.0`, version and build in
health/config/boot/Settings, `CHANGELOG.md`. R4 draft: `docs/OPERATIONS.md`
exists; owners and backup steps are TBD. R5 partial (26 December 2026, builds
`2781f81a24` and `db6c4af0c0`): owner-only bounded in-app backup/restore and
saved-copy rollback are built and tested locally and now include R2 media
bytes under the 25 MiB media caps; independent R2 media copy, a schedule,
preview restore drill and RPO/RTO remain open. R6 partial: `docs/RELEASE.md` is written;
the rollback drill is not run, and the authenticated production session check
was skipped to avoid changing production data. V4 partial: route-role, token,
invite and tenancy review recorded in `docs/SECURITY.md`; dependency audit
still open.

### M1 — Trust and data care (about 3–4 weeks)

Make seats recoverable and deletion real.

Seat and data rules (target model):

| Event | Access | Seat | History and media | Re-admit |
| --- | --- | --- | --- | --- |
| Member leaves | Revoked at once | Deleted; seat is free | Their messages, media, moments, reactions and asks aimed at them are deleted | No. A new invite creates a new member. |
| Member removed, history kept | Revoked at once | Reserved for 30 days; counts toward the six seats; a member can release it sooner | Past messages and media stay for the circle | One-time link while reserved |
| Member removed, content deleted | Revoked at once | Reserved for 30 days; counts toward the six seats | Their messages, media, moments and reactions are deleted | One-time link while reserved |
| Seat reservation ends | None | Purged | Past messages stay as "Former member" unless content was deleted | No |
| Last member leaves or circle is deleted | Revoked | Circle deleted | All D1 rows and R2 objects are deleted | No |

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T1 | Headers on every response | P0 | M | CSP with hashes or a nonce and no unsafe inline script, HSTS in production, nosniff, frame, referrer and permissions headers are on HTML, JS, WASM and media. The shell, mini and signed media URLs still work. |
| T2 | Rate limits on every write | P0 | S | Existing limits stay. Add per-member limits to the routes that lack one: messages, reactions, edits, pins, deletes, asks, moments, state, place, profile, read receipts, push, leave, member removal, rejoin links and seat release. Every mutating API route is rate-limited and covered by a `429` test. |
| T3 | Versioned migrations | P0 | M | A schema version table records each migration. A test upgrades a production-like copy with legacy members and sessions, and asserts that a signed-out legacy token stays invalid. Boot no longer guesses. |
| T4 | Remove a member | P0 | L | Any member can remove another after a confirm. Removal revokes sessions, subscriptions and stale places at once, posts a system line, and reserves the seat for 30 days (or releases it sooner). A second option removes and deletes their content. Tests cover both. |
| T5 | Re-admit a member | P0 | M | While the seat is reserved, a remaining member creates a one-time link that restores the same identity. Used or expired links fail. After 30 days the seat is purged; past messages stay as "Former member" unless content was deleted. |
| T6 | Complete leave cleanup | P0 | M | Self-leave and removal-with-delete remove the member's R2 originals and every thumbnail, reactions, moments and asks aimed at them. Message delete removes its original and every thumbnail too. The last member leaving deletes the circle. An orphan check returns zero. |
| T7 | Export and delete circle | P0 | M | A member can export their profile, visible messages, moments and actual media files, not only expiring links. The last member can delete the circle after a confirm. Tests cover both. |
| T8 | Privacy note | P0 | S | In-app link and README explain: data is readable by the server, where it lives, who processes it (Cloudflare and push services), retention, push endpoints, who sees phone numbers, no analytics, rights (access, export, deletion), the lost-key rule and a contact or complaint route. |
| T9 | Safer invites | P1 | M | Invite links are one-time or expire in 24 hours. A full circle shows no invite actions. The readable code can still be rotated for in-person joins. |
| T10 | No-key state stays visible | P1 | S | Settings keeps a "No sign-in key" badge until a key exists. The one-time offer can return after 7 days. Sign-out stays blocked without a key. |

Exit: remove/re-admit, export, delete and cleanup work end to end. A preview
check finds zero orphan media objects. CSP and rate-limit tests pass.

Progress (21 Dec 2026): T4 and T5 are live in production (`b636be1c3a`). Any
member can remove another with confirmation (keep history or delete
messages/moments and all R2 originals and thumbnails). Reserved seats
count toward the six seats for 30 days. A one-time link restores the same
member and issues a new sign-in key, and a reserved seat can be released early.
Remove, rejoin and release use conditional writes so two requests cannot both
consume a link or remove the same seat. Tests cover both removal modes,
one-time use, newer links cancelling older links, revoked sessions/keys,
double release and seat limits. Expired seats and links are covered by a local
test that backdates the reservation in the local D1 file. In local build
`512046680d` (not deployed, builds on `8af1adacf9`), removal rotates the circle's realtime room so the
removed member's open socket and unused tickets receive no further broadcasts
at once; other events resolve the current room at publish time. Two removals
at the same time share one removal wave and one rotation, and a removal within
50 ms after the wave released joins it; tickets wait only while a removal is in
flight, and a ticket minted while a wave starts is discarded and retried, so
clients reconnect only to the final room. A late join publishes to both the old
and final rooms. A wave stalled by a dead request expires after one minute, so
tickets recover. The app
and mini close and clear the session on self-removal, and remaining clients
reconnect to the fresh room. A service worker upgrade also reloads an open
rejoin link on a device still on the cached 0.9.0 shell, so the link works on
first open. Local browser checks confirmed the cached 0.9.0 shell auto-reloads
to the rejoin gate, mini clears a removed session, and main reconnects after
another removal. Preview was redeployed to `77c83fd785` on 18 December at
18:32 UTC; its live removal, rejoin and cleanup check passed 19 live checks and
deleted its test circle. T6 partial:
self-leave, last-member circle delete, photo delete and removal-with-delete
cleanup are done with tests; the concurrent-leave sweep deletes media left in
the shared circle, and last leave and circle delete sweep every R2 object under
the circle's media and thumbnail prefixes (including uploads never attached to
a message) and clear member-seat rate-limit counters. The orphan check is not
built. Local check: a leave with 201 tiny PNG items
computed 1005 R2 keys across 3 delete chunks and removed all 201 stored
originals; bulk real thumbnail deletion at that scale was not tested. T9 done
in local `60e9cb70c7` (live on preview; stays in 1.0 as P1, decided 20 Dec 2026):
People makes one-time or 24-hour invite links as `/?invite=...`, stored hashed;
the claim, seat check, member row, session and system line commit in one
guarded D1 batch, so a one-time link works once and racing joins never pass
six seats. Both modes expire after 24 hours, expired rows are removed on the
next link creation, and links are deleted with the circle, on last leave and
on a raced last-two leave. A dead `?invite=` link switches the gate to code
entry. A full circle hides invite actions and returns `circle_full`; the
readable code stays for in-person joins and still rotates. Tests cover one use,
repeated 24-hour joins, expiry by local clock backdating, unknown links,
rotation, full-circle refusal, invite cleanup and racing joins; smoke covers
the service-worker reload of `?invite` windows. Preview live check covered a
one-time invite link create, join and reuse refusal (404). T2 done in `60e9cb70c7`: every mutating API route has
a limit and a `429` test (messages, state and reactions were covered; the rest
now include circle create/delete, join, sign-in, rejoin, invite code rotate,
invite links, member removal, rejoin links, seat release, tone assist, media
upload, message edit/delete/answer/pin, moments add/done, place, profile
name/phone/note, push subscribe/unsubscribe/test, realtime tickets, leave, key
rotation, session cookie renewal and sign-out). Leave and
seat release use a pre-filled local counter because a successful call removes
the seat; all other checks send real requests. Local check: 320 checks (12
migration, 160 feature, 148 smoke) on `f8cbf423df`. T1 done in local `512046680d` and verified
on preview `fa17b3076c`: CSP with a hashed boot style and no unsafe inline script, HSTS over
HTTPS, nosniff, frame, referrer and permissions headers are on HTML, JS, CSS,
manifest, signed media, API and client routes; static files, including the
static `/privacy` page and its CSS, get them from the generated `_headers`
file, or from the Worker on the preview host. Smoke checks cover the shell,
mini, bundles, manifest, privacy page and CSS, signed media, API, HSTS and
that `/sw.js` carries the app CSP (`connect-src 'self'`, not
`default-src 'none'`) on the served file and through the Worker's `secure()`
path (`src/security.ts`, shared with the generated `_headers` for `f8cbf423df`). Preview live check on `60e9cb70c7`: CSP (hashed boot
style, no unsafe inline script), HSTS, nosniff, frame, referrer and
permissions headers on `/`, `/mini`, `/app.js`, `/mini.js`, `/styles.css`,
`/mini.css`, `/manifest.webmanifest`, `/sw.js`, `/privacy`, `/privacy.css`
and `/api/health`; API CSP starts `default-src 'none'`. Live check on
`fa17b3076c`: `/sw.js` carries the app CSP (`connect-src 'self'`); the
browser pass showed the service worker caching all 15 shell URLs; the shell
loads `app.js?v=fa17b3076c` and `sw.js` is `orbit-fa17b3076c`; preview
`dc8a877741` still gives `/sw.js` the app CSP (`connect-src 'self' https: ws:
wss:`) and `secure()` no longer parses the URL a second time. T7 done in local `512046680d` and verified on preview `60e9cb70c7` (HTTP only):
`GET /api/export` streams a zip (`src/zip.ts`) with `export.json`, `README.txt`
and original media files read once as streams through `head()` plus `get()`;
Settings has **Export my data** and **Delete the circle** (last active member,
after confirm); `DELETE /api/circle` erases every R2 object under the circle's
media and thumbnail prefixes, member-seat rate-limit counters and all circle
and member rows. Smoke checks parse the zip, compare the original bytes and
cover export auth, delete-circle refusal, foreign origin, success, session
revocation, invite-code loss and media removal; a local browser run on this
build exported and deleted a test circle, and a direct check against the local
R2 store showed a never-attached upload was gone after circle delete. Preview
live check on `60e9cb70c7`: export zips for two members held `README.txt`,
`export.json` (build `60e9cb70c7`, profile, circle, two members, messages,
moments) and the original PNG bytes, with a deleted message left out; delete
circle from a foreign origin returned 403, was refused (409) while a second
member was active, then succeeded for the last member; both sessions returned
401, export 401, media 404, and join code and invite link 404. The test circle
was deleted. Browser pass on preview `fa17b3076c`: **Export my data** returned
200 and made a 1,429-byte zip download (`orbit-Browser-Pass-Circle-2026-12-22.zip`)
with the "Export ready" toast; **Delete the circle** showed its confirm, Cancel
sent no request, and Confirm deleted the circle (200), returned to the gate and
left the old token at 401. T8 done in local `512046680d` and verified on preview `60e9cb70c7`:
`docs/PRIVACY.md` is the single source;
`bun run build` generates the static `/privacy` page (no JavaScript, linked
from the gate and Settings) and `privacy.css`, and injects the same sections
into the Settings sheet; the service worker leaves `/privacy` to the network so
a cached shell never stands in for it; README has a shorter summary. Preview
live check returned the static page from `/privacy` and `/privacy.html` (200,
HTML, no script). The earlier preview deploy `cefc403f58` exposed a redirect
loop: the preview asset layer redirects `/privacy.html` to `/privacy`, the
same Worker route. `60e9cb70c7` follows that same-origin redirect once
(`src/privacy.ts`); a smoke check covers direct serve, one redirect and no
loop. Browser pass on preview `fa17b3076c`: the gate **Privacy note** link
opened `/privacy` with the service worker active, **Back to Orbit** returned
to the gate, and the Settings **Privacy note** sheet showed the same sections.
The contact route still needs a named owner in `docs/OPERATIONS.md`.
T3 done in local `512046680d` and preview `60e9cb70c7`: `src/migrations.ts` holds numbered schema
steps and D1's `schema_migrations` table records version, name and applied
time of each. Boot calls `migrate()` and runs only pending steps; a normal cold
start reads the version table and runs no DDL (only the one-time baseline step
inspects columns, when adopting a database made before migrations existed).
Version 1 is the v0.9.0 baseline and adopts fresh, very old and v0.9.0
production-shaped databases once, adding missing columns and indexes and
backfilling legacy sessions. Twelve migration checks in `test/migrations.mjs`
use in-memory SQLite copies with fixed DDL: old-schema upgrade, v0.9.0
adoption, the version record, an active legacy token getting a session, a
signed-out legacy token staying invalid, a no-op rerun, a lost version record
being re-adopted safely, a recorded newer version stopping older code,
concurrent first boots recording one row, and a fresh database. A
legacy-shaped temporary D1 migrated by the real local Worker: `/api/me`
returned 200 for an active legacy token and 401 for a signed-out legacy token,
and `schema_migrations` recorded version 1. The local D1 also recorded version
1 on boot; `60e9cb70c7` adds step 2 on the existing local D1. Preview
builds `60e9cb70c7` and `fa17b3076c` booted the migration path without error;
`POST /api/invites` works (step 2's `invites` table exists), so `migrate()`
ran step 1 and step 2 and recorded versions 1 and 2; the preview D1 rows were
not read directly (no preview D1 query access from the local session).
`dc8a877741` removes the separate table-exists check: `migrate()` reads the
version directly and creates the table only when the read reports `no such
table`, so a normal cold start makes one D1 query; `bun run check` on
`dc8a877741` booted a fresh local D1 through that path and all 12 migration
checks pass. T10 done in local `8b55878a5b` (live on preview; not committed):
Settings shows a **No sign-in key** badge beside the Sign-in key label until a
key exists (hidden once a key is made or found on the `/api/me` refresh), the
one-time offer for members who joined before keys returns after 7 days
(`src/client/key-nudge.ts`; an old `'1'` flag counts as due) and stops once a
key exists, and **Sign out of this device** stays blocked without a key
("Make a sign-in key first. You need it to come back."). Three smoke checks
cover the 7-day rule and the badge and blocked-sign-out text. A local browser
check with a keyless member (key cleared in local D1, test circle deleted):
the offer showed, **Not now** closed it, a reload within 7 days showed none,
an 8-day-old stored time showed it again; the badge showed in Settings;
sign-out was blocked with the session kept; creating a key showed the confirm
and the 19-character key sheet, and the badge was hidden afterwards
(`/api/me` `hasKey: true`). The real browser clicks from the tool did not
reach the page in that check, so the UI steps used DOM `.click()` in the page.
A preview check on `8b55878a5b` (fresh incognito tab, member with a key, test
circle deleted): the gate loaded, the service worker cached all 15 shell URLs,
no offer showed, and Settings showed the badge hidden with **Create a new
key**. The keyless state was not tested on preview (no preview D1 access).
Other
items not started.

### M2 — Everyday reliability (about 3–4 weeks)

Make weak networks, accessibility and real devices boring.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| U1 | Failed upload retry | P1 | M | A failed photo or voice upload keeps the bubble, the file and the caption with a Retry button. It survives closing the sheet. Tested offline. |
| U2 | Offline text outbox | P1 | M | A pending text survives reload. It retries with the same `clientId` on reconnect. No duplicates. A failed send has a clear state and Retry. |
| U3 | Moments and asks control | P1 | S | The creator can edit or delete a moment. The asker can cancel an ask. Unanswered asks expire after 7 days. Tests cover each. |
| U4 | Push on/off control | P1 | S | Settings has a working toggle that subscribes and unsubscribes this device, plus the test action. Denied and unsupported states are clear. |
| U5 | Accessibility pass | P0 | M | Every Settings control has a label. Core flows meet WCAG 2.2 AA for contrast, keyboard, focus, 200% zoom, target size and reduced motion. An axe check runs in CI. 320 px width works. |
| U6 | App update path | P1 | S | A new deploy shows "Update available" in the app. Old caches are deleted. A deploy-to-deploy test passes. |
| U7 | Device matrix | P0 | M | Test and record: iOS installed PWA (16.4+), Android Chrome with share target, Windows Chrome and Edge, macOS Safari. Cover install, push, offline launch, reconnect and the 320 px layout. |
| U8 | Honest platform docs | P1 | S | README states push actions and limits per platform, the browser baseline and the Windows shell status. No claim outruns a tested device. |

Exit: P0 flows pass on the named devices. The accessibility checklist is done.
Docs match behaviour. Any P1 item left is deferred in writing.

Progress (25 December 2026): U8 honest platform docs done. README states the
browser baseline, push actions and limits for iPhone/iPad, Android and desktop,
and the preview-only Windows shell; `test/m6.mjs` adds 1 check (17). No app
change, so the build stays `d9c12c20ca` (not deployed). U7 device matrix and the
phone run still wait on a real phone.

U6 app update path done (25 December 2026, build unchanged): the update path was already built with M5 T17, and `test/m6.mjs` now adds the deploy-to-deploy check that a new worker deletes old shell caches and keeps the current shell and share cache, with the **Update available.** Reload line wired.

### M3 — Release candidate to 1.0 (about 2–3 weeks)

Freeze, prove and ship.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| V1 | Windows shell decision | P1 | S or L | Default: label the shell "preview" for 1.0. If it must ship, add a signed installer, update path and remove localhost auto-open from the release build. |
| V2 | Performance and install budget | P1 | S | The build fails over set gzip budgets (for example app 50 kB, shell 75 kB). Lighthouse and installability checks run on preview. |
| V3 | Health and alerts | P1 | S | `/api/health` reports version and build. A 5xx alert and an uptime probe are live. Logs never hold message bodies, tokens or push endpoints. |
| V4 | Security and dependency review | P0 | M | CSP, headers, session and key flow, secret scan and dependency audit are reviewed. No open P0 or P1 defect. |
| V5 | Release candidate and 1.0 | P0 | M | Feature freeze. Full checks, migration test, restore drill and preview sign-off pass. Production is backed up first. Deploy, verify an old session, tag `v1.0.0`, publish notes and watch for 48 hours. |

Progress (18 Dec 2026): V2 partial: the gzip budget is now enforced in
`scripts/build.mjs`; the build fails if `app.js` passes 50 kB gzip, the client
total 75 kB or the Worker 30 kB. Local build `512046680d` is 49.2 kB app,
70.4 kB client total and 26.6 kB Worker. Lighthouse and installability checks on
preview are still to do. V4 can start with the new CSP, export and delete
routes; the dependency audit and V3 uptime probe are not run.

V1 Windows shell decision done (25 December 2026, commit `72a5fcc`, build unchanged): the desktop window title and shortcut description now say **Orbit Preview**, and `test/m6.mjs` checks both labels.

Exit: every item in the 1.0 gate below is true.

### M4 — Device control (Orbit 1.1, about 1–2 weeks, after 1.0)

Let a member see where they are signed in and end a lost or shared device
without making a new sign-in key. Spec: [docs/specs/m4-devices.md](docs/specs/m4-devices.md).

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T11 | Device session records | P0 | M | Each sign-in session has an opaque public id, a short device label, a client kind and a last-seen time; migration step 3 backfills existing sessions and links new push subscriptions to their session. No API returns a token or token hash. |
| T12 | Signed-in devices in Settings | P1 | M | Settings lists every signed-in device with its label, sign-in date, last seen time and a "This device" marker. The member can rename this device. The list is included in `export.json`. |
| T13 | Sign out one device | P1 | M | A member can sign out another signed-in device after a confirm. That device's next request returns 401, its push subscriptions are removed, and other sessions and the sign-in key keep working. Unknown or other-member ids return 404. |
| T14 | Sign out other devices | P1 | S | A member can sign out every other signed-in device with one confirm. The current session and the sign-in key keep working. The action is rate-limited and has a 429 test. |

Exit: a member sees every device signed in to their seat, can rename this
device, and can sign out one or all other devices without losing their
sign-in key. Every new mutating route has a 429 test and migration step 3
passes. This milestone is planned after 1.0 and does not change the 1.0 gate.

Progress (24 December 2026): T11–T14 done in local build `e6e247a0b7` (not
committed or deployed). Migration step 3 (`device sessions`), session routes
(`GET /api/sessions`, `PATCH /api/sessions/:id`, `DELETE /api/sessions/:id`,
`POST /api/sessions/signout-others`) with ownership checks and three 429
tests, export `sessions`, and the Settings **Signed-in devices** sheet are in.
The sheet lists each device with label, client, sign-in date, relative last
seen time and a **This device** badge; it has inline rename, per-device
**Sign out**, **Sign out other devices** with a count confirm, a plain error
line, a refresh after each change and the no-key guard. The gate and rejoin
send a short fixed-word device label. The app build target moved from es2018
to es2020 to stay inside the 50 kB budget while matching D5 (current and
previous Chrome, Edge and Safari, iOS 16.4+). Checks: typecheck, build
(49.6 kB app, 70.8 kB client total, 29.0 kB Worker), 19 migration checks and
174 feature checks. The sheet and the 320 px layout were not checked in a
browser, and `test/smoke.mjs` was not touched. Next: M4 has no open cards; the
next release-gate card is V4 — Security and dependency review, then V5 — Release
candidate and 1.0. M4 docs updates are in (24 December 2026): `docs/PRIVACY.md`,
`docs/OPERATIONS.md`, `docs/RELEASE.md` and `CHANGELOG.md`.

### M5 — Android feel (Orbit 1.2, about 2 weeks, after 1.0)

Make the installed Android web app (PWA) feel as close to a native app as
possible. No Play Store app for now. Spec: [docs/specs/m5-android-feel.md](docs/specs/m5-android-feel.md).

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T15 | Install and home screen | P0 | S | Chrome on Android offers an install prompt from a user action and Settings has an "Add to home screen" hint; the installed app shows the Orbit icon (192, 512 and maskable), standalone display, theme and background colours and a matching splash, with no browser bar. |
| T16 | Android back and native feel | P0 | M | Safe area insets and 100dvh keep the shell clear of the notch and gesture bar; the back button closes an overlay then goes back a view and leaves the app only from the root; touch feedback has no grey tap flash or control text selection; refresh, sticky composer and bottom nav (if chosen) behave on the phone. |
| T17 | Offline shell and update path | P0 | M | The service worker serves the cached shell offline and clears old caches on a new version; a plain "You are offline" bar shows and the last messages stay visible read-only; a new deploy shows an update path. Tests cover the cache version and offline state. |
| T18 | Android push and share target | P0 | M | An installed Android app receives Web Push with the app closed; notification permission is asked only after a user action; notifications can be turned on and off per device (with U4); sharing text or images from another app opens Orbit to start a message, if cheap. |
| T19 | Android proof and bundle budget | P0 | S | On Nick's Android phone the installed app has a real home screen icon, opens with no browser bar, the back button works, notifications arrive with the app closed and the app opens offline with the last messages; the app gzip budget decision (50 kB or raised in writing) is recorded and checks pass. |

Exit: Nick and the owner judge the acceptance bar on Nick's Android phone: a
real home screen icon, no browser bar, a working back button, notifications
with the app closed, and offline launch with the last messages. Strict CSP,
no analytics and the existing gzip budgets pass or the owner approves a new
budget in writing. This milestone is planned after 1.0 and does not change
the 1.0 gate.

Progress (24 December 2026): T15 done in local build `08e9daa660` and T16 done
in local build `8a73549331` (not committed or deployed). Owner choices decided
24 December 2026: add bottom navigation; keep the 50 kB app budget and trim;
offline stays read-only in M5 (queued sends wait for U2); start a native app
if the installed app cannot hold the icon and no-browser-bar launch, the back
button, push with the app closed or offline open with the last messages, or if
any main screen takes more than one second to show. T15 covers manifest, head
meta, indexed icons, Settings "Add to home screen" hint, 100dvh/safe-area
shell and the speed rule (cached snapshot before /api/boot, no blank frame, no
boot spinner, instant view switches). T16 adds the fixed bottom nav (Chat,
People, Moments, Play, Settings), sheet stack for Android back (child sheet to
parent, then root, then leave from Chat), refresh button in the top bar, native
feel CSS (no grey tap flash, no control text selection, active press, bottom
sheet slide-up, momentum scroll, keyboard/safe-area layout) and keeps app.js
at 48.0 kB gzip by lazy-loading the privacy note from /privacy. T17 keeps the
18-URL versioned shell cache (shell, scripts, styles, manifests and icons),
never caches `/api/*`, deletes old `orbit-*` caches on activate after the new
shell is complete, shows one quiet offline line above the composer with a
disabled send button and no queued writes when offline, and shows one small
"Update available." Reload line when a new worker takes over an open
page. T18 adds the Settings **Notifications** switch (one plain toggle, asks
permission only on tap, on subscribes this device with the current session and
shows the test button, off calls `/api/push/unsubscribe` and unsubscribes the
browser), keeps every linked push row tied to its session when sessions sign
out, rotate keys or expire, adds a Worker `/share` fallback to the app with a
plain error when no service worker controls the page, and checks share target
and push session/unsubscribe behaviour in feature tests. T19 adds
`test/proof.mjs` (`bun run test:proof`) with 6 checks for the M5 bar: app gzip
under 50 kB, no API or token URLs in the 18-entry shell cache list, manifest
fields, share target, service worker registration and offline fallback. The
50 kB app budget is kept; app.js is 49,938 B gzip (1,262 B under), client total
70.4 kB, Worker 29.2 kB; typecheck, build, 19 migration, 179 feature, 148 smoke,
proof 6/6 and board check pass (`test/smoke.mjs` untouched). Local browser on
`f7a60f52c9` at 390×844: cached launch `orbit:painted` at 25.9–27.6 ms from
navigation start (`orbit:boot` 16.3–17.6 ms; no layout shift recorded);
`/api/boot` finished after paint. A cold launch with cached data paints the
local snapshot at once, removes the boot overlay, starts `/api/boot` in
parallel and reconciles in place; with the server unreachable it stayed on 12
cached rows at 27.5 ms with the offline line, send disabled and the draft kept.
The speed/polish sweep stopped the logged-out gate waiting for `/api/config`
before drawing, hid the decorative ring at 620 px height or less (320×568 now
has a 253 px conversation feed) and brought remaining controls under 44 px to
at least 44 px across the room, Settings, sheets, palette and emoji tray. M5
is done in local build `f7a60f52c9` (not committed or deployed); Nick's Android
phone acceptance and the preview deploy (preview needs `VAPID_JWK`, the built
Worker and `deploy.json`) are still pending. Nothing is checked on Nick's
phone yet. Next milestone: M6 — Native fallback decision.

M5.1 polish (24 December 2026, local build `30eb29fdef`, not committed or
deployed): the transcript window caps at 48 rows and the jump-to-latest pill
counts new messages while scrolled up, hidden or reconnecting. The window math
and reconnect de-dupe helpers live in `src/client/room.ts` and have 8 checks in
`test/m5-1.mjs` (part of `bun run test`). A 2,100-message cached snapshot on
390×844 opened at `orbit:painted` 33.3 ms (`orbit:boot` 15.7 ms) with 16 DOM
rows; a 61-step scroll pass kept at most 26 rows mounted and averaged 2.73 ms
per window update (p95 3.7 ms, max 8.7 ms, none over 16.7 ms). A delayed-fetch
older-page load kept the anchor row at 11.0 px → 11.4 px after the last page
hid **Load earlier messages**. Reconnect/tab wake opens one fresh socket and
resyncs after the last sequence; a fast double reconnect kept one copy, the
draft and `1 new message`. Icon buttons have labels, sheets inert the app and
bottom bar, focus rings are visible, the offline line is 15.7:1 contrast and
disabled send is 0.62 opacity. Rate-limit and signed-out send failures show
one plain line with **Retry** and keep the draft; retry reuses the clientId so
the server de-dupes it. Typecheck, build, 19 migration, 179 feature, 148 smoke,
M5.1 unit 8/8, proof 6/6 and board check pass. App gzip is 50,601 B (599 B
under the 50 kB budget); client total 71.2 kB, Worker 29.2 kB. Still next:
M6/T20 Native fallback decision, after Nick's phone acceptance and preview
deploy.

### M6 — Native fallback decision (after M5)

Decide whether the installed Android PWA passes the acceptance bar or a native
Android fallback starts. Trigger (D8): the installed app cannot hold the icon
and no-browser-bar launch, the back button, push with the app closed or offline
open with the last messages, or any main screen takes more than one second to
show.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T20 | Native fallback decision | P0 | S | The M5 acceptance bar is recorded on Nick's Android phone with the preview build hash; if it passes, keep the PWA and record the decision, and if it fails or any main screen takes over one second, start the native Android fallback with the named trigger. |

Exit: the acceptance bar is recorded with the build hash, and the next step is
either a written keep-PWA decision or a started native fallback with the failed
trigger named. This milestone does not change the 1.0 gate.

### M7 — Native feel and administration (after M6)

Goal and gates are in [docs/SPEC.md](docs/SPEC.md) section 7. Nick set the goal
on 24 December 2026: native feel, better toasts, great notifications, Nick's
admin dashboard, speed and memory. Cards are added one at a time as work
starts.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T28 | Unified toasts | P1 | S | All toasts share one style and short text (48 characters at most), sit above the composer and the keyboard, and never stack more than two; unit checks cover the rules and a browser check passes. |
| T29 | Notification routing and controls | P1 | M | Push alert taps route to the right target: a message opens the chat room, an ask opens the room with the Where-are-you cue, a spark opens Play, and Reply focuses the composer. Settings has **Mute this room** and **Quiet hours** (22:00–07:00 local, off by default), saved per push subscription; muted devices get no chat alerts and quiet hours hold all alerts except asks and test sends. Unit, API and browser checks cover the routing, controls and rules. |
| T30 | Admin dashboard | P1 | M | The circle's first active member is the admin (Nick as creator). Settings shows **Admin dashboard** to the admin only: one sheet sets the circle colour scheme from the Midnight, Dawn, Grove and Tide presets and shows the short decisions log of admin changes. Saving stores the scheme on the circle, applies it live to open members, and makes it the default on launch without reinstalling; members can still pick Atmosphere on their own device or use the circle scheme. Non-admins get 403 and no entry. Unit, API and browser checks cover the role, screen, scheme, log and override. |
| T31 | Device checkup cards | P1 | M | The circle's first active member is the admin. Migration step 5 adds `members.device`; `GET/POST/DELETE /api/checkup` reads, stores and clears device cards with battery level, charging, storage free, connection type, app version, last seen time and notification permission. A member sees only their own card; the admin sees all shared cards. Settings → Privacy has a **Device checkup** switch, off by default, that asks consent before sharing and deletes the card when turned off; each member can open their own card and the admin dashboard lists all active members' cards with **Not shared** when off. Fields the browser cannot read show **Not readable** instead of guessing. Unit, API and browser checks cover consent, fields, admin/member visibility, clearing and the rate limit. |
| T32 | Locate cards | P1 | S | Locate lists consenting members' last known spots as small cards with the label, person and updated time, alongside the existing map pin; spots stay reciprocal, hide when sharing is off or the spot is stale, and never show a trail. Unit, API and browser checks cover the cards, order, labels and off state. |

Progress (25 December 2026): T28 done in local build `b6d03c390e` (not
deployed). `src/client/toast.ts` holds the shared rules: `toastText` keeps one
line of 48 characters at most, `toastDrop` drops the oldest toast before a
third, and `toastLift` places the stack 8 px above the composer dock.
`toast()` uses them, fades out with one `.out` class and re-places the stack
when the keyboard opens or closes; sheets and the gate keep a CSS fallback
above the nav, with a `data-keyboard='1'` lift above the keyboard. `test/m7.mjs`
adds 5 unit checks, and the browser e2e suite adds 1 flow (12 flows) that fires
four toasts in one tick and confirms two show, one style, short text and no
overlap with the composer. Typecheck, build, 19 migration, 209 feature, 153
smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 15/15, M7 5/5, proof 6/6, board check
and 12/12 e2e flows in Chromium, Firefox and WebKit pass. App gzip 49,431 B /
51,200 B (1,769 B under; proof floor 1,536 B under, 233 B spare), client total
74.4 kB, Worker 29.8 kB. Launch medians with `bun run perf:launch` (5 cold
runs, 4x CPU): first paint 140 ms (was 136), first room open 375.2 ms (was
372.1), usable room 375.6 ms (was 372.9), send 63.4 ms (was 67.3), back 23.4
ms (was 25.4); changes are within run noise. Next: T29 notifications routing
and controls.

Push action wording (25 December 2026, local build `d9c12c20ca`, not
deployed): Settings → Notifications tells iPhone members that alerts open
Orbit with no Reply button, and Android and desktop members that alerts have
Reply and Open buttons. `test/m6.mjs` adds 1 check (16) that pairs the two
notes with the service worker actions, and the settings e2e flow checks the
note on screen. Typecheck, build, 19 migration, 209 feature, 153 smoke, M5.1
8/8, M5.2 2/2, M5.3 5/5, M6 16/16, M7 5/5 (417 total), proof 6/6, board check
and 12/12 e2e flows in Chromium, Firefox and WebKit pass. App gzip 49,486 B /
51,200 B (1,714 B under; 178 B above the 1.5 kB proof floor), client total
74.5 kB, Worker 29.8 kB. GitHub Actions still cannot start jobs because of
GitHub account billing; the deploy still waits on access to the Orbit site.

T29 notification routing and controls done on 25 December 2026 in local build
`fe6db59580` (not deployed). `src/push.ts` holds `pushSkip(sub, kind, now)`:
muted devices skip every chat alert, and quiet hours (22:00–07:00 on the
device's clock via the saved UTC offset) hold non-ask alerts while asks and
test sends still arrive. The Worker stores `preview`, `muted`, `quiet` and a
clamped `tz` per push subscription and sends `/?where=1` for asks and
`/?view=play` for sparks; the service worker handles the room, the where cue
and Play in place, and `focusRoom` opens Play or glows the where control on the
URL. Settings → Notifications adds **Mute this room** and **Quiet hours** (off
by default), saved in `localStorage` and synced with the subscription.
`test/m7.mjs` adds 6 checks (11), `test/features.mjs` adds 1 check (210), the
settings e2e flow toggles both switches and a new e2e flow checks tap routing
(13 flows). The empty-state art now rides in the cached HTML shell like the
prompt decks, and small copy trims keep the Worker under its cap. Typecheck,
build, 19 migration, 210 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6
17/17, M7 11/11 (425 total), proof 6/6, board check (41 cards) and 13/13 e2e
flows in Chromium, Firefox and WebKit pass. App gzip 49,383 B / 51,200 B
(1,817 B under; proof floor 1,536 B under, 281 B spare), client total 74.6 kB,
Worker 30,593 B (29.9 kB). Next card: T30 admin dashboard.

T30 admin dashboard done on 25 December 2026 in local build `54334b7b97`
(not deployed). The circle's first active member is the admin; migration step 4
adds the `circles.admin` JSON column (colour scheme and a change log of at most
eight tuples: scheme, member name, time). `GET/POST /api/admin` checks the role
(403 `not_admin`), validates the scheme (400 `invalid_atmo`), rate-limits saves
at 30/hour per member, stores the scheme and publishes a `circle` event; the
`/api/me` and `/api/boot` circle payloads carry `atmo`. Settings shows **Admin
dashboard** to the admin only: one sheet sets the circle colour from Midnight,
Dawn, Grove and Tide, lists **Recent changes** and saves live. Settings →
Atmosphere follows the circle colour by default, still lets each member pick a
local override, and offers **Use circle** to return. `test/m7.mjs` adds 2 checks
(13), `test/features.mjs` adds 8 checks (218), `test/migrations.mjs` has 20
checks (step 4) and a new e2e flow covers the admin sheet, live apply, change
log, member 403/no entry and override (14 flows). Look tables move into the
cached HTML shell at build time, HTML comments and gaps are trimmed from the
shell, and SQL, prompt and copy trims keep every cap. Typecheck, build, 20
migration, 218 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17, M7
13/13 (436 total), proof 6/6, board check (42 cards) and 14/14 e2e flows in
Chromium, Firefox and WebKit pass. App gzip 49,377 B / 51,200 B (1,823 B under;
proof floor 1,536 B under, 287 B spare), client total 76,445 B (355 B under
76,800 B), Worker 30,649 B (71 B under 30,720 B). T31 device checkup cards is done in local build `c9b6edb739` (not deployed):
migration step 5 adds `members.device`; `GET /api/checkup` returns the caller's own
card, or every active member's shared card for the first active member (the
admin); `POST` sanitises battery level, charging, free storage, connection type,
app version, notification permission and server time, and `DELETE` clears the
card, with `POST` and `DELETE` limited to 30/hour per member. Settings → Privacy
adds **Device checkup**, off by default, with a consent sheet, and Settings →
This device has **Device checkup** for the member's own card; the admin dashboard
lists **Device cards** for all active members with **Not shared** when off, and
fields the browser cannot read show **Not readable**. `test/migrations.mjs` has
21 checks (step 5), `test/features.mjs` adds 11 checks (229), `test/m7.mjs` adds
2 checks (15) and a new e2e flow covers consent, own and admin cards and
clearing (15 flows). The mini surface lifts its six pulse drawings and three
icons into an inline sprite in `mini.html`, error and notice tables ride in the
cached HTML shell, the Worker bundle is built without `keep_names`, and small
copy trims keep every cap. Typecheck, build, 21 migration, 229 feature, 153
smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17, M7 15/15 (450 total), proof 6/6,
board check (44 cards) and 15/15 e2e flows in Chromium, Firefox and WebKit pass.
App gzip 49,615 B / 51,200 B (1,585 B under; proof floor 1,536 B under, 49 B
spare), client total 76,654 B (146 B under 76,800 B), Worker 29,360 B (1,360 B
under 30,720 B).

T32 locate cards done on 25 December 2026 in local build `294cf98fe6` (not
deployed). The where row adds a **Locate** button and the command palette adds
**Locate**; the sheet lists one small card per fresh reciprocal spot, newest
first, with the spot label (or **Shared spot**), the person, the updated time
and a **Map** link. Spots older than 30 minutes are hidden; sharing off hides
all cards and offers **Share my spot**; only the latest spot per member is kept
(no trail). On the member's own card, a **Spot label** field of up to 40
characters and **Save** post `POST /api/place` with the label; the Worker trims
and caps labels, blank labels store null, and a new position keeps the saved
label. `test/features.mjs` adds 6 checks (235), `test/m7.mjs` adds 2 checks (17)
and a new e2e flow covers the off state, own label, order, Map links and
turning sharing off (16 flows). To fit the unchanged caps, the client builds
for `esnext`, icon markup reads the sprite symbols from the DOM with `.ico` CSS
defaults, the boot style is minified, utility CSS classes replace repeated
inline styles, the label send is compact and copy is trimmed. Typecheck, build,
21 migration, 235 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17, M7
17/17 (458 total), proof 6/6, board check (44 cards) and 16/16 e2e flows in
Chromium, Firefox and WebKit pass. App gzip 49,580 B / 51,200 B (1,620 B under;
proof floor 1,536 B under, 84 B spare), client total 76,712 B (88 B under
76,800 B), Worker 29,362 B (1,358 B under 30,720 B).

U1 failed upload retry is done on 25 December 2026 in local build `66e5e74c3b`
(not deployed). A failed photo or voice upload keeps its bubble in the chat
with the blob preview or audio, the caption and an **Upload failed** meta line;
**Retry** sits in the bubble. Composer text becomes the caption for the next
photo or voice note and is sent as the message body; photo and voice bubbles
show it. Closing a sheet keeps the failed bubble in memory; offline Retry keeps
it and shows **Offline. Try later.**; online Retry uploads and confirms the
message. Failed rows stay out of the offline snapshot and ride through a
reconcile. `test/features.mjs` adds 1 check (236), a new e2e flow covers the
failed upload, sheet close, offline Retry and online Retry (17 flows). To fit
the unchanged caps, the mini pulse and theme tables and static mini copy move
into `<template>` blocks in `mini.html` (not counted in the client total) and
small app copy trims keep the proof margin. Typecheck, build, 21 migration, 236
feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19, M7 17/17 (461 total),
proof 6/6, board check (44 cards) and 17/17 e2e flows in Chromium, Firefox and
WebKit pass. App gzip 49,615 B / 51,200 B (1,585 B under; proof floor 1,536 B
under, 49 B spare), client total 76,474 B (326 B under 76,800 B), Worker 29,362 B
(1,358 B under 30,720 B).

U2 offline text outbox is done on 25 December 2026 in local build `9c076cbb94`
(not deployed). Text sent while offline stays as a pending bubble and in the
offline snapshot; after a reload it returns with the same `clientId` and
flushes when the browser is online (the `online` event, or a 2.5 s retry timer
when that event is absent). The Worker returns the existing row for a repeated
`clientId`, so retries never make duplicates. A failed send shows the error
line with **Retry** and puts the text back in the composer; Retry re-sends with
the same id. Failed uploads still stay out of the snapshot. `test/features.mjs`
adds 1 check (237), and a new e2e flow covers failed send Retry, offline send,
offline reload, reconnect, the same `clientId` and the duplicate check (18
flows). To fit the unchanged caps, pending text rides in the snapshot instead of
a second store, `flushOutbox` drains pending texts, and small app copy trims
keep the proof margin. Typecheck, build, 21 migration, 237 feature, 153 smoke,
M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19, M7 17/17 (462 total), proof 6/6, board
check (44 cards) and 18/18 e2e flows in Chromium, Firefox and WebKit pass. App
gzip 49,659 B / 51,200 B (1,541 B under; proof floor 1,536 B under, 5 B spare),
client total 76,516 B (284 B under 76,800 B), Worker 29,360 B (1,360 B under
30,720 B).

U3 moments and asks control is done on 25 December 2026 in local build
`41620ab88e` (not deployed). Creators get **Edit** and **Del** buttons on their
moments: `PATCH /api/moments/:id` updates the title (and optional time) and
`DELETE /api/moments/:id` removes the row; non-creators get 403, and edits and
deletes share the 60/hour limit. The asker gets **Cancel ask** on an unanswered
ask; it calls the existing message delete route, shows **Ask canceled** and the
ask can no longer be answered. Unanswered asks older than 7 days stop showing
on boot, message pages and export; answered asks stay. Before U3, nine lookup
tables move to a build-time `<template id="tables">` in the shell HTML, while
source keeps the literals source-reading tests check, untested copy is trimmed
and `alertFail`, `closeOverlays`, `hint`, `fine` and `pn` remove duplicate code;
the bank bought 327 B gzip on `app.js` (49,659 → 49,332 B; proof spare 5 →
332 B) and 22 B on the client total (76,516 → 76,494 B). `test/features.mjs`
adds 15 checks (252: ask cancel and expiry, moment edit/delete, UI wiring, edit
and delete rate limits), and the add-a-moment e2e flow also edits and deletes a
moment (18 flows). Typecheck, build, 21 migration, 252 feature, 153 smoke, M5.1
8/8, M5.2 2/2, M5.3 5/5, M6 19/19, M7 17/17 (477 total), proof 6/6, board check
(44 cards) and 18/18 e2e flows in Chromium, Firefox and WebKit pass. App gzip
49,557 B / 51,200 B (1,643 B under the cap; proof floor 1,536 B under, 107 B
spare), client total 76,719 B (81 B under 76,800 B), Worker 29,601 B (1,119 B
under 30,720 B).

## 1.0 release gate

All items must be true on the release candidate:

- [ ] Git history, protected main branch, green CI and a `v1.0.0` tag.
- [ ] Version is `1.0.0`. Changelog lists user-visible changes.
- [ ] CSP, HSTS (production) and security headers are on all responses.
- [ ] Every mutating API route is rate-limited (auth, uploads and content
      writes) and covered by a `429` test.
- [ ] The migration test passes on a production-like copy, including the rule
      that a signed-out legacy token stays invalid. A backup was taken before
      the deploy and restored once on preview. Media is copied off-site or the
      accepted media RPO is recorded.
- [ ] Any member can be removed, their sessions die, and a one-time link brings
      the seat back. An empty circle cannot accept joins.
- [ ] Leave, removal-with-delete and message delete remove D1 rows and R2
      media, including thumbnails. The orphan count is zero.
- [ ] Export works. Delete circle works. The privacy note is linked in the app.
- [ ] Core flows pass WCAG 2.2 AA checks, 320 px, 200% zoom and screen reader.
- [ ] The device matrix is recorded and green: iOS installed PWA, Android
      Chrome, Windows Chrome/Edge, macOS Safari.
- [ ] The Windows shell is either labelled preview or ships signed with updates.
- [ ] `/api/health` is monitored. Rollback was tested. The last good build and
      backup are listed next to the release.
- [ ] No open P0 or P1 defect. Every remaining limit has an owner and a target
      release.

## Scope and priorities

P0 items are release blockers and appear in the 1.0 gate. P1 items are planned
for 1.0 but can move to 1.0.x with a written decision. P2 items are after 1.0.
After 1.0 (M4): a list of signed-in devices; sign out one device or all other
devices without rotating the key. After 1.0 (M5): make the installed Android
web app feel as close to native as possible, with no Play Store app for now.
Later: passkeys or TOTP; translated UI. A full native Android app is not
planned now (D7); if the installed web app still feels off on a phone, a real
native app is the fallback later.

**Not in 1.0:**

- End-to-end encryption. The server needs plaintext for thumbnails, push copy
  and tone assist. Say this in the privacy note. Revisit after 1.0.
- Native iOS or Android apps or a true home-screen widget. D7 covers Android
  (including a Play Store wrapper): stay with the PWA; revisit only on a named
  trigger.
- More than six seats, public discovery, bots, calls or complex admin roles.
- Passwords, email login or OAuth. The random key is the account.
- Analytics, ads or third-party trackers.
- A full legal compliance programme. Use a plain privacy note, export and
  delete first. Get local advice before a public launch in the EU or UK.

## Decisions

| ID | Decision | Status | Choice |
| --- | --- | --- | --- |
| D1 | Who can remove a member and re-admit a seat? | Live in 0.9.0 | Any remaining member, with a confirm and a system line. No owner role. This fits a trusted circle of six. |
| D2 | What happens to a removed seat? | Live in 0.9.0 | Reserve the seat for 30 days so a one-time re-admit link returns the same identity. It still counts as one of the six seats. After 30 days, purge the seat; past content stays as "Former member" unless the circle chose removal-with-delete. Self-leave deletes the seat and content at once. |
| D3 | Does the Windows shell ship in 1.0? | Proposed default | No. Label it preview for 1.0. Ship the PWA. Add a signed installer after 1.0. |
| D4 | Invite model | Decided 20 Dec 2026 | Keep the 7-character code for in-person joins. Add one-time or 24-hour links for sharing. Show "circle full" and hide invite actions. T9 stays in 1.0 as P1. |
| D5 | Browser baseline | Decided 20 Dec 2026 | Current and previous major Chrome, Edge and Safari. iOS 16.4+ for push. No legacy browsers. Firefox is not in the baseline or the test matrix. |
| D6 | End-to-end encryption | Proposed default | Out of scope for 1.0. Document that the server can read content. Review later. |
| D7 | Full native Android app | Decided 20 Dec 2026 | No. Stay with the PWA. Do not build a Play Store wrapper or a full native app now. See "Android decision" below. |
| D8 | Android feel after 1.0 | Decided 24 Dec 2026 | Make the installed Android web app (PWA) feel as close to a native app as possible. Owner choices: add a bottom navigation bar (native feel); keep the 50 kB app budget and trim; offline stays read-only in M5 with queued sends in U2. No Play Store app for now. Start a real native Android app if the installed app cannot hold the icon and no-browser-bar launch, the Android back button, push with the app closed or offline open with the last messages, or if any main screen takes more than one second to show. |

## Android decision (20 Dec 2026)

The review asked whether a full native Android app is worth building. The
answers: only a full native app would make native Android worth building (a
thin wrapper is not); Android can get 2–3 months after 1.0 without slowing
1.0; and a Google Play listing is not needed because web install is enough.

Decision: **No full native Android app now. Stay with the PWA.** A thin
Android wrapper around the same web app is also not planned: its main gain is
a Play listing, and web install is enough.

Reasons:

- **Time.** A full native app is a second client with the same features:
  messages, photos, voice notes, realtime, push, removal, export and privacy.
  The web client is 8,745 lines (`app.ts`, `mini.ts`, `sw.js`), the Worker is
  2,888 lines, and the suite has 264 checks. The 1.0 plan is 12–14 weeks at
  about 60% time. The same app in native code costs more than 2–3 months for
  one developer. A cut-down app would not meet the 1.0 standard of "safe to
  recommend to a non-technical friend".
- **Upkeep.** Every feature, fix and security change would be built twice, on
  two build setups. A second client slows all later work.
- **No Play listing.** Without Play, Android users would install an app file
  (APK) by hand and update it by hand. That is harder for a non-technical
  friend than the install button in Orbit today.
- **Android already has the main native features.** The installed PWA has a
  full-screen window, an app-drawer icon, push with Reply/Open, share target,
  app shortcuts, the back gesture and the screen wake lock (see README,
  "Native where the platform allows"). A full native app would add a true
  home-screen widget and a native UI toolkit, not a new core feature.
- **Push.** Orbit uses Web Push. A native app would need a second, native push
  service, more server code and more secrets.

What would reopen the decision:

- Android Chrome stops supporting installed PWA push, share target or
  full-screen install for members.
- A true home-screen widget becomes a must. Then test a small companion app
  for the widget first, not a full rewrite. It still needs its own app to
  install and sign; with no Play listing, users install and update it by hand.
- A maintainer joins who can own a second client for the long term.

Until a trigger is met, no native Android card is in M0–M3. If 2–3 months open
after 1.0, use them for the after-1.0 list and 1.0.x follow-ups, not for a
second client.

## Main risks

| Risk | Effect | Control |
| --- | --- | --- |
| A boot migration or deploy breaks data | Members sign out or lose history | Backup before deploy, versioned migrations, migration test, restore drill, rollback tag. |
| Orphan R2 media after leave | Private photos stay reachable | Delete originals and thumbnails on leave/delete. Run an orphan count on preview. Add a cleanup sweep. |
| Lost key and lost devices | A seat is locked forever | Remove and re-admit by one-time link. Keep the no-key badge visible. |
| Invite links leak | An unintended person joins | One-time or expiring links, full-circle state, member removal. |
| iOS push and action claims are wrong | Users expect buttons that do not exist | Test an installed iPhone PWA. Change docs and UI copy to match. |
| Full native Android app starts before 1.0 | 1.0 slips; two clients to maintain | D7: stay with the PWA; start only on a named trigger. |
| Scope grows past 1.0 | No release | Hold the gate. Put new ideas in a "post-1.0" list without building them. |
| Windows shell stays an unsigned prototype | Trust and update problems | Default to preview. Ship only with signing, installer and updates. |

## First week

This was the starting plan. Current status lives in the milestones above.

1. Initialize Git with safe ignores. Commit the current tree. Tag `v0.9.0`.
2. Set `package.json` and `desktop/Cargo.toml` to `0.9.0`.
3. Add `bun run check` and a CI workflow. Make it run all checks.
4. Write the operations note: URLs, site ID, bindings, secret locations,
   owners, and rotation steps.
5. Run a D1 export on preview and restore it. Decide where R2 media copies
   live, or record the accepted media risk. Write down RPO and RTO.
6. Add a `CHANGELOG.md`, the release checklist and the rollback steps.
7. Add the privacy note draft and list every data field the app stores.
8. Write the remove/re-admit design for D1 and D2. Get one review before build.

## Research notes

These facts shape the plan. Check them again before release.

- iOS Web Push needs the app added to the Home Screen and iOS 16.4 or newer.
  Every push must show a notification. Payloads over 4 KB fail. iOS web push
  does not offer notification action buttons; verify this on a device.
- Android share target needs an installed PWA and a `POST` handler in the
  service worker. iOS has no `beforeinstallprompt`.
- Android Chrome installs a PWA as a WebAPK (a browser-generated app shell)
  with an app-drawer entry, notification actions, share target and shortcuts.
  It gives no Play listing and no true home-screen widget; those need a native
  app or a wrapper.
- Service workers update lazily. Old caches must be deleted on activation, and
  the app needs an "update available" path.
- D1 is enough for six people: 2 MB per row, 10 GB per database on the paid
  plan, 30-second query limit. Attachments belong in R2. Keep a logical export
  because Time Travel keeps only 7 or 30 days.
- If the site runs on a Workers Free plan, the CPU limit is 10 ms per request.
  Confirm the production plan covers thumbnail work, or keep thumbnails small
  and cached.
- WCAG 2.2 AA covers keyboard use, focus, contrast, target size, zoom and
  reduced motion. Core flows must pass, not just look right.

## Sources

- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- WebKit, Web Push for Web Apps on iOS and iPadOS (16 Feb 2023):
  https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Apple, Sending Web Push notifications:
  https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
- Chrome, Web Share Target:
  https://developer.chrome.com/docs/capabilities/web-apis/web-share-target
- web.dev, WebAPKs on Android: https://web.dev/articles/webapks
- Cloudflare D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Cloudflare D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare R2 limits: https://developers.cloudflare.com/r2/platform/limits/
- OWASP Session Management Cheat Sheet:
  https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet

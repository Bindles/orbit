# Orbit release checklist

> History. This checklist records earlier release passes and is kept for record. The living spec is [docs/SPEC.md](SPEC.md), and the current deploy runbook is [docs/DEPLOY.md](DEPLOY.md).

Preview first, verify, then production. Do not deploy a build that has not
passed the checks and the preview steps.

## Admin visual review release (26 December 2026, build `3c6a4962df`)

- Local checks: typecheck, build (95 kB client / 30 kB Worker caps), `bun run check`
  (519 total: 21 migration, 277 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8,
  lazy 7/7, M6 22/22, M7 17/17), proof 6/6, board 44 cards, e2e 21/21 in
  Chromium (43.3 s) and WebKit (44.7 s), Firefox 21/21 on rerun (67.3 s; first
  full run had one timeout in the unrelated locate cards test).
- Sizes: counted client total 90,567 B gzip / 88.4 kB print (6,713 B under the
  97,280 B cap); `app.js` 33,049 B gzip; startup 48,178 B; lazy chunks+CSS
  42,389 B; Worker 30,321 B gzip / 30,720 B cap (399 B under).
- Visual review at 390 × 844 px as owner of a temporary preview test circle:
  Admin dashboard, circle colour, backup download (ZIP and filename), saved
  copies list with 8 rows, rollback restore, restore refusal for a non-empty
  circle and an invalid file, Delete my data, Settings and People. Fixed copy
  labels, stale saved-copy list after colour change, empty state hint, restore
  confirm/refusal wording, Delete my data confirm/toast wording, People invite
  hint, saved-copy row layout, Settings switch overflow and heading spacing.
  Screenshots before/after are in `docs/screens/` (`after-admin-bottom-390.png`,
  `after-settings-toggles-390.png` shown to Nick).
- Preview deploy `orbit-admin-visual-20261226-preview`: published build
  `3c6a4962df`; `/build.json` and `/api/health` returned `3c6a4962df`;
  `/privacy` returned `200 text/html; charset=utf-8`; `/migrations.json` and
  `/shell.json` returned 200 JSON; unauthenticated `GET /api/backup` and
  `POST /api/restore` returned 401. Preview is published on build `3c6a4962df`.
- Code commit `d4e7335`, pushed to `main`. Production was not deployed and stays
  on `2781f81a24`. No restore drill, no R2 spend or cron, no install. Temporary
  preview test circle deleted (old token and key 401).
- Still open: quiet-PC cold gates; real-phone checks including backup media;
  R5/R6 independent R2 media copy, scheduled D1 export, preview restore and
  rollback drill, and RPO/RTO (waiting for Nick's morning review of
  `docs/RECOVERY-PLAN.md`).

## Client size trim release (26 December 2026, build `3f81a05bac`)

- Local checks: typecheck, build (30 kB Worker cap), `bun run check` (517
  total: 21 migration, 275 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8,
  lazy 7/7, M6 22/22, M7 17/17), proof 6/6, board 44 cards, e2e 19/19 in
  Chromium (39.1 s), Firefox (67.3 s) and WebKit (40.1 s), 174.1 s total.
  Worker 30,320 B gzip / 30,720 B cap (400 B under; 94,717 B raw); `app.js`
  33,049 B gzip; startup client 48,177 B; lazy chunks+CSS 42,189 B; counted
  client total 90,366 B / 88.3 kB print (was 95,299 B / 93.2 kB). `/shell.json`
  is 11,043 B raw / 3,265 B gzip cached lazy data outside the JS/CSS total;
  counting it gives full client 93,631 B (91.4 kB), still 3,649 B under cap.
- Loaded local `perf:launch` (UnrealEditorFortnite running): cold FCP 216 ms,
  repeat FCP 200 ms, repeat room 327.7 ms, cold startup bytes 42,815 B (PASS
  <=43,000), People 91.8 ms, Play 189 ms; timing gates missed under load. No
  quiet-PC run; no real phone; no restore drill on production; no new R2 spend.
- Preview deploy `orbit-client-trim-20261226-preview`: published build
  `3f81a05bac`; `/build.json` and `/api/health` returned `3f81a05bac`;
  `/privacy` returned `200 text/html; charset=utf-8`; `/migrations.json`
  returned 200 JSON with 137 SQL keys and 13 extension keys; `/shell.json`
  returned 200 `application/json` with `Cache-Control: public,
  max-age=31536000, immutable`; unauthenticated `GET /api/backup` and
  `POST /api/restore` returned 401. Preview is published on build `3f81a05bac`.
  Production was not touched and stays on `2781f81a24`. No cap change, no
  schema migration.
- Still open: quiet-PC cold gates; real-phone checks including backup media;
  R5/R6 independent R2 media copy, scheduled D1 export, preview restore and
  rollback drill, and RPO/RTO.

## Media backup release (26 December 2026, build `db6c4af0c0`)

- Local checks: typecheck, build (30 kB Worker cap), `bun run check` (517
  total: 21 migration, 275 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8,
  lazy 7/7, M6 22/22, M7 17/17), proof 6/6, board 44 cards, e2e 19/19 in
  Chromium, Firefox and WebKit (exit 0; WebKit 43.3 s). Worker 30,321 B gzip /
  30,720 B cap (399 B under; 94,717 B raw), `app.js` 33,238 B gzip, startup
  47.2 kB, lazy 45.9 kB, client total 93.2 kB / 95 kB. No quiet-PC launch run;
  no real phone; no restore drill on production; no new R2 spend.
- Media limits: 25 MiB = 26,214,400 B media part per backup/content copy;
  manifest 256 KiB; restore body 26 MiB; settings copy 64 KiB; last 8 copies.
- Preview deploy `orbit-media-backup-20261226-preview`: published; `/build.json`
  and `/api/health` returned `db6c4af0c0`; `/privacy` returned
  `200 text/html; charset=utf-8`; `/migrations.json` returned 200 JSON with 137
  SQL keys and 13 extension keys; unauthenticated `GET /api/backup` and
  `POST /api/restore` returned 401. Preview is published on build `db6c4af0c0`.
- Code commit `bb51f9c`; production was not deployed and stays on build
  `2781f81a24`. No cap change, no schema migration, no new R2 copy.
- Still to test by hand on a real phone: backup zip download/share sheet,
  restore into an empty circle with photos and voice notes, rollback of deleted
  media, the over-cap refusal message, and the missing-media warning
  (`docs/PHONE_TEST.md` steps 14–18).

## Worker size fit (26 December 2026, build `035f3c28fc`)

- Local checks: typecheck, build (30 kB Worker cap), `bun run check` (512
  total), proof 6/6, board 44 cards, e2e 19/19 in Chromium, Firefox and WebKit
  (141.1 s total). Worker 30,568 B gzip / 30,720 B cap (152 B under), down
  from 32,550 B; `app.js` 33,141 B gzip, startup 47.2 kB, lazy 45.8 kB,
  client total 93.0 kB / 95 kB. No quiet-PC launch run; no real phone.
- Preview deploy `orbit-worker-cap-20261226-preview`: published; `/build.json`
  and `/api/health` returned `035f3c28fc`; `/privacy` returned
  `text/html; charset=utf-8` with the privacy note; `/migrations.json` returned
  200 `application/json`; unauthenticated `/api/backup` and `POST /api/restore`
  returned 401. Preview is published on build `035f3c28fc`.
- Code commit `e2b16c9`; the preview config and production remain on build
  `2781f81a24` (production was not deployed).
- No cap change, no schema migration (DDL moved to a static asset), no new
  R2 copy and no restore drill.

## Trust slice release (26 December 2026, build `2781f81a24`)

- Local checks: typecheck, build, `bun run check` (512 total), proof 6/6, e2e
  19/19 in Chromium, Firefox and WebKit. No quiet-PC launch run; no real phone.
- Preview deploy `orbit-trust-20261226-preview`: published; `/build.json` and
  `/api/health` returned `2781f81a24`; header check passed; `/api/backup` without
  auth returned 401.
- Production deploy `orbit-trust-20261226-prod`: published; `/build.json` and
  `/api/health` returned `2781f81a24`; `/api/backup` and `POST /api/restore`
  without auth returned 401.
- Last good build before this is `e96cdb3bf2` (commit `63efa5e`); the code for
  this build is commit `ba43e97`.
- In-app settings/content rollback is built and tested locally. The preview
  restore/rollback drill with real data, independent R2 media copy and RPO/RTO
  are still open (R5/R6). No schema migration in this slice.

## Before you start

- [ ] `bun run check` passes: typecheck, build, 19 migration checks, 174
      feature checks and the smoke checks on the working tree. Local build
      `e6e247a0b7` (HEAD `3829152` plus uncommitted changes) passed typecheck,
      build, 19 migration checks, 174 feature checks and `bun run board check`;
      `test/smoke.mjs` was not touched after M4, so run the full `bun run check`
      before any deploy. The live preview runs `8b55878a5b` and passed the T10
      preview check (22 December 2026); the Worker-path `/sw.js` CSP checks in
      `f8cbf423df` are local only so far; `fa17b3076c` passed the full browser
      pass and `60e9cb70c7` passed the 49-check HTTP run (21 December 2026).
- [ ] `CHANGELOG.md` describes the user-visible changes.
- [ ] Version is updated in `package.json`, `desktop/Cargo.toml` and
      `desktop/Cargo.lock`.
- [ ] The working tree is committed and tagged (first baseline: `v0.9.0`).
- [ ] If the deploy changes the D1 schema: export D1 and test a restore on
      preview first. The backup and restore drill (R5) is still open, so do not
      make a destructive schema change until it is done.

## M5 Android feel (T15–T19, 24 December 2026)

Status: local build `f7a60f52c9`, not committed or deployed. Preview still runs
`8b55878a5b`; production stays `b636be1c3a`. The app version string stays
`0.9.0`; M5 is the Orbit 1.2 milestone after 1.0. Owner choices: bottom
navigation yes; keep the 50 kB app budget and trim; offline stays read-only in
M5; native fallback trigger as D8. The phone acceptance bar on Nick's Android
phone is the remaining gate. Record the result and build hash here and in
`ROADMAP.md`.

What is in this build: complete manifest/icons/head meta and install hint;
fixed bottom navigation, safe-area and `100dvh` layout, Android back stack,
refresh button, native touch feedback and 44 px minimum touch targets;
18-URL versioned offline shell, read-only offline state and update line;
Settings **Notifications** toggle with session-linked push, test action and
unsubscribe; Android share target with Worker `/share` fallback. The logged-out
gate no longer waits for `/api/config`, and the decorative ring is hidden at
620 px height or less (320×568 now has a 253 px conversation feed).

Local checks on `f7a60f52c9`: typecheck and build pass; 19 migration, 179
feature and 148 smoke checks pass (`test/smoke.mjs` untouched);
`bun run test:proof` passes 6/6: app gzip 49,938 B / 51,200 B (50 kB budget
kept, 1,262 B under), 18 shell entries with no API or token URLs, manifest
fields, share target, service worker registration, offline fallback. Client
total 70.4 kB gzip, Worker 29.2 kB gzip.

Cached launch and cold-start behaviour: local build `f7a60f52c9` at 390×844
on the packaged Chromium (local Wrangler, cached shell and seeded 21-message
snapshot): `orbit:boot` at 16.3–17.6 ms and `orbit:painted` at 25.9–27.6 ms
from navigation start (build work 8.5–11.3 ms); `/api/boot` finished at about
47–57 ms, after the paint. No layout-shift entries were recorded in the 390
launches. At 320×568 `orbit:painted` was 32.8 ms. Paint timing entries are not
exposed by this preview browser, so these are navigation-start to the app's
`orbit:painted` mark after `renderHome`, which is the first app paint.

What a cold launch with cached data does today: the browser serves the
versioned cached shell; `boot()` starts `/api/boot` in parallel, reads the
local snapshot (`orbit.snap.v1`), calls `hydrate(snap, 'snapshot')` and removes
the boot overlay at once. The last chat paints without waiting for the
network; fresh boot data then folds in place. If the network is down or the
server is unreachable, the page stays on the cached messages, shows **You are
offline. Messages send when you are back online.**, disables send with
**Offline — sending is off**, keeps the draft and sends nothing. Local check
with the server stopped: cached home painted at 27.5 ms, 12 rows, offline bar
visible, disabled send and kept draft. A first launch with no cache falls back
to the worker offline page ("You are offline").

### Preview deploy note

Needs: the preview environment's Worker secrets, the built Worker bundle and
the built static shell. `VAPID_JWK` is the Web Push P-256 private JWK JSON
secret; without it push is off and `/api/config` returns `pushKey: null`.
`APP_SECRET` is already required for every `/api/*` route and signed media.
The Worker bundle is `dist/worker.js` plus `dist/photon_rs_bg.wasm`; the shell
is `dist/public`; `deploy.json` points at both and must be deployed after a
fresh build. Do not set secrets in the repo.

Exact steps (preview only; do not deploy production):

1. In Freebuff Sites → project `5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62` →
   Secrets for the preview environment, set `VAPID_JWK` (and keep
   `APP_SECRET`). Deploy after changing secrets so the values bind.
2. In the repo root run `bun run build`; note the version (`0.9.0`) and build
   hash it prints. Run `bun run test:proof` and confirm 6/6 pass.
3. Deploy `deploy.json` to the preview environment of that project. This is a
   preview deploy only; production stays on `b636be1c3a`.
4. Check `https://orbit-1e0esj-preview.freebuff.site/api/health` reports the
   same version and build hash; check `/api/config` has the same build and a
   non-null `pushKey` (if `pushKey` is null, recheck `VAPID_JWK` and redeploy);
   check `/sw.js` has `VERSION = 'orbit-<build>'`.
5. Open the preview in Chrome on Android, confirm the gate draws immediately,
   sign in, send a message, reload and confirm the Settings footer shows the
   same build. Run the phone test list below in order and record the result and
   build hash in this file and `ROADMAP.md`. Delete the test circle afterwards.

### Phone test list (in order)

1. **Install and icon**: open the preview in Chrome on Android; sign in or
   create a test circle. Tap **Install Orbit** in the install card or Settings;
   accept the Android install sheet. Confirm the real Orbit home screen icon,
   launch it and confirm standalone display with no browser bar and the dark
   `#07060c` splash.
2. **Shell and keyboard**: check the top bar, sheets, composer and toasts do
   not overlap the status bar, notch or gesture bar. Type in the composer and
   confirm it stays above the keyboard; check the 320 px layout if available.
3. **Back button**: open a sheet, then a child sheet (Settings → **Signed-in
   devices**, or People → a person). Press Android back: child returns to
   parent, parent closes to the room, and back from the root room leaves the
   app. Confirm a deep link still opens the right screen.
4. **Native feel and refresh**: confirm no grey tap flash, controls do not
   select text, message text still copies, and bottom nav switches Chat,
   People, Moments, Play and Settings quickly. Tap refresh and confirm messages
   update without a page reload and the draft survives. Spot-check controls
   are at least 44 px and not cramped.
5. **Offline launch with cached data**: after the room has loaded once, close
   the app fully, enable airplane mode, open Orbit from the icon. Confirm the
   last messages paint, **You are offline. Messages send when you are back
   online.** shows, send is disabled (Offline — sending is off), no fake bubble
   appears and a draft stays in the box. Turn airplane mode off: the bar hides
   and the room reconciles. (If the app was never opened before, the offline
   page should show.)
6. **Update path**: after the next preview deploy (new build hash), open the
   app on the old cached shell; confirm **Update available.** with Reload,
   check the draft survives a reload, and confirm Settings shows the new build
   and old `orbit-*` caches are gone.
7. **Push with the app closed**: in Settings turn **Notifications** on and
   accept the permission prompt (it must appear only after the tap). Tap
   **Send a test notification**, then close Orbit fully. From another device
   send a message: confirm the notification arrives, tapping opens the room
   and Reply works if your Android build offers it. Turn **Notifications** off
   and confirm this device stops receiving while another device still does.
   Sign out and confirm the local subscription is removed.
8. **Share target**: from another app share text and a link to Orbit; confirm
   the share sheet opens with the content, a draft is kept until send, and
   discard clears it. Share an image too; confirm the existing image limits
   and that the temporary share copy is removed after send or discard.
9. **Speed rule**: time each main screen (cached Chat, People, Moments, Play,
   Settings) on the phone. Every main screen must show in under one second.
10. **Acceptance record**: confirm the five bar items — real home screen
    icon, no browser bar, working back button, notifications with the app
    closed, offline open with the last messages. Record pass/fail, build hash
    and any failed item here and in `ROADMAP.md`. If any item fails, or a main
    screen takes over one second, record the trigger and start T20 (native
    fallback decision). Delete the test circle.

## Preview

1. Run `bun run build` and note the version and build hash it prints.
2. Deploy `deploy.json` to the preview environment of the Freebuff Sites project
   (`5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`).
3. Open `https://orbit-1e0esj-preview.freebuff.site/api/health` and check that
   `version` and `build` match the local build.
4. Open the preview URL. Sign in, send a message, reload, and check that the
   Settings footer shows the same build.
5. Confirm that a session created before the deploy still works. For build
   `512046680d` or later, confirm the Worker boots without a migration error; if
   you can read the preview D1, `schema_migrations` holds version 1 (and any
   later version) with `applied_at` set.
6. Check the flows that the change touches. For a 0.9.x change, include:
   photos and thumbnails, leaving a circle, and Settings. For local build
   `512046680d` or later, also check the security headers
   (`content-security-policy`, `strict-transport-security`,
   `x-content-type-options`, `x-frame-options`, `referrer-policy`,
   `permissions-policy`) on `/`, `/mini`, `/app.js` and `/api/health`, open
   `/privacy`, export a test circle's data, and delete a test circle as its last
   member.

## Production

1. Deploy the same `deploy.json` to production.
2. Open `https://orbit-1e0esj.freebuff.site/api/health` and check the `build`.
3. Open production, confirm an old session still works, send one message and
   check the Settings footer.
4. Confirm the site is published, and record the build hash in `ROADMAP.md`.

## Rollback

1. Check out the last good tag: `git checkout v0.9.0` (or the previous tag).
2. Run `bun install --frozen-lockfile` and `bun run build`.
3. Deploy `deploy.json` to preview, check `/api/health` and the main flow, then
   deploy production.
4. Confirm `/api/health` shows the old build and an old session still works.
5. If the bad deploy changed data or schema, do not roll back code alone.
   Restore D1 and media together from the backup taken before the deploy.

Rollback drill: not run yet on preview (R6). In-app saved-copy rollback for
circle settings and content cleanups is built and tested locally in build
`2781f81a24` (R5 partial; media bytes and offsite copies are still open).
The Worker size fit in build `035f3c28fc` keeps these features under the 30 kB
cap with no change.

## Current baseline

| Item | Value |
| --- | --- |
| Version | 0.9.0 |
| Local build | `035f3c28fc` (Worker size fit, commit `e2b16c9`) |
| Production build | `2781f81a24` (published 26 December 2026) |
| Preview build | `035f3c28fc` (published 26 December 2026) |
| Tag | `v0.9.0` (earlier baseline `d419a21dc1`) |
| Preview | https://orbit-1e0esj-preview.freebuff.site/ |
| Production | https://orbit-1e0esj.freebuff.site/ |

## Last verification (18 Dec 2026)

| Check | Result |
| --- | --- |
| Local | `bun run check` on the working tree (local build `512046680d`, HEAD `3829152` plus uncommitted changes): 12 migration checks, 112 feature checks and 140 smoke checks, typecheck and build pass; gzip app 49.2 kB, client total 70.4 kB, Worker 26.6 kB. Headers, export, delete circle, the static `/privacy` page with the service worker active, and the cleanup SQL in leave, release, expiry and delete verified locally in HTTP checks, a browser run (unchanged client assets, build `3f55336e44`) and one direct R2 check; twelve migration checks pass on in-memory old, fixed v0.9.0 and fresh schemas (including lost-version-record recovery and a recorded newer version); a legacy-shaped temporary local D1 migrated by the real local Worker let an active legacy token sign in (200) and kept a signed-out legacy token at 401; the local D1 recorded version 1 on boot; not yet on preview. |
| Preview deploy | `77c83fd785` (built from `406103f`), published `2026-12-18T18:32:49Z` by retry `retry-preview-20261218-77c83fd785`; it supersedes `eb2470aa30`. 19 live checks passed and the test circle was deleted. See "Live preview and local build" below. |
| Settings footer | Not rechecked in a browser on live preview `77c83fd785` this round; an earlier browser check on `d419a21dc1` showed `Orbit 0.9.0 · build d419a21dc1`. |
| Large-room cleanup | Local check: a leave with 201 tiny PNG items computed 1005 R2 keys across 3 delete chunks and removed all 201 stored originals. Bulk real thumbnails at that scale were not tested. |
| Production deploy | `b636be1c3a`, published (built from `136bb4f`). Verification used unauthenticated GET requests only: health/config version and build, shell and assets 200, `/api/boot` and `/api/me` 401, `/api/config` 200. An incognito browser load rendered the gate with `app.js` and `styles.css` 200 and no console errors. Build `b636be1c3a` runs its startup schema check on the first API request. No authenticated or HTTP write requests were made; D1 write count and R2 class A count stayed unchanged during verification. |
| Not done | No real-device pass. Backup and restore (R5) and the rollback drill (R6) are not run. |

## Local and preview pass (21 December 2026)

Build `60e9cb70c7` (HEAD `3829152` plus uncommitted changes; not committed;
preview only, production stays `b636be1c3a`) adds safer invite links (T9), a
`429` test for every remaining mutating route (T2), migration step 2
(`invites`) and a fix for the `/privacy` redirect loop on the preview host.
`bun run check` passes: 12 migration, 160 feature and 141 smoke checks (313
total); gzip app 49.7 kB (budget 50 kB), client total 70.9 kB (budget 75 kB),
Worker 27.5 kB (budget 30 kB). Feature checks cover invite modes, expiry by
clock backdating, rotation, full-circle refusal, invite limits, racing one-time
and last-seat joins, and invite cleanup on last leave, raced leave and circle
delete; the `429` checks cover every remaining mutating route; smoke checks
the privacy helper's redirect follow and loop guard.

Preview deploy: `60e9cb70c7` published `2026-12-21T04:19:18Z` (request key
`t9-t2-preview-fix-20261221-60e9cb70c7`); it supersedes `cefc403f58`
(`2026-12-21T04:07:56Z`), the first deploy of this tree. The live check ran 49
HTTP checks and all passed: `/api/health` and `/api/config` report `0.9.0` and
`60e9cb70c7`; CSP, HSTS, nosniff, frame, referrer and permissions headers on
`/`, `/mini`, `/app.js`, `/mini.js`, `/styles.css`, `/mini.css`,
`/manifest.webmanifest`, `/sw.js`, `/privacy`, `/privacy.css` and
`/api/health`; shell assets use `?v=60e9cb70c7`; `/privacy` and
`/privacy.html` return the static page (200, HTML, no script); create a test
circle, make a one-time invite link, join a second member (a second use returns
404), upload a PNG and send text and photo messages, delete a message, add a
moment, read a signed media URL; export a zip for both members (README,
`export.json` with build `60e9cb70c7`, profile, circle, two members, messages
and moments; original PNG bytes match; deleted message left out); delete circle
refused while the second member is active (409), foreign origin 403, second
member leaves, last member deletes the circle; both sessions return 401, export
401, media 404, join code 404 and invite link 404. The test circle was deleted.

Preview bug fixed: on the preview asset layer, a direct fetch of
`/privacy.html` redirects (307) to `/privacy`; the Worker route for `/privacy`
fetched `/privacy.html` and returned that redirect, so browsers looped.
`cefc403f58` exposed this live; `60e9cb70c7` adds `src/privacy.ts`, which
follows the same-origin `/privacy` redirect once and returns the page on 200,
plus a smoke check for direct serve, one redirect and a repeated redirect. The
preview live check on `60e9cb70c7` confirmed both paths return 200 HTML.

Not done on this build: no browser or device pass (the invite gate fallback to
code entry and hidden invite actions on a full circle were not viewed in a
browser); no old pre-deploy preview session was available to test; preview D1
`schema_migrations` rows were not read directly (this session has no preview D1
query access; the preview boot ran the migration path without error and the
step-2 `invites` table is in use, so `migrate()` recorded versions 1 and 2); no
production deploy; no migration trial on production D1. The preview, production
and 18 December 2026 local records below are unchanged.

## Browser pass and service-worker fix (22 December 2026)

Build `fa17b3076c` (HEAD `3829152` plus uncommitted changes; not committed;
preview only, production stays `b636be1c3a`) fixes a service-worker bug that
the browser pass on `60e9cb70c7` exposed and adds one smoke check.
`bun run check` passes: 12 migration, 160 feature and 142 smoke checks (314
total); gzip app 49.7 kB (budget 50 kB), client total 70.9 kB (budget 75 kB),
Worker 27.6 kB (budget 30 kB).

Bug found on preview `60e9cb70c7`: the preview host runs the Worker for static
files, and `secure()` gave every non-HTML response the plain CSP
`default-src 'none'; frame-ancestors 'self'`. That included `/sw.js`. A
service worker is bound by the CSP of its script response, so its `fetch()`
calls were blocked (`net::ERR_ABORTED`). On a fresh browser profile the shell
cache stayed empty (all 15 shell URLs failed) and `/?invite=...` showed the
"You are offline" page instead of the gate. Local runs did not show this
because Wrangler serves `/sw.js` with the app CSP from `_headers`. The fix
gives `/sw.js` the app CSP in `secure()` (`src/worker.ts`), so `connect-src`
lets the worker fill its cache and fetch the network; a new smoke check
requires that `/sw.js` does not carry `default-src 'none'` and does carry
`connect-src 'self'`.

Preview deploy: `fa17b3076c` published `2026-12-22T23:11:11Z` (request key
`sw-csp-fix-preview-20261222-fa17b3076c`); it supersedes `60e9cb70c7`.
`/api/health` reports `0.9.0` and `fa17b3076c`; `/sw.js` carries the app CSP
and `VERSION = 'orbit-fa17b3076c'`.

Browser pass on preview `fa17b3076c` (Chromium, fresh incognito tab, service
worker active with all 15 shell URLs cached):

- Gate: the default gate shows "One invite code or link to join" and the
  **Privacy note** link. `/?invite=<dead token>` opens the invite gate with
  the invite-link field and **Use the code instead**; that button drops the
  query and shows the 7-character code field. Submitting a dead link returns
  404 from `POST /api/join`, shows "That invite link is invalid, used or more
  than 24 hours old.", drops `?invite` and switches to code entry with the
  name kept.
- `/privacy`: the gate link opens `/privacy` (200, title "Privacy note —
  Orbit", all sections, `privacy.css`, no app script, no redirect loop) while
  the service worker controls the tab; **Back to Orbit** returns to the gate.
  Settings → **Privacy note** opens the in-app sheet with the same sections.
- Settings: the footer reads `Orbit 0.9.0 · build fa17b3076c`. **Export my
  data** downloaded `orbit-Browser-Pass-Circle-2026-12-22.zip` (1,429-byte
  `application/zip`; `GET /api/export` returned 200) and showed "Export
  ready".
- Delete circle: **Delete the circle** showed the confirm `Delete "Browser
  Pass Circle" for everyone? Every message, photo, moment and shared spot is
  erased. This cannot be undone.` Cancel sent no request and `/api/me` stayed
  200. Confirm sent `DELETE /api/circle` (200), returned to the gate, cleared
  the local token and snapshot, and the old token returned 401 on `/api/me`
  and `/api/export`. The test circle was deleted.

Observed but not changed: the preview host injects a Cloudflare analytics
beacon script into HTML document responses; the strict CSP blocks it (one
console error). The app itself does not load analytics. A shared browser
profile with an older cached preview shell (`orbit-d91f499fc0`) served that
old shell while its old worker controlled the tab; a fresh incognito tab
loaded `fa17b3076c` at once.

Not done: no real-device pass; preview D1 `schema_migrations` rows are still
not read directly (no preview D1 query access); no old pre-deploy preview
session was available; hidden invite actions on a full circle were not viewed
in a browser; no production deploy. The 21 December 2026 record above stands
for `60e9cb70c7`; the preview, production and 18 December 2026 records below
are unchanged.

## Polish and speed pass (22 December 2026)

Build `dc8a877741` (HEAD `3829152` plus uncommitted changes; not committed;
preview only, production stays `b636be1c3a`) makes three small fixes:

- `src/client/sw.js`: on install, only the two HTML documents (`/` and
  `/mini`) are fetched with `cache: 'reload'`; the other 13 shell URLs use the
  default cache mode, so the HTTP cache can answer or revalidate them (static
  responses send `ETag` and `Cache-Control: public, max-age=0, must-revalidate`).
  Before, install reloaded all 15 URLs, so a first visit downloaded
  `app.js` (153,243 B), `styles.css` (58,708 B) and `icon-192.png` (33,685 B)
  a second time right after the page had loaded them. Local server log on
  `dc8a877741` with a fresh incognito tab: those three requests returned `304
  Not Modified` during install instead of `200`, and the shell cache still
  held all 15 URLs (about 245 kB less downloaded on that first install). A new
  smoke check runs the install listener against a fake cache and requires
  that only `/` and `/mini` use `reload` and every other shell URL uses the
  default mode.
- `src/migrations.ts`: `migrate()` reads `MAX(version)` from
  `schema_migrations` directly and creates the table only when the read fails
  with `no such table`. A normal cold start now makes one D1 query for
  migrations instead of two (the expiry sweep is still a separate query).
  Fresh and pre-migration databases take the create-then-baseline path; all
  12 migration checks pass.
- `src/worker.ts`: `secure()` takes the parsed `URL` from the fetch handler
  and gives it to `applySecurity()`, so a response no longer parses `req.url`
  again (up to two extra parses per request before).

`bun run check` passes: 12 migration, 160 feature and 143 smoke checks (315
total); gzip sizes are unchanged: app 49.7 kB (budget 50 kB), client total
70.9 kB (budget 75 kB), Worker 27.6 kB (budget 30 kB). `bun run board check`
passes (29 cards).

Preview deploy: `dc8a877741` published `2026-12-22T23:30:13Z` (request key
`polish-speed-preview-20261222-dc8a877741`); it supersedes `fa17b3076c`.
`/api/health` reports `0.9.0` and `dc8a877741`; `/sw.js` carries the app CSP
(`connect-src 'self' https: ws: wss:`) with `VERSION = 'orbit-dc8a877741'` and
`RELOAD = new Set(['/', '/mini'])`; `/app.js?v=dc8a877741` returns
`Cache-Control: public, max-age=0, must-revalidate` and an `ETag`. A fresh
incognito tab on preview loaded the gate, with the service worker active and
controlling, and the cache `orbit-dc8a877741` held all 15 shell URLs.

Not done on this build: no full browser pass repeated (only the gate and the
service-worker cache were checked), no preview request-log access to count
preview `304`s (the `304` counts are from the local server log), no
production deploy, preview D1 not read directly, no real-device pass. The 22
December browser pass above was on `fa17b3076c` and its record still stands.

## T10 no-key state (22 December 2026)

Build `8b55878a5b` (HEAD `3829152` plus uncommitted changes; not committed;
preview only, production stays `b636be1c3a`) closes T10 (No-key state stays
visible, P1):

- `src/client/app.ts`: Settings → Sign-in key shows a **No sign-in key** badge
  beside the label until a key exists. The badge hides when a key is made in
  the sheet or found by the `/api/me` refresh. Sign-out stays blocked without
  a key: **Sign out of this device** shows "Make a sign-in key first. You need
  it to come back." and sends no request.
- `src/client/key-nudge.ts`: `keyNudgeDue()` lets the one-time offer for
  members who joined before keys return after 7 days. The shown time is kept
  in localStorage; an old `'1'` flag counts as due. The offer stops once a key
  exists.
- `src/client/styles.css`: `.label-row` and `.badge` styles for the badge.

`bun run check` passes: 12 migration, 160 feature and 146 smoke checks (318
total). Three new smoke checks cover the 7-day rule and the badge and
blocked-sign-out text in the app bundle. Gzip sizes: app 49.8 kB (budget
50 kB), client total 71.1 kB (budget 75 kB), Worker 27.6 kB (budget 30 kB).
`bun run board check` passes (29 cards).

Local browser check (Chromium, local Worker on `8b55878a5b`, test member's
sign-in key cleared in the local D1 file):

- The keyless member got the "One key to come back" offer after the first
  load. **Not now** closed it. A reload within 7 days showed no offer. With
  the stored time set to 8 days ago, the offer showed again.
- Settings showed the **No sign-in key** badge beside the Sign-in key label,
  **Create a sign-in key** and "No key yet. Create one before you sign out."
- **Sign out of this device** showed "Make a sign-in key first. You need it to
  come back.", made no confirm and kept the session and Settings open.
- **Create a sign-in key** showed the confirm "Create a sign-in key? Use it to
  come back on a new device." and the "Your sign-in key" sheet with a
  19-character key. After **Done**, Settings showed the badge hidden,
  **Create a new key** and "A key is saved. Use it on a new device.";
  `/api/me` reported `hasKey: true`. After a reload there was no offer and the
  badge stayed hidden.
- The test circle was deleted (`DELETE /api/circle` 200; old token 401).

The browser tool's real mouse clicks did not reach the page in this session
(no `pointerdown`/`click` events arrived), so these UI steps used DOM
`.click()` calls in the page, and `window.confirm` was replaced to capture and
answer the dialog. The Settings sheet with the badge was viewed in a
screenshot.

Preview deploy: `8b55878a5b` published `2026-12-22T23:44:39Z` (request key
`t10-preview-20261222-8b55878a5b`); it supersedes `dc8a877741`. `/api/health`
reports `0.9.0` and `8b55878a5b`; `/sw.js` carries the app CSP with
`VERSION = 'orbit-8b55878a5b'` and `RELOAD = new Set(['/', '/mini'])`;
`/app.js?v=8b55878a5b` contains the badge and blocked-sign-out text and
returns `ETag` and `Cache-Control: public, max-age=0, must-revalidate`.
Preview check (fresh incognito tab, member with a key, test circle deleted
after): the gate loaded; the service worker was active and controlling, with
all 15 shell URLs cached in `orbit-8b55878a5b`; no offer showed; Settings
showed the **No sign-in key** badge hidden (display `none`), **Create a new
key** and "A key is saved. Use it on a new device."; the test circle was
deleted (`200`) and the old token returned 401.

Not done on this build: the keyless state was not tested on preview (this
session has no preview D1 access to clear a member's key); no real mouse
clicks in the browser tool this session; no real-device pass; preview D1 not
read directly; no production deploy. The earlier 22 December records above
stand for their builds.

## Worker-path `/sw.js` CSP check (22 December 2026)

Local build `f8cbf423df` (HEAD `3829152` plus uncommitted changes; not
committed; not deployed, preview stays `8b55878a5b`, production stays
`b636be1c3a`) hardens the `/sw.js` CSP check:

- `src/security.ts` now holds the CSP strings and response security headers
  from `src/worker.ts`. `secure()` stays the Worker path for every response,
  with `/sw.js` taking the app CSP. `scripts/build.mjs` uses the same
  `appCsp()` for the generated `_headers`.
- The smoke test calls the Worker's `secure()` with a `/sw.js` response, as
  the preview host does. Locally Wrangler serves `/sw.js` from the asset layer
  with `_headers`, which gave the app CSP and hid the preview bug.
- A focused smoke check fails if the Worker path gives `/sw.js`
  `default-src 'none'`; another checks that other static files keep the plain
  CSP and HTML gets the app CSP.

`bun run check` passes: 12 migration, 160 feature and 148 smoke checks (320
total); gzip sizes app 49.8 kB (budget 50 kB), client total 71.1 kB (budget
75 kB), Worker 27.6 kB (budget 30 kB). With `/sw.js` temporarily changed to
get `default-src 'none'` in `src/security.ts`, the focused check returned
false with the plain CSP; the source was restored.

Not done: no preview deploy of `f8cbf423df` (preview stays `8b55878a5b`), no
browser check, no production deploy. The 22 December records above stand for
their builds.

## M4 device sessions (24 December 2026)

Local build `e6e247a0b7` (HEAD `3829152` plus uncommitted changes; not
committed; not deployed, preview stays `8b55878a5b`, production stays
`b636be1c3a`) closes M4 device control (T11–T14) and its docs:

- `src/migrations.ts`: step 3 `device sessions` adds `sessions.id`, `label`,
  `client`, `last_seen_at` and `subs.session_id`, creates the unique
  `sessions_id` and `subs_session` indexes, backfills old sessions with a
  22-character hex id, `client = web` and `last_seen_at = created_at`, and
  leaves old push subscriptions with `session_id = NULL`. Rerun is a no-op.
- `src/worker.ts`: shared session insert (22-character base64url public id,
  label, client, first last-seen), auth last-seen throttle (at most once per
  hour), session routes `GET /api/sessions`, `PATCH /api/sessions/:id`,
  `DELETE /api/sessions/:id` and `POST /api/sessions/signout-others` with
  ownership checks and limits 30/hour, 30/hour and 10/hour; export adds
  `sessions`; push subscribe writes `subs.session_id`.
- `src/client/app.ts`: Settings → **Signed-in devices** sheet (current first,
  label, client, sign-in date, relative last seen, **This device**, inline
  rename, per-device **Sign out**, **Sign out other devices** with count
  confirm, plain error line, refresh after each change, no-key guard); the
  gate and rejoin send a short fixed-word device label. `src/client/styles.css`
  adds the device-row styles.
- `scripts/build.mjs`: app build target moved from es2018 to es2020 (owner
  accepted 24 December 2026) to stay inside the 50 kB budget while matching
  D5.
- `docs/PRIVACY.md`, `docs/OPERATIONS.md`, `docs/RELEASE.md` and
  `CHANGELOG.md` updated for device sessions.

Checks on `e6e247a0b7`: `bun run typecheck`, `bun run build` (app 49.6 kB,
client total 70.8 kB, Worker 29.0 kB gzip), `bun run test:migrations` (19
passed, 0 failed), `bun run test/features.mjs` (174 passed, 0 failed) and
`bun run board check` passed. `test/smoke.mjs` was not touched, so the full
`bun run check` total was not re-run on this build. No browser check: the
**Signed-in devices** sheet and its 320 px layout were not viewed in a browser.

Not done: no preview or production deploy; no browser or real-device pass; no
preview D1 `schema_migrations` read. The 22 December records above stand for
their builds.

## Live preview and local build

Note (21 December 2026): the table in this section records local build
`512046680d` (18 December 2026 and earlier); the "Local and preview pass"
section above records the current build and preview deploy.

| Item | Value |
| --- | --- |
| Version | 0.9.0 |
| Local build | `512046680d` (HEAD `3829152` plus uncommitted changes; not deployed) |
| Live preview build | `77c83fd785` (published; built from `406103f`; not in production) |
| Production build | `b636be1c3a` (unchanged; built from `136bb4f`) |

| Check | Result |
| --- | --- |
| Local | `bun run check` on `512046680d`: 12 migration checks, 112 feature checks and 140 smoke checks, typecheck and build pass; gzip sizes app 49.2 kB (budget 50 kB), client total 70.4 kB (budget 75 kB), Worker 26.6 kB (budget 30 kB). New migration checks in `test/migrations.mjs` cover in-memory SQLite copies with fixed DDL: old-schema upgrade, v0.9.0 adoption, schema_migrations version/name/applied_at records, legacy session backfill, signed-out legacy token stays invalid, no-op rerun, lost version record recovery, a recorded newer version, concurrent first boots with one row, and a fresh database. A legacy-shaped temporary local D1 (base tables only, no sessions) migrated by the real local Worker: `/api/me` returned 200 for an active legacy token and 401 for a signed-out legacy token; the migrated database held schema_migrations version 1, 20 members columns, 8 circles columns and the late indexes. The local D1 recorded version 1 on first boot. New smoke checks cover strict CSP and baseline headers on shell, mini, bundles, manifest, static `/privacy` page and its CSS, signed media and API; HSTS on HTTPS only; a script-free `/privacy` sharing its text with the app bundle, and the service worker bypass for `/privacy`; message rate limits and that a 429 message is not stored; export zip manifest, multiple original media files streamed with `FILES.head()` plus `get()`, deleted-message exclusion and auth; delete-circle refusal, foreign origin, success, session revocation, invite-code loss and media removal. A direct local R2 check showed a never-attached upload (present before delete) was gone after circle delete. A local browser run on `3f55336e44` (client sources unchanged in `512046680d`) showed the static `/privacy` page (also with the service worker controlling the tab, reached from the gate Privacy note link), Settings Export my data / Privacy note / Delete the circle, the privacy sheet with nine sections and 19 list items, an "Export ready" toast, and delete-circle returning to the gate with "Circle deleted"; the only console messages were expected 401s. Carried from `8af1adacf9`: removal smoke checks prove an open removed socket and a ticket minted before removal get no new broadcast and the old sockets cannot broadcast into the rotated room; the remaining socket receives the new message in the rotated room. Simultaneous-removal smoke checks prove two removals at once succeed, both removal frames reach the old room, a ticket requested during the wave lands in the final room, and remaining clients receive new messages in the final room only; an expired stale removal wave does not block tickets. The service-worker activation test checks old-cache replacement and a non-blocking reload of a rejoin window. Local REST medians on `8af1adacf9` (two runs, before → after): join 24.8 → 15.6–15.9 ms, rejoin 25.9–26.4 → 15.3–19.8 ms, remove 26.7–28.5 → 19.5–22.0 ms. After 60 rapid sends, the first ticket waited 0.92 s and all 10 succeeded, instead of failing at 1.55 s with 503. Earlier on `eb2470aa30` (110 feature, 105 smoke): local benchmark (one run, ticket skipped): boot 8.0 ms, history 6.8 ms, me 7.3 ms, send 11.0 ms, react 10.5 ms, state 11.5 ms, read 17.1 ms, PNG upload 63.7 ms, JPEG upload 180.7 ms, cleanup 9.8 ms; in line with `d91f499fc0` medians. Earlier local browser scroll test on `b636be1c3a` covered row reuse. |
| Live preview checks (API and assets) | `77c83fd785` was rebuilt from commit `406103f` and published at `2026-12-18T18:32:49Z` by retry `retry-preview-20261218-77c83fd785`. `/api/health` and `/api/config` return version `0.9.0` and build `77c83fd785`; `/`, `/app.js`, `/styles.css`, `/sw.js`, `/mini`, `/mini.js` and `/manifest.webmanifest` return 200; the shell loads `app.js?v=77c83fd785`, and `sw.js` has `VERSION = 'orbit-77c83fd785'` and network-first rejoin handling. The 19-check live run passed: create a circle and join a second member; member message, moment and reaction; remove the member with `deleteContent: true`; removed token and old sign-in key return 401; member message, reaction and moment are gone; removal system line and reserved seat are present; a one-time rejoin link restores the same member and a second use returns 404; the rejoined session works; both members leave, the last leave deletes the test circle, both tokens return 401, and the old join code and rejoin link return 404. The test circle was deleted. Local check recorded at commit `406103f`: `bun run check` on `77c83fd785`: 99 feature checks, 105 smoke checks, typecheck and build pass. |
| Earlier preview benchmarks (superseded) | Historical record, not the live preview: `eb2470aa30` was published at 17:52 UTC and later superseded; `/api/boot` returned 401 without auth. Route benchmarks were run on `d91f499fc0` before the behavior-neutral cleanup; batching and round trips are unchanged. Two live API runs on `d91f499fc0` passed and cleaned up their circles (`leave` 200); baseline is the single `b297102a08` run. React 207.0 → 120.7–128.6 ms (earlier runs 119.8–122.9 ms). Cleanup single-call samples 251.3 and 524.6 ms vs 445.7 ms; earlier runs 218.7–245.4 ms, median 245.4 ms (1.8× faster); single-call cleanup is noisy. Other routes were 2–14% slower than the earlier baseline run in both runs (boot 111.5 → 114.8–126.8 ms, history 106.9 → 109.3–111.3 ms, me 105.6 → 108.5–112.2 ms, send 117.7 → 122.8–126.3 ms, state 114.6 → 124.8–129.8 ms, read 113.8 → 120.1–123.8 ms, ticket 144.2 → 169.0 ms, PNG upload 445.9 → 457.4–516.8 ms, JPEG upload 557.7 → 595.3–634.6 ms), consistent with network drift; no other route showed a clear speedup. The benchmark's leave has no media attached to messages and no stale reactions, so media and reaction cleanup are covered by smoke checks, not timed; its upload fixtures stay unreferenced in R2. |
| Local browser (local build only) | Cached 0.9.0-shell upgrade: loaded a v0.9.0 cached shell on a fresh local origin (old gate, cache `orbit-old009`), then served the new client/service worker (build `154c2bf133`; same service-worker source in local builds since, including `8af1adacf9`) on the same origin and navigated to `/?rejoin=...`; the new worker replaced the cache, auto-reloaded the window and showed the new rejoin gate. Mini: a removed member's open page cleared its token and snapshot and showed the session gate with no new ticket request. Main: removing another member triggered a fresh `/api/rt/ticket` and removed them from the list. Local browser profiling on `b286bbad4c` (same render path as `8af1adacf9`; temporary profiler marks since removed, `orbit:boot` and `orbit:painted` kept) with 60 messages: snapshot-less paint 103.7 → 95.5 ms, warm snapshot paint 39.3 → 32.0 ms, hydrate-to-paint 11.7 → 7.5 ms, 260 DOM nodes; `/api/boot` took 16 ms and `/api/rt/ticket` started at 96 ms in the cold run. Earlier browser run used client code from `f5a0e9d746`; assets loaded after clearing the service worker and caches: `orbit:stream` 2.5 ms (3.3 ms on `b297102a08`); `/api/boot` started at 43 ms and ended at 57 ms against `orbit:painted` 57.6 ms in the same run; 258 DOM nodes, 15 rows and 0 `audio` elements. The cleanup removed the profiling-only `orbit:stream` measure; `orbit:painted` remains. Earlier preview browser checks on now-superseded preview builds covered the gate, rejoin, key sheet, reserved seat, Invite back, full circle and live removal. No browser check was run on live preview `77c83fd785` in this round. |
| Not done | Production is on `b636be1c3a`; live preview is on `77c83fd785`; local `512046680d` (HEAD `3829152` plus uncommitted changes) is not committed or deployed. Security headers on existing static files rely on the generated `_headers` file, verified locally only; confirm on preview that the platform serves it. Migration upgrade checks ran on in-memory SQLite copies and one trial on a legacy-shaped local D1 through the real local Worker, not on a production dump or preview D1; boot migration still needs a preview trial. Older builds ignore `schema_migrations`, so rollback to a build without the table is safe while the schema stays additive. Export, delete circle, `/privacy` and headers were checked in a local browser, not on a real device or live preview. The service worker bypass for `/privacy` is tested in smoke (source match) and was checked in one local browser run, not on an installed old-device shell. The delete-circle sweep for never-attached uploads was checked once directly against the local R2 store, not asserted in smoke. Export was tested with small media fixtures in smoke and one local browser run; a long-lived circle with hundreds of media items (Worker subrequest limits) was not tested. The sign-out rate limit has no 429 test (a revoked token returns 401 on the next call). The live preview was checked by API requests and asset fetches only, not in a browser this round. The 30-day expiry is tested by backdating the local D1 row, not by waiting 30 days. On `77c83fd785`, an open realtime ticket stays valid until its 5-minute expiry; the app signs out at once on the remove frame. A device still on the cached 0.9.0 shell can show the old gate on first open of a rejoin link until one reload; the cached-shell auto-reload is only in local `8af1adacf9`. Removal realtime room rotation, rotated-room isolation and simultaneous-removal serialization pass local realtime smoke checks; the 50 ms late-join window was reproduced and rechecked locally but has no deterministic smoke check. Browser checks used the earlier local build and a simulated cached 0.9.0 shell, not a real old device. The concurrent-removal change was not deployed or checked on live preview. |

## Preview deploy history (18 Dec 2026 record)

These are the deploys relevant to the preview build that was live on 18
December 2026; they are superseded by `60e9cb70c7` (21 December 2026). Other
preview deploys on that day were superseded.

| Time (UTC) | Build | Request key | Result |
| --- | --- | --- | --- |
| 07:37 | `77c83fd785` | `m1-fix-preview-20261218-77c83fd785` | Succeeded; later superseded by newer preview builds. |
| 17:52 | `eb2470aa30` | `orbit-eb2470aa30-preview-01` | Succeeded; superseded by the retry below. |
| 18:32 | `77c83fd785` | `retry-preview-20261218-77c83fd785` | Succeeded; live and published now. |

Production remains on `b636be1c3a`; this preview redeploy did not change it.

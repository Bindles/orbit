# Orbit status for Nick — 26 December 2026

The living spec is [docs/SPEC.md](SPEC.md). It is the single source of truth for what
Orbit is and where it goes. This file only says where the work stands right now.

Latest build `3c6a4962df` (version `0.9.0`), branch `main`, commit `d4e7335`,
with the Admin dashboard and backup screens reviewed by eye at 390 px and
polished (saved-copy rows, switch overflow, wording and empty states) under the
same 95 kB client and 30 kB Worker caps.

- Production (live): https://orbit-1e0esj.freebuff.site/ (currently build `2781f81a24`)
- Preview: https://orbit-1e0esj-preview.freebuff.site/ (published build `3c6a4962df`)

Preview was published on build `3c6a4962df` with requestId
`orbit-admin-visual-20261226-preview`; `/build.json` and `/api/health` returned
`3c6a4962df`, `/privacy` returned `200 text/html; charset=utf-8`,
`/migrations.json` and `/shell.json` returned `200 application/json`, and
unauthenticated `GET /api/backup` and `POST /api/restore` returned 401.
Production stays on build `2781f81a24` and was not touched.

## Done

- Admin visual review and phone polish (26 December 2026, build `3c6a4962df`, code commit `d4e7335`): reviewed Admin dashboard, backup download, saved copies, rollback, restore refusals, Delete my data, Settings and People as the owner of a temporary preview test circle at 390 × 844 px. Fixed: saved-copy rows stretched Restore buttons full height and half width with no row gaps; Settings switches filled `.field input` width and ran past the screen edge; **This device** / **Your data** headings sat tight under the button row; saved copies stayed stale after a colour change; colour copy labels showed raw keys (now **Colour: Midnight to Dawn**); recent changes now say **Colour: Dawn · …**; saved-copy empty state explains how copies are made; restore confirm and non-empty refusal text are clear and match (**Circle is not empty. Use an empty circle.**, 41 chars); Delete my data confirm names messages, photos, voice notes and moments and toast says **Your data is deleted.**; People invite hint says **Links last 24 hours or work once.** Long circle name truncates with ellipsis in the top bar and shows full in Settings; People fit at 390 px. Backup ZIP downloaded with the long-name filename and rollback/Delete my data behaved as expected. Added unit source checks and two browser tests (21 e2e flows). Sizes: counted client total **90,567 B gzip** (88.4 kB print, +201 B; 6,713 B under the 95 kB cap), `app.js` 33,049 B gzip, startup 48,178 B, lazy 42,389 B, Worker 30,321 B gzip (399 B under 30,720 B). Checks: `bun run check` pass **519** (21 migration, 277 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; e2e **21/21** in Chromium (43.3 s) and WebKit (44.7 s), Firefox **21/21** on rerun (67.3 s; first full run had one timeout in the unrelated locate cards test). Preview published `orbit-admin-visual-20261226-preview` on build `3c6a4962df`, verified routes; preview test circle deleted (old token/key 401). No production deploy, no restore drill, no R2 spend or cron, no install. Before/after screenshots: `docs/screens/before-*` and `docs/screens/after-*` (two after shots: `after-admin-bottom-390.png`, `after-settings-toggles-390.png`).

- Client size trim (26 December 2026, build `3f81a05bac`): counted client total **95,299 → 90,366 B gzip** (93.2 → **88.3 kB print**, -4,933 B); `app.js` 33,174 → **33,049 B gzip**; startup client 48,301 → **48,177 B**; lazy chunks+CSS 46,998 → **42,189 B**; Worker 30,321 → **30,320 B gzip** (94,717 B raw, 400 B under the 30,720 B cap). Removed duplicate `people.css` (2,120 B gzip; `features.css` already held the same People/sheet/button rules and serves People now); moved icon sprite, prompt decks and empty art from a lazy JS chunk to cached static `/shell.json`
  (11,043 B raw / 3,265 B gzip, fetched after first input or Play open; counting it gives full client 93,631 B = 91.4 kB, still 3,649 B under cap); split install/privacy/Orbit Now helpers from `settings` into lazy `chunks/install` (settings 6,513 → 5,054 B); moved 4 lazy-only notice strings out of `app.js`. Circle media backup/rollback unchanged; cold boot still makes **4 requests** (no new request at boot). Loaded local `perf:launch` median (UnrealEditorFortnite running): cold FCP 216 ms, repeat FCP 200 ms, repeat room 327.7 ms, cold room 588.7 ms, People 91.8 ms, Play 189 ms, cold startup bytes **42,815 B PASS** (42,777–42,849), repeat requests 3; timing gates missed under load, quiet-PC pass open. Checks: `bun run check` pass **517** (21 migration, 275 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; e2e **19/19** in Chromium (39.1 s), Firefox (67.3 s) and WebKit (40.1 s), 174.1 s total. Full before/after table in `docs/NEXT.md`.

- Media backup and rollback (26 December 2026, build `db6c4af0c0`, commit `bb51f9c`): **Backup circle** now downloads a ZIP with `backup.json` and every circle R2 object under `media/`; content saved copies are ZIPs at `b/<circle>/<id>.zip` with media; restore and rollback put media back with the same ids. Media part capped at **25 MiB = 26,214,400 B** per backup/content copy (`BACKUP_MEDIA_MAX`), manifest 256 KiB, restore body 26 MiB, settings copy 64 KiB; over the cap is refused with 413 `media_too_large` (**Media is over 25 MB.**), never a silent cut; missing media gets 400/409 `missing_media` (**Backup is missing a media file.**). Client download/restore handles ZIP bytes. Worker **30,321 B gzip** (94,717 B raw), **399 B under** the unchanged 30,720 B cap, after moving remaining prepared SQL and the MIME map into the static `src/migration-steps.json` asset; no feature removed. Sizes: `app.js` 33,238 B gzip, startup client 47.2 kB, lazy chunks+CSS 45.9 kB, client total **93.2 kB <= 95 kB**. Checks: typecheck, build and `bun run check` pass **517** (21 migration, 275 feature with 5 new media checks, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; full e2e **19/19** in Chromium, Firefox and WebKit (exit 0; WebKit 43.3 s). No quiet-PC cold run; no real phone pass; no restore drill on production; no new R2 spend. Limits in `docs/SECURITY.md`; plan in `docs/NEXT.md`; phone hand checks 14–18 in `docs/PHONE_TEST.md`.

- Worker size fit (26 December 2026, build `035f3c28fc`): kept the 30 kB Worker cap and cut `worker.js` from 32,550 B to **30,568 B gzip** (152 B under 30,720 B; 105,304 B raw). Shared backup/restore/rollback validation and statement planning, one owner/rate gate and one saved-copy metadata parser; moved schema DDL to a static `migrations.json` fetched at boot with a smaller runner; shared auth/session cleanup statements; compacted push, ZIP and thumbnail code; served `/privacy` as a static asset; split Admin into two click-only chunks (`admin` 1.5 kB, `admintools` 1.9 kB gzip). Sizes: `app.js` 32.4 kB gzip (33,141 B), startup client 47.2 kB, lazy chunks+CSS 45.8 kB, client total **93.0 kB <= 95 kB**. Checks: typecheck, build and `bun run check` pass **512**; proof 6/6; board 44 cards; full e2e **19/19** in Chromium, Firefox and WebKit (141.1 s total). No quiet-PC cold run; no real phone; UI not clicked beyond existing e2e flows.

- Trust slice (26 December 2026, build `2781f81a24`, commit `ba43e97`): owner-only bounded circle backup/restore (room name/colour, active members, messages, moments; 256 KiB body cap, 1,000 messages, 200 moments, 6 active members; restore only into an empty circle) and saved-copy rollback in R2 before colour changes and content cleanups (delete my data, removal with delete content) and before restore; Admin dashboard has **Backup circle**, **Restore backup** and **Saved copies**. Security pass in `docs/SECURITY.md`: invite code rotation and link creation are owner-only; new routes owner-only and rate-limited; message/moment cleanup writes and leave deletion scoped by circle; tests for every fix. Worker 29.5 → **31.9 kB gzip**; the cap was briefly raised to 32 kB here, then the Worker size fit below returned it to **30 kB** with the same features. Other sizes: `app.js` 32.4 kB gzip (33,110 B), startup client 47.2 kB, lazy chunks+CSS 45.4 kB, total **92.6 kB <= 95 kB**. Checks: typecheck, build and `bun run check` pass **512** (21 migration, 270 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; full e2e **19/19** in Chromium, Firefox and WebKit (160.8 s). No quiet-PC perf run; UI wasn't reviewed in a browser beyond the existing e2e flows. Preview and production deployed with new requestIds and verified on `2781f81a24`.

- Next planning card and small size trim (26 December 2026, build `e96cdb3bf2`): wrote `docs/NEXT.md` with three ranked options and recommended trust before 1.0 (backup/restore R5, rollback R6, security review V4); did not build it. Removed dead `.install-card:active` CSS, duplicate modern-CSS fallbacks and legacy `-webkit-overflow-scrolling` from lazy CSS, push failure console warnings, a duplicate thumbnail nosniff header (outer `secure()` still sets it), and shortened preview-off spark copy. Sizes: Worker **29.5 kB / 30 kB** (was 29.6), lazy chunks+CSS **44.7 kB / 55 kB** (was 44.8), startup client 47.1 kB, client total 91.9 kB <= 95 kB, `app.js` 32.4 kB gzip (33,127 B). `docs/PHONE_TEST.md` now has 13 steps including edge/safe-area padding and offline Retry. Checks: typecheck, build and `bun run check` pass **494** (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; full e2e **19/19 in Chromium, Firefox and WebKit**. No quiet-PC perf run; quick check later is `bun run build && bun run perf:launch` on an idle PC.
- M5 native-feel pass (26 December 2026, build `cb8b439435`, code commit `6849671`): verified the install path — manifest (`Orbit`, `start_url: /`, `display: standalone`, colours `#07060c`, 192/512 any icons, 512 maskable icon, four shortcuts), generated icon pixel sizes (192, 512, 512 maskable, 180 touch), 22 iOS splash links and head meta all agree; M6 now checks them. The offline bar keeps **You are offline. Messages send when you are back online.** and adds a 44 px **Retry** that asks the server again, keeps the last room, says **Still offline. Try again.** when the network stays out and hides with **Back online.** on recovery; the service worker serves the cached shell, the last room comes from the local snapshot (`orbit.snap.v1`), and `/api/*` is never cached. New browser flow loads a room, goes offline, closes the page, reopens a new page offline, checks the room and Retry, taps Retry while offline, then goes online. Android feel: safe-area padding covers left/right notch sides as well as top/bottom on app, nav, sheet, close button and gate; `html, body` hide overflow and overscroll; `.app` and lists contain overscroll; buttons and rows give press feedback; back still closes the top sheet, then parent, then room. Sizes: `app.js` **33,127 B gzip** (18,073 B under cap), startup client 47.1 kB, lazy 44.8 kB, total **91.9 kB <= 95 kB**, Worker 29.6 kB. Local `perf:launch` (5 runs, PC busy): startup bytes **42,848 B** median (range 42,797–42,875, gate <=43,000) passes; cold FCP 272 ms, room 755.9 ms, People 133.4 ms failed under Fortnite load (~18.6 CPU-s in 3 s) and are discarded. Retry after Fortnite went idle still missed (cold FCP 236 ms, room 616.1 ms, People 126.6 ms; startup bytes 42,854 B, range 42,806–42,887) with `rustc` jobs active; quiet-PC cold gates are still unverified. Live production (Pixel 7 emulation, 5 warm-browser trials): cold FCP **232 ms** median (204–508 ms), cold room title wall **398 ms** median (359–1,135 ms), repeat FCP **68 ms** median (60–88 ms), repeat room title wall **176 ms** median (151–424 ms); repeats served by SW 5/5, cache `orbit-cb8b439435` 9 entries after cold install; temp circle deleted (200/401). Not a real phone; no phone pass on this build. Checks: **494 total** (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17), proof 6/6; **full e2e 19/19 in Chromium, Firefox and WebKit** (45.7 s, 148.6 s, 114.4 s; 343.6 s total). Deployed preview and production build `cb8b439435`; both published and both verify `/build.json` and `/api/health`.
- Boot spike fix, boot cache and fast partial (26 December 2026, build `bfbf1200f9`): `/api/boot` caches a full payload for 10 seconds per session hash in memory and the edge Cache API; hits skip the schema check and D1 (`x-orbit-boot: hit`, `no-store` to the browser). Writes bump the generation and clear the memory cache. Core (auth, members, messages, pinned, moments, reserved) and extras (counts, sparks, random memories) run in parallel; if extras take over 250 ms boot returns the core with `x-orbit-boot: partial` and finishes/caches the full payload in the background. Cause: 20 warm production calls were 110–152 ms (median 119 ms) and 8,330 B, so query/JSON cost is not slow; the 5,969 ms spike appeared on a new-context first boot, pointing at cold Worker isolate / first D1 round trip (schema read), with no reproducible lock wait. Live proof: production 20 calls — first full **132 ms** (server 98 ms), 19 hits **15–31 ms**, median **22 ms**, **slowest 132 ms**; preview 20 calls — first 106 ms, hits 18–32 ms, slowest 106 ms; temporary circles deleted (200/401). Live 5-trial launch (Pixel 7 emulation, PC busy): cold FCP **196 ms** median (192–252 ms), cold room title **382 ms** median (304–1,000 ms), repeat room title **121 ms** median (116–135 ms), cold boot TTFB 36–364 ms, repeat 22–43 ms. Fresh-browser 3.4–4.7 s first paint did not reproduce: static `/privacy` (no Orbit JS) took 444 ms FCP, fresh Orbit 236–416 ms, old script first trial 332 ms — browser process startup / transient PC load, not Orbit work. Worker 29.6 kB; startup bytes 42,619–42,622 B median pass; FCP/room/People gates need a quiet-PC rerun (loaded runs 340 ms / 962.7 ms / 139.7 ms and 296 ms / 844 ms / 150 ms discarded). Checks: 491 total, proof 6/6; **full WebKit e2e passed 18/18** on this build.
- Live cold launch, asset caching and slim service worker (26 December 2026, build `b49548c176`): versioned JS/CSS and chunks return one-year immutable headers; the service worker precaches only 7 shell entries (was 36), serves hashed chunks cache-first and caches lazy assets on first use with the deploy update path kept. Auto-preloads are removed; lazy chunks warm only after first input. Worker boot defers the expiry sweep with `ctx.waitUntil`. **Live production (Chromium Pixel 7 profile, unthrottled, 5 warm-browser trials):** cold FCP **248 ms** median (232–276 ms, 5/5 under 1.5 s), cold room title **477 ms** median (one 6,613 ms trial hit a 5,969 ms `/api/boot` TTFB spike while FCP stayed 256 ms), repeat FCP **124 ms** / room title **170 ms** (worst 231 ms, under 700 ms). Cold requests **12 → 4**; cold wire bytes **~65.3 → 44.6 kB**; SW install entries **36 → 7**. TTFB floor: nav 30–55 ms, `/api/boot` 110–190 ms typically. Fresh Playwright browser process first trial was 3,432–4,672 ms FCP while app requests finished in ≤330 ms (browser-start/PC-load caveat; emulation, not a real phone). Startup bytes cold 42,616 B median (range 42,574–42,645 B, gate <=43,000 B) passes; cold FCP/room/People could not be verified on a quiet PC this session (loaded run 392 ms / 1,048.2 ms / 100 ms was discarded; last quiet run on `5dc004134c` passed all four gates). Sizes: `app.js` 33,014 B / 32.2 kB gzip, startup client 46.9 kB, lazy 44.8 kB, total shipped **91.6 kB <= 95 kB**, Worker 28.9 kB. Checks: 489 total, proof 6/6; full e2e Chromium 18/18, Firefox 18/18, WebKit 17/18 (one 45 s timeout under load; isolated WebKit reruns pass).
- Milestones M1 to M6 are built, tested and in the repo.
- M6: browser end-to-end tests (18 flows green in Chromium, Firefox and WebKit),
  cold launch speed work, and a trim pass.
- M7 started: T28 unified toasts. One toast style, short text (48 characters at
  most), at most two shown, placed above the composer and the keyboard. 5 unit
  checks and 1 browser flow cover the rules.
- M7 T29: notification routing and controls. Tapping an alert opens the right
  target (message room, ask where cue, spark Play, Reply composer). Settings →
  Notifications has **Mute this room** and **Quiet hours** (off by default,
  22:00–07:00 device time); muted devices get no chat alerts and quiet hours
  hold all alerts except asks and test sends. 6 unit checks, 1 API check, the
  settings browser flow and 1 new routing browser flow cover it.
- M7 T30: admin dashboard. The circle's first active member is the admin (Nick
  as creator; the role passes to the next active member if they leave). Settings
  shows **Admin dashboard** to the admin only: one sheet sets the circle colour
  scheme (Midnight, Dawn, Grove and Tide), shows the short **Recent changes**
  log (newest first, eight at most) and applies the change live and as the
  launch default. Members follow the circle colour by default, can still pick
  their own Atmosphere, and can return with **Use circle**. Non-admins get 403
  and no entry. Migration step 4 adds `circles.admin`; `GET/POST /api/admin` is
  admin-only and rate-limited to 30 saves per hour per member. 20 migration
  checks, 8 API/role checks, 2 unit checks and a new browser flow cover it.
- M7 T31: device checkup cards. Settings → **Privacy** has a **Device checkup**
  switch, off by default, with a consent sheet; turning it off clears the server
  card. Settings → This device → **Device checkup** opens the member's own card
  with battery level and charging, free storage, connection type, app version,
  alert permission and last seen time; missing fields show **Not readable**.
  The admin dashboard lists **Device cards** for all active members and shows
  **Not shared** when off; members see only their own card and have no admin
  entry. Migration step 5 adds `members.device`; `GET/POST/DELETE /api/checkup`
  is owner/admin scoped for reads, sanitises fields, and limits saves and clears
  to 30/hour per member. 21 migration checks, 11 new API checks (229), 2 new unit
  checks (15) and a new browser flow cover it.
- M7 T32: locate cards. The where row has a **Locate** button and the command
  palette has **Locate**; the sheet lists one small card per fresh reciprocal
  spot, newest first, with the spot label (or **Shared spot**), the person, the
  updated time and a **Map** link. Spots older than 30 minutes are hidden,
  sharing off hides all cards and offers **Share my spot**, and each member
  keeps one latest spot (no trail). The member's own card saves a **Spot label**
  of up to 40 characters; `POST /api/place` trims and caps labels, blank labels
  store null, and a new position keeps the saved label. 6 new API checks (235),
  2 new unit checks (17) and a new browser flow cover it.
- U1 failed upload retry: a failed photo or voice upload keeps its bubble, blob
  preview, caption and a **Retry** button in the bubble. The composer text
  becomes the caption and is stored as the message body. Closing a sheet keeps
  the failed bubble in memory; Retry while offline keeps it and shows **Offline.
  Try later.**; Retry online uploads and confirms the message. Failed rows stay
  out of the offline snapshot and ride through a reconcile. 1 new API/source
  check (236) and a new browser flow cover it.
- U2 offline text outbox: text sent offline stays as a pending bubble and in
  the offline snapshot; a reload restores it with the same `clientId` and it
  sends once when the connection returns (the `online` event or a 2.5 s retry
  timer). A failed send shows the error line with **Retry** and puts the text
  back in the composer; Worker dedupe returns the existing row for the same
  `clientId`. 1 new check (237) and a new browser flow cover it.
- U3 moments and asks control: creators get Edit and Del on their own moments
  (PATCH/DELETE `/api/moments/:id`; non-creators get 403; edits and deletes
  share the 60/hour limit). An asker sees **Cancel ask** on an unanswered ask;
  the ask shows **Ask canceled** and cannot be answered. Unanswered asks older
  than 7 days stop showing on boot, message pages and export; answered asks
  stay. Before U3, a `<template id="tables">` lift for nine lookup tables,
  untested copy trims and small helpers banked 327 B gzip on `app.js` (49,659 →
  49,332 B; proof spare 5 → 332 B) and 22 B on the client total (76,516 →
  76,494 B). 15 new feature checks (252, including edit/delete 429s) and the
  extended add-a-moment browser flow cover it.
- People first switch, Play paint and startup bytes (26 December 2026, build `5dc004134c`): People's first sheet renders the header, 2 cards and first 3 member rows immediately and fills the rest after idle; People CSS is lazy `people.css` and file/invite helpers moved to a shared lazy chunk. **People switch 58.2 → 31.9 ms** (range 31.1–35.7 ms, 5/5 under 42.7; now a perf gate). **Play was real cost, not noise**: emoji fallback in the first frame plus the spark-card multi-radial paint; **145.7 → 79.1 ms** (range 66–90 ms) with send held at 61.3 ms. New startup byte target **<=43,000 B hit: 42,620 B** (from 45,519 B, -6.4%); cold FCP 120 ms, cold room open 309.2 ms. `app.js` 33,025 B gzip; startup client 46.9 kB; lazy 44.8 kB; total shipped client **91.7 kB <= 95 kB**. No phone/adb: closest live run (Chromium Pixel 7 emulation, unthrottled, production, PC busy with Fortnite/`rustc`) was cold FCP 3,376 ms, room 4,009 ms, People 494 ms, Play 104 ms, Settings 108 ms, send 273 ms; temporary circle deleted. Checks: 488 total, proof 6/6, e2e 18/18 in three browsers, perf gates exit 0 on the reported quieter 5-run (a later repeat was discarded under heavy PC load).
- Startup shell cut + chat CSS split (26 December 2026, build `7fa4a23aeb`):
  `chat.css` (2.7 kB gzip) and `features.css` (6.7 kB gzip) now load after the
  first usable screen; the icon sprite, prompt decks and empty-orbit art are a
  lazy `shell` chunk; `index.html` is 6.1 kB raw / 1.5 kB gzip (was 19 kB / 6
  kB). People's shared CSS is inline in `styles.css` and the People chunk warms
  on first input/click, with the rest of the lazy CSS/shell/Play 150 ms later.
  Cold first paint **124 ms** (target <=125, met), cold room open **302.9 ms**
  (target <=320, met), cold startup bytes **45,519 B** (target <=46,000, met,
  -11.8% from 51,619 B). **People first switch did not recover to 42.7 ms**:
  final median 58.2 ms (46.7 ms on a prior run, 41.7 ms best) on a loaded
  machine. Total shipped client gzip **90.5 kB <= 95 kB** cap (startup 49.7 kB,
  lazy 40.8 kB); build enforces the total cap. Checks: 488 total, proof 6/6,
  e2e 18/18 in three browsers, perf targets exit 0.
- Boot core + lazy feature chunks (26 December 2026, build `275eed7510`):
  `src/client/app.ts` is a 32,639 B gzip first-screen core (-34% from 49,593 B)
  with 11 lazy chunks (play, people, moments, settings, admin/checkup, gate,
  share, locate, palette, media, live) loaded on demand through `lazyLoader`
  with retry, and cached by the service worker. Core CSS is split from
  `features.css`, the boot PNG preload is replaced by inline SVG, and
  `/build.json` is written by the build. Cold startup bytes are **51,619 B**
  (from 82,005 B, **-37%**, 4 requests from 8); cold room open 338.6 ms (from
  368.3 ms, noise); warm room 154 ms (from 167.2 ms). **3x lighter (~27.3 kB)
  and 15x faster were not reached**; the chat core/CSS still dominate startup,
  and a 15x launch cut needs a native container. Total shipped gzip grew 76.8 →
  87.6 kB from split gzip streams; budget now checks startup client 75 kB and
  lazy chunks+CSS 40 kB. `test/lazy.mjs` adds 6 checks (487 total), proof 6/6,
  e2e 18/18 in three browsers.
- Perf stack and startup hardening (26 December 2026, build `33646eeb28`):
  `docs/PERF.md` has the full before/after table. Warm launch 172.9 → 167.2 ms
  (159.2 ms on another run of the same code), warm first paint 132 → 104 ms;
  cold launch flat within noise; startup bytes flat (+0.01%); heap 1.8 MB and
  394 DOM nodes unchanged. **15x faster and 3x lighter were not reached**: the
  cost is parse/execute of one 148 kB `app.js`, so the next real step is a boot
  core with lazy feature chunks or a native container. Stability improved:
  blocked or full `localStorage` falls back to memory (`src/client/storage.ts`),
  and a failed `boot()` now shows the fault line with Reload. 3 new unit checks
  (M5.3 8/8, total 480), proof 6/6, e2e 18/18 in three browsers.
- V1 Windows shell decision: desktop window title and shortcut description now
  say **Orbit Preview** (`72a5fcc`); `test/m6.mjs` covers both labels. Build
  unchanged.
- U6 app update path: deploy-to-deploy check added in `test/m6.mjs` (old shell
  caches deleted, current shell and share cache kept, **Update available.**
  Reload line wired); the feature was built with M5 T17. Build unchanged.
- Push wording per platform: Settings tells iPhone users that alerts open Orbit
  with no Reply button, and Android and desktop users that alerts have Reply and
  Open buttons. README, `test/m6.mjs` (17 checks) and the settings browser flow
  match this wording.
- U8 honest platform docs: README now has a **Platform support and limits**
  section (browser baseline, push limits and actions for iPhone/iPad, Android
  and desktop) and labels the Windows shell **Preview only**. The phone run is
  still not recorded on a real device.
- Live site copy updated to the new spec wording (private device manager for
  family and friends: chat, locate, initiate, checkup).
- Docs sync: `docs/SPEC.md`, README, STATUS, PERF, DEPLOY, PHONE_TEST, SECURITY,
  PRIVACY and the older milestone papers now point at `docs/SPEC.md`.
- CI is green: the `Check` workflow runs `bun run check` on push to `main`.
  Run `51735578325` on `29486ae` passed all steps on a GitHub runner. Earlier
  runs on `76a5bb9` and `071f03d` did not start because of GitHub account
  billing; run `51735182683` on `2fce4bd` exposed `test:reset` failing on a
  fresh database, fixed in `29486ae` by booting the Worker once before reset.

## Numbers on this build

- App core gzip: **33,141 B / 51,200 B** (18,059 B under the cap; proof needs
  1,536 B margin). Startup client **47.2 kB / 55 kB**; lazy chunks+CSS
  **45.8 kB / 55 kB** (admin 1.5 kB, admintools 1.9 kB); total shipped client
  **93.0 kB / 95 kB**; Worker **30,568 B / 30,720 B** (30 kB cap unchanged;
  152 B under).
- Launch on the phone profile (`docs/PERF.md`), build `cb8b439435`: startup
  bytes cold **42,848 B** median in the Fortnite-loaded run (range
  42,797–42,875 B, 4 requests) and **42,854 B** median on retry (range
  42,806–42,887 B); **passes**. Cold FCP/room/People need a quiet rerun: the
  loaded 5-runs gave 272 ms / 755.9 ms / 133.4 ms and 236 ms / 616.1 ms /
  126.6 ms, both discarded as gates. Last quiet run on `5dc004134c`: cold FCP
  120 ms, room 309.2 ms, People 31.9 ms, Play 79.1 ms, send 61.3 ms, back
  26.3 ms, startup 42,620 B.
- Live production closest-device run (build `cb8b439435`, Pixel 7 emulation,
  unthrottled, 5 warm-browser trials): cold FCP **232 ms** median (204–508 ms),
  cold room title wall **398 ms** median (359–1,135 ms), repeat FCP **68 ms**
  median (60–88 ms), repeat room title wall **176 ms** median (151–424 ms);
  repeats served by SW 5/5 with nav TTFB 2 ms; cache `orbit-cb8b439435` had 9
  entries after cold install; cold wire bytes 44,836 B (3 resources plus the
  document). Temporary circle deleted (200/401). Not a real phone; real-device
  pass still needed.
- Checks on current build `035f3c28fc`: typecheck and build pass; 21 migration,
  270 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22,
  M7 17/17 (512 total); proof 6/6; board 44 cards; full e2e passed 19/19 in
  Chromium, Firefox and WebKit, 141.1 s total. Quiet-PC perf rerun is still
  needed.

## Waits on you

1. **"Initiate" scope still needs your word.** Candidate meanings are in
   `docs/SPEC.md` section 8. Default until you decide: ring my own device plus
   send a ping to a member.
2. **Phone test**: follow `docs/PHONE_TEST.md` on your phone (Android or iPhone)
   and send back the results and the build hash (`2781f81a24`, the deployed
   preview/production build). A real phone run is still open; this card ran no
   real-device pass.
3. The other open questions in `docs/SPEC.md` section 13 (admin, location
   visibility, color schemes, M6 done gate) each have a default,
   so work can start without them.
4. **Finish R5/R6**: approve where an independent R2 media copy lives, export
   D1 before a release, run a restore and rollback drill on preview with
   preview data, and set RPO/RTO. In-app backup and rollback are manual and
   include R2 media bytes under the 25 MiB media cap.
5. **Deploy**: production is on build `2781f81a24`; build `db6c4af0c0`
   (media in backup/rollback, Worker under the 30 kB cap, no approval needed)
   is pushed as `bb51f9c` and its preview deploy is verified in
   `docs/RELEASE.md`. Production deploy was not asked for and was not run.

## Open and known limits

- The server can read messages and media; there is no end-to-end encryption.
- Offline text queues as pending text in the snapshot and retries on reconnect; failed media retries in memory until reload.
- No native Android app or Play Store app; Windows shell is preview only.
- In-app backup/restore and saved-copy rollback are built and tested locally and include circle R2 media bytes under the 25 MiB media cap, but the independent R2 media copy, scheduled backup, preview restore/rollback drill and RPO/RTO (R5/R6) are not done yet. Restored non-owner members have no login key until removed without content deletion and re-invited via a rejoin link.
- The 3x startup-byte target is still open on the long goal: startup bytes are
  42,854 B median on `cb8b439435` (47.1 kB startup client), total shipped
  client gzip 91.9 kB under the 95 kB cap. People first switch was 31.9 ms on
  `5dc004134c` (under 42.7) and Play 79.1 ms; a quiet-PC rerun on `cb8b439435`
  is still needed for the FCP, room and People gates. A real phone pass is still
  open; live production Pixel 7 emulation shows cold FCP 232 ms median and
  repeat FCP 68 ms median (room title wall 398 ms cold, 176 ms repeat).
- Admin is only the first active member; there is no second admin or admin
  grant yet. The change log shows each changer's name and when.

## Next

- Quiet-PC local rerun of `bun run perf:launch` on build `cb8b439435` to confirm
  the cold FCP, cold room open and People gates (startup bytes already pass;
  full three-browser e2e 19/19 is green).
- Real phone pass on build `cb8b439435` (Android/iPhone, see `docs/PHONE_TEST.md`).
- The phone test and Nick's "initiate" answer still wait on Nick.

# Changelog

History of user-visible changes to Orbit. The living spec is [docs/SPEC.md](docs/SPEC.md);
current version is 0.9.0.

## [1.3.27] — 2026-12-26

Admin dashboard and backup screen visual review, local build `3c6a4962df`.

- **Phone layout (390 px)**: saved-copy rows now use a compact **Restore** button beside a wrapping label with 8 px gaps, instead of half-width buttons stretched to each row height; Settings switches stay 50 px wide inside the sheet (they previously filled `.field input` width and ran off screen); **This device** and **Your data** headings gain 14 px top spacing after the button row.
- **Wording and states**: saved copies refresh right after a circle colour change; colour labels show display names (**Colour: Midnight to Dawn**); recent changes say **Colour: Dawn · …**; empty state reads **No saved copies yet. A copy is saved before a restore, rollback, colour change or Delete my data.**; restore confirm says **Restore this backup? This replaces messages, moments and media. It only works in an empty circle.**; non-empty refusal toast says **Circle is not empty. Use an empty circle.** (41 chars); delete confirm names **messages, photos, voice notes and moments** and toast says **Your data is deleted.**; People invite hint says **Links last 24 hours or work once.**
- **Checks and tests**: `bun run check` pass **519** (21 migration, 277 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; e2e **21/21** in Chromium (43.3 s) and WebKit (44.7 s), Firefox **21/21** on rerun (67.3 s; first full run had one timeout in the unrelated locate cards test). New browser tests cover the 390 px layout, saved-copy refresh and display names, restore refusal text, Delete my data wording and People invite hint. Screenshots before and after are in `docs/screens/` (`before-*`, `after-*`).
- **Sizes**: counted client total 90,366 → **90,567 B gzip** (88.4 kB print, +201 B; 6,713 B under the 95 kB cap), `app.js` 33,049 B gzip, startup client 48,178 B, lazy chunks+CSS 42,389 B, Worker 30,321 B gzip (399 B under the 30,720 B cap). No new request, dependency or schema change.
- **Review scope**: owner of preview test circle `Long circle name for visual review 1226` (manually reviewed Admin colour + recent changes, backup download ZIP and filename, saved copies list with 8 rows, rollback restore, restore refusals for non-empty and invalid files, Delete my data, Settings and People at 390 px; backup ZIP downloaded as `orbit-backup-Long-circle-name-for-visual-review-1226-2026-12-26.zip`, rollback restored settings, Delete my data made a content copy and removed own messages/moments). Test circle deleted (old token and key 401). No production change, no restore drill, no R2 spend or cron, no install.
- **Deploy**: code commit `d4e7335`, pushed to `main`; preview published `orbit-admin-visual-20261226-preview` on build `3c6a4962df`. Preview returned `/build.json` and `/api/health` with `3c6a4962df`, `/privacy` as `200 text/html; charset=utf-8`, `/migrations.json` and `/shell.json` as `200 application/json`, and 401 for unauthenticated `GET /api/backup` and `POST /api/restore`. Production stays on build `2781f81a24` and was not touched.

## [1.3.26] — 2026-12-26

Client size trim, local build `3f81a05bac`.

- **Sizes**: counted client total 95,299 → **90,366 B gzip** (93.2 → **88.3 kB print**, -4,933 B); `app.js` 33,174 → **33,049 B**; startup client 48,301 → **48,177 B**; lazy chunks+CSS 46,998 → **42,189 B**; Worker 30,321 → **30,320 B gzip** (94,717 B raw, 400 B under the 30,720 B cap). Full table in `docs/NEXT.md`.
- **What moved or was cut**: removed duplicate `people.css` (2,120 B gzip; `features.css` already had the same People, sheet and button rules plus newer safe-area versions and now serves People); moved icon sprite, prompt decks and empty-state art from a lazy JS chunk to cached static `/shell.json` (11,043 B raw / 3,265 B gzip, fetched after first input or on Play open; outside the JS/CSS total, counting it gives 93,631 B full client, still 3,649 B under cap); split install/privacy/Orbit Now helpers from `settings` into lazy `chunks/install` (settings 6,513 → 5,054 B); moved four Settings/Admin-only notice strings out of `app.js` into their lazy chunks. Circle media backup and rollback are unchanged. Cold boot still makes 4 requests; no new request at boot.
- **Boot run (loaded PC, measured)**: local `perf:launch` 5 runs, median cold FCP 216 ms, repeat FCP 200 ms, repeat room open 327.7 ms, cold room open 588.7 ms, People 91.8 ms, Play 189 ms, cold startup bytes **42,815 B** (PASS <=43,000; 4 requests, repeat 3). Cold FCP, room and People gates missed while `UnrealEditorFortnite-Win64-Shipping` was running; quiet-PC pass remains open.
- **Checks**: `bun run check` pass **517** (21 migration, 275 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; e2e **19/19** in Chromium (39.1 s), Firefox (67.3 s) and WebKit (40.1 s), 174.1 s total. `test/lazy.mjs` now checks the `install` chunk and `/shell.json`; `test/m6.mjs` and `test/m7.mjs` read the stylesheet without the deleted `people.css`.
- **Deploy**: code commit `bdea361`, pushed to `main`; preview published `orbit-client-trim-20261226-preview` on build `3f81a05bac`. Preview returned `/build.json` and `/api/health` with `3f81a05bac`, `/privacy` as `200 text/html; charset=utf-8`, `/migrations.json` as `200 application/json` with 137 SQL keys and 13 extension keys, `/shell.json` as `200 application/json` with immutable cache headers, and 401 for unauthenticated `/api/backup` and `POST /api/restore`. Production was not touched and stays on `2781f81a24`. No restore drill, no R2 spend, no installs.

## [1.3.25] — 2026-12-26

Media travels with backup and rollback, local build `db6c4af0c0`.

- **Backup with media**: Admin dashboard → **Backup circle** now downloads a ZIP with `backup.json` and every circle R2 object under `media/` (photos, voice notes and any moment media), still owner-only and rate-limited (6/hour). The manifest gains `version: 2` and a media list (`key`, `type`, `size`); tokens, hashes, phone, note and device cards stay out.
- **Media cap**: media part capped at **25 MiB = 26,214,400 B** per backup/content copy (`BACKUP_MEDIA_MAX`), enough for a normal circle (about 50–125 compressed photos or a mix). Over the cap is refused with 413 `media_too_large` and the client shows **Media is over 25 MB.** — never a silent cut. JSON manifest stays 256 KiB; restore body cap is 26 MiB (25 MiB + 1 MiB); settings copies stay 64 KiB.
- **Restore with media**: accepts ZIP (or legacy media-free JSON) into an empty circle; media is written back under the target circle prefix with the same relative id so messages and moments keep pointing at it. Missing media in the file returns 400 `missing_media` with up to 20 keys and writes nothing; a backup whose referenced R2 object is gone gets 409 `missing_media`. Client shows **Backup is missing a media file.**
- **Rollback with media**: content saved copies are now ZIPs at `b/<circle>/<id>.zip` with `backup.json` and `media/`; rollback writes deleted media back with the exact original circle keys, validates keys belong to the circle, and reports missing media with 400 `missing_media`. Legacy JSON content copies still restore; cleanup over the cap refuses with 413 `media_too_large` instead of deleting without a copy.
- **Sizes and cap**: Worker **30,321 B gzip** (94,717 B raw), **399 B under the unchanged 30 kB (30,720 B) cap**, after moving remaining prepared SQL statements and the MIME extension map into the static `src/migration-steps.json` asset loaded at boot; no feature removed. `app.js` 33,238 B gzip (32.5 kB print), startup client 47.2 kB, lazy chunks+CSS 45.9 kB (`admin` 1.6 kB), client total **93.2 kB <= 95 kB**.
- **Checks**: typecheck, build and `bun run check` pass **517** (21 migration, 275 feature with 5 new media checks, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17): backup with media, restore into an empty circle with the same ids, restore missing media reported, restore over the media cap refused, backup and content save over the media cap refused, and rollback bringing deleted media back; proof 6/6; board 44 cards; full e2e **19/19** in Chromium, Firefox and WebKit (exit 0; WebKit 43.3 s). No quiet-PC cold run; no real phone pass; no restore drill on production; no new R2 spend. Limits recorded in `docs/SECURITY.md`; plan updated in `docs/NEXT.md`; real-phone hand checks 14–18 in `docs/PHONE_TEST.md`.
- **Deploy**: code commit `bb51f9c`, pushed to `main`; preview published `orbit-media-backup-20261226-preview` on build `db6c4af0c0`. Preview returned `/build.json` and `/api/health` with `db6c4af0c0`, `/privacy` as `text/html; charset=utf-8`, `/migrations.json` as 200 JSON with 137 SQL keys and 13 extension keys, and 401 for unauthenticated `/api/backup` and `POST /api/restore`. Production was not touched and stays on `2781f81a24`.

## [1.3.24] — 2026-12-26

Worker size fit under the unchanged 30 kB cap, local build `035f3c28fc`.

- **Worker sizes**: before 32,550 B gzip (116,234 B raw); after **30,568 B gzip** (105,304 B raw), 152 B under the 30,720 B cap. The build cap is back at 30 kB. No user-visible behavior was removed.
- **Shared code**: one `contentPlan` validator/statement builder now handles backup restore and rollback content; one `ownerGate` handles owner role and rate limits; one saved-copy metadata parser; restore member validation and statement planning merged; duplicate error/role checks removed. Schema DDL moved to `src/migration-steps.json`, copied to a static `/migrations.json` and fetched at boot, with a smaller generic runner. Shared auth/session cleanup statements; compacted push, ZIP and thumbnail code (JPEG pre-decode guard; post-decode pixel cap for other formats); `/privacy` served as a static asset.
- **Admin lazy split**: Admin dashboard is now two lazy chunks — `admin` (1.5 kB gzip) for the dashboard and its backup/restore/saved-copies UI, and `admintools` (1.9 kB gzip) for Device checkup, Self-check and Signed-in devices, loaded only when each is clicked. Sizes: `app.js` 32.4 kB gzip (33,141 B), startup client 47.2 kB / 55 kB, lazy chunks+CSS 45.8 kB / 55 kB, client total **93.0 kB <= 95 kB**.
- **Checks**: typecheck, build and `bun run check` pass **512** (21 migration, 270 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44 cards; full e2e **19/19** in Chromium, Firefox and WebKit (141.1 s total). No quiet-PC cold run; no restore drill; no new R2 copy.
- **Deploy**: code commit `e2b16c9`, pushed to `main`; preview published `orbit-worker-cap-20261226-preview` on build `035f3c28fc`. Preview returned `/build.json` and `/api/health` with `035f3c28fc`, `/privacy` as `text/html; charset=utf-8`, `/migrations.json` as 200 JSON, and 401 for unauthenticated `/api/backup` and `POST /api/restore`. Production was not deployed and stays on `2781f81a24`.

## [1.3.23] — 2026-12-26

Trust before 1.0: backup/restore, rollback copies and security pass, local build `2781f81a24`, code commit `ba43e97`.

- **Owner backup and restore**: Admin dashboard → **Backup circle** downloads a bounded JSON backup (room name/colour, active members, messages, moments; max 256 KiB, 1,000 messages, 200 moments, 6 active members; no tokens, hashes, phone, note, device or media bytes). **Restore backup** accepts only an empty circle (409 `circle_not_empty` otherwise), rejects bad or oversized files (400 `invalid_backup`, 413 `backup_too_large`), restores the owner role, gives other active members new ids and random non-login credentials, and does not restore reserved seats.
- **Rollback with saved copies**: the server saves an R2 copy (max 64 KiB, last 8 kept, `b/<circle>/`) before a circle colour change, **Delete my data**, removal with **delete content**, and every restore. Admin dashboard lists **Saved copies** and restores after a clear confirm; content copies cover D1 messages/moments only, settings copies cover colour/log, and an over-cap cleanup refuses with `backup_too_large` instead of deleting without a copy. Copies and backup are owner-only and rate limited.
- **Security pass** (`docs/SECURITY.md`): invite code rotation `/api/invite` and link creation `/api/invites` now require the owner (403 `not_admin`); Settings and People hide invite controls from non-owners. Message/moment `UPDATE`/`DELETE`, leave deletion and reaction cleanup now scope by `circle_id`; tests prove another circle cannot edit, delete, pin or touch moments by id and that leave only removes its own circle's rows. Invite tokens stay 24 random bytes stored hashed, one-time replay fails, session tokens stay random/hashed; checks cover two distinct owner links, reuse failure, non-owner 403 and no secret fields in backups.
- **Sizes**: `app.js` 32.4 kB gzip (33,110 B), startup client 47.2 kB / 55 kB, lazy chunks+CSS 45.4 kB / 55 kB (admin chunk 2.9 kB gzip), total client **92.6 kB <= 95 kB**, Worker **31.9 kB gzip**. The enforced Worker cap moved 30 → **32 kB** for this slice (needs Nick's approval); superseded by 1.3.24, which fits the same features under the 30 kB cap.
- **Checks**: typecheck, build and `bun run check` pass **512** (21 migration, 270 feature with 18 new, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; full e2e **19/19** in Chromium (26.4 s), Firefox (77.6 s) and WebKit (35.6 s), 160.8 s total. No quiet-PC cold-gate run; Admin dashboard UI changes were not reviewed in a browser beyond the existing e2e flows.
- **Deploy**: preview published `orbit-trust-20261226-preview`, production published `orbit-trust-20261226-prod`; both returned `/build.json` and `/api/health` with build `2781f81a24`, and unauthenticated `/api/backup` and `/api/restore` returned 401.

## [1.3.22] — 2026-12-26

Next planning card, small size trim, local build `e96cdb3bf2`.

- **Next plan**: added `docs/NEXT.md` with three ranked options (trust before 1.0: backup, restore and rollback; accessibility and real-device proof; Orbit Now tile polish), each with user benefit, work size and risk. Recommended option 1 and did not start it. It also records the quick cold-gate command for an idle PC: `bun run build && bun run perf:launch`.
- **Size trim**: removed dead `.install-card:active` CSS (real install card already uses `.card-row:active`), duplicate modern-CSS fallbacks and legacy `-webkit-overflow-scrolling` from lazy CSS, push failure console warnings, one duplicate nosniff header on thumbnails (the outer `secure()` still sets it), and shortened the preview-off spark copy. Worker 29.6 → **29.5 kB gzip**, lazy chunks+CSS 44.8 → **44.7 kB gzip**; startup client **47.1 kB**, total **91.9 kB**, app 32.4 kB. All remain under budget.
- **Phone doc**: `docs/PHONE_TEST.md` now has 13 steps: added edge/safe-area padding check (portrait and landscape) and replaced step 11 with the offline **You are offline.** bar, 44 px **Retry**, last room, Retry while offline (**Still offline. Try again.**), and recovery online.
- **Checks**: typecheck, build and `bun run check` pass **494** (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; full e2e **19/19 in Chromium, Firefox and WebKit** (28.6 s, 42.3 s, 30.6 s; 123.8 s total). Quiet-PC cold gates were not run and still need Nick.

## [1.3.21] — 2026-12-26

M5 native-feel pass, local build `cb8b439435`, code commit `6849671`.

- **Install path verified**: manifest has `Orbit`/`Orbit`, `start_url: /`, `scope: /`, `display: standalone`, `display_override`, `theme_color` and `background_color` `#07060c`, 192/512 any icons, 512 maskable icon and four shortcuts; the generated PNG pixels (192, 512, 512 maskable, 180 touch) match, every iOS splash link resolves (22 files), and head meta agrees. New M6 checks cover the manifest, pixels, splash links and meta. The install button, install card, Settings entry, native prompt and fallback hint stay as built.
- **Offline state and Retry**: the offline bar keeps **You are offline. Messages send when you are back online.** and now has a 44 px **Retry**. Retry asks the server again, keeps the last room on screen, shows **Still offline. Try again.** when the network is still out, and hides the bar with **Back online.** when it recovers. The service worker serves the cached shell; the last room comes from the saved local snapshot (`orbit.snap.v1`), and `/api/*` is never cached. New browser flow loads a room, goes offline, closes the page, reopens a new page offline, checks the last room and offline bar, taps Retry while offline, then goes online. A second test keeps the reload-in-airplane-mode flow.
- **Android feel**: safe-area padding now covers left and right notch sides as well as top and bottom on the app, nav, sheet, sheet close button and gate; `html, body` hide overflow and overscroll; `.app` has `overscroll-behavior: none` and `.gate` contains its own scroll. Buttons add a slight brightness lift and rows/cards scale on press; transparent tap highlight and `touch-action: manipulation` remain. Back still closes the top sheet, then the parent sheet, then returns to the room (existing browser and M6 checks).
- **Sizes**: `app.js` 33,127 B gzip (18,073 B under the 50 kB cap); startup client 47.1 kB / 55 kB; lazy 44.8 kB / 55 kB; total shipped **91.9 kB <= 95 kB**; Worker **29.6 kB / 30 kB**.
- **Local launch (5 runs, PC busy)**: startup bytes cold **42,848 B** median (range 42,797–42,875 B, gate <=43,000 B) passes; cold FCP 272 ms, cold room open 755.9 ms and People 133.4 ms failed under Fortnite load (~18.6 CPU-seconds in 3 s, about six cores) and are discarded as gates. A retry after Fortnite went idle still missed (cold FCP 236 ms, room 616.1 ms, People 126.6 ms; startup bytes 42,854 B median, range 42,806–42,887 B) while `rustc` jobs ran; quiet-PC cold gates remain unverified.
- **Live production (Chromium Pixel 7 emulation, 5 warm-browser trials)**: cold FCP **232 ms** median (204–508 ms), cold room title wall **398 ms** median (359–1,135 ms); repeat FCP **68 ms** median (60–88 ms), repeat room title wall **176 ms** median (151–424 ms); repeats served by the service worker 5/5 with nav TTFB 2 ms; cache `orbit-cb8b439435` had 9 entries after cold install; cold wire bytes 44,836 B (3 resources plus document). Temporary circle deleted (200/401). Not a real phone.
- **Checks**: typecheck, build and `bun run check` pass **494** (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; full e2e **19/19 in Chromium, Firefox and WebKit** (45.7 s, 148.6 s, 114.4 s; 343.6 s total).
- **Emulation/no phone**: closest check was Playwright Chromium Pixel 7 emulation; no real phone pass on this build. Preview and production both publish `cb8b439435`; `/build.json` and `/api/health` verified on both.

## [1.3.20] — 2026-12-26

Boot spike fix, short boot cache and fast partial, local build `bfbf1200f9`.

- **`/api/boot` cache**: full boot responses are cached for 10 seconds per session hash in memory and the edge Cache API; a hit skips the schema check and D1 and returns `x-orbit-boot: hit`. Any successful non-GET API write bumps the generation and clears the memory cache; browser responses stay `cache-control: no-store`.
- **Boot split**: auth, members, messages, pinned, moments and reserved seats form the core; counts, sparks and the random old-memory query run in parallel. If extras take over 250 ms, boot returns the core payload with `x-orbit-boot: partial` and `partial: true`; the full payload finishes in the background and fills the cache.
- **Cause**: 20 warm production calls before the fix were 110–152 ms (median 119 ms); query work and 8,330 B JSON are not slow. The 5,969 ms spike appeared on a new-context first boot; the remaining cold-isolate work is the schema D1 read and first D1 round trip (cold start), not a reproducible query, JSON or lock wait. Added `Server-Timing` headers (`boot;dur`, `boot-db;dur`).
- **Live proof**: production 20 calls — first full 132 ms (server 98 ms), 19 hits 15–31 ms, median 22 ms, **slowest 132 ms**; preview 20 calls — first 106 ms, 19 hits 18–32 ms, slowest 106 ms. Temporary circles deleted (200/401).
- **Live launch (5 warm-browser trials, emulation, PC busy)**: cold FCP **196 ms** median (192–252 ms), cold room title **382 ms** median (304–1,000 ms), repeat room title **121 ms** median (116–135 ms); cold `/api/boot` TTFB 36–364 ms, repeat 22–43 ms. Cold launch targets met; not a real phone, no phone attached.
- **Fresh browser cold check**: earlier 3.4–4.7 s first paint did not reproduce. Fresh Chromium to static `/privacy` (no Orbit JS) took 444 ms FCP; fresh Orbit took 236–416 ms FCP; the old fresh-launch script's first trial was 332 ms. Conclusion: Chromium process startup / transient PC load, not Orbit work; no Orbit cut made.
- **Sizes**: `app.js` 33,014 B gzip; startup client 46.9 kB / 55 kB; lazy 44.8 kB / 55 kB; total shipped **91.6 kB <= 95 kB**; Worker **29.6 kB / 30 kB**.
- **Checks**: `bun run check` passes 491 (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); proof 6/6; **full WebKit e2e passed 18/18** on the final build (61.5 s test time). Local perf failed under Fortnite + `rustc` load (last run: FCP 296 ms, room 844 ms, People 150 ms) and was discarded; startup bytes pass at 42,619–42,622 B median. Quiet-PC perf reruns are still needed.
- **Deployed**: preview and production both publish `bfbf1200f9`; `/build.json` and `/api/health` checked on both.

## [1.3.19] — 2026-12-26

Live cold launch, asset caching and slim service worker, local build `b49548c176`.

- **Live path**: versioned JS/CSS and `/chunks/*` now return `Cache-Control: public, max-age=31536000, immutable`; `/`, `/sw.js` and `/build.json` keep revalidation. The service worker precaches only 7 shell entries (was 36), serves hashed chunks cache-first and caches lazy assets on first use, keeping the deploy update path. Automatic idle/rAF chunk preloads are gone: lazy chunks warm only after the first pointer/key/input/focus/click/change. Worker `boot()` defers the expiry sweep with `ctx.waitUntil`, removing a serial D1 round trip.
- **Live production (Chromium Pixel 7 profile, unthrottled, 5 warm-browser trials)**: cold FCP **248 ms** median (232–276 ms, 5/5 under 1.5 s); cold room title **477 ms** median (one 6,613 ms trial hit a 5,969 ms `/api/boot` TTFB spike while FCP stayed 256 ms); repeat FCP **124 ms**, room title **170 ms** (worst 231 ms, under 700 ms). Cold requests **12 → 4**; cold wire bytes **~65.3 → 44.6 kB**; SW install entries **36 → 7**. TTFB floor: nav 30–55 ms, `/api/boot` 110–190 ms typically. Fresh Playwright browser process first trial was 3,432–4,672 ms FCP while app requests finished in ≤330 ms; called out as browser-start/PC-load emulation caveat, not a real phone.
- **Sizes**: `app.js` 33,014 B / 32.2 kB gzip, startup client 46.9 kB / 55 kB, lazy chunks+CSS 44.8 kB / 55 kB, total shipped **91.6 kB <= 95 kB**, Worker 28.9 kB / 30 kB.
- **Local gates**: startup bytes cold **42,616 B** median (range 42,574–42,645 B; gate <=43,000 B) passes. Cold FCP, room open and People could not be measured on a quiet PC this session (Fortnite + `rustc` load gave 392 ms / 1,048.2 ms / 100 ms and was discarded, as before); last quiet run on `5dc004134c` passed all four gates. Quiet rerun on this build is still needed.
- **Checks**: typecheck, build and `bun run check` pass (489 total: 21 migration, 252 feature, 155 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); proof 6/6. Full e2e on this build: Chromium 18/18, Firefox 18/18, WebKit 17/18 (one 45 s timeout on the device-checkup flow under load); the timed-out flow passed alone in WebKit and the earlier WebKit `add a moment` flake passed alone too. Full WebKit rerun on a quiet PC is still needed.
- **Deployed**: preview and production both publish `b49548c176`; `/build.json` checked on both; temporary live circle deleted and old token returned 401.

## [1.3.18] — 2026-12-26

People first switch, Play paint and startup byte cuts, local build `5dc004134c`.

- **People first switch**: `openPeople` renders the header, 2 cards and the first 3 member rows immediately; the rest (more rows, Save contacts, state, held seats, invite code/buttons) fills after idle. Close-button focus defers 80 ms. People CSS moves to lazy `people.css` (2.1 kB gzip); the chunk and CSS warm on first input/click, rest 120 ms later. People switch is now a hard perf gate: **31.9 ms median, range 31.1–35.7 ms, 5/5 runs under 42.7 ms** (was 58.2 ms).
- **Play switch**: proved real cost, not noise. First-frame emoji fallback cost ~60 ms and the spark card's multi-radial background ~26 ms. The category text paints first and the emoji is added 150 ms later; the card uses one simple gradient and no circle. **145.7 → 79.1 ms** median (range 66–90 ms), with send unchanged at 61.3 ms.
- **Startup bytes**: file/contact/export/calendar/invite/maps helpers move to a shared lazy `features/files.ts`; `TONES`/`EMOJIS` literals move to `palette.ts`; People CSS splits out of `styles.css`; celebration and palette mobile CSS move to `features.css`; duplicate boot CSS is removed. `app.js` is 33,025 B gzip. New startup target **<=43,000 B** is hit: **42,620 B** median (range 42,576–42,655 B), down from 45,519 B (-6.4%). Cold FCP 120 ms, cold room open 309.2 ms; all four launch gates pass.
- **Sizes**: startup client 46.9 kB / 55 kB, lazy chunks+CSS 44.8 kB / 55 kB, total shipped **91.7 kB <= 95 kB**, Worker 28.9 kB / 30 kB.
- **Live test**: no phone/adb; closest was Chromium Pixel 7 profile unthrottled on production build `5dc004134c` with a temporary circle (deleted). Cold FCP 3,376 ms, room 4,009 ms, People 494 ms, Play 104 ms, Settings 108 ms, send 273 ms. The PC was busy (Fortnite + `rustc` using about a core), and this is emulation, not a real phone: real phone pass still needed.
- **Checks**: typecheck and build pass; `bun run check` passes 488 total (21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit; perf gates exit 0 on the reported quieter run. A later perf repeat was discarded because the PC was under heavy load.

## [1.3.17] — 2026-12-26

Startup shell cut + chat CSS split, local build `7fa4a23aeb`.

- **Startup shell**: chat rendering/composer CSS moves to lazy `chat.css` (2.7 kB gzip) and feature/sheet CSS to lazy `features.css` (6.7 kB gzip); the icon sprite, prompt decks and empty-orbit art move to a lazy `shell` chunk; `index.html` is 6.1 kB raw / 1.5 kB gzip (was 19 kB / 6 kB). People's shared CSS is inline in `styles.css`.
- **Launch numbers**: cold first paint **124 ms** (target <=125, met), cold room open **302.9 ms** (target <=320, met), cold startup bytes **45,519 B** (down from 51,619 B, -11.8%; target <=46,000, met). Warm first paint 88 ms, warm room 146.1 ms. `scripts/perf.mjs` now exits 1 on a missed cold target.
- **People preload**: the People chunk warms on first pointer/key/input/focus/click/change or after 700 ms; `chat.css`, `features.css`, the shell chunk and Play follow after 150 ms. **People first switch did not recover to 42.7 ms**: final median 58.2 ms (46.7 ms on a prior run, 41.7 ms best) on a loaded machine; next step is profiling `openPeople`.
- **Bytes**: `app.js` 33.4 kB gzip, startup client 49.7 kB / 55 kB, lazy chunks+CSS 40.8 kB / 55 kB, **total shipped client 90.5 kB under Nick's 95 kB cap** (build enforces the total cap), Worker 28.9 kB / 30 kB.
- **Stability**: chunk retry (**Could not load. Try again.**) and safe storage stay; lazy shell failure resets so the next tap retries.
- **Checks**: `bun run check` pass (488 total: 21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); typecheck and build pass; proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit; perf targets exit 0.

## [1.3.16] — 2026-12-26

Boot core + lazy feature chunks, local build `275eed7510`.

- **Client split**: `src/client/app.ts` is now a small first-screen core (32,639 B gzip, down from 49,593 B / -34%) with 11 lazy chunks in `src/client/features/`: play, people, moments, settings, admin/checkup, gate, share target, locate, palette/tone, media/lightbox and live realtime. Chunks load on demand through `lazyLoader`, share one runtime adapter, and are cached by the service worker with content-hashed names.
- **Startup bytes**: cold startup bytes are **51,619 B** (down from 82,005 B, -37%, 1.59x lighter) with 4 requests instead of 8; core CSS is split into `styles.css` (10.7 kB gzip) and lazy `features.css` (3.7 kB gzip), and the boot mark is inline SVG so the 9.9 kB PNG preload is gone. **The 3x lighter target (~27.3 kB) was not reached**; the chat core and core CSS are still most of the startup shell.
- **Launch speed**: cold first paint is unchanged at 132 ms; cold room open 338.6 ms vs 368.3 ms (-8%, within noise); warm first paint 92 ms vs 104 ms (-12%); warm room 154 ms vs 167 ms (-8%). **15x faster was not reached**; without a native container the honest gain is ~8–12% on warm/cold launch while bytes drop by about a third. First use of People costs 42.7 ms vs 32.3 ms because it loads its chunk and feature CSS.
- **Stability**: failed chunk loads show **Could not load. Try again.** and clear the slot for retry; concurrent loads share one fetch. Safe storage and the boot rejection guard stay. Realtime connects after first usable screen or first input, not before.
- **Budget**: `app.js` 32,639 B / 51,200 B, startup client 55.6 kB / 75 kB (lazy chunks+CSS 31.9 kB / new 40 kB cap), Worker 29.6 kB / 30 kB. Total shipped client gzip is 87.6 kB, up from 76,776 B because split gzip streams lose the shared dictionary; this is reported in `docs/PERF.md` rather than hidden.
- **Deploy probes**: the build now writes `/build.json` with `{app, version, build}`.
- **Tests**: new `test/lazy.mjs` adds 6 checks (loader cache, failure/retry, dynamic imports, SW precache, retry message); source checks scan all chunks and both stylesheets; smoke checks `/build.json`. Checks: 21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 6/6, M6 19/19, M7 17/17 (487 total); proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit.

## [1.3.15] — 2026-12-26

Performance stack and startup hardening, local build `33646eeb28` (includes U3 moments and asks control, build `41620ab88e`); not deployed.

- **Startup storage guard**: `src/client/storage.ts` adds `safeStorage`. If the browser blocks `localStorage` or a write fails (private mode, blocked storage, full disk), the app keeps settings, token, snapshot and drafts in memory instead of crashing startup. Every saved value in the app uses the guard; Orbit Now uses guarded read/write/delete helpers.
- **Boot failure path**: a rejected `boot()` now removes the boot screen and forwards to the global error boundary (fault line with Reload) instead of leaving the boot screen up forever.
- **Measurements**: `scripts/perf.mjs` now measures warm launch, page switches (People and Play), startup bytes cold and warm, JS heap, DOM nodes and total shell bytes. Numbers and method are in `docs/PERF.md`.
- **Honest target result**: 15x faster and 3x lighter were **not reached**. Warm launch improved 3–8% (warm first paint -21%), cold launch is flat within noise, and startup bytes are flat (+0.01%). The cost is parse/execute of one 148 kB `app.js`; a 15x cut needs a boot-core split or a native container. Copy trims kept the unchanged budget: app gzip 49,593 B / 51,200 B (71 B above the 1,536 B proof floor), client total 76,776 B / 76,800 B, Worker 29,601 B / 30,720 B.
- **Tests**: `test/m5-3.mjs` adds 3 checks (blocked storage fallback, full-disk write fallback, startup guards) for 8/8. Checks: 480 total, proof 6/6, e2e 18/18 in Chromium, Firefox and WebKit.
- This build also carries U3 moments and asks control (see 1.3.14); it was uncommitted in the tree and is committed with this card.

## [1.3.14] — 2026-12-25

Moments and asks control (U3) and a proof-floor trim bank, local build `41620ab88e`; not deployed.

- **Trim bank before U3**: nine lookup tables (`TONE_NOTICE`, `PREVIEW_NOTICE`, `CHECKUP_NOTICE`, `EMOJIS`, `TONES`, `ARROWS`, `TINTS`, `STATE_WORD`, `checkupPerm`) move to a build-time `<template id="tables">` in the shell HTML, while source keeps the literals source-reading tests check; untested copy trims and the `alertFail`, `closeOverlays`, `hint`, `fine` and `pn` helpers remove duplicate code. This bought 327 B gzip on `app.js` (49,659 → 49,332 B; proof-floor spare 5 → 332 B) and 22 B on the client total (76,516 → 76,494 B; spare 284 → 306 B).
- **Moments**: creators get Edit and Del buttons on their moments; PATCH `/api/moments/:id` changes the title (and optional time), DELETE removes it, non-creators get 403, and edits and deletes share the 60/hour limit.
- **Asks**: an asker sees **Cancel ask** on an unanswered ask; it calls the existing message delete route (new copy: **Ask canceled**) and the ask can no longer be answered. Unanswered asks older than 7 days stop showing on boot, message pages and export; answered asks stay.
- **Size**: app gzip 49,557 B / 51,200 B (1,643 B under the cap; 107 B above the 1,536 B proof floor), client total 76,719 B (81 B under 76,800 B), Worker 29,601 B (1,119 B under 30,720 B).
- **Tests**: `test/features.mjs` adds 15 checks (252: ask cancel and expiry, moment edit/delete, UI wiring, edit/delete rate limits); the e2e add-a-moment flow also edits and deletes a moment (18 flows).
- **Checks (local)**: typecheck and build pass; 21 migration, 252 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19 and M7 17/17 checks (477 total); proof 6/6; 18/18 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (44 cards).

## [1.3.13] — 2026-12-25

Offline text outbox (U2), local build `9c076cbb94`; not deployed.

- **Offline text send**: the composer sends text while offline. The pending bubble stays in the chat and in the offline snapshot; after a reload it returns with the same `clientId` and flushes once when the browser is online (the `online` event, or a 2.5 s retry timer when that event is missing). The Worker returns the same row for a repeated `clientId`, so retries never make duplicates.
- **Failed send**: a send error shows the error line with **Retry** and puts the text back in the composer; Retry re-sends with the same `clientId` and keeps the draft until it sends.
- **Size**: pending text rides in the offline snapshot instead of a second store, `flushOutbox` drains pending texts, and small copy trims keep every cap: app gzip 49,659 B / 51,200 B (1,541 B under; 5 B above the 1,536 B proof floor), client total 76,516 B (284 B under 76,800 B), Worker 29,360 B (1,360 B under 30,720 B).
- **Tests**: `test/features.mjs` adds 1 check (237); a new e2e flow covers a failed send with Retry, offline send, reload while offline, reconnect, the same `clientId` and the duplicate check (18 flows).
- **Checks (local)**: typecheck and build pass; 21 migration, 237 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19 and M7 17/17 checks (462 total); proof 6/6; 18/18 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (44 cards).

## [1.3.12] — 2026-12-25

Failed upload retry (U1), local build `66e5e74c3b`; not deployed.

- **Failed photo and voice retry**: a failed upload keeps its bubble in the chat with the blob preview or audio, the caption and an **Upload failed** meta line. A **Retry** button sits inside the bubble; offline Retry keeps the bubble and shows **Offline. Try later.**; online Retry uploads the same file and confirms the message. Closing a sheet keeps the failed bubble in memory; a reload clears it (failed rows stay out of the offline snapshot and survive a reconcile).
- **Captions**: text typed in the composer becomes the caption for the next photo or voice note and is sent as the message body; photo and voice bubbles render it.
- **Size**: the mini pulse and theme tables and static mini copy move into `<template>` blocks in `mini.html` (not counted in the client total); small app copy trims keep every cap: app gzip 49,615 B / 51,200 B (1,585 B under; 49 B above the 1,536 B proof floor), client total 76,474 B (326 B under 76,800 B), Worker 29,362 B (1,358 B under 30,720 B).
- **Tests**: `test/features.mjs` adds 1 check (236); a new e2e flow fails the first media upload, checks the blob preview, caption and Retry in the bubble, closes Settings, retries offline and then online, and checks the stored photo caption (17 flows).
- **Checks (local)**: typecheck and build pass; 21 migration, 236 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19 and M7 17/17 checks (461 total); proof 6/6; 17/17 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (44 cards).
- **Board sync**: the pre-existing U6 deploy-cache check in `test/m6.mjs` and the U6/V1 Done moves on `BOARD.md` are included so the board and tests match.

## [1.3.11] — 2026-12-25

Locate cards (M7 T32), local build `294cf98fe6`; not deployed.

- **Locate sheet**: the where row adds a **Locate** button and the command palette adds **Locate** (last shared spots). The sheet lists one small card per fresh shared spot, newest first, with the spot label (or **Shared spot**), the person, the updated time and a **Map** link (Google Maps destination).
- **Reciprocal, fresh, no trail**: cards show only while the member's own sharing is on; spots older than 30 minutes are hidden, and each member has one latest spot only. When sharing is off the sheet says **Sharing is off.** with a **Share my spot** button; with sharing on and no spots it says **No spots yet.**
- **Spot labels**: the member's own card has a **Spot label** field (40 characters at most) and **Save**. `POST /api/place` now trims and caps the label at 40 characters; a blank label stores null; a new position keeps the saved label; clearing the spot clears the label.
- **Size**: esbuild target `esnext`, icon markup read from the DOM sprite plus `.ico` CSS defaults, minified boot style, utility CSS classes instead of repeated inline styles, compact label send and copy trims keep every cap: app gzip 49,580 B / 51,200 B (1,620 B under; 84 B above the 1,536 B proof floor), client total 76,712 B (88 B under 76,800 B), Worker 29,362 B (1,358 B under 30,720 B).
- **Tests**: `test/features.mjs` adds 6 checks (235: label trim/cap, member reads label, blank label null, stale spot hidden, clear label); `test/m7.mjs` adds 2 checks (17); a new e2e flow checks the off state, Share my spot, own label save, newest-first order and Map links (16 flows).
- **Checks (local)**: typecheck and build pass; 21 migration, 235 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17 and M7 17/17 checks (458 total); proof 6/6; 16/16 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (44 cards).

## [1.3.10] — 2026-12-25

Device checkup cards (M7 T31), local build `c9b6edb739`; not deployed.

- **Device checkup switch**: Settings → **Privacy** has a **Device checkup** switch, off by default. Turning it on opens a consent sheet first; turning it off stores the choice and sends `DELETE /api/checkup` so the server copy is cleared.
- **Own card**: Settings → This device → **Device checkup** opens the member's own card with battery level and charging, free storage, connection type, app version, alert permission and last seen time. Fields the browser cannot read show **Not readable** instead of guessing; the card notes whether it is shared with the circle.
- **Admin Device cards**: the admin dashboard lists **Device cards** for every active member, shows shared fields, and shows **Not shared** for members who have not turned sharing on. Members see only their own card and still have no admin entry.
- **API and data**: migration step 5 adds `members.device`. `GET /api/checkup` returns the caller's own card, or all shared cards of active members for the first active member (the admin). `POST /api/checkup` stores a sanitised card (battery 0–100 rounded, charging boolean, non-negative free storage up to 1e15, short connection and version slugs, a fixed permission list and server time) and ignores other keys; `POST` and `DELETE` are limited to 30/hour per member and need the same origin. Removing a member clears the stored card; `/api/me` and `/api/boot` never carry device data.
- **Privacy note**: `docs/PRIVACY.md` and `docs/SECURITY.md` now list the device card fields, the opt-in list, admin visibility, hourly refresh and clearing rules.
- **Size**: the mini surface lifts its six pulse drawings and three icons into an inline sprite in `mini.html`; the Worker bundle is built with `keep_names` off; error and notice tables and small copy trims keep all caps: app gzip 49,615 B / 51,200 B (1,585 B under; 49 B above the 1.5 kB proof floor), client total 76,654 B (146 B under 76,800 B), Worker 29,360 B (1,360 B under 30,720 B).
- **Tests**: `test/migrations.mjs` 21 checks (step 5 column, existing members kept); `test/features.mjs` adds 11 checks (229: empty start, sanitised fields, own vs admin visibility, foreign origin 403, clear, removal clears the card, 30/hour limit on save and clear); `test/m7.mjs` adds 2 checks (15); a new e2e flow checks the off default, consent, own card, admin Device cards, member visibility and clearing (15 flows).
- **Checks (local)**: typecheck and build pass; 21 migration, 229 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17 and M7 15/15 checks (450 total); proof 6/6; 15/15 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (44 cards).

## [1.3.9] — 2026-12-25

Admin dashboard (M7 T30), local build `54334b7b97`; not deployed.

- **Admin role**: the circle's first active member is the admin (Nick as creator). If that member leaves, the next active member becomes admin. Non-admins get 403 and no entry.
- **Admin dashboard**: Settings → **Admin dashboard** opens one sheet with the circle colour scheme (Midnight, Dawn, Grove and Tide) and a short Recent changes log (newest first, eight at most, with who and when). Saving stores the scheme on the circle (migration step 4 adds `circles.admin`), applies it live to open members, and makes it the launch default; saving clears the admin's own device override.
- **Member override**: Settings → Atmosphere follows the circle colour by default and still lets each member pick their own; a **Use circle** button returns to the circle scheme.
- **API**: `GET` and `POST /api/admin` (saves limited to 30/hour per member; `invalid_atmo` 400, `not_admin` 403); `/api/me` and `/api/boot` carry `circle.atmo`.
- **Privacy note**: `docs/PRIVACY.md` and `docs/SECURITY.md` now list the circle colour scheme, the admin change log and the admin's ability to change it.
- **Size**: the pulse, accent and atmosphere tables move into the cached HTML shell at build time, HTML comments and gaps are trimmed from the shell, and SQL, prompt and copy trims keep every cap: app gzip 49,377 B / 51,200 B (1,823 B under; 287 B above the 1.5 kB proof floor), client total 76,445 B (355 B under 76,800 B), Worker 30,649 B (71 B under 30,720 B).
- **Tests**: `test/migrations.mjs` 20 checks (step 4 column, existing circles kept); `test/features.mjs` adds 8 checks (218: default midnight, 403 for non-admin GET and POST, 400 for bad schemes, save and log, no-op repeat, newest-first log and GET, admin passes to the next active member, 429 after 30 saves); `test/m7.mjs` adds 2 checks (13); a new e2e flow checks the admin sheet, live apply, change log, member 403/no entry and Atmosphere override and **Use circle** (14 flows).
- **Checks (local)**: typecheck and build pass; 20 migration, 218 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17 and M7 13/13 checks (436 total); proof 6/6; 14/14 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (42 cards).

## [1.3.8] — 2026-12-25

Notification routing and controls (M7 T29), local build `fe6db59580`; not deployed.

- **Tap routing**: a message alert opens the chat room, an ask opens the room with the where-are-you cue, a spark opens Play, and **Reply** focuses the composer. The service worker handles the room, the where cue and Play in place when Orbit is open; cold launches use the same URLs (`/?where=1`, `/?view=play`).
- **Mute this room**: Settings → Notifications switch saves a per-device `muted` flag on the push subscription; the Worker skips every chat alert for a muted device. Test alerts still send.
- **Quiet hours**: Settings → Notifications switch, off by default, holds chat alerts from 22:00 to 07:00 on the device's clock (UTC offset saved with the subscription). Asks and test alerts still arrive.
- **Privacy notice**: the in-app consent sheets are shorter but keep the same names and claims; `docs/PRIVACY.md` and `docs/SECURITY.md` now list the mute, quiet-hours and UTC-offset fields.
- **Size**: the empty-state art moves into the cached HTML shell (like the prompt decks), freeing room in `app.js`; small copy trims keep the Worker under its cap. App gzip 49,383 B / 51,200 B (1,817 B under; 281 B above the 1.5 kB proof floor), client total 74.6 kB, Worker 30,593 B (29.9 kB).
- **Tests**: `test/m7.mjs` adds 6 checks (11 total: mute, quiet window, timezone wrap, routing wiring, saved flags, Settings switches); `test/features.mjs` adds 1 (210: mute, quiet and clamped UTC offset saved per subscription, defaults off); the settings e2e flow toggles both switches and a new e2e flow checks tap routing (13 flows). `test/m6.mjs` keeps 17 checks with updated privacy-copy assertions.
- **Checks (local)**: typecheck and build pass; 19 migration, 210 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17 and M7 11/11 checks (425 total); proof 6/6; 13/13 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes (41 cards).

## [1.3.7] — 2026-12-25

Honest platform docs (U8), docs only; build stays `d9c12c20ca`; not deployed.

- **Browser baseline and push limits**: the README has a new **Platform support and limits** section. It names the browser baseline (current and previous major Chrome, Edge and Safari; iOS/iPadOS 16.4+ for push; Firefox is not a supported browser), the iPhone/iPad push limits (Home Screen first, every push must show a notification, payloads over 4 KB fail, no action buttons, tapping opens Orbit), Android Chrome (Reply and Open Orbit actions, install for the share target and shortcuts, no Play Store listing, no true home-screen widget), desktop push, what push needs and the real-device status (the phone run is not yet recorded).
- **Windows shell**: the README now labels `desktop/` **Preview only**, an unsigned prototype with no installer, signing or update path; the 1.0 release is the installed web app.
- **Tests**: `test/m6.mjs` adds 1 check (17 total) that pairs the README baseline, push limits and preview shell wording with the in-app notes and service worker actions.
- **Checks (local)**: typecheck and build pass; 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 17/17 and M7 5/5 checks (418 total); proof 6/6; 12/12 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes. No app change: app gzip stays 49,486 B / 51,200 B (1,714 B under; 178 B above the 1.5 kB proof floor), client total 74.5 kB, Worker 29.8 kB, build hash `d9c12c20ca`.

## [1.3.6] — 2026-12-25

Notification button wording per platform, local build `d9c12c20ca`; not deployed.

- **Notification wording matches the alert**: Settings → **Notifications** says `iPhone alerts open Orbit. No Reply button.` on iPhone and `Android and desktop alerts have Reply and Open buttons.` on Android and desktop. This matches the README and the service worker's **Reply** and **Open Orbit** actions.
- **Tests**: `test/m6.mjs` adds 1 check (16 total) that pairs the two notes with the service worker actions, and the settings browser flow checks the note is visible.
- **Checks (local and CI)**: typecheck and build pass; 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 16/16 and M7 5/5 checks (417 total); proof 6/6; 12/12 e2e flows in Chromium, Firefox and WebKit; `bun run board check` passes. GitHub Actions `Check` run `51735578325` on `29486ae` also passed on a fresh runner (`29486ae` boots the Worker before `test:reset`). App gzip 49,486 B / 51,200 B (1,714 B under; 178 B above the 1.5 kB proof floor); client total 74.5 kB; Worker 29.8 kB.

## [1.3.5] — 2026-12-25

M7 toasts, local build `b6d03c390e`; not deployed.

- **One toast stack (M7 T28)**: all toasts use one style and one stack of at most two; a third toast drops the oldest first, so they never pile up. Toasts fade out with one `.out` class instead of per-toast inline styles.
- **Short text**: `src/client/toast.ts` clamps every toast to one line of 48 characters at most (ellipsis when cut) and collapses whitespace. Every static toast message and error line in the app is 48 characters or less (longest 48).
- **Above the composer and keyboard**: `toast()` places the stack 8 px above the composer dock as it grows (long drafts, strips, keyboard) and re-places it when the keyboard opens or closes. Sheets and the gate keep the CSS fallback above the nav, and `data-keyboard='1'` lifts `.toasts` above the keyboard.
- **Checks**: typecheck and build pass; 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 15/15 and M7 5/5 checks (416 total); proof 6/6; e2e 12/12 flows in Chromium, Firefox and WebKit (new flow: toasts stay short, above the composer and at most two); `bun run board check` passes. Launch medians with `bun run perf:launch` (5 cold runs, 4x CPU): first paint 140 ms (before 136), first room open 375.2 ms (before 372.1), usable room 375.6 ms (before 372.9), send 63.4 ms (before 67.3), back 23.4 ms (before 25.4); differences are within run noise. App gzip 49,431 B / 51,200 B (1,769 B under; 233 B above the 1.5 kB proof floor); client total 74.4 kB; Worker 29.8 kB.

## [1.3.4] — 2026-12-24

Trim pass for M6 room, local build `d7f0538a65`; not deployed.

- **No new features**: shared the repeated error-toast/error-code lookup behind `errCode` and `toastError`, shortened UI copy across errors, Settings, install help, People, Moments, Play and privacy-sheet fallback, and removed unused CSS custom properties (`--bg-2`, `--radius`, `--t-md`, `--amber-42` and the three `--bg-2` theme overrides in `styles.css`; `--rose` in `mini.css`). Privacy notices, offline copy and tested labels are unchanged. Strict unused checks found no dead functions, unused icons or unreferenced CSS classes.
- **Boundary and debug check**: client modules import no Worker/server modules (`worker`, `push`, `thumbs`, `security`, `migrations`, `zip`); the built client contains no debug logging, `debugger`, TODO/FIXME or server secrets. Worker logging stays at the existing `console.warn`/`console.error` lines.
- **Check**: typecheck clean; build passes; 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 15/15; proof 6/6; browser check on the trimmed app 8/8 (boot, home, People, Moments, Play, Settings, composer send, no JS errors). App gzip **48,970 B** (2,230 B under the cap; 694 B spare over the proof floor, up 675 B from 19 B); client total 73.9 kB; Worker 29.8 kB.

## [1.3.3] — 2026-12-24

Privacy choices, local build `0898268d3a`; not deployed.

- **Tone assist is a choice, off by default**: Settings → **Privacy** has a **Tone assist** switch. Turning it on opens a short sheet: selected text and the tone choice go to Freebuff's paid chat service (an outside provider), nothing is sent until a tone is tapped, and other messages and photos stay put. Only **Agree and turn on** saves it. While off, the tone button is hidden, not disabled, and the tone opener refuses to run. Turning it off hides the button at once.
- **Push previews are a separate choice, off by default**: the **Push previews** switch has its own sheet: sender name and message text go to the phone's push service (Apple, Google or Mozilla); off means notifications say a message arrived and carry no message text. The server stores a `preview` flag per push subscription, defaults missing or non-`true` values to off, and sends `New message. Open Orbit to read it.` with generic spark/pulse lines when off. Turning the switch off updates the current subscription in one step.
- **Settings and copy**: both switches sit together under **Privacy** beside Notifications, with short notes and an easy off path. Small wording trims across the app kept the budget.
- **Tests**: `test/m6.mjs` has 15 checks now, adding the off defaults, the hidden tone button, the agree step and the warning copy. `test/features.mjs` checks that push subscriptions save `preview` false by default and follow the choice when on. Local browser check on the built app passed 12/12 (defaults, hidden button, both agree sheets, cancel, on/off and Settings state). `bun run check` passes 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5 and M6 15/15; proof 6/6. App gzip 49,645 B (1,555 B under the cap; 19 B above the 1.5 kB proof floor), client total 74.6 kB.

## [1.3.2] — 2026-12-24

Keyboard message menu, local build `348a3ba866`; not deployed.

- **Keyboard path to message actions**: message rows are focusable. Enter, Space, the Menu key or Shift+F10 opens the per-message action menu and focuses its first item. Arrow keys and Tab move through items (Tab wraps at the ends). Escape, Back, or choosing an item closes the menu and returns focus to the same message row. Edit still puts focus in the text box. Long press, right click and the pointer path are unchanged.
- **Room in the budget**: small copy trims keep the app at 49,633 B gzip (1,567 B under the 50 KiB cap; proof minimum is a 1,536 B margin, so 31 B of proof room remains; client total 74.8 kB).
- **Checks**: `bun run check` passes 19 migration, 208 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5 and M6 13/13 checks. `bun run test:proof` passes 6/6. A browser run on the built app confirmed Tab focus, Enter/Space/Menu open, arrow/Tab cycling, Escape focus return, action close focus return, long press and right click (7/7).
- **Handoff**: the new `docs/STATUS.md` is the one-page status for Nick, and `docs/DEPLOY.md` now names build `348a3ba866`.

## [1.3.1] — 2026-12-24

Accessibility pass, local build `15d71a356c` (keyboard message menu closed in `[1.3.2]`); not deployed.

- **Names and labels**: icon-only moment buttons now have names, the moment inputs are labelled, and the Orbit Now quick-message input has a screen-reader label. The Settings, People, Moments, Play, share preview and mini screens scans show no unnamed controls.
- **44 px tap targets**: fixed the small moment done/edit buttons, emoji tray at narrow widths, custom accent input, share preview link, mini Open Orbit link, quick-message field, Send button, Add button and note links. A browser scan at 390×844 now finds no control under 44×44 on the Settings, Moments, share preview or mini screens.
- **Contrast**: raised the dim text colour to `#8f87ad` in the main app and mini page. Browser checks measure 5.99:1 for timestamps/card labels, 5.68:1 for the share source, 5.99:1 for phone notes, 7.99:1 for sheet hints, 12.79:1 for share body text and 15.74:1 for the offline line.
- **Focus**: sheets trap Tab inside the dialog. Escape, the close button and back return focus to the trigger. A keyboard-only run reached Settings and People with Tab/Enter, sent a pulse, sent a message, and restored focus to Settings and People after Escape. Tabs now show a clear focus ring in Orbit Now too.
- **Left for M6**: the per-message action menu (long press or right click) still has no keyboard path; making message rows focusable and managing menu focus costs more than the 200 B fix limit.
- **Check**: browser run on `15d71a356c` re-checked the Settings drawer wording and Orbit Now handoff. With the host token and cookies cleared, the popup loaded Browser Room from the handoff, had the same token in storage, URL `/mini?widget=1&install=1&from=orbit`, no hash, history length 1 and no token in the URL. A blocked popup showed the Install Orbit Now help sheet with the clean link and kept the host in the room. App gzip is 49,652 B, 1,548 B under the 50 KiB budget; `test/m6.mjs` now holds the label, target, contrast and sheet-focus contracts.

## [1.3] — 2026-12-24

M6 Android polish and phone-run prep (T22–T26 prep), local build `f6c4ccda82`;
not deployed. T24 (`384825e`), T25 (`ac5ad9b`), T22 (`e45e92e`) and T23
(`82a2a2d`) are committed locally. T26 prep adds the rewritten
`docs/PHONE_TEST.md`, the new `docs/DEPLOY.md` preview runbook and a local
build rehearsal. T21 and the T26 phone run wait on Nick's phone; T20 is the
native fallback decision.

- **Back, overscroll and refresh trap (T24)**: a back gesture now closes the
  top sheet, restores the parent sheet with a fresh history sentinel, then
  closes that parent to the room. The browser back check went from child
  (`2` sheets) to parent (`1`) to Chat (`0`). `html, body` block overscroll,
  and the room list, sheets, palette and share preview contain it, so a
  downward drag at the top cannot trigger a Chrome page reload and the draft
  stays. The explicit **Refresh room** button stays; there is no custom pull
  gesture.
- **Offline page and cold start (T25)**: a small branded `/offline.html` with
  `/offline.css` shows the Orbit icon, **You are offline** and one **Try
  again** action. Both files are in the versioned shell cache (20 URLs). When
  the shell cache misses and the network is gone, the worker returns the
  cached offline page; the inline fallback stays for a cache miss. Cached
  shell and snapshot still paint first. Cold start at 390×844 in a local
  headless Chromium with the network offline and the shell cached measured
  `orbit:painted` at 57.7, 58.6 and 64.2 ms from navigation start (median
  58.6 ms; `orbit:boot` 34.7–42.2 ms), with 11 cached rows and the offline
  line shown.
- **Share target fields and edge cases (T22)**: the existing `POST /share`
  path keeps title, text, link and image in separate fields. The draft shows
  the title as the source label, composes text plus link in the body, and
  uses safe fallbacks: empty title leaves the source blank, a very long link
  is capped at 2000 characters, an image-only share has an empty body with
  the image kept, and a share with no text falls back from link to title. The
  4-file and 12 MB limits stay; no upload happens before Send.
- **Shortcuts and badge (T23)**: the first launcher shortcut is **New
  message** (`/?reply=1`) and opens the room with the composer focused;
  **Moments** opens Moments. Shortcut handling now waits for a fresh server
  boot, so a stale cached snapshot cannot open a screen before the session is
  ready. The badge title shows `(n) Orbit`, `setAppBadge(n)` shows the unread
  count, and the badge clears when the room is read or focused.
- **Phone run sheet and preview runbook (T26 prep)**: `docs/PHONE_TEST.md` is
  now a 12-step numbered run sheet with the phone model, browser, WebAPK or
  shortcut and build hash at the top. Each step has a step, an expected result
  and Pass/Fail boxes; it covers install, splash and icon, cold start, share
  text/link/photo and photo-only, **New message** and **Moments** shortcuts,
  badge set/clear, back gesture, airplane mode and notifications. The new
  `docs/DEPLOY.md` gives the exact build commands, preview-only env names
  (worker URL, `APP_SECRET`, `VAPID_JWK`, `VAPID_SUBJECT`), the single preview
  deploy action, three post-deploy checks, the preview push check and the
  rollback step. Secrets are named only, never written in the file.
- **Tests, rehearsal and checks**: `test/m6.mjs` (`bun run test:m6`, also part
  of `bun run test`) has 11 checks covering sheet back order, top-drag
  containment and no reload handler, the branded cached offline page, the
  worker offline fallback, share target fields and the four edge cases, the
  two shortcuts with session-ready gating, and badge count/clear. Local
  production rehearsal printed build `f6c4ccda82`: `bun run typecheck` pass,
  build pass, 19 migration, 179 feature, 148 smoke, M5.1 8/8, M5.2 2/2, M5.3
  5/5 and M6 11/11 checks pass, and proof 6/6 pass. App gzip is 49,384 B /
  51,200 B (1,803 B under; 101 B growth), client total 74.3 kB, Worker
  29.2 kB. Local post-checks returned build `f6c4ccda82` on `/api/health` and
  `/api/config` (`pushKey: null` locally without VAPID) and
  `VERSION = 'orbit-f6c4ccda82'` on `/sw.js`. No push or deploy.

## [1.2] — 2026-12-24

M5 Android feel (T15–T19), local build `f7a60f52c9`; not committed or
deployed. The app version string stays `0.9.0` until the 1.0 release line;
this entry records the Orbit 1.2 M5 work.

### Added

- **Install and home screen**: complete manifest (name, short name, standalone,
  `#07060c` theme and background, 192/512/maskable icons), head meta,
  install prompt from Settings and the install card, and an **Add to home
  screen** hint. Icons are 256-colour indexed PNGs.
- **Android feel**: fixed bottom navigation (Chat, People, Moments, Play,
  Settings), safe-area and `100dvh` layout, Android back stack (child sheet to
  parent sheet to room, overlays first), refresh button in the top bar, no
  grey tap flash, control text selection off, and 44 px minimum touch targets
  across the room, sheets, Settings, share sheet, palette and emoji tray.
- **Offline shell and update path**: 18-URL versioned cache (`orbit-<build>`),
  old caches deleted after a complete install, `/api/*` never cached, cached
  snapshot painted before `/api/boot`, **You are offline. Messages send when
  you are back online.** bar, disabled send with **Offline — sending is off**,
  draft kept and no queued sends; **Update available.** with Reload when a new
  worker takes over.
- **Notifications**: one Settings **Notifications** switch that asks
  permission only on tap, subscribes with the current session, shows **Send a
  test notification** and unsubscribes this device. Denied, unsupported and
  no-VAPID states are plain text. Sign-out, key rotation and expiry delete
  linked push rows; legacy subscriptions still work.
- **Share target**: text, links and images shared from another app stay a
  draft until send; a direct Worker `/share` hit returns to the app instead
  of an asset 404.
- **M5 proof** (`test/proof.mjs`, `bun run test:proof`): 6 checks cover the app
  gzip under 50 kB, no API or token URLs in the shell cache list, manifest
  fields, share target, service worker registration and offline fallback.
  The 50 kB app budget is kept; the app is 49,938 B gzip (1,262 B under),
  client total 70.4 kB, Worker 29.2 kB.

### Changed

- The logged-out gate draws immediately and no longer waits for
  `/api/config` before rendering; config arrives with the first boot after
  create or join.
- At 620 px height or less the decorative orbit ring is hidden so a 320×568
  phone keeps a usable conversation feed (253 px on local build
  `f7a60f52c9`), and the short-height tier keeps 44 px controls.

### Measured and checked

- Cached launch on local build `f7a60f52c9` at 390×844: `orbit:painted` at
  25.9–27.6 ms from navigation start (`orbit:boot` at 16.3–17.6 ms; no layout
  shift recorded). A cold launch with cached data reads the local snapshot,
  removes the boot overlay and paints the last chat at once, starts
  `/api/boot` in parallel and reconciles in place. With the server unreachable
  it stays on cached messages (27.5 ms paint), shows the offline line, disables
  send and keeps the draft.
- Typecheck, build, 19 migration checks, 179 feature checks, 148 smoke checks
  (`test/smoke.mjs` untouched), proof 6/6 and board check pass. Not checked on
  Nick's Android phone yet; preview deploy and the phone acceptance bar are
  pending.

### M5.1 polish — local build `30eb29fdef`

- **Long-room speed**: transcript windows cap at 48 rows; with 2,100 messages in
  the cached snapshot (`orbit:painted` 33.3 ms, `orbit:boot` 15.7 ms) the room
  opened with 16 DOM rows. A 61-step scroll pass across the whole history kept
  at most 26 rows mounted; window updates averaged 2.73 ms, p95 3.7 ms and max
  8.7 ms, with no update over 16.7 ms. The jump-to-latest pill now counts new
  messages both while scrolled up and after a hidden tab or reconnect, and
  updates its `aria-label`.
- **Older history anchor fixed**: hiding the **Load earlier messages** button
  after the last page no longer shifts the transcript. The anchor row stayed
  at 11.0 px → 11.4 px in a delayed-fetch browser check instead of moving about
  56 px.
- **Reconnect and tab wake**: `online` and tab wake open one fresh socket and
  resync after the last sequence; `wake()` ignores stale sockets by generation,
  and transcript merges de-dupe by id and clientId. A fast double reconnect
  and tab-wake check kept one copy, kept the draft, and left the jump pill at
  `1 new message`.
- **Accessibility**: icon-only buttons have `aria-label`s (Adjust tone, Add
  photo, Voice note, Send, Ask …), bottom-nav buttons label their views and
  hide decorative icons from screen readers, sheets make both the app and the
  bottom bar inert, and fields, the palette search, composer and nav show clear
  gold focus rings. The offline line contrast is 15.7:1 and the disabled send
  keeps 0.62 opacity with the reason label.
- **Send error line**: rate-limit and signed-out send failures show one plain
  line above the composer with **Retry** and keep the draft. Retry reuses the
  same clientId, so the server de-dupes it; a successful retry clears the line
  and draft. Signed-out sends keep the session on screen instead of dropping
  to the gate. Network retries also work; share-sheet sends keep their own
  status line.
- **Tests and checks**: new `test/m5-1.mjs` (`bun run test:m5-1`, also part of
  `bun run test`) has 8 checks for 2,200-row window math, anchor offset through
  an older-page prepend, and fast-reconnect de-dupe. Typecheck, build, 19
  migration, 179 feature, 148 smoke, M5.1 unit 8/8, proof 6/6 and board check
  pass. App gzip is 50,601 B (599 B under the 51,200 B limit); client total
  71.2 kB, Worker 29.2 kB. Browser checks ran on local build `30eb29fdef` at
  390×844; phone acceptance and preview deploy are still pending.

### M5.2 robustness on slow links — local build `49494bd6a7`

- **Slow link**: the preview tool has no real 4G throttle, so slow responses
  were simulated with delayed `fetch`. A cached launch with the server stopped
  used the service-worker shell and snapshot (`orbit:boot` 18.2 ms,
  `orbit:painted` 26.0 ms, 16 rows, offline line shown). While `/api/boot` was
  delayed the chat stayed visible; two `online` events shared one `/api/boot`
  request. A text send under a delayed POST showed `sending…`, then settled
  with 1 POST. Photo and voice bubbles also show `sending…` during upload.
- **Media retry**: photo and voice uploads keep their blob until the message
  confirms, show one error line with Retry, and drop the optimistic bubble on
  failure. A failed photo upload retried once (1 failed upload + 1 successful
  upload, 1 message POST). A photo or voice message POST that failed with 429
  left the upload count at 1; Retry reused the same clientId and mediaKey
  (2 POSTs, 1 upload) and cleared the line. Blob URLs are revoked on success,
  and voice cleanup now clears `audio.src`.
- **Photo placeholder**: photo rows keep their reserved box (260×195 before
  and after retry); rows without dimensions fall back to a 220×165 box. A
  gradient placeholder with a `loaded` class covers slow images, and the
  animation stops under reduced motion.
- **Memory**: in a synthetic 2,100-message room, 60 scroll steps mounted 10–22
  rows (max 22), kept the DOM at 274 nodes, averaged 1.95 ms per window update
  (max 3.6 ms), and left 0 active blob URLs. Ten sheet open/close cycles peaked
  at 500 DOM nodes and returned to 274; ten lightbox cycles peaked at 283 and
  returned to 274, with 0 active blob URLs. The transcript height cache is now
  capped at 512 entries (mounted rows kept) and is covered by a unit check.
- **Background and wake**: simulated hiding for 60 s, with a message arriving
  from the other member, then returning with `visibilitychange` and `online`
  together. One ticket POST, one `/api/boot`, one resync GET and one new
  WebSocket (1 active) ran; `scrollTop` stayed at 800 with the same top row and
  offset, the draft stayed in the composer and storage, the new message
  appeared once in the DOM and snapshot, and the pill read `1 new message`
  until tapped. Slow wake/resync triggers now share in-flight boot and ticket
  requests.
- **Tests and checks**: new `test/m5-2.mjs` (`bun run test:m5-2`, also part of
  `bun run test`) has 2 checks for the height-cache cap. Typecheck, build,
  19 migration, 179 feature, 148 smoke, M5.1 8/8, M5.2 2/2, proof 6/6 and
  board 39 cards pass. App gzip is 50,848 B / 51,200 B (352 B under); client
  total 71.5 kB, Worker 29.2 kB. Browser checks ran on local build
  `49494bd6a7` at 390×844; nothing is committed or deployed, and real slow-link
  phone testing still waits on preview deploy and Nick's phone.

### M5.3 reliability and room to grow — local build `1444ffb66c`

- **Bundle room**: app gzip is 49,263 B / 51,200 B (1,937 B under the
  50 kB budget; client total 73.3 kB, Worker 29.2 kB) and `test/proof.mjs` now
  fails unless the app is at least 1.5 kB under the budget. The repeated SVG
  icon markup moved to a shared inline sprite in the cached HTML shell, and
  the static prompt decks moved to a cached HTML template, leaving only small
  `<use>` and lookup code in `app.js`. Removed the unused `.wrap` CSS rule and
  reused the repeated sign-in-key hint string.
- **Error boundary**: one top-level guard on `error` and `unhandledrejection`
  saves the draft and shows one plain line, **Something went wrong. Draft
  kept.**, with **Reload**. It shows no raw error, token or third-party log.
  A browser check threw a real uncaught render error: one alert line and one
  Reload button appeared, the draft stayed in the composer and storage, and
  Reload restored the room with the draft intact.
- **Self-check in Settings**: a quiet private sheet shows five lines with
  Pass or Fail: App version, Worker reachable, Service worker active, Push
  state and Session age. It shows no tokens, device labels or other members'
  data. Local browser check on `1444ffb66c`: version `Orbit 0.9.0 · build
  1444ffb66c` Pass, worker Reachable Pass, service worker Active Pass, push
  `Not set up on this server` Fail (no VAPID locally), session age `1 min`
  Pass; the token and partner name were absent from the sheet.
- **Storage hygiene**: the local snapshot is capped at 96 KiB (98,304
  characters); an oversized snapshot is removed on read and not written. The
  offline shell cache is capped at 2 MB during install; an oversized cache is
  deleted instead of kept. Settings has **Clear local data** with a confirm
  step: Cancel kept the snapshot, draft, cached shell and session; Confirm
  removed the snapshot, drafts and `orbit-*` caches, cleared the composer and
  showed `Local data cleared`, while keeping the session token, preferences
  and unrelated caches.
- **Tests and checks**: new `test/m5-3.mjs` (`bun run test:m5-3`, also part of
  `bun run test`) has 5 checks for the error-boundary copy and wiring, five
  self-check pass/fail lines, snapshot cap, and the clear-data plan. Typecheck,
  build, 19 migration, 179 feature, 148 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5,
  proof 6/6 and board 39 cards pass. Not committed or deployed; preview deploy
  and Nick's phone check remain pending.

## [Unreleased]

### Added

- **Device sessions and signed-in devices (M4, T11–T14)**: schema migration
  step 3 (`device sessions`) adds a public session id, a short device label, a
  client kind and a last-seen time to each session, and links new push
  subscriptions to the session that created them. `GET /api/sessions` lists
  the signed-in member's own sessions with the current session first, then
  newest last seen; `PATCH /api/sessions/:id` renames one (1–40 characters, no
  control characters or `<>`, 30/hour); `DELETE /api/sessions/:id` signs one
  device out and removes its push rows (30/hour); and
  `POST /api/sessions/signout-others` signs out every other device while
  keeping the current session and the sign-in key (10/hour). Unknown or
  other-member ids return 404. Settings has a **Signed-in devices** sheet with
  **This device**, inline rename, per-device **Sign out**, **Sign out other
  devices** with a count confirm, the no-key guard, a plain error line and a
  refresh after each change. The gate and rejoin send a short fixed-word device
  label (for example `Windows · Edge`); old sessions without a label show
  `Device`. `export.json` includes the session list with no token or hash. The
  app build target moved from es2018 to es2020 to stay inside the 50 kB budget
  while matching D5. Local build `e6e247a0b7` (not committed or deployed) ran
  typecheck, build (app 49.6 kB, client total 70.8 kB, Worker 29.0 kB gzip),
  19 migration checks, 174 feature checks and `bun run board check`; the
  devices sheet and 320 px layout were not checked in a browser, and
  `test/smoke.mjs` was not touched.
- **No-key state stays visible (T10)**: Settings shows a **No sign-in key**
  badge beside the Sign-in key label until a key exists; it hides when a key
  is made there or found on another device. The one-time key offer for members
  who joined before keys returns after 7 days (`src/client/key-nudge.ts`) and
  stops once a key exists. **Sign out of this device** stays blocked without a
  key and says "Make a sign-in key first. You need it to come back." Three
  smoke checks cover the 7-day rule and the badge and blocked-sign-out text.
  Local browser check on build `8b55878a5b` (member key cleared in local D1):
  the offer showed, the stored time ruled out a return within 7 days and
  allowed one after 8 days, the badge showed in Settings, sign-out was blocked
  with the session kept, creating a key showed the key once, and the badge was
  hidden afterwards. Preview `8b55878a5b` showed the badge hidden for a member
  with a key (test circle deleted). `bun run check`: 318 checks (12 migration,
  160 feature, 146 smoke); gzip sizes app 49.8 kB (budget 50 kB), client total
  71.1 kB (budget 75 kB), Worker 27.6 kB (budget 30 kB).
- **Safer invite links**: People now makes random invite links in two modes:
  a one-time link that stops after its first join, and a 24-hour link that can
  seat more than one person within a day. Both are stored only as SHA-256
  hashes and always expire within 24 hours. `/?invite=...` opens the join gate
  for that link; a join claims the link, checks the seat and name, and writes
  the member, session and system line in one guarded D1 batch, so racing joins
  never pass six seats or reuse a one-time link. If the link is dead, the gate
  switches to code entry and offers **Use the code instead**. A full circle
  returns `circle_full`, hides every invite action in People and in the command
  palette, and does not spend a one-time link on a refused join. The
  7-character readable code stays for in-person joins and still rotates. Links
  are deleted with the circle, on last-member leave and on a raced last-two
  leave; expired rows are cleared on the next link creation. Schema migration
  version 2 adds the `invites` table. The service worker serves `?invite=` from
  the network first and reloads open invite windows on a shell upgrade, like
  `?rejoin=`. Feature checks cover one-time use, repeated 24-hour joins, expiry
  by local clock backdating, unknown links, code rotation, full-circle refusal,
  invite-link limits, invite cleanup and racing joins; smoke checks the
  service-worker reload.
- **A `429` test for every mutating route**: remaining limits now have explicit
  checks — circle create/delete, join, sign-in, rejoin, invite code rotation,
  invite link creation, tone assist, media upload, message edit/delete/answer/pin,
  moments add/done, place (POST and DELETE), profile name/phone/note, push
  subscribe/unsubscribe/test, realtime tickets, leave, member removal, rejoin
  links, seat release, key rotation, session cookie renewal and sign-out.
  Leave and seat release pre-fill the local
  counter because a successful call removes the seat; all other checks send
  real bursts and assert both the allowed count and the single `429`. Local
  build `8b55878a5b` passes `bun run check`: 318 checks (12 migration, 160
  feature, 146 smoke), gzip sizes app 49.8 kB (budget 50 kB), client total
  71.1 kB (budget 75 kB), Worker 27.6 kB (budget 30 kB). Preview build
  `60e9cb70c7` passed 49 live checks (headers, `/privacy`, invite join, export
  and delete circle) and deleted its test circle. Preview build `fa17b3076c`
  adds the service-worker CSP fix below and passed the browser pass. Preview
  build `dc8a877741` adds the polish and speed pass below. Preview build
  `8b55878a5b` adds the no-key state card above; local build `f8cbf423df`
  adds the Worker-path `/sw.js` CSP smoke checks.
- **Export my data** in Settings downloads a zip with `export.json` (your
  profile, circle, members with a `removedAt` marker for reserved seats,
  moments and visible messages, including reactions and metadata) and `media/`
  with the original photos and voice notes attached to those messages. It
  needs a signed-in session, is limited to 6 per hour and leaves out deleted
  messages and other members' phone numbers. The zip writer is now
  `src/zip.ts`: it reads each R2 original once as a stream, computes the CRC as
  bytes pass and never holds a whole file in memory.
- **Delete the circle** in Settings lets the last active member erase the circle
  after a confirm. It deletes every R2 object under the circle's media and
  thumbnail prefixes (originals, thumbnails and uploads never attached to a
  message), messages, moments, subscriptions, sessions, reserved seats, members,
  member-seat rate-limit counters and the circle row. Last-member leave and
  raced last-leave sweeps do the same sweep; seat release and expired-seat
  cleanup also clear that member's rate-limit counters. While another member is
  active the server refuses with `not_last_member`. Smoke checks cover refusal,
  foreign origin, success, session revocation, invite-code loss and media
  removal.
- **Privacy note** in plain words, written once in `docs/PRIVACY.md`. The build
  turns it into a static `/privacy` page (`privacy.html` plus a small
  `privacy.css`) with no script, served at `/privacy` and linked from the join
  gate and Settings, and injects the same sections into the Settings sheet. It
  covers what is stored, that the server can read content, Cloudflare and push
  services, retention, push endpoints, who sees phone numbers, no analytics,
  export and deletion, and the lost-key rule. README has a shorter summary.
  `sw.js` leaves `/privacy` to the network so a cached app shell never stands in
  for the static note.
- **Security headers on every response**: strict CSP (`script-src 'self'`, no
  unsafe inline script, the one inline boot style allowed by its build hash),
  HSTS over HTTPS, nosniff, frame, referrer and permissions headers on HTML,
  JS, CSS, manifest, signed media, API and client routes. Existing static files
  get them from a generated `_headers` file; the Worker adds them to API and
  client-route responses. Smoke checks cover each response kind and HSTS on
  HTTPS only.
- **Kanban board**: `BOARD.md` holds one card per roadmap item across Backlog,
  Ready, Doing, Review and Done. `bun run board` lists cards,
  `bun run board move <ID> <column>` moves one and `bun run board check` fails
  if a card is missing, duplicated or differs from ROADMAP.md on priority, size
  or done-when.
- **Versioned schema migrations**: `src/migrations.ts` holds numbered steps and
  the new `schema_migrations` table records the version, name and applied time
  of each one. Boot reads the recorded version and runs only pending steps; a
  normal cold start runs no DDL, and only the one-time baseline step inspects
  columns when adopting a database made before migrations existed. Version 1 is
  the v0.9.0 baseline and adopts fresh, very old or current production-shaped
  databases once: it adds missing columns and indexes and backfills legacy
  sessions. Twelve migration checks in `test/migrations.mjs` run on in-memory
  copies with fixed DDL and prove an active legacy token gets a session, a
  signed-out legacy token stays invalid, a second run is a no-op, a lost
  version record is re-adopted safely, a recorded newer version stops older
  code, and concurrent first boots record one row. A legacy-shaped local D1
  migrated by the real local Worker let an active legacy token sign in
  (`/api/me` 200) while a signed-out legacy token stayed 401.
- Sign-out is rate-limited (30 per hour per member). 264 checks (12 migration,
  112 feature, 140 smoke), including message write rate limits (the 429 message
  is not stored), the header checks, export zip parsing with multiple streamed
  media files, delete-circle checks, the static privacy page sharing its text
  with the app bundle, and the service worker bypass for `/privacy`.
- Remove a member from their profile card after a confirm. Choose **keep their
  history** or **delete their messages and moments**; their sessions, push
  subscriptions, phone, note, place and sign-in key stop at once. The seat stays
  reserved for 30 days and counts toward the six seats.
- Reserved seats appear in People with **Invite back** and **Release seat**.
  **Invite back** makes a one-time link that restores the same member, replaces
  their sign-in key and posts a system line. The link fails after one use or
  after the seat ends.
- A full circle hides the invite code, link and rotate actions and says why.
- Removal, rejoin and release use atomic claims: two concurrent requests cannot
  consume one link twice or replace a seat twice. A concurrent leave sweep also
  deletes media still stored in the shared circle.
- Rejoin links are fetched from the network first by the service worker. On a
  device still running the cached 0.9.0 shell, the new worker reloads an open
  `?rejoin` window once during activation, so the link opens the rejoin gate on
  the first try.
- Removing a member rotates the circle's realtime room. Their open socket and
  unused tickets stay in the old room and receive no further broadcasts at
  once; other events look up the current room at publish time, so a request
  that started before removal lands in the fresh room. The main app signs out
  and closes its socket, Orbit Now signs out and stops reconnecting, and
  remaining clients reconnect to the fresh room.
- Two removals on the same circle at the same time share one removal wave and
  one room rotation. A removal that lands within 50 ms after the wave released
  also joins it instead of rotating again. A ticket requested while a removal
  is in flight waits for it to finish, and a ticket minted while a wave starts
  is discarded and retried, so remaining clients reconnect only to the final
  room. Removal frames publish to the room clients occupied before the wave;
  a late join also publishes to the final room. A stalled wave expires after
  one minute so tickets and later removals recover.
- Expired seats and links are tested by backdating a reservation in the local
  D1 file: the expired link returns 404, the seat leaves the reserved list and
  the old name and seat can be used again.
- Fourth-pass checks reached 231 HTTP checks (110 feature and 121 smoke; now 264 with this pass), including react meta normalization, react rate-limit atomicity and ordering, last-leave cleanup of reserved seats and rejoin links, simultaneous removal serialization and final-room tickets, expired-wave recovery, removal socket cutoff and rotated-room isolation.

### Fixed

- **Service worker CSP test covers the Worker path**: the smoke check for
  `/sw.js` now also calls the Worker's response wrapper with `/sw.js`, which is
  the path the preview host uses, because local Wrangler serves `/sw.js` with
  the app CSP from `_headers` and hid the preview bug. A focused check fails if
  the Worker path gives `/sw.js` `default-src 'none'`. The CSP strings and
  response headers moved from `src/worker.ts` to `src/security.ts`, shared by
  the Worker and the generated `_headers` in `scripts/build.mjs`. Local build
  `f8cbf423df` passes 320 checks (12 migration, 160 feature, 148 smoke) with
  the same gzip sizes (app 49.8 kB, client total 71.1 kB, Worker 27.6 kB); not
  deployed to preview (which stays on `8b55878a5b`).
- **Service worker on the preview host**: the preview host runs the Worker
  for static files, and the plain CSP `default-src 'none'` on `/sw.js` bound
  the service worker itself, blocking its `fetch()` calls. A fresh browser
  cache stayed empty and an invite link showed the offline page. `/sw.js` now
  gets the app CSP (`src/worker.ts`), so `connect-src 'self'` lets the worker
  fill its cache; a smoke check requires that `/sw.js` carries
  `connect-src 'self'` and not `default-src 'none'`. Preview `fa17b3076c`
  passed the browser pass: the gate (dead invite fallback and **Use the code
  instead**), `/privacy` and the in-app Privacy note, Settings **Export my
  data** (zip download and "Export ready"), and the **Delete the circle**
  confirm (cancel and confirm; old session 401).
- **Privacy page on the preview host**: the preview asset layer redirects
  `/privacy.html` to `/privacy`, which is the same Worker route, so the page
  looped with 307 responses on the first preview deploy. The Worker now follows
  that same-origin redirect once (`src/privacy.ts`); a smoke check covers direct
  serve, one redirect and no loop. Preview live check on `60e9cb70c7` returned
  the static page from `/privacy` and `/privacy.html`.

### Changed

- **Polish and speed pass** (local build `dc8a877741`): the service worker
  install now reloads only the two HTML documents (`/` and `/mini`) and lets
  the HTTP cache answer or revalidate the other 13 shell URLs, which send
  `ETag` and `Cache-Control: public, max-age=0, must-revalidate`. Before,
  install reloaded all 15 URLs, so a first visit downloaded `app.js`,
  `styles.css` and `icon-192.png` a second time right after the page loaded
  them. A local server log with a fresh incognito tab on `dc8a877741` showed
  those three requests return `304 Not Modified` during install (about 245 kB
  less downloaded on that first install), and the cache still held all 15
  shell URLs; a smoke check covers the install requests. `migrate()` now reads
  `schema_migrations` directly and creates the table only when the read
  reports `no such table`, so a normal cold start makes one D1 query for
  migrations instead of two (the expiry sweep stays separate). `secure()`
  reuses the parsed request URL, so a response does not parse it again. Local
  build `dc8a877741` passes 315 checks (12 migration, 160 feature, 143 smoke)
  with the same gzip sizes; preview `dc8a877741` loaded the gate in a fresh
  incognito tab with the service worker active and all 15 shell URLs cached.
- Local build `512046680d` adds the data and trust pass and versioned schema
  migrations on top of `8af1adacf9`. Build-time gzip budgets now fail the build
  if `app.js` passes 50 kB, the client total 75 kB or the Worker 30 kB; this
  build is 49.2 kB app, 70.4 kB client total and 26.6 kB Worker gzip. The Settings footer says the
  server can read messages and media (no end-to-end encryption) and that there
  are no analytics, ads or trackers. README now says iOS web push does not show
  Reply/Open action buttons and that a lost key can be recovered by another
  member's removal and one-time rejoin link.
- Fourth performance pass (`8af1adacf9`): join, rejoin and remove fold their
  lookups, rate attempts, link/seat claims, writes and response reads into
  fewer D1 batches; remove uses `RETURNING` rows and keeps its release guarded,
  and a near-simultaneous removal joins the previous wave for 50 ms. Ticket
  minting now polls the realtime helper quickly until its route deadline
  instead of sitting out publish retries and failing; after 60 rapid sends the
  first ticket no longer returns 503 (it waited 0.92 s instead of failing at
  1.55 s) and all 10 follow-up tickets returned 200. The client defers the
  flex-gap layout probe and first jump-button measurement until after paint,
  drops duplicate pad layout writes and keeps the existing paint marks. Local
  REST medians (two runs, before → after): join 24.8 → 15.6–15.9 ms, rejoin
  25.9–26.4 → 15.3–19.8 ms, remove 26.7–28.5 → 19.5–22.0 ms. Local browser
  with 60 messages: snapshot-less paint 103.7 → 95.5 ms, warm snapshot paint
  39.3 → 32.0 ms, hydrate-to-paint 11.7 → 7.5 ms; 260 DOM nodes. App 46.4 kB
  gzip, client total 67.5 kB gzip, Worker 24.1 kB gzip. The 8x/4x aims were
  not reached.
- Performance pass: auth loads the circle in the same D1 query, rate limits use
  one guarded atomic statement (denied requests stay read-only), boot, People
  and history batch their reads, media URLs cache one HMAC per circle and week,
  and realtime publish runs after the response with ordered event groups and
  paced retries.
- Photo thumbnails resize down a shrinking source chain with Catmull-Rom,
  skip the alpha pass for JPEG and use v2 keys. Upload thumbnails run in
  `waitUntil`; the signed thumbnail route still regenerates on a miss. A local
  1280px thumbnail encode fell from 210.6 to 101.1 ms and total bytes fell about
  6%. Local upload medians: JPEG 384.5 → 173.9 ms, PNG 152.3 → 73.1 ms.
- Transcript scroll shifts reuse rows that stay in view and measure only new
  rows. A browser test on 10 shifts of 180 px added 21 rows and removed 12,
  instead of rebuilding the 13–22-row window each shift. Orbit capsules skip
  unchanged rebuilds.
- Measured local medians (before → after): message send 36.9 → 15.8 ms,
  reaction 28.9 → 11.5 ms, state 27.7 → 11.5 ms, `/api/boot` 17.4 → 9.7 ms,
  history 16.9 → 8.2 ms. Preview medians on `b636be1c3a`: boot 354 → 184 ms,
  history 418 → 175 ms, message send 809 → 285 ms, reaction 589 → 356 ms,
  state 541 → 357 ms, JPEG upload 1455 → 893 ms (noisy). The 8x/4x aims were
  not reached; gzip rose slightly (app 45.9 → 46.2 kB, shell 66.8 → 67.1 kB,
  Worker 19.6 → 20.1 kB).
- Second performance pass (`b297102a08`): cold starts check the schema and
  cleanup counts in one query, skip cleanup when nothing is expired, and skip
  schema work on health, config and media. Message, state, read, place and
  profile writes batch auth, rate limit and the guarded write into one D1 round
  trip; react uses two round trips, while ticket and upload add their helper or
  R2 call after the batch. Message actions delegate to one stream listener,
  voice audio is created on first play and the live dot pulse uses only
  transform and opacity. Preview medians (`b636be1c3a` → `b297102a08`): boot
  189.6 → 111.5 ms, history 187.5 → 106.9 ms, me 190.3 → 105.6 ms, send 298.0 →
  117.7 ms, react 385.4 → 207.0 ms, state 380.5 → 114.6 ms, read 294.0 →
  113.8 ms, ticket 231.4 → 144.2 ms, PNG upload 527.5 → 445.9 ms, JPEG upload
  608.7 → 557.7 ms (noisy), cleanup 530.9 → 445.7 ms (noisy; leave route
  unchanged). Cold preview `/api/health` on `f617e9a52f` 1.57–1.70 s → 0.50 s;
  the final build keeps that path. Local browser `orbit:stream` 6.2 → 3.3 ms,
  with no Audio objects before play. Current gzip sizes: app 46.4 kB, shell
  67.3 kB, Worker 22.3 kB. The 8x/4x aims were still not reached.
- Third performance pass (`d91f499fc0`): react toggles a reaction in one D1
  round trip with a guarded JSON update and a capped 4 kB body reader; leave
  reads session, rate limit, member count, scoped media keys and stale
  reactions in one batch, removes R2 media, then deletes rows and sweeps the
  empty circle in one batch; the signed thumbnail fallback reuses the full
  bytes it already read; the client starts `/api/boot` before reading the
  snapshot and painting. An upload body-read overlap was tried and removed
  after review: it gave no clear preview gain and read a body before auth.
  Preview medians on `d91f499fc0` (two runs; baseline `b297102a08`): react
  120.7–128.6 ms vs 207.0 ms (1.6–1.7× faster; earlier runs of this code
  119.8–122.9 ms); cleanup single-call samples 251.3 and 524.6 ms vs 445.7 ms
  (single calls are noisy; earlier runs gave 218.7–245.4 ms, median 245.4 ms,
  1.8× faster). Other routes measured 2–14% slower than the earlier baseline
  run in both runs (for example boot 114.8–126.8 ms vs 111.5 ms, send
  122.8–126.3 ms vs 117.7 ms, PNG upload 457.4–516.8 ms vs 445.9 ms), consistent
  with network drift; no other route showed a clear speedup. The cleanup
  benchmark is a last-member leave with no media attached to messages and no
  stale reactions, so media and reaction cleanup paths are covered by smoke
  checks, not timed here; its upload fixtures stay unreferenced in R2. Local
  browser on the same client code: `orbit:stream` 3.3 → 2.5 ms; `/api/boot`
  started at 43 ms and ended at 57 ms against `orbit:painted` 57.6 ms. Worker
  gzip 22.3 → 22.9 kB; app 46.4 kB and shell 67.3 kB unchanged. The 8x/4x aims
  were still not reached.
- Performance code cleanup (`eb2470aa30`): shared the atomic rate-limit upsert
  SQL and the realtime retry helper (publish no longer sleeps after its last
  retry), fixed the react JSON cap at 4 kB, dropped the redundant leave media
  filter and dead client guards, skipped the stream window lookup map on data
  rebuilds, removed the profiling-only `orbit:stream` measure, and kept all
  round trips unchanged. Local benchmark on `eb2470aa30` (one run, ticket
  skipped): boot 8.0, history 6.8, me 7.3, send 11.0, react 10.5, state 11.5,
  read 17.1, PNG upload 63.7, JPEG upload 180.7 ms; cleanup 9.8 ms. Gzip sizes
  stay app 46.4 kB, shell 67.3 kB, Worker 22.9 kB.

## [0.9.0] — 2026-12-18

First version-controlled baseline.

### Added

- Personal 16-character sign-in keys (80 random bits, stored only as a SHA-256
  hash) with per-device sessions, key rotation guarded by an explicit replace
  request, and server-side sign-out of one device.
- Version and build hash in `/api/health`, `/api/config`, `/api/boot` and the
  Settings footer.
- `bun run check`: typecheck, build, local server, rate-limit reset and all
  168 HTTP checks in one command. GitHub Actions workflow added.
- Operations note (`docs/OPERATIONS.md`), release and rollback checklist
  (`docs/RELEASE.md`) and this changelog.

### Changed

- Leaving a circle now deletes the member's R2 originals and every thumbnail,
  their moments, and their reactions on remaining messages. The last member
  leaving deletes the whole circle, its messages, media and push subscriptions.
  If two members leave at the same moment, the empty circle is still removed.
- Deleting a photo message now deletes its original and every thumbnail, not
  only the original. Media cleanup runs in chunks of 500 R2 keys before the
  database rows, so large rooms are fully cleaned and a failed delete can be
  retried.
- Per-member rate limits cover every content and account write except sign-out:
  messages, edits, deletes, answers, reactions, pins, state, place clear, read
  receipts, moments, push, leave, profile and companion cookie refresh.
- The build hash now covers Worker source files and `package.json` too, so a
  Worker-only change gets a new build.

### Fixed

- Settings no longer says "Orbit 1.0" on a 0.9 build; it shows the real version
  and build hash.
- Version labels in `package.json`, `desktop/Cargo.toml` and
  `desktop/Cargo.lock` now say 0.9.0.

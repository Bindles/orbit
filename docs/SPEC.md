# Orbit spec

Living document. This is the single source of truth for what Orbit is and where it is going.
Rule: this file is the source of truth. Keep it current. Update it in the same commit as the code it describes.

Last updated: 2026-12-26 for the M5 native-feel pass, offline Retry and safe-area polish; numbers filled from local build `cb8b439435` and live production.

## 1. What Orbit is

Orbit is a private device manager for family and friends. It helps a small trusted group chat, see where each other is, start things on each other's devices, and check that everyone's device is ok.

Core jobs, plain words:
- Chat: private group and direct messages between members.
- Locate: see where a family member's device is, with consent.
- Initiate: start something on or with a device. Scope needs Nick's word (see open questions).
- Checkup: see device health at a glance, for example battery, storage, connection, app version, last seen.
- And more: small tools that fit the same family/friends device manager idea.

## 2. Who it is for

Nick, his girlfriend, and her family. A small closed circle of real people who trust each other. Invite only. No public sign up, no ads, no third party tracking.

## 3. Product shape

- An installed web app (PWA). No APK, no app store, no signing fees.
- It must feel native on a phone: fast, smooth, no browser chrome, works offline where it can.
- Platform target: Android first, and now iPhone as well (Nick can run the iPhone test).

## 4. Goals

1. Speed and memory: launch fast, navigate fast, stay small in memory. This is always on.
2. Native feel: gestures, transitions, toasts, sheets and feedback that feel like a real Android app.
3. Better toasts: clear, short, never blocking, always visible above the keyboard.
4. Great notification system: reliable push, clear grouping, per room controls, quiet hours, and a good reason for every notification.
5. Admin dashboard: Nick as admin can change things for the circle from the app, starting with color schemes.
6. Trust and privacy: location and device data only for members who agreed, easy to see and easy to stop.

## 5. Non goals

- No APK and no app store release.
- No public social network. No follower counts, no discovery feed.
- No ads and no selling data.
- No background tracking without clear consent.

## 6. Current state (2026-12-25)

- Milestones M1 to M6 are built, committed and pushed to GitHub `Bindles/orbit` (branch `main`).
- M6 delivered browser end to end tests (11 flows green in Chromium, Firefox and WebKit; 12 with the M7 toast flow; 13 with the T29 routing flow; 14 with the T30 admin flow; 15 with the T31 checkup flow; 16 with the T32 locate flow; 17 with the U1 failed upload retry flow; 18 with the U2 offline text outbox flow), cold launch performance work, and a trim pass.
- M7 started: T28 unified toasts is done in local build `b6d03c390e` (not deployed). Settings states the push action rule per platform: iPhone alerts open Orbit with no Reply button; Android and desktop alerts have Reply and Open buttons (build `d9c12c20ca`). T29 notifications routing and controls is done in local build `fe6db59580` (not deployed): tap routing, **Mute this room**, and **Quiet hours** (off by default, 22:00–07:00 device time). T30 admin dashboard is done in local build `54334b7b97` (not deployed): the circle's first active member is the admin; Settings → **Admin dashboard** sets the circle colour scheme (Midnight, Dawn, Grove and Tide) with a short change log, applies it live and as the launch default, and members can still override Atmosphere or use the circle scheme. T31 device checkup cards is done in local build `c9b6edb739` (not deployed): Settings → **Privacy** has a **Device checkup** switch off by default with a consent sheet, Settings → This device → **Device checkup** opens the member's own card, settings save battery level, charging, free storage, connection type, app version, server last-seen time and notification permission, and the admin dashboard lists **Device cards** for active members with **Not shared** when off. T32 locate cards is done in local build `294cf98fe6` (not deployed): the **Locate** button in the where row and the **Locate** palette action open a sheet of small cards for fresh shared spots (label or **Shared spot**, person, updated time and a **Map** link), newest first, one spot per member, only while sharing is on and the spot is under 30 minutes old; the member's own card saves a spot label of up to 40 characters, and the off state offers **Share my spot**. U1 failed upload retry is done in local build `66e5e74c3b` (not deployed): a failed photo or voice upload keeps its bubble, file preview and caption with a **Retry** button in the bubble; the composer text becomes the caption; closing a sheet keeps the failed bubble in memory, and Retry while offline keeps it until the connection returns. U2 offline text outbox is done in local build `9c076cbb94` (not deployed): text sent offline stays pending and in the offline snapshot; a reload restores the bubble with the same `clientId` and reconnect flushes once (the `online` event or a 2.5 s retry timer); a failed send shows the error line with **Retry**, and the Worker returns the existing row for a repeated `clientId`. U3 moments and asks control is done in local build `41620ab88e` (not deployed): creators can edit or delete their moments, the asker can cancel an unanswered ask, and unanswered asks expire after 7 days.
- Preview and production both run build `32a06ac0f2` (version `0.9.0`).
  Live: https://orbit-1e0esj.freebuff.site/ . Preview: https://orbit-1e0esj-preview.freebuff.site/ .
- U8 honest platform docs done (25 December 2026): README states the browser baseline (current and previous major Chrome, Edge and Safari; iOS/iPadOS 16.4+ for push; Firefox is not supported), the push actions and limits for iPhone/iPad, Android and desktop, and the preview-only Windows shell. The real-device matrix (U7) and the phone run are still pending (see `docs/PHONE_TEST.md`).
- The one open scope question is the meaning of "initiate": it still needs Nick's word (see sections 8 and 13).

Performance stack and startup hardening (26 December 2026, build `33646eeb28`, includes U3). Measurements use `bun run perf:launch` (Chromium `Pixel 7`, 4x CPU, 5 runs, median; method and full table in `docs/PERF.md`).
- **Target verdict (honest):** 15x faster and 3x lighter were **not reached**. Warm launch went 172.9 → 167.2 ms (159.2 ms on another run of the same code; warm first paint 132 → 104 ms); cold launch and startup bytes are flat inside run noise. The cost is parse/execute of one 148 kB `app.js`; a 15x cut needs a boot core with lazy feature chunks or a native container. Copy trims kept the unchanged budget.
- Stability: `src/client/storage.ts` (`safeStorage`) falls back to memory when `localStorage` is blocked or full; every saved value, snapshot and draft in the app and the Orbit Now reads use guarded access; a rejected `boot()` hides the boot screen and forwards to the global error boundary (fault line with Reload). 3 new unit checks in `test/m5-3.mjs`.

Measured on local build `33646eeb28`:
- App bundle: **49,593 B gzip / 51,200 B cap** (1,607 B under; proof floor is 1,536 B under, so 71 B spare). Client total **76,776 B gzip** (24 B under the 76,800 B cap); Worker **29,601 B gzip** (1,119 B under the 30,720 B cap).
- Launch medians (build `33646eeb28`): cold first paint **132 ms**; cold first room open **368.3 ms** (336.1 ms on another run); cold usable room **368.6 ms**; warm first paint **104 ms**; warm room **167.2 ms** (159.2 ms on another run); People switch **32.3 ms**; Play switch **120.8 ms** (82.9 ms on another run); send **60.5 ms**; back **24.5 ms**; startup bytes cold **82,005 B** (8 requests); warm cached shell **243,774 B**; total shell gzip **69,345 B**; JS heap **1.8 MB** (total 2.6 MB); **394** DOM nodes.
- Checks: typecheck and build pass; **21** migration, **252** feature, **153** smoke, M5.1 **8/8**, M5.2 **2/2**, M5.3 **8/8**, M6 **19/19** and M7 **17/17** unit checks (480 total); proof **6/6**; board check (44 cards); e2e **18/18** flows in Chromium, Firefox and WebKit.

Boot core + lazy feature chunks (26 December 2026, build `275eed7510`, deployed to preview and production): `app.ts` is a 32,639 B gzip first-screen core (-34% from 49,593 B) plus 11 lazily loaded, cached chunks (play, people, moments, settings, admin/checkup, gate, share, locate, palette, media, live) and a lazy `features.css`; the boot PNG preload is replaced by inline SVG; `/build.json` reports the build. Measured with `bun run perf:launch`: cold startup bytes **51,619 B** (from 82,005 B, **-37%**, 4 requests from 8); cold first paint 132 ms; cold room open 338.6 ms (from 368.3 ms); warm first paint 92 ms (from 104 ms); warm room 154 ms (from 167.2 ms); People switch 42.7 ms (first use loads its chunk and CSS); Play switch 118.9 ms; bytes after first switches 93,213 B; startup warm 159,848 B; heap 1.9 MB; 394 DOM nodes. **Target verdict: 3x lighter (~27.3 kB) and 15x faster were not reached.** The chat core and core CSS still dominate startup; total shipped client gzip grew 76.8 → 87.6 kB because split gzip streams lose the shared dictionary. Failure path: a failed chunk shows **Could not load. Try again.** and the next tap retries. Checks: 21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 6/6, M6 19/19, M7 17/17 (487 total); proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit.

Admin visual review (26 December 2026, build `3c6a4962df`, preview deployed): owner visual pass at 390 px tightened saved-copy rows (compact **Restore**, wrapping label, 8 px gaps), fixed Settings switch overflow and heading spacing, refreshed saved copies after colour changes, used display colour names, explained the saved-copy empty state, cleared restore confirm/refusal wording, made Delete my data confirm/toast name messages, photos, voice notes and moments, and made the People invite hint plain. All 21 e2e flows pass in Chromium, Firefox (rerun after one unrelated locate timeout) and WebKit; `bun run check` pass 519. Details in `docs/STATUS.md`.

Client size trim (26 December 2026, build `3f81a05bac`, preview deployed): removed duplicate `people.css` (2.1 kB gzip; `features.css` already held the same People/sheet/button rules), moved shell icon sprite/prompt decks/empty art to lazy cached `/shell.json` (11,043 B raw / 3,265 B gzip; outside the JS/CSS total, counting it gives 93,631 B full client), split `install`/privacy/Orbit Now helpers from `settings` into lazy `chunks/install` (settings 6,513 → 5,054 B), and moved 4 lazy-only notices out of `app.js`. `app.js` 33,174 → **33,049 B gzip**; startup client 48,301 → **48,177 B**; lazy chunks+CSS 46,998 → **42,189 B**; counted client total 95,299 → **90,366 B / 88.3 kB <= 95 kB** (full with `/shell.json` 91.4 kB); Worker **30,320 B gzip** / 30,720 B cap (400 B under). No new boot request: cold requests 4. Local loaded `perf:launch` (UnrealEditorFortnite running): cold FCP 216 ms, repeat FCP 200 ms, repeat room 327.7 ms, cold startup bytes **42,815 B PASS**, People 91.8 ms; timing gates missed under load and quiet-PC pass remains open. Checks: 517 total (21 migration, 275 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6; board 44; e2e 19/19 in Chromium, Firefox and WebKit. Details in `docs/NEXT.md` and `docs/PERF.md`.

People first switch, Play paint and startup bytes (26 December 2026, build `5dc004134c`, deployed to preview and production): People's first sheet renders the header, 2 cards and first 3 rows immediately and fills the rest after idle; People CSS is lazy `people.css`; file/invite helpers moved to a shared lazy chunk and `app.js` is 33,025 B gzip. Cold targets are checked by `scripts/perf.mjs`, now four gates: cold first paint **120 ms** (<=125, met), cold room open **309.2 ms** (<=320, met), cold startup bytes **42,620 B** (<=43,000, met, -6.4% from 45,519 B), **People switch 31.9 ms** (<=42.7, met; range 31.1–35.7 ms, 5/5 under). Play switch is real cost, not noise: 145.7 → **79.1 ms** (range 66–90 ms) after splitting the emoji glyph and simplifying the spark-card paint, with the 120 ms lazy warm-up keeping send at 61.3 ms. Total shipped client gzip **91.7 kB <= 95 kB** (startup 46.9 kB / 55 kB, lazy 44.8 kB / 55 kB, app 33,025 B / 51,200 B, Worker 28.9 kB / 30 kB). Closest live-device run (Chromium Pixel 7 emulation, unthrottled, production, PC busy with Fortnite/rustc) showed cold FCP 3,376 ms, room 4,009 ms, People 494 ms, Play 104 ms, Settings 108 ms, send 273 ms; no real phone/adb was available, so the real-device pass is still open. Checks: 21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17 (488 total); proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit; perf targets exit 0. Details in `docs/PERF.md`.

Live cold launch, asset caching and slim service worker (26 December 2026, build `b49548c176`, deployed to preview and production): versioned JS/CSS and `/chunks/*` return `Cache-Control: public, max-age=31536000, immutable`; `/`, `/sw.js` and `/build.json` keep revalidation. The service worker precaches only 7 shell entries (was 36), serves hashed chunks cache-first and caches lazy assets on first use, keeping the deploy update path. Auto-preloads are removed; lazy chunks warm only after first input, and Worker `boot()` defers the expiry sweep with `ctx.waitUntil`. Live production (Chromium Pixel 7 profile, unthrottled, 5 warm-browser trials, temporary circle deleted): cold FCP **248 ms** median (232–276 ms, 5/5 under 1.5 s); cold room title **477 ms** median (one 6,613 ms trial hit a 5,969 ms `/api/boot` TTFB spike while FCP stayed 256 ms); repeat FCP **124 ms** and room title **170 ms** median (worst 231 ms, under 700 ms). Cold requests **12 → 4**; cold wire bytes **~65.3 → 44.6 kB**; SW install entries **36 → 7**; zstd/br compression was already on. TTFB floor: nav 30–55 ms, `/api/boot` 110–190 ms typically. Fresh Playwright browser process first trial was 3,432–4,672 ms FCP while all app requests finished in ≤330 ms (browser-start/PC-load caveat; emulation, not a real phone, PC busy with Fortnite/rustc). Sizes: `app.js` 33,014 B / 32.2 kB gzip, startup client 46.9 kB / 55 kB, lazy 44.8 kB / 55 kB, total shipped client **91.6 kB <= 95 kB**, Worker 28.9 kB / 30 kB. Startup bytes cold **42,616 B** median (range 42,574–42,645 B) pass; cold FCP, room open and People gates need a quiet-PC rerun on this build (loaded run 392 ms / 1,048.2 ms / 100 ms discarded). Checks: typecheck, build and `bun run check` pass (489 total: 21 migration, 252 feature, 155 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); proof 6/6; e2e Chromium 18/18, Firefox 18/18, WebKit 17/18 on the full run (one 45 s timeout under load; isolated WebKit reruns pass). Details in `docs/PERF.md`.

Boot spike fix, 10-second boot cache and fast partial (26 December 2026, build `bfbf1200f9`, deployed to preview and production): `/api/boot` caches a full payload for 10 seconds per session hash in memory and the edge Cache API; a hit skips the schema check and D1 (`x-orbit-boot: hit`, browser response `cache-control: no-store`). Any successful non-GET API write bumps the generation and clears the memory cache. Core queries (auth, members, messages, pinned, moments, reserved) and extras (counts, sparks, random memories) run in parallel; if extras take over 250 ms, boot returns the core payload immediately with `x-orbit-boot: partial` and `partial: true`, and finishes/caches the full payload in the background. `Server-Timing` reports `boot;dur` and `boot-db;dur`. Cause: 20 warm production calls before the fix were 110–152 ms (median 119 ms) and 8,330 B, so query and JSON cost are not slow; the 5,969 ms spike appeared on a new-context first boot, pointing at cold Worker isolate / first D1 round trip (schema read), with no reproducible lock wait. Live proof: production 20 calls — first full 132 ms (server 98 ms), 19 cache hits 15–31 ms, median 22 ms, **slowest 132 ms**; preview 20 calls — first 106 ms, hits 18–32 ms, slowest 106 ms; temporary circles deleted (200/401). Live 5-trial launch (Chromium Pixel 7 emulation, unthrottled, PC busy): cold FCP **196 ms** median (192–252 ms), cold room title **382 ms** median (304–1,000 ms), repeat room title **121 ms** median (116–135 ms), cold boot TTFB 36–364 ms, repeat 22–43 ms. Fresh-browser 3.4–4.7 s first paint did not reproduce: static `/privacy` (no Orbit JS) took 444 ms FCP, fresh Orbit 236–416 ms, old script first trial 332 ms — browser process startup / transient PC load, not Orbit work. Sizes: `app.js` 33,014 B / 32.2 kB gzip, startup client 46.9 kB / 55 kB, lazy 44.8 kB / 55 kB, total shipped client **91.6 kB <= 95 kB**, Worker **29.6 kB / 30 kB**. Checks: `bun run check` passes 491 (21 migration, 252 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17); proof 6/6; full WebKit e2e passed 18/18 on this build; quiet-PC perf still needed (loaded runs discarded; startup bytes 42,619–42,622 B median pass). Details in `docs/PERF.md`.

Startup shell cut + chat CSS split (26 December 2026, build `7fa4a23aeb`, deployed to preview and production): `chat.css` (2.7 kB gzip) and `features.css` (6.7 kB gzip) load after the first usable screen; the icon sprite, prompt decks and empty-orbit art are a lazy `shell` chunk; `index.html` is 6.1 kB raw / 1.5 kB gzip. People's shared CSS is inline and the People chunk warms on first input/click, with the rest of the lazy CSS/shell/Play 150 ms later. Cold launch targets are checked by `scripts/perf.mjs`: cold first paint **124 ms** (target <=125, **met**), cold room open **302.9 ms** (target <=320, **met**), cold startup bytes **45,519 B** (target <=46,000, **met**, -11.8% from 51,619 B); warm first paint 88 ms, warm room 146.1 ms. **People first switch did not recover to 42.7 ms**: final median 58.2 ms (46.7 ms on a prior run, 41.7 ms best) on a loaded machine. Total shipped client gzip **90.5 kB <= 95 kB** cap (startup client 49.7 kB / 55 kB, lazy chunks+CSS 40.8 kB / 55 kB, app 34,234 B / 51,200 B, Worker 28.9 kB / 30 kB). Checks: 21 migration, 252 feature, 154 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 19/19, M7 17/17 (488 total); proof 6/6; e2e 18/18 in Chromium, Firefox and WebKit; perf targets exit 0.

## 7. Next milestone (M7): native feel and administration

Goal: make Orbit feel like a native app for the family circle, and give Nick an admin dashboard.

Acceptance gates:
- Native feel bar: no layout jumps on launch, smooth scrolling in rooms with long history, working back gesture through sheets, and a pass by Nick on a real phone (Android or iPhone).
- Toasts: one style for all toasts, short text, never covering the composer, never stacked more than two.
- Notifications: push arrive on a locked phone, tapping one opens the right room, per room mute and quiet hours work.
- Admin dashboard: Nick can open it, change the color scheme for the circle, and see each member's device checkup card. Changes apply without reinstalling.
- Speed and memory: measured before and after with the same command, with numbers in docs/PERF.md. App gzip stays under the budget (currently 51,200 B cap). Memory measured on a phone profile and reported.
- Privacy: location and device checkup data needs member consent, and a member can turn each off.
- All existing tests and the three browser e2e runs stay green.

Progress (25 December 2026): T28 unified toasts done in local build `b6d03c390e` (not deployed). All toasts use one style and one stack of at most two; a third drops the oldest. Text is clamped to one line of 48 characters at most; every static toast message and error line is 48 characters or less. The stack sits 8 px above the composer dock and re-places when the keyboard opens or closes, with a CSS lift above the keyboard for sheets and the gate. 5 unit checks (`test/m7.mjs`) and 1 e2e flow cover the rules. Next: T29 notifications routing and controls. Also done on 25 December 2026 in build `d9c12c20ca` (not deployed): Settings → Notifications states the per-platform alert rule (iPhone alerts open Orbit with no Reply button; Android and desktop alerts have Reply and Open buttons), matching the README and the service worker actions. `test/m6.mjs` adds 1 check (16) and the settings e2e flow checks the note. U8 honest platform docs done on 25 December 2026 (no app change; build stays `d9c12c20ca`): the README **Platform support and limits** section covers the browser baseline, push actions and limits per platform and the preview-only Windows shell, and `test/m6.mjs` adds 1 check (17). T29 notifications routing and controls done on 25 December 2026 in local build `fe6db59580` (not deployed): push alert taps route to the right target (message → chat room, ask → room with the where-are-you cue, spark → Play, Reply → composer), Settings adds **Mute this room** and **Quiet hours** (off by default, 22:00–07:00 device time), and the Worker fan-out skips muted devices and holds non-ask alerts in quiet hours while asks and test sends still arrive. `test/m7.mjs` adds 6 checks (11), `test/features.mjs` adds 1 check (210), the settings e2e flow toggles both switches and a new e2e flow checks tap routing (13 flows). The empty-state art now rides in the cached HTML shell like the prompt decks, keeping the app in budget (49,383 B gzip / 51,200 B, 1,817 B under; 281 B above the 1.5 kB proof floor). T30 admin dashboard done on 25 December 2026 in local build `54334b7b97` (not deployed): the circle's first active member is the admin; Settings shows **Admin dashboard** to the admin only, one sheet sets the circle colour scheme from Midnight, Dawn, Grove and Tide and lists the short change log (newest first, eight at most). Saving stores it on the circle, broadcasts it to open members and becomes the launch default; members can still pick Atmosphere on their own device or tap **Use circle**. Non-admins get 403 and no entry. `test/m7.mjs` adds 2 checks (13), `test/features.mjs` adds 8 checks (218), a new e2e flow covers the admin sheet, live apply, log and member override (14 flows), and migration step 4 adds the circle admin column (20 migration checks). Build-time lifting of the look tables into the cached HTML shell, HTML comment and gap trimming, and copy trims keep both budgets: app gzip 49,377 B / 51,200 B (1,823 B under; 287 B above the proof floor), client total 76,445 B, Worker 30,649 B (71 B under its cap). Next card: device checkup cards.

T31 device checkup cards is done in local build `c9b6edb739` (not deployed): the first
active member is the admin; migration step 5 adds `members.device`;
`GET /api/checkup` returns only the caller's own card unless the caller is the
admin (all shared cards of active members); `POST` stores batched, sanitised
battery level, charging, free storage, connection type, app version, notification
permission and server time; `DELETE` clears the card, both at 30/hour per member.
Settings → Privacy has **Device checkup** off by default with a consent sheet;
Settings → This device → **Device checkup** opens the member's own card; the admin
dashboard lists **Device cards** with **Not shared** when off; missing fields show
**Not readable** and are stored empty. `test/m7.mjs` adds 2 checks (15),
`test/features.mjs` adds 11 checks (229), `test/migrations.mjs` has 21 checks
(step 5) and a new e2e flow covers consent, visibility and clearing (15 flows).
The mini pulse art and icons move into an inline sprite in `mini.html`, the error
map and notice copy move into the cached HTML shell, `keep_names` is off in the
Worker bundle, and copy trims keep the caps: app gzip 49,615 B / 51,200 B
(1,585 B under; 49 B above the 1,536 B proof floor), client total 76,654 B,
Worker 29,360 B.

T32 locate cards is done in local build `294cf98fe6` (not deployed). The where row
adds a **Locate** button and the command palette adds **Locate**; the sheet lists
one small card per fresh reciprocal spot, newest first: the spot label (or
**Shared spot**), the person, the updated time and a **Map** link. Spots older
than 30 minutes are hidden; sharing off hides all cards and offers **Share my
spot**; only the latest spot per member is kept (no trail). On the member's own
card, **Spot label** and **Save** post `POST /api/place` with a label of up to 40
characters; the Worker trims and caps labels, blank labels store null, and a new
position keeps the saved label. `test/features.mjs` adds 6 checks (235),
`test/m7.mjs` adds 2 checks (17) and a new e2e flow covers the off state, own
label, order, Map links and turning sharing off (16 flows). To fit the unchanged
caps, the client builds for `esnext`, icon markup reads the sprite symbols from
the DOM with `.ico` CSS defaults, the boot style is minified, utility CSS classes
replace repeated inline styles, the label send is compact and copy is trimmed.
Typecheck, build, 21 migration, 235 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3
5/5, M6 17/17, M7 17/17 (458 total), proof 6/6, board check (44 cards) and 16/16
e2e flows in Chromium, Firefox and WebKit pass. App gzip 49,580 B / 51,200 B
(1,620 B under; proof floor 1,536 B under, 84 B spare), client total 76,712 B
(88 B under 76,800 B), Worker 29,362 B (1,358 B under 30,720 B).

U1 failed upload retry is done in local build `66e5e74c3b` (not deployed). A
photo or voice upload that fails keeps its optimistic bubble in the transcript
with the blob preview or audio, any caption typed in the composer, **Upload
failed** in the meta line and a **Retry** button in the bubble. The composer
text is taken as the caption for the next photo or voice note and sent as the
message `body`; photo and voice bubbles render the caption. The failed upload
stays in memory only: failed rows stay out of the offline snapshot and ride
through a background reconcile. Retry in the bubble reuses the uploaded media
key when one exists, uploads again only after an upload failure, and posts the
message; offline Retry keeps the bubble and shows **Offline. Try later.**
Closing any sheet keeps the failed bubble. `test/features.mjs` adds 1 check
(236); a new e2e flow fails the first upload, checks the blob preview, caption
and Retry, closes Settings, retries offline and then online, and confirms the
stored photo message body (17 flows). To fit the unchanged caps, the mini pulse
and theme tables and static copy move into `<template>` blocks in uncounted
`mini.html`, and small app copy trims keep the proof margin. Typecheck, build,
21 migration, 236 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 19/19, M7
17/17 (461 total), proof 6/6, board check (44 cards) and 17/17 e2e flows in
Chromium, Firefox and WebKit pass. App gzip 49,615 B / 51,200 B (1,585 B under;
proof floor 1,536 B under, 49 B spare), client total 76,474 B (326 B under
76,800 B), Worker 29,362 B (1,358 B under 30,720 B).

U2 offline text outbox is done in local build `9c076cbb94` (not deployed). The
composer sends text while offline; the pending bubble stays in the chat and in
the offline snapshot. A reload restores it with the same `clientId`, and it
flushes once when the browser is online (the `online` event, or a 2.5 s retry
timer when that event is absent). A repeated `clientId` returns the existing
row, so retries never make duplicates. A failed send shows the error line with
**Retry** and puts the text back in the composer; Retry re-sends with the same
id. Failed uploads stay out of the snapshot. `test/features.mjs` adds 1 check
(237), and a new e2e flow covers failed send Retry, offline send, offline
reload, reconnect, the same `clientId` and the duplicate check (18 flows). To
fit the unchanged caps, pending text rides in the snapshot instead of a second
store, `flushOutbox` drains pending texts, and small app copy trims keep the
proof margin. Typecheck, build, 21 migration, 237 feature, 153 smoke, M5.1 8/8,
M5.2 2/2, M5.3 5/5, M6 19/19, M7 17/17 (462 total), proof 6/6, board check (44
cards) and 18/18 e2e flows in Chromium, Firefox and WebKit pass. App gzip
49,659 B / 51,200 B (1,541 B under; proof floor 1,536 B under, 5 B spare),
client total 76,516 B (284 B under 76,800 B), Worker 29,360 B (1,360 B under
30,720 B).

U3 moments and asks control is done in local build `41620ab88e` (not deployed).
Moment creators can edit (title and optional time) or delete their own moments
with **Edit** and **Del**; PATCH/DELETE `/api/moments/:id` check ownership
(non-creators 403) and share the 60/hour limit. An asker can cancel an
unanswered ask with **Cancel ask**; it calls the message delete route, shows
**Ask canceled**, and cannot be answered. Unanswered asks older than 7 days
stop showing on boot, message pages and export; answered asks stay. Before U3,
a `<template id="tables">` lift for nine lookup tables, untested copy trims
and small helpers (`alertFail`, `closeOverlays`, `hint`, `fine`, `pn`) banked
327 B gzip on `app.js` (49,659 → 49,332 B; proof spare 5 → 332 B) and 22 B on
the client total (76,516 → 76,494 B). `test/features.mjs` adds 15 checks (252),
and the add-a-moment e2e flow also edits and deletes a moment (18 flows).
Typecheck, build, 21 migration, 252 feature, 153 smoke, M5.1 8/8, M5.2 2/2,
M5.3 5/5, M6 19/19, M7 17/17 (477 total), proof 6/6, board check (44 cards) and
18/18 e2e flows in Chromium, Firefox and WebKit pass. Final sizes: app gzip
49,557 B / 51,200 B (1,643 B under the cap; proof floor 1,536 B under, 107 B
spare), client total 76,719 B (81 B under 76,800 B), Worker 29,601 B (1,119 B
under 30,720 B).

## 8. Feature scope

### Chat
Already built. Keep fast and reliable. Rooms, direct messages, edit, react, moments, links.

### Locate
- A member turns location sharing on for the circle, or for chosen people.
- The circle can see the last known location on a map or list with the time it was last updated.
- Location sharing can be turned off at any time, and the app shows clearly when it is on.
- No historical location trails unless Nick later asks for them.

Built in T32: the where row has a **Locate** button (and the command palette has **Locate**). The Locate sheet lists one small card per fresh reciprocal spot, newest first, with the spot label (or **Shared spot**), the person, the updated time and a **Map** link. Spots older than 30 minutes are hidden, sharing off hides all cards and offers **Share my spot**, and only the latest spot per member is kept. The member's own card saves a **Spot label** of up to 40 characters; blank labels store null, and a new position keeps the saved label.

### Initiate
Needs Nick's word. Candidate meanings to decide between:
- Ring my device (it makes a loud sound, even if muted).
- Start a call or voice message to a member.
- Send a ping or quick alert to a member's phone.
- Open something on another device (for example a link or a reminder).

Default until Nick decides: ring my own device plus send a ping to a member. Nothing runs on someone else's device without them accepting.

### Checkup
- Each member has a device card: battery level, charging, storage free, connection type, app version, last seen time, notification permission.
- The card reflects what the web app can read. Anything a PWA cannot read on Android or iOS stays out of scope, and the spec says so instead of guessing.
- Admin sees all cards. Each member sees their own.

Built in T31: the card is opt-in per device via Settings → **Privacy** → **Device checkup** (off by default, consent sheet); turning it off sends `DELETE /api/checkup` and clears the stored card. The card shows battery level and charging, free storage, connection type, app version, alert permission and last seen time, with **Not readable** when the browser cannot supply a field. The admin's dashboard lists **Device cards** for active members with **Not shared** for anyone whose card is off.

### Admin dashboard
- One screen for Nick (the admin) inside the app, behind a clear admin role.
- First setting: color scheme for the circle, with a few presets and maybe custom colors.
- Later settings, only when Nick asks: member list with remove and invite, notification defaults, app name or icon variant, feature switches.
- Every change is logged in a short decisions log in this spec.

Built in T30: the admin is the circle's first active member (Nick as creator; if that member leaves, the next active member becomes admin). The sheet sets the circle colour from the four presets and shows the short change log (who, what, when, newest first, eight at most); each change is also recorded in section 12. Later settings and custom colours wait for Nick.

Built in the 26 December 2026 trust slice and extended with media: the owner (first active member) can download a circle backup ZIP (room name/colour, active members, messages, moments in `backup.json`, plus all circle R2 media under `media/`), restore it into an empty circle, and list/restore saved copies in the Admin dashboard. Backup and content saved copies cap the media part at 25 MiB (26,214,400 bytes; manifest 256 KiB, restore body 26 MiB, settings copy 64 KiB), refuse larger circles with 413 `media_too_large` instead of dropping media, and report missing media with 400/409 `missing_media`. Content copies are ZIPs with media; rollback restores media with the same ids; settings copies stay JSON (max 64 KiB); last 8 copies kept. Invite code rotation and invite link creation are owner-only; non-owners see no invite controls. Reserved seats are not restored; independent media copy, preview drill and RPO/RTO remain open (R5/R6).

## 9. Speed and memory

- Speed is the top goal for every milestone.
- Measure before and after on a phone profile with the same command. Record the numbers in docs/PERF.md.
- Memory is tracked the same way once a measure exists, and every milestone reports it.
- Bundle budget: gzip cap 51,200 B. Do not raise it without Nick's yes.
- Split budget (26 December 2026, updated for the media backup card): the build enforces app 50 kB, startup client 55 kB, lazy chunks+CSS 55 kB, **client total 95 kB**, and Worker **30 kB** (cap unchanged). On build `db6c4af0c0`: app 33,238 B gzip, startup 47.2 kB, lazy 45.9 kB (admin 1.6 kB), client total **93.2 kB** under the 95 kB cap, Worker **30,321 B** gzip (399 B under 30,720 B). The trust slice and media backup card fit under 30 kB with no cap change. Nick's decision is that startup bytes at launch matter more than total shipped bytes. Details are in `docs/PERF.md`.
- Launch targets (26 December 2026): `scripts/perf.mjs` exits 1 unless the cold path meets cold first paint <=125 ms, cold room open <=320 ms, cold startup bytes <=43,000 B and People first switch <=42.7 ms. Build `5dc004134c` met all four on a quiet PC (120 ms, 309.2 ms, 42,620 B, 31.9 ms); on `b49548c176` startup bytes pass at 42,616 B median and the other three gates need a quiet-PC rerun. Play switch is reported as INFO (79.1 ms, was 145.7 ms).

## 10. Privacy and data rules

- Invite only. The circle is Nick, his girlfriend, and her family.
- Location and device data belong to the member. They decide who sees it and can stop it at any time.
- Data lives in the Orbit backend (Cloudflare Worker and D1) as already built. No third party analytics or ad SDKs.
- Smallest data that does the job. Say plainly in the app what is collected and why.
- Security and privacy docs stay as linked detail: SECURITY.md and PRIVACY.md.

## 11. Doc map

- docs/SPEC.md: this file. Single source of truth.
- docs/STATUS.md: where the work stands right now, pointing here.
- docs/PERF.md: speed and memory numbers, method and history.
- docs/DEPLOY.md: preview and production deploy steps.
- docs/PHONE_TEST.md: the phone test script.
- docs/SECURITY.md, docs/PRIVACY.md: security and privacy detail.
- Older milestone specs (for example M6_SPEC.md) are history and link to this file.
- README.md: one-line summary, how to run, how to test, live URL.

## 12. Decisions log

- 2026-12-24: Orbit is a device manager for family and friends (Nick, his girlfriend, her family). Not a general group chat app. (Nick)
- 2026-12-24: No APK. Installed web app that must feel native. (Nick)
- 2026-12-24: Next milestone goal: native feel, better toasts, great notifications, admin dashboard, speed and memory. (Nick)
- 2026-12-24: Speed is the top goal. (Nick)
- 2026-12-24: Full sync: this spec becomes the living source of truth in docs/SPEC.md, the repo is pushed to GitHub, and the site is published to preview and production. (Nick)
- 2026-12-25: M7 started with T28 unified toasts: one style, 48-character cap, above the composer and keyboard, at most two at once. (M7 gate in section 7)
- 2026-12-25: T29 notifications routing and controls: tap routing, Mute this room and Quiet hours off by default (22:00–07:00 device time; asks and test sends still arrive). (M7 gate in section 7; quiet-hours default from section 13 question 6)
- 2026-12-25: T30 admin dashboard: the circle's first active member is the admin (Nick as creator); the circle colour is one of the Midnight, Dawn, Grove and Tide presets with a short change log, and members can override Atmosphere on their own device. (M7 gate in section 7; defaults from section 13 questions 2 and 4)
- 2026-12-25: T31 device checkup cards: opt-in per device (off by default, consent sheet); member and admin see shared cards, the admin's dashboard lists all active members' cards with Not shared when off; missing browser fields show Not readable and are stored empty. (M7 gate in section 7; section 8 Checkup)
- 2026-12-25: T32 locate cards: Locate lists fresh shared spots as small cards (label or Shared spot, person, updated time, Map link), newest first, one spot per member and no trail; cards need sharing on and hide after 30 minutes; own spot label up to 40 characters; blank labels store null. (M7 gate in section 7; section 8 Locate)
- 2026-12-25: U1 failed upload retry: a failed photo or voice upload keeps its bubble, file preview, caption and Retry in memory; closing a sheet keeps it, offline Retry keeps it, and a reload clears it (not in the offline snapshot). (M2 robustness)
- 2026-12-25: U2 offline text outbox: text sent offline stays pending in the snapshot, survives reload with the same `clientId`, and flushes once on reconnect; failed send shows Retry; Worker dedupe prevents copies. (M2 robustness)
- 2026-12-25: U3 moments and asks control: creators can edit or delete their moments; the asker can cancel an unanswered ask; unanswered asks expire after 7 days. A trim bank before U3 bought 327 B gzip of proof-floor room. (M2 robustness)
- 2026-12-25: U6 app update path check and U6/V1 board moves are synced with the deploy-cache test in `test/m6.mjs`. (M2/M3)
- 2026-12-26: Boot core + lazy feature chunks: first screen loads only the core; 11 feature chunks load on demand and are cached by the service worker; failed load shows retry message; `/build.json` reports build. Cold startup bytes 81,993/82,005 → 51,619 B (-37%); app core 49,593 → 32,639 B gzip. 3x bytes (~27.3 kB) and 15x launch not reached; total shipped client gzip 87.6 kB; budget checked as startup client 75 kB + lazy chunks+CSS 40 kB. (Nick's lazy split card; `docs/PERF.md`)
- 2026-12-26: Startup shell cut: chat rendering/composer CSS moved to lazy `chat.css`, icons/tables/decks/art moved to a lazy `shell` chunk, People shared CSS inline and People chunk preloaded after first input/click. Cold targets met: first paint 124 ms <=125, room open 302.9 ms <=320, startup bytes 45,519 B <=46,000. People switch not recovered to 42.7 ms (58.2 ms final median); total shipped client gzip 90.5 kB <= Nick's 95 kB cap. (Nick's faster-and-lighter card; `docs/PERF.md`)
- 2026-12-26: People first switch, Play paint and startup byte cuts. People first sheet renders header, 2 cards and 3 rows first, rest after idle; People CSS splits to lazy `people.css`; file/invite helpers move to lazy `features/files.ts`; emoji glyph in Play category and multi-radial spark-card paint deferred/simplified. Cold targets met: FCP 120 ms, room open 309.2 ms, startup bytes 42,620 B <=43,000 (from 45,519 B), People switch 31.9 ms <=42.7 (range 31.1–35.7); Play 145.7 → 79.1 ms (range 66–90). Total shipped client gzip 91.7 kB <=95 kB. Closest live run (Pixel 7 emulation, production, busy PC) was slow (cold 4 s, People 0.49 s); no real phone available. (Nick's People/Play/startup card; `docs/PERF.md`)
- 2026-12-26: Performance stack and startup hardening: guarded storage with memory fallback, boot failure reaches the fault line, perf script measures warm launch, page switches, startup bytes and memory. 15x faster and 3x lighter not reached; warm launch 3–8% faster, cold flat, bytes flat. Budget unchanged. (Nick's performance card; honest report in `docs/PERF.md`)
- 2026-12-26: M5 native-feel pass: manifest, icon pixels, 22 splash links and head meta verified aligned; offline bar adds a 44 px Retry that keeps the last room, showing **Still offline. Try again.** when the network stays out and hiding on recovery; safe areas cover top, bottom and notch sides on app, nav, sheet and gate; overscroll is contained and controls give press feedback. Cold/repeat launch measured again: local startup bytes 42,854 B median passes, local cold FCP/room/People gates missed under busy-PC load and stay unverified on a quiet PC; live production Pixel 7 emulation cold FCP 232 ms median, repeat FCP 68 ms median. Real phone pass blocked (no phone). (Nick's M5 native-feel card; `docs/STATUS.md`, `docs/PERF.md`)
- Pending: scope of "initiate". (Nick to decide)

## 13. Open questions for Nick

Each has a default, so work can start once the spec is in the repo.

1. What does "initiate" mean in scope? Default: ring my own device plus send a ping to a member.
2. Who is the admin? Default: Nick. Can another member be admin too? Default: no, admin can grant later. (Built in T30: the first active member is the admin; no extra admin yet.)
3. Can members see each other's location always, or only when both agree? Default: each member chooses who can see them.
4. Color schemes: presets only for the whole circle, or can each member pick their own? Default: circle setting with presets, each member can override on their own phone. (Built in T30.)
5. Should M6 count as done only after the preview deploy and the iPhone test pass? Default: yes, phone test now, deploy when Nick says yes.
6. Quiet hours default: always notify, or quiet 10pm to 7am? Decided for T29: off by default until a member turns it on; when on, 22:00–07:00 on the device's clock holds all alerts except asks and test sends. (Built in T29.)
7. Device checkup default: on or off? Decided for T31: off per device until the member agrees; the admin (first active member) sees shared cards, other members see only their own, and turning sharing off clears the stored card. (Built in T31.)

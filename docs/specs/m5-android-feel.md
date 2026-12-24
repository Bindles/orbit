# M5 Android feel spec (Orbit 1.2)

> History. The living spec is [docs/SPEC.md](../SPEC.md).

Status: 24 December 2026. Planned after 1.0. Cards T15–T19 in
[ROADMAP.md](../../ROADMAP.md), tracked in [BOARD.md](../../BOARD.md). T15–T19
done in local build `f7a60f52c9` (T15 `08e9daa660`, T16 `8a73549331`, T17
`526668c682`, T18 `86d8a3e682`, T19 `f7a60f52c9`); not committed or deployed.
Nick's Android phone acceptance and the preview deploy are pending. Next
milestone is M6 — Native fallback decision (T20).
Owner choices decided 24 December 2026: bottom navigation yes; keep the 50 kB
app budget and trim; offline stays read-only in M5 (queued sends wait for U2);
native fallback triggers on a failed acceptance bar or any main screen over one
second.

## Problem and who it is for

Orbit already installs from Chrome on Android as a web app (PWA) and uses Web
Push, app shortcuts, a share target and an offline shell. On a phone it still
shows some web edges: splash and launch details can feel generic, the back
button does not always return to the previous view, touch feedback and
selection do not feel like an Android app, there is no clear offline state,
notifications have no per-device on/off switch, and a new deploy has no clear
update path.

This is for Nick and any member who installs Orbit from Chrome on Android and
expects it to look and work like a normal phone app. The aim is the installed
web app, not a Play Store listing and not a second codebase.

## In scope

- Install: a complete web app manifest (name, short name, standalone display,
  theme and background colour, 192 and 512 icons plus a maskable icon), an
  install prompt from a user action, and an **Add to home screen** hint in
  Settings.
- Full screen: safe area insets for the notch and gesture bar, `100dvh`
  layout, no browser bar in the installed app, and launch colours that match
  the app.
- Back button: the Android back gesture or button closes an open sheet or
  dialog, then goes back a view, and leaves the app only from the root room.
- Native feel: touch feedback with no grey tap flash, no text selection on
  controls,   a refresh control (pull to refresh or a button), a composer that
  stays above the keyboard, and a bottom navigation bar for room, people,
  moments, play and settings (owner choice: add it).
- Offline: service worker app shell cache with a clear version and update
  path, the last messages shown read-only when offline, and a plain
  **You are offline** bar.
- Push: Web Push on Android in the installed app, notification permission
  asked only after a user action, and notifications turned on and off per
  device (with card U4).
- Share target: text (and images) shared from another app open Orbit to start
  a message, if it is cheap.
- The existing strict CSP stays: no inline scripts, no new script, style,
  image, font or connect origin, no analytics.

## Out of scope

- A Play Store app, a thin wrapper or a separate native Android app now. If
  the installed web app still feels off on Nick's phone, a real native app is
  the fallback later.
- A full native iOS app, a true home-screen widget or native background
  services beyond Web Push.
- Any change to the 1.0 gate, the 1.0 milestone or M4 device control.
- Passwords, a new login factor, end-to-end encryption or a new backend.
- Message outbox or queued writes while offline (card U2 is separate). M5
  offline mode is read-only for new messages.
- Analytics, ads, crash reporting, remote fonts or third-party update
  services.
- Android versions outside the D5 browser baseline (current and previous major
  Chrome; no legacy browsers).

## User-facing behaviour

### Install and home screen

1. Chrome on Android detects Orbit as installable from
   `manifest.webmanifest`: name `Orbit`, short name `Orbit`, `display:
   standalone`, theme and background colour `#07060c`, 192×192 and 512×512
   icons, a 512×512 maskable icon and `start_url` `/`. The manifest, icons and
   `index.html` meta tags must agree so the installed icon, splash and status
   bar match the app.
2. When Chrome offers it (`beforeinstallprompt`), the app captures the event.
   Settings and the install card show **Install Orbit**; a tap opens the
   Android install sheet. The event is not fired on page load and never auto-
   prompts. After install, Settings says the app is installed.
3. When Chrome does not offer an install prompt (iOS, some desktop browsers or
   an older Chrome), Settings shows an **Add to home screen** hint with the
   two steps for that platform (open menu, then **Install app** or **Add to
   home screen**).
4. The installed app opens straight into Orbit without a browser bar, shows
   the Orbit icon on the home screen and uses the app background for the
   Android splash.

### Full screen, safe areas and layout

1. The viewport uses `viewport-fit=cover` and the layout handles
   `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`. No control,
   composer, sheet or toast sits under the notch, status bar or gesture bar.
2. The shell uses `100dvh` (and the existing visual viewport height variable
   while the keyboard is open) so the composer stays above the keyboard and
   the layout does not jump when the browser bar hides or shows.
3. Installed display is standalone. In a normal browser tab the same layout
   works and nothing depends on the install being present.
4. The launch colours (manifest `background_color` and `theme_color`, the boot
   style in `index.html` and the first paint) remain the same dark background,
   so a cold start does not flash white.

### Back button

1. With a sheet, dialog, photo lightbox, menu, emoji tray or search palette
   open, Android back closes the top overlay. It does not leave the app.
2. When a sheet was opened from another sheet (for example Settings →
   **Signed-in devices**, or People → a person), back returns to the parent
   sheet. A second back closes that parent, then returns to the root room.
3. When no overlay is open and Orbit is on its root room, back behaves like
   the platform (it may leave the app). The app never keeps a hidden history
   entry that traps the user on the room.
4. Normal browser back and forward still work in Chrome, and a deep link
   (`/?invite=...`, `/?rejoin=...`, `/?share=...`, `?view=...`) still opens
   the right screen.

### Native feel

1. Touch feedback: buttons and controls give a visible press response (using
   existing styles and `:active`), and the grey Android tap flash stays off
   (`-webkit-tap-highlight-color: transparent`). Controls use
   `touch-action: manipulation` so a tap is not delayed by double-tap zoom.
2. Text selection is disabled on controls (buttons, tabs, icon buttons,
   nav items) but stays available on message text, the composer, inputs and
   the privacy page so copying still works.
3. Refresh: the room has a refresh control (pull to refresh or an explicit
   button) that runs the same boot/reconcile path as reconnect and shows a
   short busy state. It must not reload the whole page or lose the draft.
   Pull to refresh must not fight the transcript scroll or the sheets.
4. The composer stays pinned above the keyboard and above the gesture bar. A
   long message still scrolls inside the input.
5. A bottom navigation bar has room, people, moments, play and settings
   (owner choice: add it). Switching between those views is instant and renders
   from data already in memory; no spinner and no wait for a boot request. It
   must not shrink the transcript too much on a small phone.

### Speed rule

This rule covers launch and every main screen, including the bottom nav:

1. Start reading the local snapshot before the network, and paint the cached
   chat as soon as the snapshot is ready. The `/api/boot` request runs in
   parallel and updates the room in place when it answers. The network never
   holds up a cached first paint.
2. No blank frame: keep the dark boot shell until the snapshot or gate is
   painted, then remove it at once when cached data exists (no fade covering
   the chat).
3. No spinner for data already held: when the snapshot exists, the boot mark
   does not spin and no loading state covers the chat. A spinner is only for a
   screen with no data yet.
4. Instant switching: room, people, moments, play and settings render from
   state already in memory with no loading state between them.

### Offline

1. The service worker keeps the versioned app shell cache (`VERSION =
   'orbit-<build>'`, 18 shell URLs: shell, scripts, styles, manifests and
   icons). A launch online serves the cached shell and refreshes it in the
   background; a launch offline serves the same shell. `/api/*` is never
   cached, so device tokens and sessions never enter Cache Storage.
2. The app shows a plain **You are offline** bar when the browser reports
   offline or the first request fails with a network error. The bar hides
   when the connection returns and the app reconciles. The bar must not cover
   the composer or the safe area.
3. While offline, the last messages and moments the app already holds are
   shown read-only from the local snapshot: the composer and send actions are
   disabled with plain copy (for example "You are offline. Messages send when
   you are back online."), and a failed send does not create a stuck bubble or
   a fake delivered message. Draft text already typed stays in the box.
4. A new deploy changes the service worker version. The app shows an **Update
   available** path (**Reload** or a Settings row) when a new worker is waiting
   or after the worker activates a newer shell. Old caches are deleted only
   after the new shell is complete, as today. The update does not silently
   throw away a draft or an open sheet.
5. The offline page shown when there is no cache at all still says **You are
   offline** in plain words. `/privacy` stays network-first.

### Push

1. On an installed Android app, one plain **Notifications** switch in Settings
   asks for notification permission only after the member turns it on.
   Permission is never requested on page load, on install or on a timer.
2. With permission granted, the app subscribes with the server's VAPID key,
   sends the subscription to `POST /api/push/subscribe` and shows the on
   state. With permission denied or unsupported, the app says so in plain
   words and does not keep asking.
3. Turning notifications off calls `POST /api/push/unsubscribe` and unsubscribes
   the browser subscription, so this device gets no more push. Other devices
   keep theirs. The push row stays linked to the session that created it
   (M4) and is removed when that device is signed out, rotates keys or expires;
   push fan-out only sends to linked rows whose session still exists.
4. A notification tapped with the app closed opens Orbit to the room (or the
   reply box for **Reply**), as today. The app badge and no-notification-while-
   focused rules stay.
5. **Send a test notification** remains available after notifications are on.

### Share target

1. Sharing text or a link from another Android app to Orbit opens Orbit with
   the share sheet ready to send to the circle, as today. This is already in
   the manifest and service worker; M5 verifies it on Nick's phone and fixes
   small gaps (title-only shares, empty text, long text cut at 4000
   characters).
2. Sharing images keeps the existing limits (images only, 4 files, 12 MB per
   file). Unsupported or too-big items are reported in the sheet. The share
   payload lives only in local Cache Storage until the member sends or
   discards it, then it is removed.
3. Share is kept cheap: no new API route, no server-side share storage and no
   upload until the member taps send. A share-target POST that reaches the
   Worker without a service worker redirects to the app with a plain error
   (`/?share_error=1`); it stores nothing.

## Data model and migration

No server schema change and no migration step 4. Migration step 3 (`device
sessions`) stays the latest step.

What already exists and is reused:

- `sessions` rows carry a public id, label, client kind, created time and last
  seen time (M4).
- `subs.session_id` links a push subscription to the session that created it
  (M4). Turning notifications off deletes the subscription row; signing the
  device out also deletes its rows.
- Client-only state stays client-only: the shell cache in Cache Storage, the
  short-lived `/__share/...` share cache, the offline snapshot in
  `localStorage`, drafts and preferences. None of it is sent to the server
  except the normal messages the member sends.

If a later implementation needs a new column or table, it must add migration
step 4 with the existing `pragma_table_info` safe-rerun pattern and a
migration test. Do not edit steps 1–3.

## API routes

No new API route is planned. M5 reuses:

| Method | Path | Auth | Rate limit | Use in M5 |
| --- | --- | --- | --- | --- |
| `POST` | `/api/push/subscribe` | Session | 60/hour per member (`push:<memberId>`) | Turn notifications on for this device; stores `subs.session_id` |
| `POST` | `/api/push/unsubscribe` | Session | Shares the 60/hour push limit | Turn notifications off for this device |
| `POST` | `/api/push/test` | Session | 12/10 minutes per member | Send a test notification |
| `GET` | `/api/boot` | Session | None (read, like `/api/me`) | Refresh/reconcile the room and check the server build |
| `GET` | `/api/health` | None | None | Version and build for the update check |

If a new mutating route becomes necessary, it must use the same-origin/CSRF
check, the 4 kB body cap, session or bearer auth as appropriate, a per-member
or per-IP rate limit, and a `429` test that proves the first allowed call and
one denied call. Expect none in M5.

## Security and privacy constraints

- **Strict CSP stays.** No inline script, no `unsafe-inline`, no new script,
  style, image, font, connect or frame origin. All client changes live in
  `src/client/app.ts`, `src/client/styles.css`, `src/client/index.html` (meta
  and boot style only), `src/client/sw.js` and the two manifests. The
  build-generated `_headers`, the hashed boot style and `/sw.js` receiving the
  app CSP do not change.
- **No analytics.** No new network call, no third-party host, no crash or
  usage reporting, no logging of messages, tokens or device labels.
- **No new identifiers or permissions.** No IP, location, full user agent or
  contact access is requested or stored. Notification permission is requested
  only after a user tap; a denied permission stays denied.
- **Tokens stay out of URLs.** Session tokens and sign-in keys stay in headers
  or JSON bodies, never in query strings, referrers or service worker cache
  keys. Device labels contain only fixed OS/browser words or a member-typed
  1–40 character label, never a token.
- **Share data is local and short-lived.** Share payloads stay in Cache
  Storage under `/__share/<id>/...`, are read only by the app, are pruned
  after 24 hours and are deleted after send or discard. No share payload goes
  to a server before the member taps send.
- **Offline is read-only.** Offline mode does not queue writes or hide failed
  sends. A failed send shows a clear error or leaves the draft in the box;
  message outbox is U2.
- **Push follows the session.** A subscription is linked to the session that
  created it and is removed on device sign-out (M4). Turning notifications off
  removes only this device's subscription.
- **Service worker safety.** Cache a new shell only when complete, delete old
  caches only after the new shell lands, use `updateViaCache: 'none'`, keep
  `/privacy` network-first and keep `?invite=` and `?rejoin=` network-first.
  A worker bug must not strand an installed app on an old shell.
- **Back button safety.** The history sentinel must be balanced: every back
  closes exactly one overlay, and closing from the UI does not leave an extra
  history entry that stops the next back from leaving the app.
- **Budget.** The owner decided on 24 December 2026 to keep the 50 kB app
  budget and trim: speed comes first. The app was 49.6 kB gzip on local build
  `e6e247a0b7` against a 50 kB budget, with client total 70.8 kB (75 kB budget)
  and Worker 29.0 kB (30 kB budget). M5 changes (offline bar, update row,
  refresh control, push toggle, bottom nav) must meet the same budgets by
  trimming, not by raising the limit. T16 on build `8a73549331`: app 48.0 kB
  gzip (49,215 B, 1,985 B under budget), client total 69.4 kB, Worker 29.0 kB.
  The Settings privacy sheet now fetches the static /privacy page on demand
  instead of embedding the note text in app.js. T17 on build `526668c682`: app
  48.2 kB gzip (49,340 B, 1,860 B under budget), client total 69.8 kB, Worker
  29.0 kB. T18 on build `86d8a3e682`: app 48.7 kB gzip (49,827 B, 1,373 B
  under budget), client total 70.4 kB, Worker 29.2 kB.

## Acceptance criteria

1. Install: on Nick's Android phone, Chrome offers the install prompt from
   Settings or the install card, and Settings also shows an **Add to home
   screen** hint. The installed app has a real Orbit icon on the home screen
   (192, 512 and maskable), opens in standalone display with no browser bar,
   and the splash colours match the app.
2. Full screen: on a phone with a notch or gesture bar, the top bar, sheets,
   composer and toasts do not overlap the system bars. `100dvh` keeps the
   composer above the keyboard and above the gesture bar.
3. Back: back closes an open sheet/dialog; from a child sheet it returns to
   its parent sheet, then to the room; from the root room it follows the
   platform. It does not leave the app by accident while a sheet is open.
4. Native feel: no grey tap flash; controls do not select text, while message
   text can still be copied; a refresh control reloads messages without a
   page reload or draft loss; the composer stays above the keyboard; the
   bottom-nav decision (yes or no) is recorded.
5. Offline: with the app closed or offline, Orbit opens the cached shell,
   shows the **You are offline** bar, and shows the last messages read-only.
   Sending is disabled and no fake bubble appears. When the network returns,
   the bar hides and the room reconciles.
6. Update path: a new deploy shows an update action, and after reload the app
   runs the new build while old caches are gone and the current draft is not
   lost.
7. Push: permission is asked only after a tap. With the app closed, a new
   message shows an Android notification. Turning notifications off stops
   push on that device and leaves other devices alone.
8. Share: sharing text from another app opens Orbit to start a message, if it
   is cheap; images keep the existing limits and are deleted after send or
   discard.
9. Strict CSP and headers are unchanged; there is no analytics, no new
   third-party host and no token in a URL.
10. `bun run check` and `bun run board check` pass; gzip budgets pass or the
    owner has approved a new budget in writing; the Android acceptance bar
    below is recorded on Nick's phone.

Acceptance bar judged by Nick and the owner on Nick's Android phone:

- the real home screen icon is present;
- the app opens with no browser bar;
- the back button works;
- notifications arrive with the app closed;
- the app opens offline with the last messages.

## Tests to add

- `test/smoke.mjs` (owned by another chat; schedule after it lands):
  manifest fields (name, short name, standalone, theme and background colour,
  192/512/maskable icons, start URL, share target), viewport and theme meta
  tags, `/sw.js` version and cache cleanup, update-available and offline bar
  copy in the app bundle, safe-area and `100dvh` rules, disabled composer copy
  and the no-permission-on-load rule, escape of user text and existing CSP
  header checks on the shell, manifest and `/sw.js`.
- `test/features.mjs`: T18 adds the Worker `/share` fallback, session-linked
  push subscribe, invalid subscribe, unsubscribe keeping other devices and
  sign-out cleanup; existing push subscribe/unsubscribe/test checks and their
  `429` checks stay. If a route changes, add a focused check and keep one `429`
  test per mutating route.
- Android phone checklist on Nick's phone (T19): install from Chrome, home
  screen icon, standalone launch with no browser bar, safe areas, back from
  sheet and child sheet, pull/refresh, keyboard with composer, offline launch
  with last messages and offline bar, update path after a preview deploy, push
  with the app closed, notification off and on, share text and image, and
  performance on a mid-range phone. Record the result and build hash in
  `docs/RELEASE.md` and `ROADMAP.md`.
- Lighthouse/installability check on preview, if available, and a check that
  the app still works in a normal Chrome tab and on desktop.

## Rough order of work

1. Owner choices settled 24 December 2026 (see below).
2. T15 install surface: manifest/meta/icon/splash alignment, install prompt
   from Settings and the install card, **Add to home screen** hint and
   installed state.
3. T16 shell and feel: safe area insets, `100dvh`, back history stack
   (child sheets return to parent), touch feedback, selection rules, refresh
   control, composer above keyboard, bottom-nav decision.
4. T17 offline and updates: offline bar, read-only offline state, clear
   update path and cache version, no lost draft on update; smoke tests for
   worker version, offline copy and update flow.
5. T18 push and share: U4 per-device on/off toggle, permission copy and
   states, installed Android push check, text share verification and small
   fixes; keep push route limits and 429 tests.
6. T19 Android proof: run the acceptance bar on Nick's phone, record it with
   the build hash; run `bun run check`, `bun run board check`; update
   `docs/PRIVACY.md`, `docs/OPERATIONS.md`, `docs/RELEASE.md`, `CHANGELOG.md`
   and ROADMAP/BOARD.

## Built against planned (24 December 2026 close-out)

| Planned | Built and checked | Gap or note |
| --- | --- | --- |
| Complete manifest, home-screen icon, splash and install prompt | Manifest `Orbit`/`Orbit`, standalone, `#07060c`, 192/512/maskable icons, head meta, indexed icons, install card, Settings install prompt and **Add to home screen** hint (T15). | No real Android install yet; phone list covers it. |
| Full screen, safe areas, `100dvh`, bottom navigation (owner choice) | Safe-area top/bottom, `100dvh` plus visual viewport keyboard handling, fixed bottom nav with Chat, People, Moments, Play and Settings; short-height and 320 px layout; ring hidden at 620 px height or less so 320×568 keeps a 253 px feed. | Safe-area/keyboard and nav feel need the phone check. |
| Back closes overlay, then view, then leaves from root | Sheet stack and history layers for child sheets, overlays and palette; Android back closes in order. | Hardware/gesture back not tested on the phone yet. |
| Native feel: touch feedback, no flash, refresh, sticky composer, 44 px targets | Press states, grey flash off, control selection off, refresh button (not a pull gesture), composer above nav/keyboard, bottom-sheet motion; T19 sweep sets 44 px minimum targets on icon buttons, composer controls, where chip, small buttons, toggles, swatches, state/segmented buttons, person actions, palette items, emoji choices, voice play, reactions, jump pill and sheet close. | Refresh uses the existing button (spec allowed pull or button). |
| Offline read-only, clear offline bar, update path, shell version | 18-URL versioned `orbit-<build>` cache, old caches cleared after complete install, `/api/*` never cached, snapshot painted before `/api/boot`, offline bar and disabled send with draft kept, **Update available.** with Reload after controller change; offline cached launch checked with the server stopped (27.5 ms paint, 12 rows, offline line, disabled send, draft kept). | Queued sends stay out of M5 (U2). Offline launch after a full browser process kill is covered by phone test 5. |
| Push per-device toggle, permission only on tap, share target | Settings **Notifications** switch, test button, denied/unsupported/no-VAPID notes, session-linked subscribe/unsubscribe and cleanup; manifest share target plus draft sheet and Worker `/share` fallback. | Push with the app closed and Android share sheet need the phone check; `VAPID_JWK` must be set on preview. |
| Strict CSP, no analytics, no new origins, gzip budget | CSP and headers unchanged, no new script/style/connect origins, Worker `/share` fallback adds no storage; 50 kB app budget kept at 49,938 B gzip (1,262 B under), client 70.4 kB, Worker 29.2 kB. | — |
| Tests and proof for the M5 bar | `test/proof.mjs` / `bun run test:proof`: 6 checks (app gzip, shell cache URLs, manifest, share target, service worker registration, offline fallback); 19 migration, 179 feature and 148 smoke checks pass; `test/smoke.mjs` untouched. | Planned smoke additions for M5 stay with the other chat; no Lighthouse preview run yet. |
| Cached launch speed and no network before draw | Cached launch `orbit:painted` at 25.9–27.6 ms from navigation start at 390×844 on `f7a60f52c9` (boot mark 16.3–17.6 ms; no layout shift recorded); `/api/boot` starts nearly at once and finishes after paint; gate no longer waits for `/api/config` before drawing. Cold launch with cached data paints the snapshot, removes the boot overlay and reconciles in place; with the server unreachable it stays on cached messages with the offline line. | Paint timing entries are not exposed by the preview browser; measured with app marks. |
| Real Android acceptance bar on Nick's phone | Not run yet; preview deploy and phone test list are in `docs/RELEASE.md`. | Remaining M5 gate; if it fails or any main screen takes over one second, T20 starts the native fallback. |

## Owner decisions (24 December 2026)

- **App bundle budget.** Keep the 50 kB app budget and trim; speed comes first.
- **Bottom navigation.** Add a bottom navigation bar (owner choice) for room,
  people, moments, play and settings.
- **Offline scope.** Offline stays read-only in M5; queued sends wait for U2.
- **Native fallback trigger.** Start a real native Android app if the installed
  app cannot hold the icon and no-browser-bar launch, the Android back button,
  push with the app closed, or offline open with the last messages, or if any
  main screen takes more than one second to show.
- **Android floor.** D5 already names current and previous major Chrome; M5
  does not add an older Android version target.

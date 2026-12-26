# Orbit

Orbit is a private device manager for family and friends: chat, locate, initiate and checkup.

- **Live:** https://orbit-1e0esj.freebuff.site/ (preview: https://orbit-1e0esj-preview.freebuff.site/)
- **Living spec (single source of truth):** [docs/SPEC.md](docs/SPEC.md)
- **Current state:** [docs/STATUS.md](docs/STATUS.md)
- **Speed and memory numbers:** [docs/PERF.md](docs/PERF.md)
- **Privacy note:** [docs/PRIVACY.md](docs/PRIVACY.md) and `/privacy`

Run it: `bun install && bun run local` (then open http://127.0.0.1:8787).
Test it: `bun run check`, `bun run test:proof`, `bun run test:e2e`. Details are
in [Run it locally](#run-it-locally) and [Checks](#checks) below.

Orbit is a private circle for up to six people: presence, messages, voice notes,
photos, one-tap signals, a shared calendar, sparks and little games, phone
numbers with one-tap calling, one personal sign-in key, a toggleable "where are
you", push notifications, locate cards for fresh shared spots, opt-in device checkup cards for the circle admin,
member removal with reserved seats and one-time invite-back links, owner-only circle
backup/restore and saved-copy rollback with circle media bytes — installable
on iPhone, Android and the browser, with a preview-only Windows shell.

Roadmap history is in [ROADMAP.md](ROADMAP.md) and the kanban view in
[BOARD.md](BOARD.md) (`bun run board`); [CHANGELOG.md](CHANGELOG.md) is the
history of user-visible changes. The current version is 0.9.0. The target
version and milestones come from [docs/SPEC.md](docs/SPEC.md).

There are two home-screen surfaces: **Orbit**, the full room, and **Orbit Now**,
a one-screen widget with the last lines, presence, six signals and a quick
reply. Orbit Now installs as its own icon from the full app's install sheet and
uses the same circle. Opening it from the installed full app hands its session
across with a same-origin postMessage handshake, and the mini stores an HttpOnly companion cookie;
iOS copies cookies into a new Home Screen web app, so the installed mini can
keep working even when it has its own localStorage. If a device arrives without
either, its gate links back to Orbit to repeat the handoff.

No framework, no web fonts, no analytics. One TypeScript client: a small boot
core (32.3 kB gzip) plus lazy feature chunks (including `install`), lazy
`chat.css` and `features.css` (People shares `features.css`), and cached static
`/shell.json` for the icon sprite, prompt decks and empty art, all loaded on
demand and cached by the service worker. The worker precaches only the
first-screen shell and serves versioned assets cache-first; versioned JS/CSS
uses one-year immutable headers. Cold startup transfers about **42.8 kB**
(42,777–42,849 B in the loaded run; startup shell 47.1 kB gzip), lazy
chunks+CSS 41.2 kB gzip, counted client total **88.3 kB** (91.4 kB including
`/shell.json`; under Nick's 95 kB cap). One Cloudflare Worker
(29.7 kB displayed; 30,320 B gzip, under the 30 kB cap, with a small WASM image codec), D1 for data, R2 for media,
managed realtime for the live socket, and a small Rust shell for Windows. The
build fails if the app core passes 50 kB gzip, the startup client 55 kB, lazy
chunks+CSS 55 kB, the client total 95 kB or the Worker 30 kB (the cap stays at
30 kB; the trust slice was fitted under it).

```
.
├── src/
│   ├── worker.ts            Cloudflare Worker: API, auth, push, realtime ticket
│   ├── migrations.ts        numbered D1 schema migrations + schema_migrations table
│   ├── zip.ts              store-only streaming zip writer for data exports
│   ├── thumbs.ts            image header/orientation parsing + Photon thumbnail encoding
│   ├── thumb-sizes.ts       shared thumbnail widths + signed thumbnail URL
│   └── client/
│       ├── app.ts           boot core (vanilla TS) + lazy feature loaders
│       ├── features/        lazy chunks: play, people, moments, settings, install, admin, admintools, gate, share, locate, palette, media, live
│       ├── lazy.ts          cached chunk loader with retry on failure
│       ├── styles.css       first-screen stylesheet; features.css loads with the first feature chunk
│       ├── sw.js            service worker: shell cache, push, share target, offline
│       ├── index.html       app shell
│       ├── mini.*           "Orbit Now": the installable one-screen widget surface
│       └── manifest.*       PWA manifests
├── scripts/
│   ├── build.mjs            esbuild client + Wrangler worker/wasm bundle + content hashing
│   ├── check.mjs            one command: typecheck, build, local server, reset, tests
│   ├── board.mjs            kanban card commands for BOARD.md (list, move, check)
│   ├── fetch-realtime.mjs   downloads the local realtime helper worker
│   └── icons.mjs            regenerates the PNG icons and iOS launch images
├── docs/                    operations note, release checklist and privacy note
├── .github/workflows/       check.yml runs bun run check on GitHub Actions
├── BOARD.md                 kanban cards for every ROADMAP item
├── CHANGELOG.md             user-visible changes by version
├── desktop/                 native Windows shell (wry + tao, uses WebView2)
├── dev/                     wrangler configs for local development
├── public/                  source icons
├── dist/                    build output (generated)
└── deploy.json              Freebuff Sites deployment manifest
```

## Run it locally

Requires [Bun](https://bun.sh). Wrangler and Node are pinned as project dependencies, so there is nothing to install globally.

```bash
bun install
bun run realtime           # fetch the local realtime helper worker (once)
bun run build              # bundle client + worker into dist/
bun run local              # wrangler dev on http://127.0.0.1:8787
```

`bun run watch` rebuilds the client on change. The Worker serves `dist/public`
as static assets, so a rebuild is enough — no restart.

Local data lives in Wrangler's local D1/R2 stores. To start clean, delete the
`.wrangler` directory in the project root.

## Checks

```bash
bun run check              # typecheck, build, server, reset, 491 checks
bun run test:e2e           # Chromium + Firefox + WebKit browser flows, fresh circle per test
```

`bun run check` runs typecheck and build, uses a local server already on
`127.0.0.1:8787` or starts its own, resets the local rate-limit table, runs
the suites, and stops only the server it started. Against a server you started
with `bun run local`:

```bash
bun run typecheck          # tsc --noEmit
bun run test:reset         # clears the local rate-limit table
bun run test:migrations    # 21 schema-migration checks (no server needed)
bun run test               # migrations + 429 checks against the local server
bun run test:e2e           # build, server, reset, 18 flows in Chromium, Firefox and WebKit
bun run test:e2e -- --browser firefox        # one browser: chromium, firefox or webkit
bun run test:e2e -- --only "keyboard menu"   # one flow in its own fresh test circle
bun run test:e2e -- --no-build               # reuse the last build
bun run playwright install chromium firefox webkit  # browser binaries, if missing
bun run board              # list roadmap cards by column
bun run board check        # cards match ROADMAP.md (id, priority, size, done-when)
```

`.github/workflows/check.yml` runs `bun run check` in GitHub Actions on pushes
to `main` and on pull requests. The repository is at
https://github.com/Bindles/orbit (branch `main`).

The migration suite uses in-memory SQLite copies; the other suites create real
circles over HTTP and assert on the responses, then leave them in the local
database.

- `test/migrations.mjs` — 21 checks on in-memory SQLite copies: an old schema
  upgrades to version 1, the fixed v0.9.0 schema without a version table is
  adopted once, `schema_migrations` records version, name and applied time, an
  active legacy token gets a session row while a signed-out legacy token stays
  invalid, a rerun is a no-op, a lost version record is re-adopted safely, a
  recorded newer version stops older code, concurrent first boots record one
  row, a fresh database has every table, column and index, step 4 adds the circle
  admin column and keeps existing circles, and step 5 adds the member device
  column and keeps existing members.
- `test/features.mjs` — 275 checks: states, places and TTL, spot labels and locate cards (trim/cap, member read, blank null, stale hidden, clear), failed photo and voice retry wiring, offline text outbox wiring, ZIP backup with media bytes and restore into an empty circle with the same media ids, missing-media report, 25 MiB media caps on backup/restore/content save, rollback bringing deleted media back,
  reciprocity, phone and status-note validation/update/clear and circle visibility,
  asks/answers, ask cancel and 7-day expiry, moment edit/delete, reactions, sparks, boot play metadata, the single boot
  payload, sign-in keys, multi-device sessions, the key replacement guard,
  key rotation and revocation, state write rate limits, message write rate
  limits (the 429 message is not stored), reaction removal on
  leave, the last-member circle delete, member removal with and without
  content delete, reserved seats counting toward the six seats, safer invite
  links (one-time and 24-hour modes, expiry by local clock backdating,
  rotation, full-circle refusal, link limits, cleanup and racing joins),
  one-time re-admit links, early seat release, expired seats and links (aged
  in the local D1 file by a test helper), react meta normalization, react
  rate-limit atomicity and ordering, last-leave cleanup of reserved seats and
  links, the admin role and circle colour scheme (non-admins get 403, bad
  schemes 400, rate limit, log order, admin passes to the next active member),
  device checkup cards (empty start, sanitised fields, own vs admin visibility,
  foreign origin 403, clear, removal clears the stored card, 30/hour limit on
  save and clear), and a `429` check for every mutating route.
- `test/smoke.mjs` — 157 checks: strict CSP and baseline security headers on
  the shell, mini, bundles, manifest, static privacy page and its CSS, signed
  media and API; HSTS on HTTPS; a `/privacy` page with no scripts that shares
  its text with the app bundle; the privacy helper follows the preview host's
  `.html` redirect once and never loops; the service worker's CSP allows its
  own same-origin fetch on the served file and through the Worker's `secure()`
  path, never `default-src 'none'`, and its install refetches only the HTML
  shell (the other URLs use the HTTP cache); the no-key offer waits 7 days and returns,
  and the app keeps the **No sign-in key** badge and blocked sign-out text;
  auth, sign-in and sign-out revocation, messages,
  media and thumbnails, edits, receipts, pin, tone fallback, rate limits, native
  manifest/service-worker contracts, a streamed data export zip with manifest
  and multiple original media files, delete-circle refusal and cleanup, a redacted leave
  broadcast, a live-socket presence probe, removed-socket and stale-ticket
  cutoff, rotated-room isolation, simultaneous removals sharing one room
  rotation and final-room tickets, expired-wave recovery, photo delete
  cleanup, removal-with-delete of a member's messages, moments, photos and
  thumbnails, one-time re-admit, and removal of the leaver's asks, photos,
  thumbnails and moments.

The M5.1, M5.2, M5.3, M6 and M7 unit suites add 8, 2, 8, 22 and 17 checks (57 more). `test/m5-3.mjs`
now also covers guarded storage and the boot failure path.
Circle creation is rate-limited per IP (8/hour), hence `test:reset` before a
re-run.

`bun run test:e2e` builds the app, reuses a local server already on
`127.0.0.1:8787` or starts and stops its own, clears the local rate-limit table,
and runs the Playwright suite in `test/e2e/orbit.spec.mjs` with one worker. By
default it runs every flow in **Chromium, Firefox and WebKit**; use
`--browser chromium`, `--browser firefox` or `--browser webkit` to run one
browser, or `--browser all` to spell out the default. Install the browser
binaries once with `bun run playwright install chromium firefox webkit`.

Each browser prints a summary line from `test/e2e/reporter.mjs` with passed,
failed, skipped (with reason) and time, for example:
`firefox: passed 19, failed 0, skipped 0, time 15.8s`. Every test gets a fresh
browser context and its own test circle, then removes that circle in its
fixture and checks that the old session and sign-in key stop working. The 19
flows cover: sign in with a key and open the room, send a message, edit it,
react, add a moment, copy an invite link and join with it, open the settings
sheets (devices, self-check, privacy note, install, mute and quiet hours),
open the keyboard menu on a message, close sheets with the back gesture,
reload in airplane mode with the cached chat and offline Retry, close the page
while offline and reopen a new page with the last room, offline Retry and
online recovery, leave a circle (the leaver is
the browser user), keep toasts short, above the composer and at most two at
once, open the right target on a notification tap (the room, the where
cue, Play and the Reply composer), set the circle colour in the admin
dashboard (the admin sees the sheet and change log; a member has no entry and
gets 403; both can override Atmosphere and return with Use circle), and share
a device checkup card (off by default, consent, own card, admin Device cards,
member visibility and clearing), open Locate cards (off state, Share my
spot, own label save, newest-first order and Map links), and retry a failed
photo upload offline (blob preview, caption, Retry in the bubble, survives
closing Settings). One
browser takes about 10–30 seconds including build and local server; the
default three-browser run takes about 60–90 seconds. `--no-build` with the
server already up is faster.

The invite test is the only browser-specific part: Playwright can grant
clipboard-read permission only in Chromium, so only Chromium reads the copied
text back. Firefox and WebKit still run the same flow, verify the `Invite
copied` toast and join with the invite token; the test adds a note with that
reason to its result. No flow is skipped. On failure, Playwright prints the
failing step and saves a full-page screenshot at
`test-results/e2e/<browser>/<test-slug>.png` (for example
`test-results/e2e/firefox/leave-the-circle.png`); the pattern is
`test-results/e2e/<browser>/<slug-of-test-title>.png`.

## Deploy

The app deploys to [Freebuff Sites](https://freebuff.com) as a static-assets
Worker. `deploy.json` is the manifest:

```json
{
  "entrypoint": "index.js",
  "compatibilityDate": "2026-11-01",
  "modules": [
    { "name": "index.js", "type": "esm", "path": "./dist/worker.js" },
    { "name": "photon_rs_bg.wasm", "type": "wasm", "path": "./dist/photon_rs_bg.wasm" }
  ],
  "assetsDirectory": "./dist/public",
  "spa": true,
  "realtime": true
}
```

1. `bun run build` — the Worker bundle plus `dist/photon_rs_bg.wasm` (about
   1.5 MB, 600 kB gzipped) for server-side thumbnails.
2. Deploy `deploy.json` to the Sites project (preview first, then production).
   Follow [docs/RELEASE.md](docs/RELEASE.md) for the preview → verify →
   production → rollback steps. [docs/OPERATIONS.md](docs/OPERATIONS.md) lists
   the site ID, URLs, bindings, secrets and rotation steps.
3. Set the Worker secrets once, in Sites → Secrets:

| Secret | Purpose | Required |
| --- | --- | --- |
| `APP_SECRET` | signs media URLs | yes |
| `VAPID_JWK` | Web Push key pair (P-256, JSON) | for notifications |
| `OPENAI_API_KEY` | tone assist ("make it sweeter") | optional |

Without `APP_SECRET`, every `/api/*` request returns 503 `not_configured`:
the shell still loads, but sign-in, messages, photos and media do not work.
Without `VAPID_JWK`, push is simply off and the settings sheet says so. Without
`OPENAI_API_KEY`, the ✨ button hides itself.

Deploy **after** changing secrets so the new values bind. `bun run build`
prints the version and build hash; `/api/health`, `/api/config` and `/api/boot`
return them, and Settings shows them in the footer. Compare the build hash with
`/api/health` after each deploy. On boot the Worker applies pending schema
migrations from `src/migrations.ts` and records each step in
`schema_migrations`.

## Install on a phone

Orbit is a PWA, so "installing" is adding it to the home screen:

- **iPhone/iPad (Safari)** — Share → Add to Home Screen. iOS has no install
  prompt, so the app detects Safari and shows the two visual cues.
- **Android (Chrome)** — the in-app install button uses Chrome's native install
  prompt where it exists, and falls back to the ⋮ menu → Install app.
- **Windows/macOS (Chrome/Edge)** — install icon in the address bar, or menu →
  Install Orbit. Safari 17+ can Add to Dock.

In the app, the accent install icon sits in the header until Orbit is installed,
so it is always one tap away. **Settings → Install** and the home install card
open the same sheet. A native prompt is one tap; the fallback is a compact
device cue, plus a copyable/shareable link for every other device. Once
installed, the same entry opens **Orbit Now** directly instead of showing
install instructions.

## Platform support and limits

- **Browser baseline (D5).** Current and previous major versions of Chrome,
  Edge and Safari. On iPhone and iPad, web push needs iOS/iPadOS 16.4 or
  newer. No legacy browsers. Firefox is not a supported browser or part of the
  support matrix; the browser test suite still runs in Firefox as an extra
  check.
- **Push on iPhone and iPad.** Add Orbit to the Home Screen first; web push
  needs iOS/iPadOS 16.4 or newer. Every push must show a notification, and
  payloads over 4 KB fail. iPhone alerts do not show action buttons: tapping
  one opens Orbit. Safari has no `beforeinstallprompt`, so installing uses the
  share sheet, and iOS has no web share target (sharing into Orbit).
- **Push on Android.** Android Chrome alerts carry **Reply** and **Open Orbit**
  actions where notification actions are supported. The share target, app
  shortcuts and the app-drawer icon need Orbit installed as an app (WebAPK);
  there is no Play Store listing. A true home-screen widget needs a native
  container; Orbit Now is an installable second screen instead.
- **Push on the desktop.** Where the browser supports Web Push and
  notification actions (Chrome and Edge on the desktop), alerts carry
  **Reply** and **Open Orbit** actions. macOS Safari 17+ can Add to Dock.
- **What push needs.** The Worker needs `VAPID_JWK`; without it Settings says
  push is not set up. Permission is asked only when **Notifications** is turned
  on, the switch is per device, and turning it off unsubscribes that device.
  Tapping an alert opens the right target: a message opens the room, an ask
  opens the room with the where-are-you cue, a spark opens Play, and Reply
  focuses the composer. Settings → Notifications also has **Mute this room**
  (no alerts from this circle on this device) and **Quiet hours** (off by
  default; 22:00–07:00 on the device's clock, when all alerts except asks and
  test sends are held). With **Push previews** off, the push service still
  receives the sender name, circle tag, message kind and sequence plus a
  generic line; previews on adds the sender and message text.
- **Real-device status.** The phone run in
  [docs/PHONE_TEST.md](docs/PHONE_TEST.md) is ready and not yet recorded on a
  real phone. Until results are recorded, treat the platform limits above as
  the documented browser limits, not a tested-device claim. **Windows shell:**
  preview only, see [Desktop (Windows)](#desktop-windows).

## Native where the platform allows

Orbit stays a web app, but it uses the native surfaces a browser exposes — and
falls back quietly where one is missing.

- **Share into Orbit (Android/Chrome).** Orbit appears in the system share
  sheet for text, links and up to four photos. The payload waits in Cache
  Storage until you send or dismiss it, then it is deleted; the preview sheet
  keeps the caption and images together and sends them as normal circle
  messages. A failed item stays in the sheet with a retry instead of losing
  the whole share; abandoned payloads older than a day are pruned, and only
  the newest four are kept. iOS does not support web share targets, so sharing
  *out* of Orbit still uses its native share sheet.
- **Notifications on or off per device.** Settings has one **Notifications**
  switch. It asks browser permission only when turned on, sends this device's
  subscription with the current session, and shows a test button while on.
  Turning it off calls the unsubscribe route and removes the browser
  subscription; other devices keep theirs. Denied and unsupported states show
  plain text.
- **Reply from a notification.** Where the browser supports notification
  actions (Android Chrome and desktop browsers), push notifications carry
  **Reply** and **Open Orbit** actions. Reply focuses the composer directly,
  even from a cold launch. iOS web push does not show action buttons; tapping
  the notification opens Orbit. Settings states the same rule for this device:
  iPhone alerts open Orbit with no Reply button; Android and desktop alerts
  have Reply and Open buttons. Opening an ordinary or ask notification focuses
  the room without reloading, so the scroll position and a half-written draft
  survive; an ask also lights the where-are-you control in place.
- **Native photo actions.** The photo viewer has **Share** (the system share
  sheet with a real image file where supported) and **Save**, with the same
  keyboard focus trap as the rest of the overlays.
- **Offline bar and Retry.** When the phone is offline, Orbit opens from the
  service worker's cached shell and paints the last room from the local
  snapshot; `/api/*` replies are never cached. The bar says **You are offline.**
  and offers a 44 px **Retry** that asks the server again, keeps the
  room, shows **Still offline. Try again.** while the network stays out, and
  hides on recovery. Closing the page and reopening it offline still shows the
  last room.
- **Edge-to-edge comfort.** Safe-area padding covers the top, bottom and notch
  sides on the app, nav, sheet, sheet close button and gate; overscroll is
  contained on the shell, lists and gate, and buttons, rows and cards give
  press feedback without the grey Android tap flash.
- **Back closes what is open.** The Android back gesture and the browser back
  button dismiss the current sheet, palette, message menu or emoji tray before
  they can leave the installed app. The app only adds the history entry while
  something is open, so a second back still behaves like the platform.
- **The screen stays awake for a voice note.** A screen wake lock is requested
  while recording and released as soon as the note stops or is cancelled.
- **Native-feeling sheets.** Drag the grabber down to dismiss a sheet; it
  follows your finger, then settles back. Long-press opens message actions with
  a small haptic tick where the device supports vibration.
- **App shortcuts.** Long-pressing the installed icon goes straight to a
  signal, People, Moments or a Spark.

The install sheet also has **Add the home-screen widget**. It opens Orbit Now,
whose compact **Add** row uses the widget's own native install prompt where the
browser exposes one; on iPhone the same row opens the share sheet for Add to
Home Screen. If Orbit is already installed, the widget opens in a browser
context instead of the chrome-less app, so its install prompt can fire; if the
popup is blocked, the app offers the same link to copy instead of trapping you
in the chrome-less window. The widget caches its last screen so a cold
home-screen launch has something true to paint, and a compact visualViewport
layout keeps the composer visible when a soft keyboard leaves only ~320px of
viewport. Its six-dot icon is deliberately different from the full app. iOS and
Android do not let a web app register a live widget-gallery extension without a
native container, so Orbit's widget is an installable full-screen tile rather
than a Home Screen widget-stack item. Some Android Chrome builds also decline a
second nested PWA on the same origin; if that happens, Orbit Now still opens as
a web page, and a separate origin or native wrapper is the path to a second
WebAPK.

**Invite without a new account.** In People, copy a one-time link or a 24-hour
link, use the native share sheet, or open a ready-written text on a phone or an
email on any device. Invite links are random and stored only as hashes; each
expires within 24 hours, and a one-time link stops after its first join. A join
claims the link and checks the seat in one guarded database batch, so racing
joins never pass six seats; a dead link switches the gate to code entry. The
7-character readable code stays for in-person joins and can be rotated at any
time, which stops the old code. A full circle hides every invite action and
refuses new links. These are plain links — no contact access and no extra
service.

**One key to return.** Each member gets a 16-character sign-in key (80 random
bits) when they create or join. It is shown once and stored only as a SHA-256
hash. On a new device, choose **Have a sign-in key? Sign in** and enter it. The
same key can open several devices, so a lost phone does not cost a seat.
Settings → **Create a new key** replaces it: the old key stops working and other
devices sign out. Creating and replacing are separate requests, so an old tab
cannot rotate a key another device just made. **Sign out of this device** revokes
that device's session and
keeps the member's seat. There is nothing to set up — no email service, no OAuth
client and no extra secret. Sessions are indexed rows in D1 that hold only
hashes; the raw token lives in the device's HttpOnly cookie and local app
storage (the Orbit Now handoff). The key is the account: if both the key and
every signed-in device are lost, another member can remove the seat and send a
one-time rejoin link while it is reserved. Members who joined before keys
existed get a one-time offer, and can always make one in Settings; their current
devices keep working without one. Until a key exists, Settings shows a **No
sign-in key** badge, the offer returns after 7 days, and **Sign out of this
device** stays blocked.

**Make it yours:** Settings → Accent has the six circle colours (including the
new Citrus) and a custom colour well. Settings → Atmosphere adds four subtle
sky presets (Midnight, Dawn, Grove and Tide) without changing the accent or
anyone else's device. The circle's first active member is the admin: Settings →
**Admin dashboard** sets the circle colour for everyone (applied live and as
the launch default) and shows the short change log; each member can still
override Atmosphere on their own device or tap **Use circle**. The accent flows through primary actions, own-message
bubbles, focus rings, the install call-to-action and the Orbit Now surface.
`favicon.svg` and the generated app icons carry the same orbital mark.

## Privacy, export and your data

- **The server can read your messages and media.** Orbit has no end-to-end
  encryption; it needs plain text for thumbnails, push previews and optional
  tone assist. Other members of your circle see what you share there; phone
  numbers, status notes and shared spots are visible only to the circle.
- **Where it lives.** Cloudflare runs the app, the D1 database and the R2 media
  bucket. Push notifications pass through your browser maker's push service.
  There are no analytics, ads, remote fonts or third-party trackers.
- **Retention and deletion.** Messages and moments stay until deleted, leave or
  removal. Leaving and removal-with-delete remove D1 rows, R2 originals and
  every thumbnail. The last member leaving erases the circle's rows and every
  R2 object under its media and thumbnail prefixes. Reserved seats expire after
  30 days. Signing out revokes the session. Push subscriptions go when a member
  leaves, is removed or the push endpoint is gone. Short-lived rate-limit
  counters expire on their own; member counters also go on leave, seat release,
  expired-seat cleanup and circle delete.
- **Export.** Settings → **Export my data** downloads a zip with `export.json`
  (your profile, circle, members, moments and the messages you can see) and
  `media/` with the original photos and voice notes attached to those messages.
  Each original is streamed straight into the zip, not buffered in memory.
- **Delete the circle.** The last active member can delete the circle after a
  confirm in Settings; it erases the circle's and members' rows, member
  rate-limit counters, and every R2 object under the circle's media and
  thumbnail prefixes, including uploads never attached to a message.
- **One source for the note.** `docs/PRIVACY.md` builds the static `/privacy`
  page (readable with JavaScript off) and the Settings sheet; this README
  summarises it. The service worker leaves `/privacy` to the network, so a
  cached app shell never stands in for the page.
- **Lost key.** Another member can remove the seat and send a one-time rejoin
  link while it is reserved.
- **Security headers.** Every response carries a strict CSP (same-origin
  scripts, no unsafe inline script; the boot style is allowed by hash), HSTS
  over HTTPS, nosniff, frame, referrer and permissions headers. Existing static
  files get them from the generated `_headers` file; the Worker also sets them
  on API, client-route and static responses from `src/security.ts`, and gives
  `/sw.js` the app CSP so the service worker can fetch. The build uses the same
  CSP function for `_headers`, and the smoke check tests the Worker path for
  `/sw.js` directly.
- Full plain-language note (the source): [docs/PRIVACY.md](docs/PRIVACY.md).
  Readable page: `/privacy`; same sections in Settings.

## Little things that keep it simple

- **⌘K / Ctrl K** opens a command palette. It searches the messages already
  loaded on this device (never the server), jumps straight to a hit, and keeps
  the small everyday actions — people, moments, invite link, sharing, sounds —
  one keystroke away. On a phone, the same sheet is under **Settings → Search &
  jump**.
- **Unsent words survive.** A draft is saved to this browser, per circle, and
  restored on the next visit. Sending clears it; editing a message puts it back
  when the edit is cancelled.
- **A quieter feed.** The floating **Jump to latest** pill appears when you
  scroll back through old lines and counts messages that arrive while you are
  reading. A short burst of orbit sparks marks a signal; there is no continuous
  animation.
- **A quick emoji tray** sits beside the composer, inserting at the caret
  instead of replacing what is already written.
- **A status note** in Settings is a plain, 80-character line the circle sees
  under your name in People and in your card — useful for "deep work until 3"
  without another chat.
- **Moments count themselves down** on the home card, and adding one gets the
  same small celebration as a signal.
- **A little fun, tucked away.** A daily spark card deals a shared prompt; the
  same sheet has a one-tap dare roulette and a throwback picker that can jump
  to an old line or send it back around. Sparks are real messages, so they
  travel with the circle and work in the transcript, palette and push copy.

An installed iPhone app paints nothing until its JavaScript lands, so
`index.html` references iOS launch images for every iPhone and iPad screen size
still in use. They are generated by `bun run icons` into `public/splash-*.png`
(22 images, about 8 MB total). iOS fetches only the one image that matches the
device, once, when the app is added to the home screen — so the full set costs a
phone nothing on launch. They are the one reason to regenerate assets by hand.

`Orbit Now` is a second, smaller icon: `/mini` shows the squad, the last few
lines and six one-tap signals on one screen. Its manifest has id `/mini` and
starts at `/mini?widget=1`; full-app links add `from=orbit`, so a launch inside
the installed full app is not mistaken for an installed widget. The
widget's manifest and Apple touch icon use a distinct six-dot mark. The only
honest limit is native: a true widget-gallery item needs a native wrapper.

## Staying in touch

Every member can add or update a phone number in **Settings**; only the circle
can see it. Tapping the number, the call icon in **People**, or **Call** on a
message opens the phone's dialer; **Text** opens SMS. A person's card can copy
the number, save a vCard, share it through the native share sheet, and open
directions to a spot they are sharing. **People → Save circle contacts** exports
everyone with a number as one `.vcf`; a dated moment has a calendar button that
saves an `.ics` event to the phone's calendar.

**Locate.** The **Locate** button in the where row, or **Locate** in the command
palette, opens a sheet of small cards for fresh shared spots: the spot label (or
**Shared spot**), the person, the updated time and a **Map** link. Spots are
reciprocal and show only while your own sharing is on; spots older than 30
minutes are hidden, each member has one latest spot (no trail), and the newest
comes first. When sharing is off, the sheet offers **Share my spot**. Your own
card can save a **Spot label** of up to 40 characters.

**Offline text.** Text typed while offline stays in the chat as a pending bubble
and in the offline snapshot. A reload brings it back with the same `clientId`
and it sends once when the connection returns; the server returns the existing
row for a repeated `clientId`, so there are no duplicates. A failed send shows
the error line with **Retry** and puts the text back in the composer.

**Failed uploads.** A photo or voice note that fails to upload stays in the chat
as a bubble with its file preview or audio, any caption typed in the composer,
and a **Retry** button. Closing a sheet keeps the failed bubble in memory; a
reload clears it. While offline, Retry keeps the bubble and shows **Offline. Try
later.**; when the connection returns, Retry uploads the same file and confirms
the message with its caption.

## Desktop (Windows)

**Preview only.** The Windows shell is an unsigned prototype for 1.0. It is
not the 1.0 release (that is the installed web app in Chrome or Edge), and it
has no installer, code signing or update path. `desktop/` is a native window
around the same hosted app. It uses the WebView2 runtime that ships with
Windows 10/11 — no bundled browser, no Node.

```bash
cd desktop
cargo run --release                  # opens production
cargo run --release -- http://127.0.0.1:8787   # or a local dev server
```

The release profile is size-optimised (`opt-level = "z"`, LTO, `panic = "abort"`,
strip). If the local server is up, the shell opens it automatically; otherwise
it opens production.

`make-shortcut.ps1` creates a Start-menu shortcut for the built `orbit.exe`.

## How it stays fast

- **One boot request.** `/api/boot` returns the circle, members, last 60
  messages, pinned message, moments and config in a single D1 batch — the first
  screen costs one round trip instead of four. On production, the old sequence
  (config, me, messages, moments) measured 952 ms against 284 ms for the single
  call on the same circle, a 3.3× improvement before rendering even starts.
- **Instant relaunch.** The last screen is snapshotted to `localStorage`; a
  launch paints it before the network answers, starts `/api/boot` before reading
  the snapshot, then reconciles. Signing out or leaving the circle deletes it.
- **Fewer D1 round trips.** Message, state, read, place and profile writes batch
  auth, rate limit and the guarded write into one D1 round trip. React uses one
  D1 batch with a capped body read; leave uses one read batch, R2 media removal
  and one write batch. Cold starts check the schema in one query, skip it for
  health, config and media, and skip cleanup when nothing is expired. Preview
  medians on build `d91f499fc0`: react 120.7–128.6 ms (from 207.0), send
  122.8–126.3 ms, state 124.8–129.8 ms, boot 114.8–126.8 ms, history 109.3–111.3
  ms; cleanup single-call samples 251.3 and 524.6 ms (earlier runs 218.7–245.4
  ms, median 245.4 vs 445.7 baseline). The cleanup build `eb2470aa30` keeps the
  same round trips and local timings (boot 8.0, send 11.0, react 10.5 ms,
  cleanup 9.8 ms). Message actions share one stream listener, voice audio starts
  on first play, and the live dot pulse only changes transform and opacity.
- **A windowed transcript.** Only the rows near the viewport stay in the DOM;
  two spacers preserve the scrollbar, measured heights keep it honest, and a
  restored anchor holds the line being read in place while rows enter and leave.
  With 403 messages loaded, a full repaint now touches 18 rows and takes 14–28 ms
  plus 5–13 ms of layout; before, building 409 rows took 7–23 ms and laying them
  out took ~75 ms. A 60-message boot reconcile paints 18 rows instead of 60, and
  appending a message puts one new row in the DOM instead of repainting the
  transcript. A "Load earlier messages" button keeps older history reachable
  without a scroll gesture.
- **Content-hashed assets.** `app.js`, the stylesheets and the mini bundles
  carry `?v=<hash>`; the service worker serves them from disk forever, while
  navigations are answered from cache and refreshed in the background.
- **One batch of scroll work per frame.** Scroll events now schedule a single
  frame for the rail, jump pill and transcript window; the rail only writes the
  three values that actually changed instead of restyling itself on every
  pixel. A 100-event local probe dropped from 3.5 ms to 0.5 ms of synchronous
  handler time.
- **A smaller, earlier shell.** Release CSS is minified, the boot icon is
  preloaded, the service worker fills its shell in parallel and reloads only
  the HTML documents on install (the HTTP cache revalidates the rest), and
  appending a live message updates the transcript index instead of rebuilding
  all of it.
- **Release budgets.** The build fails if the gzip sizes pass 50 kB for
  `app.js`, 55 kB for the startup client, 55 kB for lazy chunks+CSS, 95 kB for
  the client total or 30 kB for the Worker (cap unchanged). On build
  `db6c4af0c0`: total shipped client gzip 93.2 kB (startup 47.2 kB, lazy
  45.9 kB), under the 95 kB cap; `app.js` is 33,238 B gzip; Worker is 30,321 B
  gzip, 399 B under the 30,720 B cap. The trust slice and media backup card
  fit under 30 kB with no cap change.
- **Cold launch targets.** `scripts/perf.mjs` fails the run unless cold first
  paint is <=125 ms, cold room open <=320 ms, cold startup bytes are
  <=43,000 B and People's first switch is <=42.7 ms. Build `5dc004134c` met all
  four on a quiet PC: 120 ms, 309.2 ms, 42,620 B and 31.9 ms (range 31.1–35.7 ms).
  On build `cb8b439435` startup bytes passed at 42,854 B median (42,806–42,887 B);
  the FCP, room and People gates still need a quiet-PC rerun (both loaded runs
  were discarded). A quiet rerun on `e96cdb3bf2` is also still needed. Play switch was 145.7 ms and is now 79.1 ms (range 66–90 ms);
  the 120 ms lazy warm-up keeps send at 61.3 ms.
- **Live cold launch and boot cache.** Versioned JS/CSS and chunks return
  one-year immutable headers; the service worker precaches only 7 shell entries
  and serves hashed chunks cache-first, with the deploy update path kept. Cold
  app requests are 4 (was 12) and cold wire bytes are 44.8 kB on build
  `cb8b439435` (was ~65.3 kB).
  `/api/boot` is cached for 10 seconds per session hash (memory and edge cache)
  and returns a partial payload if the extra queries take over 250 ms. On
  production build `cb8b439435` (Pixel 7 emulation, 5 warm-browser trials): cold
  FCP **232 ms** median (204–508 ms; target <1.5 s), cold room title wall
  **398 ms** median (359–1,135 ms), repeat FCP **68 ms** median (60–88 ms),
  repeat room title wall **176 ms** median (151–424 ms; target <700 ms); repeats
  were served by the service worker 5/5. The earlier boot cache run on
  `bfbf1200f9` had 20 calls — slowest full call 132 ms, then 19 hits 15–31 ms.
  See `docs/PERF.md` for the TTFB floor, the spike investigation and caveats.
- **Boot core + lazy chunks.** The first screen loads only the core; Play,
  People, Moments, Settings, admin/checkup, gate, share target, locate, palette,
  media and live realtime are content-hashed chunks loaded on first use and
  cached by the service worker on first tap. A failed load shows a clear retry
  message. `/build.json` reports the running app version and build hash.
- **No blur on the conversation.** `backdrop-filter` on a scrolling list is the
  most expensive thing an old phone can be asked to paint, so message bubbles
  and the composer are opaque.
- **Old-engine fallbacks.** Inputs are 16px so iOS never zooms on focus;
  `ResizeObserver` is optional; `100dvh` has a `100%` fallback. Flex gap is
  required (D5 baseline: current and previous major Chrome, Edge and Safari;
  iOS/iPadOS 16.4+ for push; see [Platform support and limits](#platform-support-and-limits)).
- **Images** are resized to 1280px on the device and encoded as WebP where the
  browser can, JPEG where it cannot. WebP at the same quality is typically
  smaller than JPEG, so uploads are lighter on a phone connection.
- **Thumbnails in the stream.** Every upload also gets 320px, 480px, 520px and
  640px JPEG thumbnails from the Worker (Photon/WASM), stored in R2 under the
  photo's signed capability. Photos use `srcset`/`sizes`; the lightbox still
  opens the full image. Six 1184×880 test photos cost 1,282,104 bytes full,
  150,678 bytes of 320px thumbnails at 1× (−88%), 314,724 bytes of 480px images
  for a 240px portrait at 2× (−75%), 364,830 bytes of 520px images for a 260px
  landscape at 2× (−72%), or 530,376 bytes of 640px images at 3× (−59%). Media
  URLs share one end-of-week expiry across responses, so the private, immutable
  cache can answer a reopened app: a second load fetched 0 image bytes. A
  source 320px wide or smaller, over 4 MP, or an undecodable format (AVIF/HEIC)
  falls back to the full image; JPEG EXIF orientation is applied and
  transparency is flattened onto white. Older photos get thumbnails on their
  first request.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| "Too many attempts" or HTTP 429 | Per-IP limits on create/join (8/hour) and per-member write limits (for example messages 120/min, state 30/10 min, leave 5/hour). Local: `bun run test:reset` clears the limits. |
| Stale app after a deploy | Installed PWAs update on the second launch by design. Close and reopen. |
| No notifications | `VAPID_JWK` not set, the browser permission was denied, or the Settings toggle is off. |
| Settings says push is not configured | The Worker has no `VAPID_JWK`; `/api/config` returns `pushKey: null`. |
| A member sees no shared spots | Sharing is reciprocal: you see others' spots only while yours is fresh. |

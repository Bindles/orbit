# Orbit

A private circle for up to six people. Presence, messages, voice notes, photos,
one-tap signals, a shared calendar, sparks and little games, phone numbers with
one-tap calling, one personal sign-in key, a toggleable "where are you",
push notifications, member removal with reserved seats and one-time invite-back
links — installable on iPhone, Android, Windows and the browser.

See [ROADMAP.md](ROADMAP.md) for the path to 1.0 and [CHANGELOG.md](CHANGELOG.md)
for what changed in each version. The current version is 0.9.0.

There are two home-screen surfaces: **Orbit**, the full room, and **Orbit Now**,
a one-screen widget with the last lines, presence, six signals and a quick
reply. Orbit Now installs as its own icon from the full app's install sheet and
uses the same circle. Opening it from the installed full app hands its session
across in the URL fragment, and the mini stores an HttpOnly companion cookie;
iOS copies cookies into a new Home Screen web app, so the installed mini can
keep working even when it has its own localStorage. If a device arrives without
either, its gate links back to Orbit to repeat the handoff.

No framework, no web fonts, no analytics. One TypeScript client (~46.4 kB gzip
app bundle, ~67.3 kB for the whole shell), one Cloudflare Worker (22.9 kB gzip,
with a small WASM image codec), D1 for data, R2 for media, managed realtime for
the live socket, and a small Rust shell for Windows.

```
.
├── src/
│   ├── worker.ts            Cloudflare Worker: API, auth, D1 schema, push, realtime ticket
│   ├── thumbs.ts            image header/orientation parsing + Photon thumbnail encoding
│   ├── thumb-sizes.ts       shared thumbnail widths + signed thumbnail URL
│   └── client/
│       ├── app.ts           the whole client (vanilla TS, one bundle)
│       ├── styles.css       the whole stylesheet
│       ├── sw.js            service worker: shell cache, push, share target, offline
│       ├── index.html       app shell
│       ├── mini.*           "Orbit Now": the installable one-screen widget surface
│       └── manifest.*       PWA manifests
├── scripts/
│   ├── build.mjs            esbuild client + Wrangler worker/wasm bundle + content hashing
│   ├── check.mjs            one command: typecheck, build, local server, reset, tests
│   ├── fetch-realtime.mjs   downloads the local realtime helper worker
│   └── icons.mjs            regenerates the PNG icons and iOS launch images
├── docs/                    operations note and release checklist
├── .github/workflows/       check.yml runs bun run check on GitHub Actions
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
bun run check              # typecheck, build, server, reset, 221 checks
```

`bun run check` runs typecheck and build, uses a local server already on
`127.0.0.1:8787` or starts its own, resets the local rate-limit table, runs
the suites, and stops only the server it started. Against a server you started
with `bun run local`:

```bash
bun run typecheck          # tsc --noEmit
bun run test:reset         # clears the local rate-limit table
bun run test               # 221 checks against the running local server
```

`.github/workflows/check.yml` runs `bun run check` in GitHub Actions on pushes
to `main` and on pull requests. It has not run there yet: this repository has
no remote.

The suites create real circles over HTTP and assert on the responses, then
leave them in the local database.

- `test/features.mjs` — 110 checks: states, places and TTL, reciprocity, phone
  and status-note validation/update/clear and circle visibility,
  asks/answers, reactions, sparks, boot play metadata, the single boot
  payload, sign-in keys, multi-device sessions, the key replacement guard,
  key rotation and revocation, state write rate limits, reaction removal on
  leave, the last-member circle delete, member removal with and without
  content delete, reserved seats counting toward the six seats, one-time
  re-admit links, early seat release, expired seats and links (aged in the
  local D1 file by a test helper), react meta normalization, react rate-limit
  atomicity and ordering, and last-leave cleanup of reserved seats and links.
- `test/smoke.mjs` — 111 checks: auth, sign-in and sign-out revocation, messages,
  media and thumbnails, edits, receipts, pin, tone fallback, rate limits,
  native manifest/service-worker contracts, a redacted leave broadcast, a
  live-socket presence probe, removed-socket and stale-ticket cutoff,
  rotated-room isolation, photo delete cleanup, removal-with-delete of a member's messages, moments,
  photos and thumbnails, one-time re-admit, and removal of the leaver's asks,
  photos, thumbnails and moments.

Circle creation is rate-limited per IP (8/hour), hence `test:reset` before a
re-run.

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
`/api/health` after each deploy.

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
- **Reply from a notification.** Push notifications carry **Reply** and **Open
  Orbit** actions. Reply focuses the composer directly, even from a cold
  launch. Opening an ordinary or ask notification focuses the room without
  reloading, so the scroll position and a half-written draft survive; an ask
  also lights the where-are-you control in place.
- **Native photo actions.** The photo viewer has **Share** (the system share
  sheet with a real image file where supported) and **Save**, with the same
  keyboard focus trap as the rest of the overlays.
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

**Invite without a new account.** In People, tap the invite code to copy it,
copy the join link, use the native share sheet, or open a ready-written text on
a phone or an email on any device. These are plain links — no contact access
and no extra service.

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
every signed-in device are lost, a full circle cannot re-admit that member.
Members who joined before keys existed get a one-time offer, and can always make
one in Settings; their current devices keep working without one.

**Make it yours:** Settings → Accent has the six circle colours (including the
new Citrus) and a custom colour well. Settings → Atmosphere adds four subtle
sky presets (Midnight, Dawn, Grove and Tide) without changing the accent or
anyone else's device. The accent flows through primary actions, own-message
bubbles, focus rings, the install call-to-action and the Orbit Now surface.
`favicon.svg` and the generated app icons carry the same orbital mark.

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

## Desktop (Windows)

`desktop/` is a native window around the same hosted app. It uses the WebView2
runtime that ships with Windows 10/11 — no bundled browser, no Node.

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
  preloaded, the service worker fills its shell in parallel, and appending a
  live message updates the transcript index instead of rebuilding all of it.
- **No blur on the conversation.** `backdrop-filter` on a scrolling list is the
  most expensive thing an old phone can be asked to paint, so message bubbles
  and the composer are opaque.
- **Old-engine fallbacks.** A one-time probe measures real flex-gap support and
  adds `.no-flexgap`, which the stylesheet turns into margins; inputs are 16px so
  iOS never zooms on focus; `ResizeObserver` is optional; `100dvh` has a `100vh`
  fallback.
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
| No notifications | `VAPID_JWK` not set, or the browser permission was denied. Settings shows a test button. |
| Settings says push is not configured | The Worker has no `VAPID_JWK`; `/api/config` returns `pushKey: null`. |
| A member sees no shared spots | Sharing is reciprocal: you see others' spots only while yours is fresh. |

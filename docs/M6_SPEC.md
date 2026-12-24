# Orbit M6 spec — Native feel after M5

> History. This was the M6 planning spec and is kept for record. The living spec is [docs/SPEC.md](SPEC.md).

Status: 24 December 2026. Paper only. This file changes no app code and adds no
route, table or permission. It follows M5 on local build `1444ffb66c`.

Nick's goal: **as close to a native Android app as possible, with speed above
all.** M6 is the Android polish milestone after M5. T20 (Native fallback
decision) stays the gate: run the M5 phone test first, then decide whether to
keep the PWA/WebAPK or start a native wrapper.

## Budget baseline and rule

M5 closes at:

| Budget | Used | Limit | Headroom |
| --- | --- | --- | --- |
| App JS gzip | 49,263 B | 51,200 B (50 KiB) | 1,937 B under limit |
| Proof margin | 49,263 B | 49,664 B (limit minus 1,536 B) | **401 B left before proof fails** |
| Client total gzip | 73.3 kB | 75 kB | about 1.7 kB |
| Worker gzip | 29.2 kB | 30 kB | about 0.8 kB |

**Rule for every M6 card:** keep the 50 kB app budget and the 1.5 kB proof
margin. The app has only 401 B of real room. Any app.js growth must be offset by
the same amount of trimming, not by raising a budget. CSS, manifest, HTML
shell, service worker and image costs are listed separately. No new route, no
schema migration, no analytics, no third-party host and no new permission.
Strict CSP stays.

## What already exists after M5

M6 builds on real pieces from M5. Some requested items are already partly done:

- Manifest: standalone display, `#07060c` theme and background, 192/512 any
  icons plus a 512 maskable icon, four shortcuts (**Send a signal**, People,
  Moments, Spark) and a `share_target` to `POST /share`.
- Service worker: versioned 18-URL shell cache, offline fallback text, share
  cache and push handling.
- App: snapshot painted before `/api/boot`, cached launch, back history stack
  for overlays and child sheets, refresh button, safe areas, bottom nav,
  `overscroll-behavior: none` on `body`, and `setAppBadge(n)` /
  `clearAppBadge()` from the existing unread count.
- Settings self-check and clear-local-data controls.

The work below closes the gaps and proves the phone result. It does not rebuild
what is already there.

## 1. Launch icon, mask, splash and theme color

**Current:** a maskable icon exists. Android makes the splash from the app
icon plus manifest background colour; there is no separate Android splash
image to set. The boot shell in `index.html` matches `#07060c`.

**Recommendation:** keep the dark `#07060c` splash and theme colour fixed so
launch never flashes white. Check the maskable art against Android's safe
zone (the key ring must sit inside the middle 80% circle, with full-bleed
background outside it). Regenerate `/icon-maskable.png` if the ring is too
close to the edge. Keep 192, 512 and maskable icons as separate entries. Add a
phone check for the masked icon and launch splash. Do not add a new splash
asset: Android ignores a manifest splash image and uses the icon and
background.

**Size:** S, 0.5–1 day.

**Cost:** app gzip **0 B**. Client total **0 B** (PNG assets are not in the JS
budget). Manifest text changes under 100 B raw. Shell image bytes stay well
under the 2 MB shell cap.

## 2. Android share target (receive text and links)

**Current:** M5 already declares `share_target` in
`src/client/manifest.webmanifest` with `POST /share` and `title`, `text`, `url`
and image `media`, plus the service worker `acceptShare` handler and draft
sheet. Orbit receives shared text and links today when Chrome or the WebAPK
calls it.

**Recommendation:** keep the current route and service worker path. Treat M6
as an audit and phone proof: check link only, text only, title only, text plus
link, overlong text (cut safely), empty share and mixed files. Keep the 4-file,
12 MB per-file limits. Keep share payloads in local Cache Storage until send
or discard. Fix copy or trimming in the existing service worker if a case
fails. No new server route and no upload before Send.

**Size:** S, 0.5–1 day (mostly phone and test work).

**Cost:** app gzip **0–100 B** (only if draft copy needs a fix). Worker **0 B**.
Service worker bytes are outside the app gzip budget; shell cache URLs stay 18.

## 3. Launcher shortcuts and app badge

**Current:** long-press shortcuts already list Send a signal, People, Moments
and Spark. The app already sets and clears the Badging API from `unread`; the
push handler sets a plain badge dot when the app is closed.

**Recommendation:** keep four shortcuts (Android's practical launcher limit).
Rename **Send a signal** to **New message** and keep **Moments**; keep People
and Spark. Make sure **New message** opens the room with the composer ready.
Keep the badge count from the existing in-app unread state and clear it when
the room is read or focused. On a closed-app push, keep the simple dot rather
than adding a server-side unread query just for a number. If a launcher ignores
the count, the dot is still the fallback. Phone-check long-press shortcuts and
badge set/clear on the installed app.

**Size:** S, 0.5–1 day.

**Cost:** app gzip **0–250 B**. The shortcut label is manifest-only (0 B app).
Badge code already exists; count/label fixes must stay under the 401 B proof
headroom, or trim the same bytes. Worker **0 B**, client total +0.25 kB at most,
no new icons.

## 4. System back gesture, pull-to-refresh trap and overscroll

**Current:** the app adds a history entry while an overlay is open and closes
child sheets back to their parent. `body` already blocks browser overscroll;
scroll surfaces use `overscroll-behavior: contain` in places.

**Recommendation:** keep the existing back stack. Do a gesture pass on the
phone: sheet → parent sheet → room → leave app. Guard against an extra history
entry when a sheet is closed by its X button. For refresh, **keep the explicit
Refresh room button and do not add a custom pull gesture**. Use CSS
`overscroll-behavior: contain` / `none` on the room scroller and sheets so a
drag at the top never triggers Chrome's page reload and never loses the draft,
scroll place or open sheet. Native Android bounce is not available to a PWA;
stable containment feels closer to native than a fake rubber-band animation.
Do not spend app bytes on touchmove pull logic or a spinner overlay.

**Size:** S, 1 day (mostly phone gesture checks and small CSS).

**Cost:** app gzip **0–100 B** for back-stack fixes. CSS about **50–100 B**
uncompressed, 0 B app gzip. Worker **0 B**. If back-stack code is not changed,
app cost is 0 B.

## 5. Custom offline page and fast cold start

**Current:** the service worker has a tiny inline offline page for a launch
with no cache at all. When a shell or snapshot exists, Orbit already paints the
cached chat first and reconciles `/api/boot` in parallel (about 26 ms cached
paint on local desktop at 390×844).

**Recommendation:** replace only the no-cache fallback with a small static
`/offline.html` and `/offline.css` (Orbit mark, **You are offline**, one plain
line, and a **Try again** button that reloads). Add both to the shell cache and
serve them with the same strict CSP rule (external CSS, no inline script).
Keep the cached shell and snapshot path ahead of the network: no boot delay, no
blank frame, no new loader. On cold start, measure first on Nick's phone; then
trim or defer non-room startup work (static copy already in the HTML shell,
non-critical work after first paint) rather than adding code. Do not add a
framework or split the bundle in a way that hides bytes from the proof.

**Size:** S–M, 1–2 days.

**Cost:** app gzip **0 B**. Client total **+0.4–0.6 kB gzip** for offline HTML
and CSS (within the ~1.7 kB client headroom). Shell cache grows by about 2 kB
and 2 URLs (18 → 20), far under the 2 MB cache cap. Worker **0 B**; service
worker inline page removal may reduce its file slightly. Startup trim target
**0 B app growth**.

## 6. WebAPK path and how to tell WebAPK from a shortcut

**Current:** the manifest already meets Chrome installability basics (name,
icons 192/512/maskable, standalone, start URL, service worker). Whether Chrome
mints a WebAPK depends on the phone having Google Play services and reaching
Chrome's WebAPK service.

**Recommendation:** treat WebAPK as the target, with the shortcut as fallback.
On Nick's phone, check in this order:

1. Long-press the Orbit icon → **App info**. A WebAPK shows an Orbit app entry
   with an uninstall option and a package name starting `org.chromium.webapk`.
2. Android **Settings → Apps → See all apps** shows the same separate Orbit
   entry with that package name. A plain shortcut does not; it belongs to
   Chrome and opens in a Chrome window.
3. On Chrome Android, open `chrome://webapks` if that build still exposes it
   and look for Orbit.
4. Open Orbit from the icon: a WebAPK has no browser bar, its own recent-apps
   card and a native splash; a shortcut may show Chrome chrome or a tab.

Record the result with the build hash. If it is a shortcut, do not change app
code first: confirm HTTPS, the manifest icons and the service worker, then
reinstall from Chrome's **Install app**. If the phone has no Play services or
WebAPK minting is blocked, record that fact; T20 uses it in the wrapper
decision.

**Size:** S, 0.5 day (phone check and record).

**Cost:** app gzip **0 B**; manifest/icon fix only if the check finds one.
Worker **0 B**.

## 7. What still needs a native wrapper — honestly

| Need | Web app / WebAPK now | Native wrapper needed? |
| --- | --- | --- |
| Chat, realtime, push, offline cached room, share target receive, shortcuts, back gesture, safe areas, dark splash | Works in installed PWA/WebAPK. | No. |
| Masked home-screen icon, theme colour, launch splash | Manifest + maskable icon; Chrome generates the splash. | No, once icon safe zone is verified. |
| Launcher shortcuts **New message** / **Moments** | Manifest static shortcuts (already present). | No, unless you want dynamic shortcuts that change at runtime. |
| Badge count while app is closed | Push sets a dot; exact unread count is set when the app opens. | Only for a guaranteed exact count or native launcher badge. |
| Real Android home-screen widget | Orbit Now is a second installable tile, not a home-screen widget. | **Yes.** Widget providers need native code. |
| Predictive back animation and fully custom native splash | Browser back gesture works; predictive preview is not offered to web apps. | Only for the native animation. |
| Play Store listing, native updates, notification channels | Install from Chrome/WebAPK; Web Push works. | **Yes**, if Play Store distribution is wanted. |
| Fast startup | Cached shell + local snapshot already paint first; WebAPK still starts Chrome's engine and loads app JS. | A WebView/TWA wrapper may cut shell startup but still uses WebView/Chrome; a rewrite is the only way to remove the web engine. Measure first. |
| Background services beyond Web Push | Not available. | **Yes**, if a future feature needs native background work. |

**Recommendation for T20:** keep the PWA/WebAPK if the M5 acceptance bar passes
and the phone shows a WebAPK. Do not build a wrapper for things the web app
already does. If the bar fails, or any main screen takes over one second, start
the native fallback named in M5. If the only gaps are a real widget, exact
closed-app badge or Play Store listing, choose a **thin wrapper (TWA or WebView)
around the same web UI**, not a second chat UI and not a Compose rewrite. A
wrapper for those gaps costs L (about 5–10 days plus release setup), adds an
APK of about 1–3 MB and a second build pipeline, and gives **0 B app gzip**.
Keep the web app as the source of truth in every case.

## Cost summary

| Item | Card | Size | App gzip cost | Other cost |
| --- | --- | --- | --- | --- |
| Launch icon mask, splash, theme | T21 | S (0.5–1 day) | 0 B | Manifest under 0.1 kB raw; icons only |
| Share target audit | T22 | S (0.5–1 day) | 0–100 B | Service worker only; 0 Worker |
| Shortcuts and badge | T23 | S (0.5–1 day) | 0–250 B | Manifest label; no new icon |
| Back gesture, overscroll, refresh trap | T24 | S (1 day) | 0–100 B | ~50–100 B CSS |
| Offline page and cold start | T25 | S–M (1–2 days) | 0 B | +0.4–0.6 kB client total; 2 shell URLs |
| WebAPK path check | T26 | S (0.5 day) | 0 B | Phone proof only |
| Thin wrapper spike (only if T20 says yes) | T27 | L (5–10 days) | 0 B | APK ~1–3 MB; separate release pipeline |

All app costs together must stay at or below **401 B** before the proof margin
fails; trim to keep at least **1.5 kB under 50 kB**.

## Cards T21 and up — one-line done-when

| Card | Title | Priority | Size | Done when (one line) |
| --- | --- | --- | --- | --- |
| T21 | Launch surface and WebAPK check | P0 | S | On Nick's phone the installed app has a clean masked icon, dark splash and matching status bar, and the result says WebAPK or shortcut with the build hash. |
| T22 | Share target check | P1 | S | Sharing text, a link, a title and an image from another Android app opens Orbit with the draft ready, and edge cases have tests. |
| T23 | Launcher shortcuts and badge | P1 | S | Long-press shows **New message** and **Moments** opening the right screen, and the badge shows unread count and clears when read. |
| T24 | Back, overscroll and refresh trap | P0 | S | Back gesture closes sheet, parent sheet, then room; top drag never reloads the page; no sheet or draft is lost. |
| T25 | Offline page and cold start | P1 | S–M | A no-cache offline launch shows the branded offline page with **Try again**, and a cached phone launch paints cached chat in under one second. |
| T26 | M6 proof and phone run | P0 | S | Phone checklist, WebAPK result, budgets, `bun run test` and `bun run test:proof` pass and are recorded with the build hash. |
| T27 | Thin wrapper spike (gated by T20) | P2 | L | Only if T20 says yes: a thin wrapper opens the same web app on Nick's phone, with cold start, back, offline and push measured and the wrapper scope written; no second UI. |

T20 keeps its existing definition: decide keep PWA or start fallback after the
M5 acceptance bar is recorded on Nick's phone.

## Open questions for Nick

Each has a recommended answer.

1. **When can you deploy the preview and run the five-minute phone test?**
   Recommended: deploy preview first, then run `docs/PHONE_TEST.md` before any
   M6 code starts. T20 and M6 both need that result.
2. **If the M5 bar passes, should we keep the WebAPK/PWA and add no wrapper?**
   Recommended: yes. Keep the WebAPK unless the bar fails or you want a native
   extra named below.
3. **Do you need a real Android home-screen widget, exact closed-app badge
   count, or a Play Store listing in M6?**
   Recommended: none for M6. Orbit Now, the push badge dot and Chrome install
   are enough first; revisit a thin wrapper only if one of these becomes a
   must-have.
4. **Should pull-to-refresh stay as the existing Refresh button, with browser
   pull reload blocked?**
   Recommended: yes. Keep the button and overscroll containment; do not add a
   custom drag gesture.
5. **Should the offline fallback be a small branded page with Try again, or a
   full cached room?**
   Recommended: small static page only when there is no shell at all; the
   cached room already shows when a snapshot exists.
6. **What should the badge show?**
   Recommended: exact unread count while the app is running; a plain dot on a
   closed-app push. Do not add server work for an exact closed-app number yet.
7. **Should the splash and status bar use the fixed dark `#07060c` or follow
   the chosen accent theme?**
   Recommended: fixed dark `#07060c` for launch and status bar, so there is no
   colour flash; the accent theme stays inside the app.
8. **If T20 says a wrapper is needed for native extras, what shape do you
   want?**
   Recommended: a thin TWA/WebView wrapper around the same web UI for widget,
   exact badge or Play Store only. Do not rewrite the chat UI natively unless
   the phone fails the speed bar.
9. **Can the preview have its push key (`VAPID_JWK` and subject) set before
   the phone test?**
   Recommended: yes. Without it, the notifications check fails on the preview
   for setup reasons, not app reasons.

## Open questions for the owner/engineer (short)

- Which screen gets the official cold-start "under one second" phone target?
  Recommended: the room from the home-screen icon, measured from tap to cached
  chat visible, using the same rule as T20 (any main screen over one second
  starts fallback).
- Is a second installable surface (Orbit Now) still part of the M6 phone pass?
  Recommended: yes, but keep it as a separate tile and do not call it a native
  widget.

## Out of scope

- No new server routes, tables or migration step.
- No offline send queue (U2), no queued writes, no new permissions.
- No analytics, crash reporting, remote fonts or third-party service.
- No Play Store release or native rewrite in M6 unless T20 chooses a wrapper
  for named native gaps.
- No budget increase. No second app UI.

## Acceptance checks for M6

1. T21: WebAPK or shortcut result is recorded with the build hash; masked icon,
   splash and theme colour look native on Nick's phone.
2. T22: text, link, title and image shares from another app reach the Orbit
   draft; edge cases are covered.
3. T23: **New message** and **Moments** shortcuts open the right screen; badge
   sets and clears.
4. T24: back gesture order is right; top drag never reloads the page; no sheet
   or draft is lost.
5. T25: no-cache offline launch shows the branded page and **Try again** works;
   cached launch paints cached chat first; phone cold start is measured.
6. T26: `bun run typecheck`, `bun run build`, `bun run test`, `bun run
   test:proof` and `bun run board check` pass; gzip budgets and the 1.5 kB proof
   margin pass; no new route or migration; strict CSP holds.
7. T27: runs only if T20 says yes; wrapper proof recorded before any full
   build.

# Orbit launch and navigation speed

Speed and memory numbers and method. Scope and rules live in [docs/SPEC.md](SPEC.md).
Measured locally on the production build on 2026-12-24.

## Command

```sh
bun run build && bun run perf:launch
```

`perf:launch` is `scripts/perf.mjs`. It serves the built app locally on
`http://127.0.0.1:8787`, seeds a fresh circle with 60 messages, opens a fresh
browser context for each cold launch, and removes its test circle afterwards.

## What was measured

- **Setup:** Chromium phone profile (`Pixel 7`, 412 x 839, deviceScaleFactor 2,
  locale en-US), 4x CPU throttle via CDP `Emulation.setCPUThrottlingRate`, local
  production build, 5 cold runs, median reported (not best).
- **First paint:** browser `first-contentful-paint`.
- **First room open:** `.stage` visible and the room title in `.top h1` painted.
  Orbit has one room, so the room is the room list.
- **Usable room list:** composer textarea visible and a message row in the
  viewport.
- **Send and see message:** tap send, message row exists, its meta line no
  longer says `sending…`, and the next frame completes.
- **Back to the list:** open People, call `history.back()`, People sheet is gone
  and the room/composer are visible again, next frame.

The page reports its own `requestAnimationFrame` timestamps with
`performance.now()`, so Playwright polling does not add to the numbers.

## Results (medians, 5 runs)

| Stage | First paint (FCP) | First room open | Usable room list | Send and see message | Back to the list |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before (commit `8778f25`) | 136 ms | 391.9 ms | 392.2 ms | 68.4 ms | 21.5 ms |
| After deferring cards and nav, one first layout pass, smaller first window | 140 ms | 344.9 ms | 345.7 ms | 63 ms | 26 ms |
| Final (also keeps post-paint work after the first frame) | 132 ms | 357.2 ms | 357.5 ms | 62.8 ms | 23.6 ms |

Run-to-run noise on this 4x-throttled phone profile is about +/- 20-30 ms, and
the first run in each batch is consistently slower. The final 5 runs were:
FCP `168, 132, 132, 132, 132`; first room open `402.7, 357.2, 335.4, 344.2,
362`; usable room list `403, 357.5, 335.7, 344.4, 362.4`; send `103.2, 66.8,
62.8, 56.2, 62.7`; back `16.8, 28.9, 23.6, 21.7, 24.7` ms.

Net against before: first paint -4 ms, first room open **-34.7 ms (-8.9%)**,
usable room list **-34.7 ms (-8.9%)**, send -5.6 ms, back +2.1 ms (unchanged
within noise).

## What changed and why

1. **First render lays out once.** Profiling showed `paintStreamEnd` reading
   `window.innerHeight` after the new DOM existed, forcing a layout before the
   rows were built (~98 ms under 4x CPU), then another layout to measure the
   rows. Capture the viewport estimate before replacing the DOM, use it for the
   first stream window, and let the static shell and rows lay out together.
   Also skip the duplicate `autoGrow()`/orbit refresh during the initial paint
   and mark the app hydrated after `renderHome()` finishes.
2. **Cards paint after the first frame.** The install and spark cards sit at
   the top of the scrolling list, not in the first usable screen. Building them
   before first paint cost about 45 ms of extra layout/reflow. They now paint
   on the frame after first paint, and the scroll position is adjusted so the
   newest message stays in place.
3. **Nav is appended after the first frame.** The fixed bottom nav does not
   affect document layout; appending it one frame later saved about 12 ms from
   the first layout.
4. **Smaller first stream window.** First paint mounts 160 px of overscan
   instead of 620 px; the rest fills during idle time after the frame.
5. **Post-paint timer starts after the first frame.** The 30 ms re-measure,
   scroll-to-bottom and rail update now run after `nextFrame`, so they cannot
   slip ahead of first paint when the main thread is busy.

## Bundle cost

`bun run build` reports `app.js` 143.5 kB -> 48.1 kB gzip. `bun run test:proof`
reports **49,224 B / 51,200 B**, leaving **1,976 B** of room (the requirement is
at least 1,500 B). The fixes cost about 190 B gzip versus the previous build;
the space is small UI scheduling, not a new dependency.

## Checks

- `bun run check` — pass.
- `bun run test:proof` — pass, including app gzip 49,224 B / 51,200 B.
- `bun run test:e2e` — 11/11 flows pass in Chromium, Firefox and WebKit.

## M7 T28 unified toasts (25 December 2026)

Build `b6d03c390e`. Same command (`bun run perf:launch`), 5 cold runs.

| Stage | First paint (FCP) | First room open | Usable room list | Send and see message | Back to the list |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before (build `32a06ac0f2`) | 136 ms | 372.1 ms | 372.9 ms | 67.3 ms | 25.4 ms |
| After (T28 toasts, build `b6d03c390e`) | 140 ms | 375.2 ms | 375.6 ms | 63.4 ms | 23.4 ms |

All five stages land within about 4 ms of the before run, inside the ±20–30 ms
run noise noted above; the toast change adds no work to the launch path. App
gzip is 49,431 B (233 B above the 1.5 kB proof floor); client total 74.4 kB;
Worker 29.8 kB. `bun run check` passes 416 checks, `bun run test:proof` passes
6/6, and `bun run test:e2e` passes 12/12 flows in Chromium, Firefox and WebKit.

## Performance stack and startup hardening (26 December 2026)

Build `33646eeb28` against the U3 baseline `41620ab88e`. Same command
(`bun run build && bun run perf:launch`), 5 cold runs, medians. `scripts/perf.mjs`
now also measures warm launch (reload with the service worker active and the
saved snapshot), page switches (click nav to painted sheet title), startup bytes
(sum of encoded body sizes the first document loads: HTML, CSS, JS, icon), JS
heap after GC and DOM node count.

| Metric | Before (`41620ab88e`) | After (`33646eeb28`) | Change |
| --- | ---: | ---: | ---: |
| Cold first paint (FCP) | 132 ms | 132 ms | 0% |
| Cold first room open | 329.7 ms | 368.3 ms | +11.7% (noise; same code ran 336.1 ms) |
| Cold usable room list | 329.8 ms | 368.6 ms | +11.8% (noise) |
| Warm first paint (FCP) | 132 ms | 104 ms | -21.2% |
| Warm first room open | 172.9 ms | 167.2 ms | -3.3% (same code ran 159.2 ms, -7.9%) |
| Warm usable room list | 173.0 ms | 167.2 ms | -3.4% |
| Page switch People | 35.2 ms | 32.3 ms | -8.2% |
| Page switch Play | 82.0 ms | 120.8 ms | +47% on a noisy run; same code ran 82.9 ms |
| Send and see message | 60.7 ms | 60.5 ms | -0.3% |
| Back to the list | 24.5 ms | 24.5 ms | 0% |
| Startup bytes, cold (gzip on wire) | 81,993 B | 82,005 B | +12 B (+0.01%) |
| Startup requests, cold | 8 | 8 | 0 |
| Startup bytes, warm (decoded from disk cache) | 244,144 B | 243,774 B | -370 B (-0.2%) |
| Startup requests, warm | 6 | 6 | 0 |
| Total shell gzip (index + CSS + app) | 69,310 B | 69,345 B | +35 B (+0.05%) |
| JS heap used / total (after GC) | 1.8 / 2.6 MB | 1.8 / 2.6 MB | 0% |
| DOM nodes | 394 | 394 | 0 |

Run-to-run noise on this profile is ±20–40 ms; the first cold run in each batch
is always slowest. The cold and Play rows above sit inside that noise; no code
on those paths changed except the guarded storage wrapper.

### Target verdict (honest)

- **15x faster on launch or navigation: not reached.** Warm launch is 3–8%
faster and warm FCP is 21% faster on this build. Cold launch is flat. The profile
shows the cost is parse and execute of one 148 kB `app.js` (about 120–140 ms of
the cold path under 4x CPU) plus first layout. A 15x cut needs a small boot core
with lazy feature chunks or a native container; that split was not done here.
- **3x lighter startup bytes: not reached.** Cold startup bytes are flat
(+0.01%) and total shell gzip is +35 B. The storage wrapper and boot guard cost
about 150 B gzip; copy trims offset most of it. The budget is unchanged: app
49,593 B / 51,200 B (71 B above the 1,536 B proof floor), client total 76,776 B /
76,800 B (24 B spare), Worker 29,601 B / 30,720 B.
- **Stability: improved.** A blocked or full `localStorage` (private mode,
blocked storage, quota) no longer crashes startup or loses settings: reads and
writes fall back to memory, and all saved data and drafts use the guarded
wrapper. A failed `boot()` now removes the boot screen and forwards to the
existing global error boundary (fault line with Reload) instead of leaving the
boot screen up forever. The service worker and snapshot guards stay in place.

### What changed

1. `scripts/perf.mjs` adds warm launch, page switches, startup bytes, heap and
DOM metrics, and total shell bytes reporting.
2. `src/client/storage.ts` adds `safeStorage`: tries the real `localStorage`,
falls back to memory when access throws or writes fail, and exposes `keys()` for
clear-data and draft cleanup.
3. `app.ts` uses the guarded store for every saved value and wraps `boot()` so a
rejection hides the boot screen and reaches the fault boundary. `mini.ts` uses
small guarded read/write/delete helpers for its token, theme and snapshot.
4. Copy trims on seven unasserted toasts and the client total keep both caps.
5. Unit checks: `test/m5-3.mjs` adds 3 checks (blocked storage fallback, full-disk
write fallback, startup guards) for 8/8.

Tried and reverted: skipping the first-paint row measurement and ring paint and
moving them to the next frame. Layout still runs before the usability check,
and the deferred work landed on page switches; the measured cold room open rose
to 367 ms and Play to 132 ms, so the change was reverted.

### Checks on this build

- `bun run check` — pass: 21 migration, 252 feature, 153 smoke, M5.1 8/8,
M5.2 2/2, M5.3 8/8, M6 19/19, M7 17/17 (480 total).
- `bun run test:proof` — 6/6 pass, app gzip 49,593 B / 51,200 B.
- `bun run test:e2e` — 18/18 flows in Chromium, Firefox and WebKit.
- Build hash `33646eeb28`; `bun run board check` passes (44 cards).

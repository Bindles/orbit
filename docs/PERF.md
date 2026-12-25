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

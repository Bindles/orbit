# Orbit release checklist

Preview first, verify, then production. Do not deploy a build that has not
passed the checks and the preview steps.

## Before you start

- [ ] `bun run check` passes: typecheck, build, 110 feature checks, 111 smoke
      checks.
- [ ] `CHANGELOG.md` describes the user-visible changes.
- [ ] Version is updated in `package.json`, `desktop/Cargo.toml` and
      `desktop/Cargo.lock`.
- [ ] The working tree is committed and tagged (first baseline: `v0.9.0`).
- [ ] If the deploy changes the D1 schema: export D1 and test a restore on
      preview first. The backup and restore drill (R5) is still open, so do not
      make a destructive schema change until it is done.

## Preview

1. Run `bun run build` and note the version and build hash it prints.
2. Deploy `deploy.json` to the preview environment of the Freebuff Sites project
   (`5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`).
3. Open `https://orbit-1e0esj-preview.freebuff.site/api/health` and check that
   `version` and `build` match the local build.
4. Open the preview URL. Sign in, send a message, reload, and check that the
   Settings footer shows the same build.
5. Confirm that a session created before the deploy still works.
6. Check the flows that the change touches. For a 0.9.x change, include:
   photos and thumbnails, leaving a circle, and Settings.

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

Rollback drill: not run yet (R6). Backup and restore: not ready (R5).

## Current baseline

| Item | Value |
| --- | --- |
| Version | 0.9.0 |
| Build | `b636be1c3a` |
| Tag | `v0.9.0` (earlier baseline `d419a21dc1`) |
| Preview | https://orbit-1e0esj-preview.freebuff.site/ |
| Production | https://orbit-1e0esj.freebuff.site/ |

## Last verification (18 Dec 2026)

| Check | Result |
| --- | --- |
| Local | `bun run check`: 75 feature checks, 93 smoke checks, typecheck and build pass. |
| Preview deploy | `d419a21dc1`, published. 17 live API checks passed; a session created before the deploy survived; media cleanup removed all four thumbnail widths. |
| Settings footer | Viewed in the browser on preview: shows `Orbit 0.9.0 · build d419a21dc1`; no old `Orbit 1.0` label. |
| Large-room cleanup | Local check: a leave with 201 tiny PNG items computed 1005 R2 keys across 3 delete chunks and removed all 201 stored originals. Bulk real thumbnails at that scale were not tested. |
| Production deploy | `b636be1c3a`, published (built from `136bb4f`). Verification used unauthenticated GET requests only: health/config version and build, shell and assets 200, `/api/boot` and `/api/me` 401, `/api/config` 200. An incognito browser load rendered the gate with `app.js` and `styles.css` 200 and no console errors. Build `b636be1c3a` runs its startup schema check on the first API request. No authenticated or HTTP write requests were made; D1 write count and R2 class A count stayed unchanged during verification. |
| Not done | No real-device pass. Backup and restore (R5) and the rollback drill (R6) are not run. |

## Preview and local build

| Item | Value |
| --- | --- |
| Version | 0.9.0 |
| Local build | `93f864e29c` |
| Preview build | `eb2470aa30` (published; not deployed to production) |

| Check | Result |
| --- | --- |
| Local | `bun run check` on `93f864e29c`: 110 feature checks, 111 smoke checks, typecheck and build pass. Removal smoke checks prove an open removed socket and a ticket minted before removal get no new broadcast and the old sockets cannot broadcast into the rotated room; the remaining socket receives the new message in the rotated room. The service-worker activation test checks old-cache replacement and a non-blocking reload of a rejoin window. Earlier on `eb2470aa30` (110 feature, 105 smoke): local benchmark (one run, ticket skipped): boot 8.0 ms, history 6.8 ms, me 7.3 ms, send 11.0 ms, react 10.5 ms, state 11.5 ms, read 17.1 ms, PNG upload 63.7 ms, JPEG upload 180.7 ms, cleanup 9.8 ms; in line with `d91f499fc0` medians. Earlier local browser scroll test on `b636be1c3a` covered row reuse. |
| Preview API | `eb2470aa30` health/config confirmed and published; `/api/boot` returns 401 without auth. Route benchmarks were run on `d91f499fc0` before the behavior-neutral cleanup; batching and round trips are unchanged. Two live API runs on `d91f499fc0` passed and cleaned up their circles (`leave` 200); baseline is the single `b297102a08` run. React 207.0 → 120.7–128.6 ms (earlier runs 119.8–122.9 ms). Cleanup single-call samples 251.3 and 524.6 ms vs 445.7 ms; earlier runs 218.7–245.4 ms, median 245.4 ms (1.8× faster); single-call cleanup is noisy. Other routes were 2–14% slower than the earlier baseline run in both runs (boot 111.5 → 114.8–126.8 ms, history 106.9 → 109.3–111.3 ms, me 105.6 → 108.5–112.2 ms, send 117.7 → 122.8–126.3 ms, state 114.6 → 124.8–129.8 ms, read 113.8 → 120.1–123.8 ms, ticket 144.2 → 169.0 ms, PNG upload 445.9 → 457.4–516.8 ms, JPEG upload 557.7 → 595.3–634.6 ms), consistent with network drift; no other route showed a clear speedup. The benchmark's leave has no media attached to messages and no stale reactions, so media and reaction cleanup are covered by smoke checks, not timed; its upload fixtures stay unreferenced in R2. |
| Local browser | Cached 0.9.0-shell upgrade: loaded a v0.9.0 cached shell on a fresh local origin (old gate, cache `orbit-old009`), then served the new client/service worker (build `154c2bf133`; same client and service-worker source in final build `93f864e29c`, which changed only the worker publish helper) on the same origin and navigated to `/?rejoin=...`; the new worker replaced the cache, auto-reloaded the window and showed the new rejoin gate. Mini: a removed member's open page cleared its token and snapshot and showed the session gate with no new ticket request. Main: removing another member triggered a fresh `/api/rt/ticket` and removed them from the list. Earlier browser run used client code from `f5a0e9d746`; assets loaded after clearing the service worker and caches: `orbit:stream` 2.5 ms (3.3 ms on `b297102a08`); `/api/boot` started at 43 ms and ended at 57 ms against `orbit:painted` 57.6 ms in the same run; 258 DOM nodes, 15 rows and 0 `audio` elements. The cleanup removed the profiling-only `orbit:stream` measure; `orbit:painted` remains. Earlier preview browser checks covered the gate, rejoin, key sheet, reserved seat, Invite back, full circle and live removal. |
| Not done | Production is on `b636be1c3a`, and preview is on `eb2470aa30`; local build `93f864e29c` is not deployed. The 30-day expiry is tested by backdating the local D1 row, not by waiting 30 days. The removal socket cutoff and rotated-room isolation pass local realtime smoke checks; browser checks used the local build and a simulated cached 0.9.0 shell, not a real old device. |

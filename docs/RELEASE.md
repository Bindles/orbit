# Orbit release checklist

Preview first, verify, then production. Do not deploy a build that has not
passed the checks and the preview steps.

## Before you start

- [ ] `bun run check` passes: typecheck, build, 104 feature checks, 105 smoke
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
| Build | `d419a21dc1` |
| Tag | `v0.9.0` |
| Preview | https://orbit-1e0esj-preview.freebuff.site/ |
| Production | https://orbit-1e0esj.freebuff.site/ |

## Last verification (18 Dec 2026)

| Check | Result |
| --- | --- |
| Local | `bun run check`: 75 feature checks, 93 smoke checks, typecheck and build pass. |
| Preview deploy | `d419a21dc1`, published. 17 live API checks passed; a session created before the deploy survived; media cleanup removed all four thumbnail widths. |
| Settings footer | Viewed in the browser on preview: shows `Orbit 0.9.0 · build d419a21dc1`; no old `Orbit 1.0` label. |
| Large-room cleanup | Local check: a leave with 201 tiny PNG items computed 1005 R2 keys across 3 delete chunks and removed all 201 stored originals. Bulk real thumbnails at that scale were not tested. |
| Production deploy | `d419a21dc1`, published. Read-only checks passed: health/config version and build, shell and assets 200, `/api/boot` and `/api/me` 401, wrong-origin write 403. Authenticated production check skipped to avoid changing production data. |
| Not done | No real-device pass. Backup and restore (R5) and the rollback drill (R6) are not run. |

## Next build (not in production)

| Item | Value |
| --- | --- |
| Version | 0.9.0 |
| Local build | `b636be1c3a` |
| Preview build | `b636be1c3a` (published) |
| Production build | `d419a21dc1` (unchanged; waits for user approval) |

| Check | Result |
| --- | --- |
| Local | `bun run check` on `b636be1c3a`: 104 feature checks, 105 smoke checks, typecheck and build pass. Guarded rate limit returned 429 on the 121st message; local benchmarks baseline → final medians: message send 36.9 → 15.8 ms, boot 17.4 → 9.7 ms, JPEG upload 384.5 → 173.9 ms. Browser scroll test: 10 shifts of 180 px added 21 rows and removed 12 with unique, sorted rows. |
| Preview API | `b636be1c3a` health/config confirmed; live API benchmark passed and cleaned up its circle (`leave` 200): medians baseline `c784056010` → `b636be1c3a`: message send 809 → 285 ms, reaction 589 → 356 ms, state 541 → 357 ms, JPEG upload 1455 → 893 ms (noisy), boot 354 → 184 ms, history 418 → 175 ms. Earlier functional checks on `c784056010` (24 checks: removal, reserved seats, rejoin links, service worker, cleanup) still describe the feature code. |
| Preview browser | Preview gate loaded on `b636be1c3a` with assets and no console errors. Earlier browser checks on `b4ac02c93a` and `c784056010` covered the rejoin gate, key sheet, reserved seat card, Invite back sheet, full-circle state and live removal. |
| Not done | Production deploy waits for explicit user approval. The 30-day expiry is tested by backdating the local D1 row, not by waiting 30 days. An open realtime ticket stays valid until its 5-minute expiry; the app signs out at once on the remove frame. A device still on the 0.9.0 cached shell can show the old gate on the first open of a rejoin link until one reload; the new service worker fixes later deploys. |

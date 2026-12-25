# Orbit status for Nick — 25 December 2026

The living spec is [docs/SPEC.md](SPEC.md). It is the single source of truth for what
Orbit is and where it goes. This file only says where the work stands right now.

Latest local build `b6d03c390e` (version `0.9.0`), branch `main`, committed and
pushed to GitHub [`Bindles/orbit`](https://github.com/Bindles/orbit).

- Production (live): https://orbit-1e0esj.freebuff.site/
- Preview: https://orbit-1e0esj-preview.freebuff.site/

Both environments are published and run build `32a06ac0f2` (deployed 24 December
2026). Build `b6d03c390e` is local only.

## Done

- Milestones M1 to M6 are built, tested and in the repo.
- M6: browser end-to-end tests (12 flows green in Chromium, Firefox and WebKit),
  cold launch speed work, and a trim pass.
- M7 started: T28 unified toasts. One toast style, short text (48 characters at
  most), at most two shown, placed above the composer and the keyboard. 5 unit
  checks and 1 browser flow cover the rules.
- Live site copy updated to the new spec wording (private device manager for
  family and friends: chat, locate, initiate, checkup).
- Docs sync: `docs/SPEC.md`, README, STATUS, PERF, DEPLOY, PHONE_TEST, SECURITY,
  PRIVACY and the older milestone papers now point at `docs/SPEC.md`.

## Numbers on this build

- App gzip: **49,431 B / 51,200 B** (1,769 B under the cap). Proof needs a
  1,536 B margin, so 233 B spare.
- Client total **74.4 kB gzip**; Worker **29.8 kB gzip**.
- Cold launch on the phone profile (`docs/PERF.md`): first paint 140 ms; first
  room open 375.2 ms; usable room 375.6 ms; send and see 63.4 ms; back to the
  list 23.4 ms.
- Checks: typecheck and build pass; 19 migration, 209 feature, 153 smoke, M5.1
  8/8, M5.2 2/2, M5.3 5/5, M6 15/15, M7 5/5; proof 6/6; e2e 12/12 flows in
  Chromium, Firefox and WebKit.

## Waits on you

1. **"Initiate" scope still needs your word.** Candidate meanings are in
   `docs/SPEC.md` section 8. Default until you decide: ring my own device plus
   send a ping to a member.
2. **Phone test**: follow `docs/PHONE_TEST.md` on your phone (Android or iPhone)
   and send back the results and the build hash (`32a06ac0f2`, the deployed
   preview/production build).
3. The other open questions in `docs/SPEC.md` section 13 (admin, location
   visibility, color schemes, M6 done gate, quiet hours) each have a default,
   so work can start without them.

## Open and known limits

- The server can read messages and media; there is no end-to-end encryption.
- Offline is read-only: Send is off and no queued send exists yet.
- No native Android app or Play Store app; Windows shell is preview only.
- Backups and the restore drill (R5) and rollback drill (R6) are not done yet.
- Proof margin has 233 B spare: the next app change needs matching trims or a
  budget decision.
- GitHub Actions CI is still red: the run on `76a5bb9` did not start because of
  GitHub account billing (spending limit). The workflow is in place.

## Next

- M7 (native feel and administration) is started. Next card: T29 notifications
  routing and controls, then the admin dashboard, device checkup cards and
  locate in small cards from `docs/SPEC.md` section 7.
- The phone test and Nick's "initiate" answer still wait on Nick.

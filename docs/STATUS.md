# Orbit status for Nick — 25 December 2026

The living spec is [docs/SPEC.md](SPEC.md). It is the single source of truth for what
Orbit is and where it goes. This file only says where the work stands right now.

Latest local build `d9c12c20ca` (version `0.9.0`), branch `main`, committed and
pushed to GitHub [`Bindles/orbit`](https://github.com/Bindles/orbit).

- Production (live): https://orbit-1e0esj.freebuff.site/
- Preview: https://orbit-1e0esj-preview.freebuff.site/

Both environments are published and run build `32a06ac0f2` (deployed 24 December
2026). Build `d9c12c20ca` is on `main` only; the deploy waits on the account that
owns the Orbit site in Sites.

## Done

- Milestones M1 to M6 are built, tested and in the repo.
- M6: browser end-to-end tests (12 flows green in Chromium, Firefox and WebKit),
  cold launch speed work, and a trim pass.
- M7 started: T28 unified toasts. One toast style, short text (48 characters at
  most), at most two shown, placed above the composer and the keyboard. 5 unit
  checks and 1 browser flow cover the rules.
- Push wording per platform: Settings tells iPhone users that alerts open Orbit
  with no Reply button, and Android and desktop users that alerts have Reply and
  Open buttons. README, `test/m6.mjs` (16 checks) and the settings browser flow
  match this wording.
- Live site copy updated to the new spec wording (private device manager for
  family and friends: chat, locate, initiate, checkup).
- Docs sync: `docs/SPEC.md`, README, STATUS, PERF, DEPLOY, PHONE_TEST, SECURITY,
  PRIVACY and the older milestone papers now point at `docs/SPEC.md`.

## Numbers on this build

- App gzip: **49,486 B / 51,200 B** (1,714 B under the cap). Proof needs a
  1,536 B margin, so 178 B spare.
- Client total **74.5 kB gzip**; Worker **29.8 kB gzip**.
- Cold launch on the phone profile (`docs/PERF.md`), last measured on build
  `b6d03c390e`: first paint 140 ms; first room open 375.2 ms; usable room
  375.6 ms; send and see 63.4 ms; back to the list 23.4 ms. This copy change
  adds no launch work.
- Checks: typecheck and build pass; 19 migration, 209 feature, 153 smoke, M5.1
  8/8, M5.2 2/2, M5.3 5/5, M6 16/16, M7 5/5 (417 total); proof 6/6; board
  check; e2e 12/12 flows in Chromium, Firefox and WebKit.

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
4. **GitHub Actions billing.** The repo is public now, but runs on `main` still
   did not start: run `51721263769` for `071f03d` and run `51655801204` for
   `76a5bb9` failed with "recent account payments have failed or your spending
   limit needs to be increased." Fix the payment or spending limit in GitHub
   Settings → Billing & plans, then re-run the latest Check workflow.
5. **Deploy to preview and production.** The Orbit Freebuff site
   (`5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`) is not in the Freebuff account this
   session can reach (Sites reports `environment_not_found`). Deploy build
   `d9c12c20ca` from the account that owns the Orbit site, preview first.

## Open and known limits

- The server can read messages and media; there is no end-to-end encryption.
- Offline is read-only: Send is off and no queued send exists yet.
- No native Android app or Play Store app; Windows shell is preview only.
- Backups and the restore drill (R5) and rollback drill (R6) are not done yet.
- Proof margin has 178 B spare: the next app change needs matching trims or a
  budget decision.
- GitHub Actions CI is still red: runs on `main` after the repo became public
  (for example `51721263769` on `071f03d`) did not start because of GitHub
  account billing. The workflow itself is in place.

## Next

- M7 (native feel and administration) is started. Next card: T29 notifications
  routing and controls, then the admin dashboard, device checkup cards and
  locate in small cards from `docs/SPEC.md` section 7.
- The phone test and Nick's "initiate" answer still wait on Nick.

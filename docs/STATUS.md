# Orbit status for Nick — 25 December 2026

The living spec is [docs/SPEC.md](SPEC.md). It is the single source of truth for what
Orbit is and where it goes. This file only says where the work stands right now.

Latest local build `9c076cbb94` (version `0.9.0`), branch `main`, committed and
pushed to GitHub [`Bindles/orbit`](https://github.com/Bindles/orbit).

- Production (live): https://orbit-1e0esj.freebuff.site/
- Preview: https://orbit-1e0esj-preview.freebuff.site/

Both environments are published and run build `32a06ac0f2` (deployed 24 December
2026). Build `9c076cbb94` is on `main` only; the deploy waits on the account that
owns the Orbit site in Sites.

## Done

- Milestones M1 to M6 are built, tested and in the repo.
- M6: browser end-to-end tests (18 flows green in Chromium, Firefox and WebKit),
  cold launch speed work, and a trim pass.
- M7 started: T28 unified toasts. One toast style, short text (48 characters at
  most), at most two shown, placed above the composer and the keyboard. 5 unit
  checks and 1 browser flow cover the rules.
- M7 T29: notification routing and controls. Tapping an alert opens the right
  target (message room, ask where cue, spark Play, Reply composer). Settings →
  Notifications has **Mute this room** and **Quiet hours** (off by default,
  22:00–07:00 device time); muted devices get no chat alerts and quiet hours
  hold all alerts except asks and test sends. 6 unit checks, 1 API check, the
  settings browser flow and 1 new routing browser flow cover it.
- M7 T30: admin dashboard. The circle's first active member is the admin (Nick
  as creator; the role passes to the next active member if they leave). Settings
  shows **Admin dashboard** to the admin only: one sheet sets the circle colour
  scheme (Midnight, Dawn, Grove and Tide), shows the short **Recent changes**
  log (newest first, eight at most) and applies the change live and as the
  launch default. Members follow the circle colour by default, can still pick
  their own Atmosphere, and can return with **Use circle**. Non-admins get 403
  and no entry. Migration step 4 adds `circles.admin`; `GET/POST /api/admin` is
  admin-only and rate-limited to 30 saves per hour per member. 20 migration
  checks, 8 API/role checks, 2 unit checks and a new browser flow cover it.
- M7 T31: device checkup cards. Settings → **Privacy** has a **Device checkup**
  switch, off by default, with a consent sheet; turning it off clears the server
  card. Settings → This device → **Device checkup** opens the member's own card
  with battery level and charging, free storage, connection type, app version,
  alert permission and last seen time; missing fields show **Not readable**.
  The admin dashboard lists **Device cards** for all active members and shows
  **Not shared** when off; members see only their own card and have no admin
  entry. Migration step 5 adds `members.device`; `GET/POST/DELETE /api/checkup`
  is owner/admin scoped for reads, sanitises fields, and limits saves and clears
  to 30/hour per member. 21 migration checks, 11 new API checks (229), 2 new unit
  checks (15) and a new browser flow cover it.
- M7 T32: locate cards. The where row has a **Locate** button and the command
  palette has **Locate**; the sheet lists one small card per fresh reciprocal
  spot, newest first, with the spot label (or **Shared spot**), the person, the
  updated time and a **Map** link. Spots older than 30 minutes are hidden,
  sharing off hides all cards and offers **Share my spot**, and each member
  keeps one latest spot (no trail). The member's own card saves a **Spot label**
  of up to 40 characters; `POST /api/place` trims and caps labels, blank labels
  store null, and a new position keeps the saved label. 6 new API checks (235),
  2 new unit checks (17) and a new browser flow cover it.
- U1 failed upload retry: a failed photo or voice upload keeps its bubble, blob
  preview, caption and a **Retry** button in the bubble. The composer text
  becomes the caption and is stored as the message body. Closing a sheet keeps
  the failed bubble in memory; Retry while offline keeps it and shows **Offline.
  Try later.**; Retry online uploads and confirms the message. Failed rows stay
  out of the offline snapshot and ride through a reconcile. 1 new API/source
  check (236) and a new browser flow cover it.
- U2 offline text outbox: text sent offline stays as a pending bubble and in
  the offline snapshot; a reload restores it with the same `clientId` and it
  sends once when the connection returns (the `online` event or a 2.5 s retry
  timer). A failed send shows the error line with **Retry** and puts the text
  back in the composer; Worker dedupe returns the existing row for the same
  `clientId`. 1 new check (237) and a new browser flow cover it.
- V1 Windows shell decision: desktop window title and shortcut description now
  say **Orbit Preview** (`72a5fcc`); `test/m6.mjs` covers both labels. Build
  unchanged.
- U6 app update path: deploy-to-deploy check added in `test/m6.mjs` (old shell
  caches deleted, current shell and share cache kept, **Update available.**
  Reload line wired); the feature was built with M5 T17. Build unchanged.
- Push wording per platform: Settings tells iPhone users that alerts open Orbit
  with no Reply button, and Android and desktop users that alerts have Reply and
  Open buttons. README, `test/m6.mjs` (17 checks) and the settings browser flow
  match this wording.
- U8 honest platform docs: README now has a **Platform support and limits**
  section (browser baseline, push limits and actions for iPhone/iPad, Android
  and desktop) and labels the Windows shell **Preview only**. The phone run is
  still not recorded on a real device.
- Live site copy updated to the new spec wording (private device manager for
  family and friends: chat, locate, initiate, checkup).
- Docs sync: `docs/SPEC.md`, README, STATUS, PERF, DEPLOY, PHONE_TEST, SECURITY,
  PRIVACY and the older milestone papers now point at `docs/SPEC.md`.
- CI is green: the `Check` workflow runs `bun run check` on push to `main`.
  Run `51735578325` on `29486ae` passed all steps on a GitHub runner. Earlier
  runs on `76a5bb9` and `071f03d` did not start because of GitHub account
  billing; run `51735182683` on `2fce4bd` exposed `test:reset` failing on a
  fresh database, fixed in `29486ae` by booting the Worker once before reset.

## Numbers on this build

- App gzip: **49,659 B / 51,200 B** (1,541 B under the cap). Proof needs a
  1,536 B margin, so 5 B spare.
- Client total **76,516 B gzip** (284 B under the 76,800 B cap); Worker
  **29,360 B gzip** (1,360 B under the 30,720 B cap).
- Cold launch on the phone profile (`docs/PERF.md`), last measured on build
  `b6d03c390e`: first paint 140 ms; first room open 375.2 ms; usable room
  375.6 ms; send and see 63.4 ms; back to the list 23.4 ms. U1 and U2 are not
  re-measured on the phone profile.
- Checks: typecheck and build pass; 21 migration, 237 feature, 153 smoke, M5.1
  8/8, M5.2 2/2, M5.3 5/5, M6 19/19, M7 17/17 (462 total); proof 6/6; board
  check (44 cards); e2e 18/18 flows in Chromium, Firefox and WebKit.

## Waits on you

1. **"Initiate" scope still needs your word.** Candidate meanings are in
   `docs/SPEC.md` section 8. Default until you decide: ring my own device plus
   send a ping to a member.
2. **Phone test**: follow `docs/PHONE_TEST.md` on your phone (Android or iPhone)
   and send back the results and the build hash (`32a06ac0f2`, the deployed
   preview/production build).
3. The other open questions in `docs/SPEC.md` section 13 (admin, location
   visibility, color schemes, M6 done gate) each have a default,
   so work can start without them.
4. **Deploy to preview and production.** The Orbit Freebuff site
   (`5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`) is not in the Freebuff account this
   session can reach (Sites reports `environment_not_found`). Deploy build
   `9c076cbb94` from the account that owns the Orbit site, preview first.

## Open and known limits

- The server can read messages and media; there is no end-to-end encryption.
- Offline text queues as pending text in the snapshot and retries on reconnect; failed media retries in memory until reload.
- No native Android app or Play Store app; Windows shell is preview only.
- Backups and the restore drill (R5) and rollback drill (R6) are not done yet.
- Proof margin has 5 B spare: the next app change needs matching trims or a
  budget decision.
- Admin is only the first active member; there is no second admin or admin
  grant yet. The change log shows each changer's name and when.

## Next

- M7 cards T28 to T32, U1 failed upload retry and U2 offline text outbox are
  done (local build `9c076cbb94`, not deployed). The M7 real-phone pass waits
  on the preview deploy.
- The phone test and Nick's "initiate" answer still wait on Nick.

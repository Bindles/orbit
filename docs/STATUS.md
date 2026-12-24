# Orbit status for Nick — 24 December 2026

Local build `d7f0538a65` (version `0.9.0`) on branch `main`. Nothing was
pushed or deployed. Preview stays on `8b55878a5b`; production on `b636be1c3a`.

## Done on M5

- Android feel (T15–T19) is done locally: home screen icon and splash, bottom
  bar, safe areas, back and refresh buttons, 44 px targets, no grey tap flash,
  offline shell, notification switch, share target and update line.
- M5.1–M5.3 are done locally: capped transcript and jump-to-latest pill; slow
  links keep drafts and retry safely; reconnect, read receipt and upload
  failures behave.
- Phone acceptance is not done. It waits on the preview deploy.

## Done on M6

- Spec in `docs/M6_SPEC.md`. T22 share target fields and edge cases; T23
  **New message** and **Moments** shortcuts plus unread badge; T24 back
  button and overscroll; T25 cached offline page and cold start; T26 rewritten
  `docs/PHONE_TEST.md` and `docs/DEPLOY.md`; T20 decision paper (keep the web
  app if the phone run passes; fallback triggers named).
- Extra local passes: security and privacy limits; real leave and Delete my
  data; accessibility labels, targets, contrast and focus; keyboard path to
  the message action menu with focus back on the message row; privacy choices
  for tone assist and push previews (both off by default, each asks before
  turning on; push previews carry no message text unless agreed); trim pass
  with no new features (shared error-toast helper, shorter UI copy, unused
  CSS variables removed; worker/client boundary and debug scan clean).

## Numbers on this build

- App gzip: **48,970 B** / 51,200 B (2,230 B under the 50 KiB cap). Proof
  needs a 1,536 B margin, so 694 B spare (up 675 B from 19 B). Client total
  73.9 kB; Worker 29.8 kB.
- Cold start: **127 ms** in the 50-room audit (fresh open, shell cached, no
  snapshot). Earlier normal-room cold start: 58.6 ms median.
- Cached open: **32 ms** in the 50-room audit. Earlier normal-room cached
  open: 26–28 ms.
- Perf at 50 rooms (one room with 500 messages): 12 older pages in 278 ms;
  180 scroll frames, 0 slow, worst 16.8 ms; at most 11 rows mounted; JS heap
  2.1 MB; snapshot 12.3 kB (40 messages).
- Checks pass: 19 migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2,
  M5.3 5/5, M6 15/15; proof 6/6; trim browser check 8/8; earlier keyboard
  menu browser check 7/7; privacy choice browser check 12/12.

## Committed locally

- Trim pass for build `d7f0538a65`: shared error-toast helper, shorter UI copy,
  unused CSS variables removed; docs updated.
- `157cb20` privacy choices for tone assist and push previews; docs.
- `2db6dbf` keyboard message menu and focus return; copy trims; docs.
- `b944747` accessibility pass. `4f19aaa` real leave and Delete my data.
- `cda1d0b` security and privacy limits. `e5e455b` T20 paper and perf audit.

Earlier M5/M6 commits are in `git log`. This status file is the next commit.

## Waits on you

1. **Preview deploy** (preview only; never production). Approve this single
   Freebuff Sites action:

   `sites deploy — siteId 5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62, environment preview, manifestPath deploy.json, new requestId`

   First check preview secrets `VAPID_JWK` and `APP_SECRET` are set. Then run
   the three checks in `docs/DEPLOY.md` and confirm build `d7f0538a65`.
2. **Phone run**: follow `docs/PHONE_TEST.md` on your Android phone in Chrome.
   Send back the results and build hash. Then decide T20: keep the web app or
   start the native fallback with the failed trigger named.

## Open and known limits

- Preview has not got this build yet; nothing is checked on your phone.
- Phone checks for share target, launcher shortcuts and badge are pending.
- The server can read messages and media; there is no end-to-end encryption.
- Offline is read-only in M5/M6: Send is off and no queued send exists yet.
- No native Android app or Play Store app; Windows shell is preview only.
- No remote or CI yet. Open release-gate cards include R1 tag tidy-up, R4
  operations note, R5 backup and restore drill, V4 security review, V5
  release candidate. Backup and restore are not drilled yet.
- Proof margin has 694 B spare: the next app change needs matching trims or a
  budget decision.

## Next three cards, in order

1. **T20 — Native fallback decision**: record the phone result and choose keep
   web app or start the native fallback.
2. **R4 — Operations note**: fill owner names and secret rotation steps.
3. **R5 — Backup and restore drill**: export D1, restore on preview, decide
   where media copies live, and write the data-loss and restore targets.

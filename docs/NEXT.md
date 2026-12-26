# Orbit next steps

26 December 2026. Nick put Orbit third tonight behind a new game project and
iron. Keep the next card small and focused. Do not start a redesign.

## Ranked options

### 1. Trust before 1.0: backup, restore and rollback (recommended)

**User benefit.** A member can trust that a lost phone, a bad deploy or a
deleted circle does not lose the circle's history. We can recommend Orbit to a
non-technical friend and bring the server back if a release goes wrong.

**Work size.** M, about one week. Do R5 (D1 export, independent R2 media copy,
restore on preview, write RPO/RTO in `docs/OPERATIONS.md`), R6 (run the rollback
drill on preview and record it in `docs/RELEASE.md`) and V4 (CSP, headers,
session/key flow, secret scan and dependency audit review). No new screen and no
new social feature.

**Risk.** Low to medium. The code risk is low because this is mostly scripts,
docs and drills. The main risk is an honest one: we may find that R2 media has
no cheap independent copy, and then Nick must accept and record the media loss
limit in writing. The restore drill must use preview data, never production
data.

### 2. Accessibility and real-device proof

**User benefit.** Every member can read and use Orbit: clear contrast, labelled
controls, keyboard and screen-reader use, 200% zoom, 44 px targets and reduced
motion. The native feel is checked on a real Android phone, iPhone, Windows
browser and Mac browser instead of only emulation.

**Work size.** M, about one week. Do U5 (label and contrast audit, focus and
keyboard pass, 200% zoom, reduced-motion pass, 320 px width, axe check in
`bun run check`) and U7 (record the device matrix in docs). Keep the app under
its 50 kB gzip cap while fixing gaps.

**Risk.** Medium. A real phone run needs Nick's time and a phone, and it can
show that a flow still feels off. Accessibility fixes touch many small styles
and labels, so a test can fail late. No server schema or data change.

### 3. Orbit Now home-screen tile and quick actions

**User benefit.** The second installable screen becomes a better everyday
shortcut: faster open, clearer last signals, and a small refresh/retry state
when the phone is offline.

**Work size.** S to M, about half a week. Polish the mini surface, its offline
snapshot and install handoff. Keep its own manifest and small bundle unchanged
in shape.

**Risk.** Medium. Android Chrome support for a second nested installable app is
uneven, so a fix may not work on every launcher. It adds user-facing surface
while 1.0 trust work is still open. Do this only if quick polish is more useful
than release safety.

## Recommendation

Build **option 1: trust before 1.0**. It closes real 1.0 gate items, needs no
redesign, and does not need a quiet PC for timing work. Start with R5 on preview,
then R6 rollback, then V4. Keep option 2 as the next card after the phone run.
Do not start option 3 tonight.

## Status after media backup card (26 December 2026, build `db6c4af0c0`)

Option 1 is in and media now travels with it: owner-only circle backup is a
ZIP with `backup.json` and the circle's R2 media under `media/`; content
saved copies are ZIPs with media and rollback puts deleted media back with the
same ids. The media part is capped at **25 MiB = 26,214,400 bytes** per backup
or content copy (manifest 256 KiB, restore body 26 MiB, settings copy 64 KiB),
and over the cap is refused with 413 `media_too_large` instead of dropping
media. Missing media gets 400/409 `missing_media`. The Worker still fits the
unchanged **30 kB** cap: 30,321 B gzip (399 B under 30,720 B) after moving
more SQL statements to the static `migrations.json` asset. Previous trust
slice and size fit (builds `2781f81a24`, `035f3c28fc`) stay recorded above and
in `docs/STATUS.md`.

Still open in option 1: independent R2 media copy, scheduled D1 export, a real
restore and rollback drill on preview with preview data, and writing RPO/RTO
in `docs/OPERATIONS.md`/`docs/RELEASE.md`. Also do a real-phone pass on backup
download/restore and rollback media. Next card: finish those, then option 2
after the phone run. Do not start option 3.

## Quick cold-gate check later

The local cold gates need a quiet PC because Fortnite or `rustc` can use several
cores. When both are stopped, run:

```sh
bun run build && bun run perf:launch
```

That is the fastest check: 5 cold runs on the local production build, about one
minute. It reports cold FCP, cold room open, People switch and cold startup
bytes, and fails if any cold gate misses. The last clean pass was on
`5dc004134c`; `cb8b439435` and the follow-up build still need a quiet run.

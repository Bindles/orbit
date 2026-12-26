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

## Status after client size trim card (26 December 2026, build `3f81a05bac`)

The counted client total dropped from **95,299 B (93.2 kB print)** to **90,366 B
(88.3 kB print)**, a cut of **4,933 B**, while keeping circle media backup and
rollback intact. The new lazy `/shell.json` data file is **11,043 B raw / 3,265 B
gzip**; it is served as cached static data outside the JS/CSS ceiling like
`/privacy` and `/migrations.json`. Counting it too brings the full shipped
client to **93,631 B (91.4 kB print)**, still **3,649 B under** the 97,280 B cap.

| Item (gzip, level 9) | Before (B) | After (B) | Change (B) |
| --- | ---: | ---: | ---: |
| `app.js` | 33,174 | 33,049 | -125 |
| `mini.js` | 4,302 | 4,302 | 0 |
| `styles.css` | 6,167 | 6,167 | 0 |
| `chat.css` | 2,774 | 2,774 | 0 |
| `features.css` | 7,002 | 7,002 | 0 |
| `people.css` | 2,120 | removed | -2,120 |
| `mini.css` | 2,218 | 2,218 | 0 |
| `offline.css` | 570 | 570 | 0 |
| `offline.html` | 359 | 359 | 0 |
| `index.html` | 1,511 | 1,512 | +1 |
| `chunks/admin` | 1,625 | 1,625 | 0 |
| `chunks/admintools` | 1,914 | 1,924 | +10 |
| `chunks/chunk` (shared `files.ts`) | 1,456 | 1,456 | 0 |
| `chunks/gate` | 2,479 | 2,479 | 0 |
| `chunks/install` | new | 1,952 | +1,952 |
| `chunks/live` | 2,545 | 2,545 | 0 |
| `chunks/locate` | 887 | 887 | 0 |
| `chunks/media` | 2,243 | 2,243 | 0 |
| `chunks/moments` | 1,080 | 1,080 | 0 |
| `chunks/palette` | 3,997 | 3,997 | 0 |
| `chunks/people` | 3,301 | 3,301 | 0 |
| `chunks/play` | 1,897 | 1,897 | 0 |
| `chunks/settings` | 6,513 | 5,054 | -1,459 |
| `chunks/share` | 1,973 | 1,973 | 0 |
| `chunks/shell` | 3,192 | removed | -3,192 |
| `/shell.json` (lazy static data) | n/a | 3,265 | +3,265 outside total |
| **Startup client** | 48,301 | 48,177 | -124 |
| **Lazy chunks + CSS** | 46,998 | 42,189 | -4,809 |
| **Client total (counted)** | **95,299** | **90,366** | **-4,933** |
| **Worker `worker.js`** (94,717 B raw) | 30,321 | 30,320 | -1 |

Worker cap is 30,720 B: **400 B under**. Client cap is 97,280 B: **6,914 B
under** counted, **3,649 B under** with `/shell.json` included.

What changed:

- Removed the duplicate `people.css` (2.1 kB gzip); `features.css` already had
the same People, sheet and button rules, plus the newer safe-area versions.
People now loads `features.css`, and the first input still warms People.
- Moved the icon sprite, prompt decks and empty-state art from a lazy JS chunk to
cached `/shell.json`, fetched with the build version only after first input or
on Play open. No new request at boot: cold requests stay 4.
- Split install, privacy-note and Orbit Now helpers out of `settings` into a
new lazy `install` chunk; `settings` fell 6,513 → 5,054 B gzip.
- Moved four Settings/Admin-only notice strings out of `app.js` into their lazy
chunks; `app.js` fell 125 B and startup client fell 124 B.
- No new dependency, no install, no R2 spend, no production change, no restore
drill.

Checks (all green): `bun run check` **517** (21 migration, 275 feature, 157
smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7, M6 22/22, M7 17/17); proof 6/6;
board 44 cards; full e2e **19/19** in Chromium (39.1 s), Firefox (67.3 s) and
WebKit (40.1 s), 174.1 s total.

Boot numbers (`bun run perf:launch`, local build, 4× CPU throttle, 5 runs,
median): cold first paint **216 ms** (runs 300, 208, 216, 228, 212); repeat /
warm first paint **200 ms** (188–288 ms); repeat room open **327.7 ms**
(324.1–358.9 ms); cold room open 588.7 ms; People switch 91.8 ms; Play switch
189 ms; cold startup bytes **42,815 B** (range 42,777–42,849 **PASS** <=43,000),
4 cold requests, 3 repeat requests. The cold FCP, room and People timing gates
failed because `UnrealEditorFortnite-Win64-Shipping` was running on the PC
(warm FCP was 200 ms against 88 ms on the last quiet run); the run is recorded
as measured and the quiet-PC timing pass remains open.

Still open: a quiet-PC `perf:launch` pass; real-phone checks including backup
media; R5/R6 independent R2 media copy, scheduled D1 export, preview restore and
rollback drill with preview data, and RPO/RTO in `docs/OPERATIONS.md` /
`docs/RELEASE.md`.

## Recovery decision doc (26 December 2026)

Wrote `docs/RECOVERY-PLAN.md` for Nick to approve in one read. It adds no
bucket, cron job, trigger, code or spend. It recommends **RPO 24 h** and
**RTO 4 h** for a lost room or database, and **RTO 1 h** for one lost media
file, with the honest note that Orbit has no timed promise today. It gives
estimated costs for a second R2 media copy at 10, 100 and 1,000 circles and
for a daily D1 export kept 30 days in a private backup bucket. The three
approval items at the top are the RPO/RTO numbers, the second R2 bucket with a
$1 per month cap, and the daily D1 export run by GitHub Actions. Smallest
automatic step first: daily D1 export. Still open after approval: build the
export workflow, build the media copy, run the preview restore and rollback
drill with preview data, and record the proven times in `docs/OPERATIONS.md`
and `docs/RELEASE.md`. All costs are estimates with assumed prices named in
the doc.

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

## Status after admin visual review card (26 December 2026, build `3c6a4962df`)

Owner visual pass on preview at 390 × 844 px found real issues and fixed them:
saved-copy rows used half-width, full-height Restore buttons with no gaps;
Settings switches filled the text-input width and ran off screen; This device
and Your data headings sat tight under the button row; saved copies stayed
empty after a colour change until the sheet reopened; colour labels showed raw
keys (`tide to midnight`); recent changes did not say they were colour
changes; the saved-copy empty state did not say how copies are made; the
restore confirm contradicted itself on a non-empty circle and the refusal toast
was vague; Delete my data only mentioned messages though it also removes
photos, voice notes and moments; and the People invite hint was cryptic.
Long circle names already truncate cleanly in the top bar and show full in
Settings; backup download, filename, rollback restore, non-empty/invalid
restore refusals and People fit at 390 px.

Sizes: client total 90,567 B gzip / 88.4 kB print (6,713 B under cap), Worker
30,321 B gzip (399 B under cap). Checks (all green): `bun run check` 519
(21 migration, 277 feature, 157 smoke, M5.1 8/8, M5.2 2/2, M5.3 8/8, lazy 7/7,
M6 22/22, M7 17/17); proof 6/6; board 44 cards; e2e 21/21 in Chromium and
WebKit, Firefox 21/21 on rerun after one unrelated locate timeout. Preview
published `orbit-admin-visual-20261226-preview` on build `3c6a4962df`; temp
circle deleted. Production stays `2781f81a24`; no restore drill, R2 spend,
cron or install. Recovery plan approvals still wait for Nick. Still open: a
real-phone pass, quiet-PC launch run, and the three recovery approvals.

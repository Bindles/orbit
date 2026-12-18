# Changelog

User-visible changes to Orbit. Version 1.0.0 is the release target and is not
shipped yet.

## [Unreleased]

### Added

- Remove a member from their profile card after a confirm. Choose **keep their
  history** or **delete their messages and moments**; their sessions, push
  subscriptions, phone, note, place and sign-in key stop at once. The seat stays
  reserved for 30 days and counts toward the six seats.
- Reserved seats appear in People with **Invite back** and **Release seat**.
  **Invite back** makes a one-time link that restores the same member, replaces
  their sign-in key and posts a system line. The link fails after one use or
  after the seat ends.
- A full circle hides the invite code, link and rotate actions and says why.
- Removal, rejoin and release use atomic claims: two concurrent requests cannot
  consume one link twice or replace a seat twice. A concurrent leave sweep also
  deletes media still stored in the shared circle.
- Rejoin links are fetched from the network first by the service worker. On a
  device still running the cached 0.9.0 shell, the new worker reloads an open
  `?rejoin` window once during activation, so the link opens the rejoin gate on
  the first try.
- Removing a member rotates the circle's realtime room. Their open socket and
  unused tickets stay in the old room and receive no further broadcasts at
  once; other events look up the current room at publish time, so a request
  that started before removal lands in the fresh room. The main app signs out
  and closes its socket, Orbit Now signs out and stops reconnecting, and
  remaining clients reconnect to the fresh room.
- Expired seats and links are tested by backdating a reservation in the local
  D1 file: the expired link returns 404, the seat leaves the reserved list and
  the old name and seat can be used again.
- 221 HTTP checks: 110 feature and 111 smoke, including react meta normalization, react rate-limit atomicity and ordering, last-leave cleanup of reserved seats and rejoin links, removal socket cutoff and rotated-room isolation.

### Changed

- Performance pass: auth loads the circle in the same D1 query, rate limits use
  one guarded atomic statement (denied requests stay read-only), boot, People
  and history batch their reads, media URLs cache one HMAC per circle and week,
  and realtime publish runs after the response with ordered event groups and
  paced retries.
- Photo thumbnails resize down a shrinking source chain with Catmull-Rom,
  skip the alpha pass for JPEG and use v2 keys. Upload thumbnails run in
  `waitUntil`; the signed thumbnail route still regenerates on a miss. A local
  1280px thumbnail encode fell from 210.6 to 101.1 ms and total bytes fell about
  6%. Local upload medians: JPEG 384.5 → 173.9 ms, PNG 152.3 → 73.1 ms.
- Transcript scroll shifts reuse rows that stay in view and measure only new
  rows. A browser test on 10 shifts of 180 px added 21 rows and removed 12,
  instead of rebuilding the 13–22-row window each shift. Orbit capsules skip
  unchanged rebuilds.
- Measured local medians (before → after): message send 36.9 → 15.8 ms,
  reaction 28.9 → 11.5 ms, state 27.7 → 11.5 ms, `/api/boot` 17.4 → 9.7 ms,
  history 16.9 → 8.2 ms. Preview medians on `b636be1c3a`: boot 354 → 184 ms,
  history 418 → 175 ms, message send 809 → 285 ms, reaction 589 → 356 ms,
  state 541 → 357 ms, JPEG upload 1455 → 893 ms (noisy). The 8x/4x aims were
  not reached; gzip rose slightly (app 45.9 → 46.2 kB, shell 66.8 → 67.1 kB,
  Worker 19.6 → 20.1 kB).
- Second performance pass (`b297102a08`): cold starts check the schema and
  cleanup counts in one query, skip cleanup when nothing is expired, and skip
  schema work on health, config and media. Message, state, read, place and
  profile writes batch auth, rate limit and the guarded write into one D1 round
  trip; react uses two round trips, while ticket and upload add their helper or
  R2 call after the batch. Message actions delegate to one stream listener,
  voice audio is created on first play and the live dot pulse uses only
  transform and opacity. Preview medians (`b636be1c3a` → `b297102a08`): boot
  189.6 → 111.5 ms, history 187.5 → 106.9 ms, me 190.3 → 105.6 ms, send 298.0 →
  117.7 ms, react 385.4 → 207.0 ms, state 380.5 → 114.6 ms, read 294.0 →
  113.8 ms, ticket 231.4 → 144.2 ms, PNG upload 527.5 → 445.9 ms, JPEG upload
  608.7 → 557.7 ms (noisy), cleanup 530.9 → 445.7 ms (noisy; leave route
  unchanged). Cold preview `/api/health` on `f617e9a52f` 1.57–1.70 s → 0.50 s;
  the final build keeps that path. Local browser `orbit:stream` 6.2 → 3.3 ms,
  with no Audio objects before play. Current gzip sizes: app 46.4 kB, shell
  67.3 kB, Worker 22.3 kB. The 8x/4x aims were still not reached.
- Third performance pass (`d91f499fc0`): react toggles a reaction in one D1
  round trip with a guarded JSON update and a capped 4 kB body reader; leave
  reads session, rate limit, member count, scoped media keys and stale
  reactions in one batch, removes R2 media, then deletes rows and sweeps the
  empty circle in one batch; the signed thumbnail fallback reuses the full
  bytes it already read; the client starts `/api/boot` before reading the
  snapshot and painting. An upload body-read overlap was tried and removed
  after review: it gave no clear preview gain and read a body before auth.
  Preview medians on `d91f499fc0` (two runs; baseline `b297102a08`): react
  120.7–128.6 ms vs 207.0 ms (1.6–1.7× faster; earlier runs of this code
  119.8–122.9 ms); cleanup single-call samples 251.3 and 524.6 ms vs 445.7 ms
  (single calls are noisy; earlier runs gave 218.7–245.4 ms, median 245.4 ms,
  1.8× faster). Other routes measured 2–14% slower than the earlier baseline
  run in both runs (for example boot 114.8–126.8 ms vs 111.5 ms, send
  122.8–126.3 ms vs 117.7 ms, PNG upload 457.4–516.8 ms vs 445.9 ms), consistent
  with network drift; no other route showed a clear speedup. The cleanup
  benchmark is a last-member leave with no media attached to messages and no
  stale reactions, so media and reaction cleanup paths are covered by smoke
  checks, not timed here; its upload fixtures stay unreferenced in R2. Local
  browser on the same client code: `orbit:stream` 3.3 → 2.5 ms; `/api/boot`
  started at 43 ms and ended at 57 ms against `orbit:painted` 57.6 ms. Worker
  gzip 22.3 → 22.9 kB; app 46.4 kB and shell 67.3 kB unchanged. The 8x/4x aims
  were still not reached.
- Performance code cleanup (`eb2470aa30`): shared the atomic rate-limit upsert
  SQL and the realtime retry helper (publish no longer sleeps after its last
  retry), fixed the react JSON cap at 4 kB, dropped the redundant leave media
  filter and dead client guards, skipped the stream window lookup map on data
  rebuilds, removed the profiling-only `orbit:stream` measure, and kept all
  round trips unchanged. Local benchmark on `eb2470aa30` (one run, ticket
  skipped): boot 8.0, history 6.8, me 7.3, send 11.0, react 10.5, state 11.5,
  read 17.1, PNG upload 63.7, JPEG upload 180.7 ms; cleanup 9.8 ms. Gzip sizes
  stay app 46.4 kB, shell 67.3 kB, Worker 22.9 kB.

## [0.9.0] — 2026-12-18

First version-controlled baseline.

### Added

- Personal 16-character sign-in keys (80 random bits, stored only as a SHA-256
  hash) with per-device sessions, key rotation guarded by an explicit replace
  request, and server-side sign-out of one device.
- Version and build hash in `/api/health`, `/api/config`, `/api/boot` and the
  Settings footer.
- `bun run check`: typecheck, build, local server, rate-limit reset and all
  168 HTTP checks in one command. GitHub Actions workflow added.
- Operations note (`docs/OPERATIONS.md`), release and rollback checklist
  (`docs/RELEASE.md`) and this changelog.

### Changed

- Leaving a circle now deletes the member's R2 originals and every thumbnail,
  their moments, and their reactions on remaining messages. The last member
  leaving deletes the whole circle, its messages, media and push subscriptions.
  If two members leave at the same moment, the empty circle is still removed.
- Deleting a photo message now deletes its original and every thumbnail, not
  only the original. Media cleanup runs in chunks of 500 R2 keys before the
  database rows, so large rooms are fully cleaned and a failed delete can be
  retried.
- Per-member rate limits cover every content and account write except sign-out:
  messages, edits, deletes, answers, reactions, pins, state, place clear, read
  receipts, moments, push, leave, profile and companion cookie refresh.
- The build hash now covers Worker source files and `package.json` too, so a
  Worker-only change gets a new build.

### Fixed

- Settings no longer says "Orbit 1.0" on a 0.9 build; it shows the real version
  and build hash.
- Version labels in `package.json`, `desktop/Cargo.toml` and
  `desktop/Cargo.lock` now say 0.9.0.

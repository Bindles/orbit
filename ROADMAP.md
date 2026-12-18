# Orbit — Roadmap to 1.0

Status: 18 December 2026. Production runs `b636be1c3a` (version `0.9.0`, built
from `136bb4f`). Preview runs `eb2470aa30` with member removal, reserved seats,
one-time re-admit links and three performance passes plus a behavior-neutral
cleanup (published and checked by preview API benchmarks and local checks; the
client changes were checked in the local browser before the cleanup). Local
build `93f864e29c` adds immediate realtime room rotation on removal and reloads
open rejoin links on the cached 0.9.0 shell; it is not deployed yet. The
`v0.9.0` tag points to the earlier baseline that built `d419a21dc1`. The newer
preview build `eb2470aa30` is not in production yet.

`package.json`, `desktop/Cargo.toml` and `desktop/Cargo.lock` now say `0.9.0`;
`1.0.0` is reserved for the release gate. The app works and is deployed. The
gap to 1.0 is mostly trust, data care, release discipline and proof on real
devices.

## What 1.0 means

1.0 is the first release we can recommend to a friend who is not technical,
with no warnings except the limits we document.

1.0 is true when:

- a member can get back in after a lost phone or a lost key;
- leaving or removing a member removes their data and media;
- the circle can be backed up, restored and exported;
- every write is rate-limited and every response carries a strict security policy;
- the app works on the phones and computers we name;
- a release can be repeated and rolled back from version control;
- a plain privacy note matches what the code does.

1.0 does not add new social features, native apps or end-to-end encryption.

## Where Orbit is today

Shipped and live:

- Private circles of up to six people, with presence, messages, voice notes,
  photos and thumbnails, one-tap signals, moments, sparks, asks and a status note.
- Phone numbers with one-tap calling, shared places, vCard and calendar export.
- Installable PWA, Orbit Now mini surface, Web Push, share target on Android.
- Rate limits on content and account writes. Leaving removes the member's R2
  originals and thumbnails, moments, reactions and asks; the last member
  deletes the circle. Photo delete removes originals and thumbnails too.
- `bun run check` (221 HTTP checks: 110 feature, 111 smoke), typecheck, a 46.4 kB
  gzip app bundle, a 67.5 kB gzip shell and a 23.1 kB gzip Worker. Version and
  build hash show in `/api/health`, `/api/config`, `/api/boot` and Settings.
- Performance passes in preview: fewer D1 round trips per request, guarded
  atomic rate limits, cached media signatures, background realtime publish with
  ordered event groups, progressive Catmull-Rom thumbnails and reused transcript
  rows while scrolling. A second pass checks the schema once per cold start,
  skips it on health/config/media, batches auth, rate limit and writes, and cuts
  client listeners and eager audio. Preview medians on `b297102a08` (from
  `b636be1c3a`): boot 189.6 → 111.5 ms, history 187.5 → 106.9 ms, send 298.0 →
  117.7 ms, react 385.4 → 207.0 ms, state 380.5 → 114.6 ms, read 294.0 →
  113.8 ms, ticket 231.4 → 144.2 ms, PNG upload 527.5 → 445.9 ms, JPEG upload
  608.7 → 557.7 ms (noisy). A third pass (`d91f499fc0`) makes react one D1
  round trip with a capped body read, batches leave reads and deletes around the
  R2 cleanup with scoped queries, reuses full bytes for thumbnail fallback and
  starts `/api/boot` before snapshot read and paint. Preview react fell from
  207.0 to 120.7–128.6 ms (1.6–1.7× faster); cleanup single-call samples were
  251.3 and 524.6 ms (earlier runs 218.7–245.4 ms, median 245.4 vs 445.7
  baseline, 1.8× faster). Other routes ran 2–14% slower than the earlier
  baseline in both runs, consistent with network drift. Cleanup build
  `eb2470aa30` shares rate-limit SQL and the realtime retry helper, removes
  redundant leave/media and stream branches plus the profiling-only
  `orbit:stream` measure, and keeps the same round trips (local: boot 8.0, send
  11.0, react 10.5 ms, cleanup 9.8 ms). The 8x speed and 4x lightness aims were
  not reached; Worker gzip is 22.9 kB and client 67.3 kB.
- Member removal, reserved seats and one-time re-admit links are live in
  production build `b636be1c3a`: any member can remove another member (keep
  history or delete their messages), the seat stays reserved for 30 days, a
  one-time link restores the same identity and key, and a reserved seat can be
  released early. A full circle hides invite actions and shows reserved seats
  in its place. Preview `eb2470aa30` has later performance passes.
- Local Git repository tagged `v0.9.0`, `.gitignore` for generated files,
  `CHANGELOG.md`, `docs/OPERATIONS.md`, `docs/RELEASE.md` and a GitHub Actions
  workflow for `bun run check`.
- A Windows shell in `desktop/`.

Not ready for 1.0:

- The repository and tag are local only. CI has not run on GitHub, the rollback
  drill is not tested, and no authenticated check ran on production.
- A signed-in member who loses both key and devices still needs another member
  to remove them and send a one-time rejoin link.
- No orphan-media check yet. Backup and restore for D1 and R2 is not set up,
  and RPO/RTO are not recorded.
- No circle or message export (only vCard and calendar files), no delete-circle
  flow and no privacy note.
- Security headers apply only to `/api/` responses. The schema migration runs at
  boot with no automated migration test. Rate limits exist on every content and
  account write except sign-out, but the 429 test covers state writes only.
- Settings labels, contrast and zoom are not audited. No browser or device test
  matrix is recorded.
- The Windows shell has no installer, signing or update path. It can open a
  local server when one is running.
- Push copy says notifications have Reply and Open actions, but iOS web push
  does not support action buttons. The copy and tests must say what each
  platform does.

## Principles

- **Private by default.** Six seats. No analytics, ads, remote fonts or tracking.
- **Simple.** No passwords, email service, OAuth or extra setup. Two people
  should be able to start a circle in under a minute.
- **Small.** No framework. Keep the bundle budget and the single-worker shape.
- **Honest.** State limits in plain words. Do not claim encryption, deletion or
  notification support the code does not provide.
- **Boring releases.** Preview first, verify, then production. Keep the last
  good build ready.

## Milestones

Times are indicative for one developer at about 60% time. Each milestone is a
gate, not a date. Total: about 12–14 weeks including buffer.

### M0 — Safety net (about 1 week)

Make every change testable, recoverable and repeatable.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| R1 | Git baseline | P0 | S | Repository is initialized. Ignore `desktop/target/`, screenshots and other generated files. First commit is tagged `v0.9.0`. |
| R2 | One check command and CI | P0 | M | `bun run check` starts the local server, resets limits, runs typecheck, build and all tests. CI runs it on every change. |
| R3 | Real versioning | P0 | S | Version is `0.9.0`. Settings and `/api/health` show version and build hash. `CHANGELOG.md` starts. |
| R4 | Operations note | P0 | S | One private note lists preview and production URLs, site ID, storage bindings, secret locations, owners, and rotation steps. No secret values in the repo. |
| R5 | Backup and restore drill | P0 | M | D1 export and an independent R2 object copy are scheduled. Restoring D1 and media to preview is tested. If an independent media copy is not possible, record the accepted media RPO in writing. RPO (most data we can lose) and RTO (time to restore) are written down. |
| R6 | Release and rollback checklist | P0 | S | Preview → verify → production → verify is written. Keeping the last build and rolling back is tested. |

Exit: CI is green, the restore drill passed, and the baseline is tagged.

Progress (18 Dec 2026): R1 partial: repository, ignores and tag `v0.9.0` exist,
but the tag points at a release-record commit, not the first commit. R2 partial:
`bun run check` works locally; the CI workflow has not run on GitHub. R3 done:
version `0.9.0`, version and build in health/config/boot/Settings,
`CHANGELOG.md`. R4 draft: `docs/OPERATIONS.md` exists; owners and backup steps
are TBD. R5 not started. R6 partial: `docs/RELEASE.md` is written; the rollback
drill is not run, and the authenticated production session check was skipped
to avoid changing production data.

### M1 — Trust and data care (about 3–4 weeks)

Make seats recoverable and deletion real.

Seat and data rules (target model):

| Event | Access | Seat | History and media | Re-admit |
| --- | --- | --- | --- | --- |
| Member leaves | Revoked at once | Deleted; seat is free | Their messages, media, moments, reactions and asks aimed at them are deleted | No. A new invite creates a new member. |
| Member removed, history kept | Revoked at once | Reserved for 30 days; counts toward the six seats; a member can release it sooner | Past messages and media stay for the circle | One-time link while reserved |
| Member removed, content deleted | Revoked at once | Reserved for 30 days; counts toward the six seats | Their messages, media, moments and reactions are deleted | One-time link while reserved |
| Seat reservation ends | None | Purged | Past messages stay as "Former member" unless content was deleted | No |
| Last member leaves or circle is deleted | Revoked | Circle deleted | All D1 rows and R2 objects are deleted | No |

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| T1 | Headers on every response | P0 | M | CSP with hashes or a nonce and no unsafe inline script, HSTS in production, nosniff, frame, referrer and permissions headers are on HTML, JS, WASM and media. The shell, mini and signed media URLs still work. |
| T2 | Rate limits on every write | P0 | S | Existing limits stay. Add per-member limits to the routes that lack one: messages, reactions, edits, pins, deletes, asks, moments, state, place, profile, read receipts, push and leave. Tests return `429` for messages and one route from each group. |
| T3 | Versioned migrations | P0 | M | A schema version table records each migration. A test upgrades a production-like copy with legacy members and sessions, and asserts that a signed-out legacy token stays invalid. Boot no longer guesses. |
| T4 | Remove a member | P0 | L | Any member can remove another after a confirm. Removal revokes sessions, subscriptions and stale places at once, posts a system line, and reserves the seat for 30 days (or releases it sooner). A second option removes and deletes their content. Tests cover both. |
| T5 | Re-admit a member | P0 | M | While the seat is reserved, a remaining member creates a one-time link that restores the same identity. Used or expired links fail. After 30 days the seat is purged; past messages stay as "Former member" unless content was deleted. |
| T6 | Complete leave cleanup | P0 | M | Self-leave and removal-with-delete remove the member's R2 originals and every thumbnail, reactions, moments and asks aimed at them. Message delete removes its original and every thumbnail too. The last member leaving deletes the circle. An orphan check returns zero. |
| T7 | Export and delete circle | P0 | M | A member can export their profile, visible messages, moments and actual media files, not only expiring links. The last member can delete the circle after a confirm. Tests cover both. |
| T8 | Privacy note | P0 | S | In-app link and README explain: data is readable by the server, where it lives, who processes it (Cloudflare and push services), retention, push endpoints, who sees phone numbers, no analytics, rights (access, export, deletion), the lost-key rule and a contact or complaint route. |
| T9 | Safer invites | P1 | M | Invite links are one-time or expire in 24 hours. A full circle shows no invite actions. The readable code can still be rotated for in-person joins. |
| T10 | No-key state stays visible | P1 | S | Settings keeps a "No sign-in key" badge until a key exists. The one-time offer can return after 7 days. Sign-out stays blocked without a key. |

Exit: remove/re-admit, export, delete and cleanup work end to end. A preview
check finds zero orphan media objects. CSP and rate-limit tests pass.

Progress (18 Dec 2026): T4 and T5 are live in production (`b636be1c3a`). Any
member can remove another with confirmation (keep history or delete
messages/moments and all R2 originals and thumbnails). Reserved seats
count toward the six seats for 30 days. A one-time link restores the same
member and issues a new sign-in key, and a reserved seat can be released early.
Remove, rejoin and release use conditional writes so two requests cannot both
consume a link or remove the same seat. Tests cover both removal modes,
one-time use, newer links cancelling older links, revoked sessions/keys,
double release and seat limits. Expired seats and links are covered by a local
test that backdates the reservation in the local D1 file. Removal rotates the
circle's realtime room so the removed member's open socket and unused tickets
receive no further broadcasts at once; other events resolve the current room
at publish time. The app and mini close and clear the session on self-removal,
and remaining clients reconnect to the fresh room. A
service worker upgrade reloads an open rejoin link on a device still on the
cached 0.9.0 shell, so the link works on first open. Local browser checks
confirmed the cached 0.9.0 shell auto-reloads to the rejoin gate, mini clears a
removed session, and main reconnects after another removal. T6 partial:
self-leave, last-member circle delete, photo delete and removal-with-delete
cleanup are done with tests; the
concurrent-leave sweep now deletes media left in the shared circle.
The orphan check is not built. Local check: a leave with 201 tiny PNG items
computed 1005 R2 keys across 3 delete chunks and removed all 201 stored
originals; bulk real thumbnail deletion at that scale was not tested. T9
partial: a full circle hides invite actions; one-time or 24-hour invite links
are not built. T2 partial: limits cover every content and account write except
sign-out (remove, rejoin-link, release and rejoin are limited too); more
per-group 429 tests still needed. Other items not started.

### M2 — Everyday reliability (about 3–4 weeks)

Make weak networks, accessibility and real devices boring.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| U1 | Failed upload retry | P1 | M | A failed photo or voice upload keeps the bubble, the file and the caption with a Retry button. It survives closing the sheet. Tested offline. |
| U2 | Offline text outbox | P1 | M | A pending text survives reload. It retries with the same `clientId` on reconnect. No duplicates. A failed send has a clear state and Retry. |
| U3 | Moments and asks control | P1 | S | The creator can edit or delete a moment. The asker can cancel an ask. Unanswered asks expire after 7 days. Tests cover each. |
| U4 | Push on/off control | P1 | S | Settings has a working toggle that subscribes and unsubscribes this device, plus the test action. Denied and unsupported states are clear. |
| U5 | Accessibility pass | P0 | M | Every Settings control has a label. Core flows meet WCAG 2.2 AA for contrast, keyboard, focus, 200% zoom, target size and reduced motion. An axe check runs in CI. 320 px width works. |
| U6 | App update path | P1 | S | A new deploy shows "Update available" in the app. Old caches are deleted. A deploy-to-deploy test passes. |
| U7 | Device matrix | P0 | M | Test and record: iOS installed PWA (16.4+), Android Chrome with share target, Windows Chrome and Edge, macOS Safari. Cover install, push, offline launch, reconnect and the 320 px layout. |
| U8 | Honest platform docs | P1 | S | README states push actions and limits per platform, the browser baseline and the Windows shell status. No claim outruns a tested device. |

Exit: P0 flows pass on the named devices. The accessibility checklist is done.
Docs match behaviour. Any P1 item left is deferred in writing.

### M3 — Release candidate to 1.0 (about 2–3 weeks)

Freeze, prove and ship.

| ID | Work | Priority | Size | Done when |
| --- | --- | --- | --- | --- |
| V1 | Windows shell decision | P1 | S or L | Default: label the shell "preview" for 1.0. If it must ship, add a signed installer, update path and remove localhost auto-open from the release build. |
| V2 | Performance and install budget | P1 | S | The build fails over set gzip budgets (for example app 50 kB, shell 75 kB). Lighthouse and installability checks run on preview. |
| V3 | Health and alerts | P1 | S | `/api/health` reports version and build. A 5xx alert and an uptime probe are live. Logs never hold message bodies, tokens or push endpoints. |
| V4 | Security and dependency review | P0 | M | CSP, headers, session and key flow, secret scan and dependency audit are reviewed. No open P0 or P1 defect. |
| V5 | Release candidate and 1.0 | P0 | M | Feature freeze. Full checks, migration test, restore drill and preview sign-off pass. Production is backed up first. Deploy, verify an old session, tag `v1.0.0`, publish notes and watch for 48 hours. |

Exit: every item in the 1.0 gate below is true.

## 1.0 release gate

All items must be true on the release candidate:

- [ ] Git history, protected main branch, green CI and a `v1.0.0` tag.
- [ ] Version is `1.0.0`. Changelog lists user-visible changes.
- [ ] CSP, HSTS (production) and security headers are on all responses.
- [ ] Every mutating API route is rate-limited (auth, uploads and content
      writes) and covered by a `429` test.
- [ ] The migration test passes on a production-like copy, including the rule
      that a signed-out legacy token stays invalid. A backup was taken before
      the deploy and restored once on preview. Media is copied off-site or the
      accepted media RPO is recorded.
- [ ] Any member can be removed, their sessions die, and a one-time link brings
      the seat back. An empty circle cannot accept joins.
- [ ] Leave, removal-with-delete and message delete remove D1 rows and R2
      media, including thumbnails. The orphan count is zero.
- [ ] Export works. Delete circle works. The privacy note is linked in the app.
- [ ] Core flows pass WCAG 2.2 AA checks, 320 px, 200% zoom and screen reader.
- [ ] The device matrix is recorded and green: iOS installed PWA, Android
      Chrome, Windows Chrome/Edge, macOS Safari.
- [ ] The Windows shell is either labelled preview or ships signed with updates.
- [ ] `/api/health` is monitored. Rollback was tested. The last good build and
      backup are listed next to the release.
- [ ] No open P0 or P1 defect. Every remaining limit has an owner and a target
      release.

## Scope and priorities

P0 items are release blockers and appear in the 1.0 gate. P1 items are planned
for 1.0 but can move to 1.0.x with a written decision. P2 items are after 1.0.
After 1.0: a list of signed-in devices; sign out other devices without rotating
the key; passkeys or TOTP; native wrappers; translated UI.

**Not in 1.0:**

- End-to-end encryption. The server needs plaintext for thumbnails, push copy
  and tone assist. Say this in the privacy note. Revisit after 1.0.
- Native iOS or Android apps or a true home-screen widget.
- More than six seats, public discovery, bots, calls or complex admin roles.
- Passwords, email login or OAuth. The random key is the account.
- Analytics, ads or third-party trackers.
- A full legal compliance programme. Use a plain privacy note, export and
  delete first. Get local advice before a public launch in the EU or UK.

## Decisions to settle

| ID | Decision | Proposed default |
| --- | --- | --- |
| D1 | Who can remove a member and re-admit a seat? | Any remaining member, with a confirm and a system line. No owner role. This fits a trusted circle of six. |
| D2 | What happens to a removed seat? | Reserve the seat for 30 days so a one-time re-admit link returns the same identity. It still counts as one of the six seats. After 30 days, purge the seat; past content stays as "Former member" unless the circle chose removal-with-delete. Self-leave deletes the seat and content at once. |
| D3 | Does the Windows shell ship in 1.0? | No. Label it preview for 1.0. Ship the PWA. Add a signed installer after 1.0. |
| D4 | Invite model | Keep the 7-character code for in-person joins. Add one-time or 24-hour links for sharing. Show "circle full" and hide invite actions. |
| D5 | Browser baseline | Current and previous major Chrome, Edge, Safari and Firefox. iOS 16.4+ for push. No legacy browsers. |
| D6 | End-to-end encryption | Out of scope for 1.0. Document that the server can read content. Review later. |

## Main risks

| Risk | Effect | Control |
| --- | --- | --- |
| A boot migration or deploy breaks data | Members sign out or lose history | Backup before deploy, versioned migrations, migration test, restore drill, rollback tag. |
| Orphan R2 media after leave | Private photos stay reachable | Delete originals and thumbnails on leave/delete. Run an orphan count on preview. Add a cleanup sweep. |
| Lost key and lost devices | A seat is locked forever | Remove and re-admit by one-time link. Keep the no-key badge visible. |
| Invite links leak | An unintended person joins | One-time or expiring links, full-circle state, member removal. |
| iOS push and action claims are wrong | Users expect buttons that do not exist | Test an installed iPhone PWA. Change docs and UI copy to match. |
| Scope grows past 1.0 | No release | Hold the gate. Put new ideas in a "post-1.0" list without building them. |
| Windows shell stays an unsigned prototype | Trust and update problems | Default to preview. Ship only with signing, installer and updates. |

## First week

1. Initialize Git with safe ignores. Commit the current tree. Tag `v0.9.0`.
2. Set `package.json` and `desktop/Cargo.toml` to `0.9.0`.
3. Add `bun run check` and a CI workflow. Make it run all checks.
4. Write the operations note: URLs, site ID, bindings, secret locations,
   owners, and rotation steps.
5. Run a D1 export on preview and restore it. Decide where R2 media copies
   live, or record the accepted media risk. Write down RPO and RTO.
6. Add a `CHANGELOG.md`, the release checklist and the rollback steps.
7. Add the privacy note draft and list every data field the app stores.
8. Write the remove/re-admit design for D1 and D2. Get one review before build.

## Research notes

These facts shape the plan. Check them again before release.

- iOS Web Push needs the app added to the Home Screen and iOS 16.4 or newer.
  Every push must show a notification. Payloads over 4 KB fail. iOS web push
  does not offer notification action buttons; verify this on a device.
- Android share target needs an installed PWA and a `POST` handler in the
  service worker. iOS has no `beforeinstallprompt`.
- Service workers update lazily. Old caches must be deleted on activation, and
  the app needs an "update available" path.
- D1 is enough for six people: 2 MB per row, 10 GB per database on the paid
  plan, 30-second query limit. Attachments belong in R2. Keep a logical export
  because Time Travel keeps only 7 or 30 days.
- If the site runs on a Workers Free plan, the CPU limit is 10 ms per request.
  Confirm the production plan covers thumbnail work, or keep thumbnails small
  and cached.
- WCAG 2.2 AA covers keyboard use, focus, contrast, target size, zoom and
  reduced motion. Core flows must pass, not just look right.

## Sources

- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- WebKit, Web Push for Web Apps on iOS and iPadOS (16 Feb 2023):
  https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Apple, Sending Web Push notifications:
  https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
- Chrome, Web Share Target:
  https://developer.chrome.com/docs/capabilities/web-apis/web-share-target
- Cloudflare D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Cloudflare D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare R2 limits: https://developers.cloudflare.com/r2/platform/limits/
- OWASP Session Management Cheat Sheet:
  https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet

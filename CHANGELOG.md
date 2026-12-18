# Changelog

User-visible changes to Orbit. Version 1.0.0 is the release target and is not
shipped yet.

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
- Deleting a photo message now deletes its original and every thumbnail, not
  only the original.
- Per-member rate limits cover all content and account writes: messages,
  edits, deletes, answers, reactions, pins, state, place clear, read receipts,
  moments, push, leave, profile and companion cookie refresh.

### Fixed

- Settings no longer says "Orbit 1.0" on a 0.9 build; it shows the real version
  and build hash.
- Version labels in `package.json`, `desktop/Cargo.toml` and
  `desktop/Cargo.lock` now say 0.9.0.

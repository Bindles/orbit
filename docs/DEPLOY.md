# Orbit preview and production deploy runbook

The living spec is [docs/SPEC.md](SPEC.md). This runbook covers both environments.
Current live build: **`32a06ac0f2`** (version `0.9.0`) on preview and production.

## Current state (24 December 2026)

| Item | Value |
| --- | --- |
| Platform | Freebuff Sites |
| Project ID | `5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62` |
| Preview URL | https://orbit-1e0esj-preview.freebuff.site/ (published, build `32a06ac0f2`) |
| Production URL | https://orbit-1e0esj.freebuff.site/ (published, build `32a06ac0f2`) |
| Manifest | `deploy.json` in the repo root |
| Built Worker | `dist/worker.js` and `dist/photon_rs_bg.wasm` |
| Built assets | `dist/public` |
| Build hash to deploy | `32a06ac0f2` |

Both environments have the secrets `APP_SECRET` and `VAPID_JWK` set, and the
bindings `DB`, `FILES`, `REALTIME` and `ASSETS` attached. This build adds no
route, table, migration or permission.

## 1. Build locally (exact commands)

Run these commands in the repo root:

```sh
bun install --frozen-lockfile
bun run typecheck
bun run build
bun run test:proof
```

The build prints the version and build hash. Confirm they match `0.9.0` and
`32a06ac0f2` for this build. To run every local test and proof, use
`bun run check`, then `bun run test:proof` and `bun run test:e2e`. Do not deploy
if any check fails.

Checks on this build (24 December 2026): typecheck and build pass; 19
migration, 209 feature, 153 smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5 and M6 15/15
unit checks; proof 6/6; 11/11 e2e flows in Chromium, Firefox and WebKit. App
gzip **49,237 B / 51,200 B** (1,963 B under); client total **74.2 kB gzip**;
Worker **29.8 kB gzip**.

## 2. Env values needed (names only; never put values in this file)

Set these in Freebuff Sites → project `5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`
→ Secrets or variables for each environment (preview and production). Secret
values stay out of the repo, docs and chat.

| Name | Where | Value to use |
| --- | --- | --- |
| Worker URL (`APP_ORIGIN`) | Environment variable | `https://orbit-1e0esj-preview.freebuff.site` for preview, `https://orbit-1e0esj.freebuff.site` for production (no trailing slash). Optional: when unset, the Worker uses the request origin. |
| `APP_SECRET` | Secret | Required. Random 32-byte hex secret. Locally generated at `.secrets/app_secret.txt`; never print or commit it. |
| `VAPID_JWK` | Secret | Required for notifications. Web Push P-256 private JWK JSON with `kty`, `crv`, `x`, `y` and `d`. Locally generated at `.secrets/vapid_jwk.json`; never print or commit it. |
| `VAPID_SUBJECT` | Variable (optional) | Contact for push, for example `mailto:orbit@freebuff.site`. The Worker uses that default when unset. |
| `OPENAI_API_KEY` | Secret (optional) | Not needed for the phone run. Without it, tone assist stays off. |

The bindings `DB`, `FILES`, `REALTIME` and `ASSETS` are already attached to the
Sites project. Do not create new resources for this deploy. Set or check
secrets before the deploy so the new values bind.

## 3. Deploy steps

Deploy `deploy.json` to the **preview** environment first, verify, then deploy
the same manifest to **production**. Use a new `requestId` for each change.

```text
sites deploy — siteId 5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62, environment preview,
manifestPath deploy.json, new requestId
```

A succeeded deploy is not yet proof. Run the checks in step 4 against
`https://orbit-1e0esj-preview.freebuff.site`. If the result is unknown, wait
10 minutes and retry with the same `requestId`; do not switch environments.

Then deploy the same manifest to production:

```text
sites deploy — siteId 5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62, environment production,
manifestPath deploy.json, new requestId
```

Run the step 4 checks again against `https://orbit-1e0esj.freebuff.site` and
confirm the production environment is published.

## 4. Checks after each deploy

1. **Health and build hash**

   ```sh
   curl -fsS https://orbit-1e0esj.freebuff.site/api/health
   ```

   Expected: `ok: true`, `version: "0.9.0"` and `build: "32a06ac0f2"`.
   The build hash must match the local build. Use the preview URL for preview.

2. **Config and push key**

   ```sh
   curl -fsS https://orbit-1e0esj.freebuff.site/api/config
   ```

   Expected: `version: "0.9.0"`, `build: "32a06ac0f2"` and a non-null
   `pushKey` string. If `pushKey` is null, recheck `VAPID_JWK` in Sites →
   Secrets, deploy again, and do not run the push phone check.

3. **Shell, wording and service worker**

   ```sh
   curl -fsS https://orbit-1e0esj.freebuff.site/ | grep -o 'private device manager[^<"]*'
   curl -fsS https://orbit-1e0esj.freebuff.site/privacy | grep -o 'docs/SPEC.md'
   curl -fsS https://orbit-1e0esj.freebuff.site/sw.js | grep -o "orbit-[a-z0-9]*"
   ```

   Expected: the new spec wording on the page and privacy note, and
   `orbit-32a06ac0f2`. Also open the live URL and confirm the gate draws with
   no browser error.

## 5. Push check on the preview

1. On Nick's phone, open the preview URL in the browser and sign in to a test
   circle.
2. Open Settings → **Notifications** and tap it on. Allow the phone prompt; the
   prompt must appear only after the tap.
3. Tap **Send a test notification**. Expected: a notification arrives.
4. Close Orbit fully. Send a message from another device. Expected: a
   notification arrives with Orbit closed.
5. Tap the notification. Expected: Orbit opens the room.
6. Turn **Notifications** off. Send another message from another device.
   Expected: this phone stops getting notifications.
7. Delete the test circle in Settings when the phone run is done.

## 6. Rollback step

If a check fails or the phone run fails, roll back that environment in Freebuff
Sites to the previous published build (preview `8b55878a5b`, production
`b636be1c3a`), or unpublish the environment if no rollback option is shown,
then check `/api/health` reports the old build. This build adds no schema
migration or data format change, so a code rollback needs no D1 or R2 restore.
If a bad deploy changed data, restore D1 and media from the backup instead of
rolling back code alone.

## 7. Local rehearsal (24 December 2026, history)

- Earlier rehearsal build `d7f0538a65`: app gzip 48,970 B / 51,200 B, client
  total 73.9 kB, Worker 29.8 kB; checks passed (19 migration, 209 feature, 153
  smoke, M5.1 8/8, M5.2 2/2, M5.3 5/5, M6 15/15), proof 6/6.
- The full sync build `32a06ac0f2` adds the new spec wording and docs sync.
  Checks on it are recorded in section 1. Preview and production were both
  deployed and verified live on 24 December 2026.

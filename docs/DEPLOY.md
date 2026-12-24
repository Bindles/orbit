# Orbit preview deploy runbook

Status: 24 December 2026. Preview only. Do not deploy production.
Current live preview: `8b55878a5b`. Production stays on `b636be1c3a`.
This runbook deploys local build **`d7f0538a65`** (version `0.9.0`).
It adds no route, table, migration or permission.

## Site

| Item | Value |
| --- | --- |
| Platform | Freebuff Sites |
| Project ID | `5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62` |
| Preview URL | https://orbit-1e0esj-preview.freebuff.site/ |
| Production URL | https://orbit-1e0esj.freebuff.site/ (do not deploy) |
| Manifest | `deploy.json` in the repo root |
| Built Worker | `dist/worker.js` and `dist/photon_rs_bg.wasm` |
| Built assets | `dist/public` |
| Build hash to deploy | `d7f0538a65` |

## 1. Build locally (exact commands)

Run these commands in the repo root:

```sh
bun install --frozen-lockfile
bun run typecheck
bun run build
bun run test:proof
```

The build prints the version and build hash. Confirm they match `0.9.0` and
`d7f0538a65`. To run every local test and proof, use `bun run check` with the
local server on `127.0.0.1:8787`, then `bun run test:proof`. Do not deploy if
any check fails.

## 2. Env values needed (names only; never put values in this file)

Set these in Freebuff Sites → project `5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62`
→ Secrets or variables for the **preview** environment. Secret values stay
out of the repo, docs and chat.

| Name | Where | Value to use |
| --- | --- | --- |
| Worker URL (`APP_ORIGIN`) | Preview variable | `https://orbit-1e0esj-preview.freebuff.site` (no trailing slash). Optional: when unset, the Worker uses the request origin. |
| `APP_SECRET` | Preview secret | Required. Random 32-byte hex secret. Locally generated at `.secrets/app_secret.txt`; never print or commit it. |
| `VAPID_JWK` | Preview secret | Required for notifications. Web Push P-256 private JWK JSON with `kty`, `crv`, `x`, `y` and `d`. Locally generated at `.secrets/vapid_jwk.json`; never print or commit it. |
| `VAPID_SUBJECT` | Preview variable (optional) | Contact for push, for example `mailto:orbit@freebuff.site`. The Worker uses that default when unset. |
| `OPENAI_API_KEY` | Preview secret (optional) | Not needed for the phone run. Without it, tone assist stays off. |

The bindings `DB`, `FILES`, `REALTIME` and `ASSETS` are already attached to the
Sites project. Do not create new resources for this deploy. Set or check
secrets before the deploy so the new values bind.

## 3. Deploy step (preview only; Nick approves this one action)

Deploy `deploy.json` to the **preview** environment of project
`5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62` in Freebuff Sites. This is the single
action that changes the preview.

For the Freebuff Sites tool, the call is:

```text
sites deploy — siteId 5f2a9c41-7d63-4b18-9e05-c7a1b3d84e62, environment preview,
manifestPath deploy.json, new requestId
```

A succeeded deploy is not yet proof. Run the checks in step 4. If the result is
unknown, wait 10 minutes and retry with the same `requestId`; do not switch
environments. Do not deploy production.

## 4. Three checks after deploy

Run these against the preview URL:

1. **Health and build hash**

   ```sh
   curl -fsS https://orbit-1e0esj-preview.freebuff.site/api/health
   ```

   Expected: `ok: true`, `version: "0.9.0"` and `build: "d7f0538a65"`.
   The build hash must match the local build.

2. **Config and push key**

   ```sh
   curl -fsS https://orbit-1e0esj-preview.freebuff.site/api/config
   ```

   Expected: `version: "0.9.0"`, `build: "d7f0538a65"` and a non-null
   `pushKey` string. If `pushKey` is null, recheck `VAPID_JWK` in Sites →
   Secrets, deploy again, and do not run the push phone check.

3. **Shell and service worker**

   ```sh
   curl -fsS https://orbit-1e0esj-preview.freebuff.site/sw.js | grep -o "orbit-[a-z0-9]*"
   ```

   Expected: `orbit-d7f0538a65`. Also open the preview URL and confirm the gate
   draws with no browser error.

## 5. Push check on the preview

1. On Nick's Android phone, open the preview URL in Chrome and sign in to a
   test circle.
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

If a check fails or the phone run fails, roll back the preview in Freebuff
Sites to the previous published preview build **`8b55878a5b`** (or unpublish
the preview if no rollback option is shown). Production stays on
`b636be1c3a`.

```sh
curl -fsS https://orbit-1e0esj-preview.freebuff.site/api/health
```

Expected after rollback: `build: "8b55878a5b"`. This build adds no schema
migration or data format change, so a code rollback needs no D1 or R2 restore.
If a bad deploy changed data, restore D1 and media from the backup instead of
rolling back code alone.

## 7. Local rehearsal (24 December 2026, no deploy)

- Build command `bun run build`: build `d7f0538a65`, app gzip **48,970 B** /
  51,200 B (**2,230 B under** the cap; proof minimum margin is 1,536 B, so
  694 B spare), client total **73.9 kB**, Worker **29.8 kB**.
- `bun run check`: pass (19 migration, 209 feature, 153 smoke, M5.1 8/8,
  M5.2 2/2, M5.3 5/5, M6 15/15). `bun run test:proof`: **6/6** pass.
  Trim-pass browser check on the built app: **8/8** pass.
- The rehearsal used the local server on `http://127.0.0.1:8787`. With no
  local VAPID, `/api/config` has `pushKey: null`; preview needs `VAPID_JWK` set
  before deploy.
- The preview deploy was not run. The only step left is the preview deploy
  action, then the three checks and the phone run sheet.

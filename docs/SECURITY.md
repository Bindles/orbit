# Orbit security and privacy note

This note is a short companion to `docs/PRIVACY.md`. It records what the 24 December 2026 security pass found, what it fixed and what stays open.

## What is stored, and where

- **D1 database (Cloudflare):** circles, members (name, hue, optional phone/note/spot, hashed sign-in key), messages and their metadata, photos/voice metadata, moments, reactions, reserved seats, invite links (hashed), push subscriptions, sessions (public id, device label, client kind, timestamps, token hash) and short-lived rate-limit counters.
- **R2 bucket (Cloudflare):** photo originals, thumbnails and voice notes under the circle's media prefix. Media links are signed and expire after seven days.
- **Browser storage:** `localStorage` keeps the session token (`orbit.token`), UI settings, drafts and a six-day offline snapshot. The snapshot holds profile, circle, members, messages, moments and config. **It never holds the session token.** A per-device token is also sent as an HttpOnly `orbit_session` cookie on this same site.
- **Push services (Apple, Google, Mozilla):** device push endpoints and encryption keys, plus notification title and preview text when a push is sent.
- **Optional tone assist:** message text you explicitly submit is sent to the configured model provider. Without `OPENAI_API_KEY`, the button is hidden and nothing is sent.

Orbit has no analytics, ads, remote fonts or third-party trackers. The server can read all circle content; there is no end-to-end encryption.

## How a member leaves, and how data is removed

- **Leave:** a member can leave from Settings after a confirm. The server deletes their membership, every session on every device, every push subscription, their messages, media originals and thumbnails, moments, reactions on other messages and shared spot. It also rotates the realtime room and sends a leave frame to open clients. The leaving device clears its token, circle state, snapshot, drafts, badge and local push subscription. Other open devices that get the leave frame do the same at once; offline devices clear on their next server contact (the revoked session returns 401). If the leave request fails (for example a 429), the app shows the error and does not sign out. The last member leaving deletes the circle and all rows and R2 objects under its prefixes.
- **Delete my data:** Settings → **Delete my data** asks for a confirm. It marks your own non-system messages as deleted, clears their text and media links, removes their originals and thumbnails from R2, deletes your moments and removes your reactions from other messages. You stay in the circle, and the action is limited to 3 calls per hour per member. System join messages stay as circle history.
- **Removal by another member:** removal revokes sessions, sign-in key, push subscriptions and spot at once. The remover can also choose **delete content**, which removes the member's messages, media and moments. Otherwise their past content stays in the circle. The seat stays reserved for 30 days and counts toward the six seats; it can be released sooner, or it is purged after 30 days.
- **Delete circle:** when only one active member remains, they can delete the circle, all database rows and all R2 media.
- **Export:** Settings → **Export my data** downloads a zip with `export.json` and `media/`. It contains no session token, token hash, sign-in secret or other members' phone numbers.
- **Full details:** see `docs/PRIVACY.md` and the no-JavaScript `/privacy` page.

## Fixed in this pass

- **Server limits:** message text is capped at 4,000 characters on send and edit; message pages clamp to 1–200 and boot pages clamp to 10–120; rooms now have a 300-message-per-minute cap on top of the per-member 120-per-minute cap and all other per-member write limits. Rate-limited routes return JSON `{"error":"rate_limited"}` with HTTP 429 and do not crash or store the rejected message.
- **Session tokens:** the session token is not in any URL, log line, `/api/boot` response or offline snapshot. The Orbit Now handoff now uses a same-origin `postMessage` handshake after `window.open`; the old `#t=` fragment URL handoff is gone. The Worker stores only a SHA-256 token hash and rejects expired sessions (`SESSION_TTL`).
- **Headers:** the app CSP now lists only `'self'` and named WebSocket hosts (`ws://127.0.0.1:8787`, `ws://localhost:8787`, `wss://orbit-1e0esj.freebuff.site`, `wss://orbit-1e0esj-preview.freebuff.site`). The old bare `https:`, `ws:` and `wss:` sources are gone. All responses keep `nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: SAMEORIGIN`, a permissions policy, and HSTS on HTTPS.
- **No directory listings:** static assets and the SPA fallback never list directories; unknown paths return the shell or a 404 with security headers.
- **Escaping:** display names and circle names reject angle brackets and control characters on the server. All user text, including messages, room names, display names and shared titles, reaches the page through DOM text nodes (`append`/`textContent`) or text-node `linkify`; `html:` is used only with static SVG icon constants. Tests check the allowlist and the server rejection.
- **Leaving and own-data deletion:** leave now rotates the realtime room, tells open devices over the live frame, revokes every session and push row, and the Settings button no longer signs out on a failed request. **Delete my data** adds a confirmed way to delete your own messages, media, moments and reactions while staying in the circle. Tests cover both paths.

## Still open (not fixed now)

- **No end-to-end encryption.** The server and Cloudflare can read messages and media. This is a product design limit, not a bug fix.
- **Tone assist and push previews** send message text to external providers when enabled. Users should know this before using those features.
- **Token in `localStorage`.** The full app keeps the bearer token in `localStorage`, so a future XSS bug could read it. Tight CSP and text-node rendering reduce that risk, but an HttpOnly-only session design would be stronger and needs a wider auth change.
- **Room-wide limits cover messages only.** Other write routes are limited per member/session, not per room. Anonymous entry routes are limited per IP (`cf-connecting-ip` / `x-forwarded-for`).
- **Limits are keyed per signed-in member**, not per device session, so one member's devices share a quota. There is no separate cross-circle account limit beyond the per-IP entry rules.
- **CSP hosts are fixed.** A custom domain or a different preview host needs the `connect-src` list in `src/security.ts` updated before release.
- **No independent security audit, penetration test or formal compliance programme.** Origin checks protect state-changing API routes, but there is no separate CSRF token. Recovery depends on a reserved seat and rejoin link; there is no MFA or passkey.
- **Server logs.** The Worker logs only API path names, push endpoint host names and short upstream tone replies. It does not log headers or tokens, but any future log line must keep that rule.

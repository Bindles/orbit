# T20 decision — stay with the installed web app or add a native wrapper?

> History. This decision paper is kept for record. The living spec is [docs/SPEC.md](SPEC.md).

**Question:** Should Orbit stay as the installed web app (PWA/WebAPK), or add a thin Android wrapper around the same web app?

Status: 24 December 2026. Decision paper for Nick after the phone run in `docs/PHONE_TEST.md`. This is the build the phone run records; the build hash is the one written at the top of the run sheet. Recommendation only until Nick records the phone result.

## Option A — stay with the installed web app and WebAPK

| Item | Detail |
| --- | --- |
| What Nick gains | No new app to build, sign, release or maintain. One codebase and one deploy. Every web fix reaches the phone on the next open. |
| What a user gains | Real home-screen icon, no address bar, dark splash, fast cached start, back gesture, share target, **New message** and **Moments** shortcuts, notifications with the app closed, offline cached room, and a badge count or dot. |
| Money cost | **US$0.** No store account is needed when the app is installed from Chrome. |
| Time cost | **0 days** to keep the current route; only the 5-minute phone run and any small fixes. |
| Upkeep | Low: the manifest, icons, service worker and Worker deploy. No Android SDK, signing key or store review. |
| Risk | WebAPK minting depends on Google Play services and Chrome. If that fails, Android installs a plain shortcut with Chrome chrome. No real home-screen widget, no guaranteed exact closed-app badge (push sets a dot), no Play Store listing, and no predictive back animation. Startup still uses Chrome's web engine. |

## Option B — add a thin wrapper (TWA or WebView)

| Item | Detail |
| --- | --- |
| What Nick gains | A Play Store listing if wanted, an Android app entry, and a path to native extras later. The same web UI stays the source of truth; this is not a second chat app. |
| What a user gains | Mostly the same chat, push, offline and share target. Gains only the extra native gap: real widget, exact closed-app badge, Play Store install, or custom splash/predictive back. A TWA still uses Chrome; a WebView wrapper still uses Android's web engine. |
| Money cost | **US$0** for a direct APK or Chrome/TWA install. **US$25 one-time** Google Play developer registration if a Play Store listing is wanted (confirm the current fee before paying). No server cost. |
| Time cost | **5–10 days** for the thin-wrapper spike, plus release setup and phone testing. |
| Upkeep | Medium–high: signing key, APK/AAB builds, Play policy and target SDK updates, version bumps, a second release pipeline, and keeping wrapper settings in sync with the web app. Push, share target, back and offline need rechecking inside the wrapper. |
| Risk | Extra release pipeline and drift between wrapper and web app. WebView wrappers can add a blank frame, back-button bugs, push quirks or WebView version differences. A TWA depends on Chrome and Play services. A wrapper does not fix a slow web engine and does not justify a second UI. |

## Recommendation

**Stay with the installed web app and WebAPK** unless the phone run fails or Nick needs a native-only gap. Orbit already does the main job in the browser: install icon, no browser bar, back gesture, closed-app push, offline cached room, share target, shortcuts and badge. A thin wrapper costs 5–10 days, a second release pipeline and a Play fee if listed, but gives users almost nothing new for chat. If a native-only gap is the real reason, build a thin TWA/WebView wrapper around this same web UI (T27), not a Compose rewrite; keep the web app as the source of truth.

## Evidence that would flip this recommendation

Flip to the thin wrapper, and record the failed phone-run step with its build hash, if **any** of these is true on Nick's Android phone:

1. Android installs only a shortcut (no WebAPK app entry) or the masked icon, splash or no-address-bar launch is broken.
2. Cold start or any main screen (Chat, People, Moments, Play, Settings) takes **over 1 second** from tap to visible.
3. The back gesture fails, top drag reloads the page, or a sheet or draft is lost.
4. Notifications do **not** arrive with Orbit closed while `/api/config` returns a non-null `pushKey`.
5. Airplane mode shows no cached chat (or no branded offline page when there is no cache), or Send is not disabled.
6. Share target, **New message**, **Moments**, or the badge set/clear fails.
7. Nick decides he needs a real home-screen widget, an exact closed-app badge, a Play Store listing, or predictive back animation.

If item 2 is the only failure, measure again on the real phone and treat it as the D8 fallback trigger. If only item 7 applies, choose the thin wrapper (T27) and keep the web UI. Record the decision in `ROADMAP.md` next to the phone result.

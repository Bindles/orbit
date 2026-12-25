# Orbit privacy note

Orbit is a private device manager for family and friends. The scope and rules live in `docs/SPEC.md`.

Orbit is a private circle, not an encrypted vault. This plain-language note explains what Orbit stores, who can read it and how to get or delete it. It matches version 0.9.0 (25 December 2026). Update it together with the code; the `/privacy` page and the Settings sheet are built from this file.

## What Orbit stores

For each member: name, colour, phone number (optional), status note (optional), shared spot (and its optional label) while it is fresh, the hashed sign-in key, and — only while **Device checkup** sharing is on — a small device card: battery level, charging, free storage, connection type, app version, last seen time and notification permission. A web app cannot read all of these on every browser; missing fields are stored as empty, not guessed.

For each signed-in device (session): a public session id (not a credential), a short device label (for example `Windows · Edge`), the client kind (`web`, `mini` or `desktop`), the sign-in time and the last-seen time. The raw session token is never stored, only its SHA-256 hash. The member's Settings → **Signed-in devices** sheet shows this list to them alone.

For each circle: circle name, colour scheme and a short log of admin changes (who and when), invite code, invite links (stored only as hashes, each with an expiry of at most 24 hours), member list, messages, photos, voice notes, moments, reactions, shared spots, push subscriptions and the reserved seats of removed members. Device cards belong to each member and are shared only as described below.

## Who can read it

- **The server can read your messages and media.** Orbit has no end-to-end encryption. The Worker needs plain text to make thumbnails, and for push previews or tone assist only when a member turns them on.
- **Your circle can see what you share there.** Phone numbers, status notes and shared spots are visible only to the active members of your circle. Removed members lose access at once.
- **Device cards are opt-in and limited.** **Device checkup** is off by default. While it is on, your own card is visible to you and the circle's admin (the first active member); other members see only their own cards. Turning sharing off deletes the stored card. The admin dashboard lists each active member's card and shows **Not shared** for anyone who has not turned sharing on.
- **Nobody else can use your seat** without your sign-in key or a device already signed in as you.

## Where it lives and who processes it

- **Cloudflare** hosts the app, the D1 database (rows and history) and the R2 bucket (photo originals, thumbnails and voice notes).
- **Your browser maker's push service** (Apple, Google or Mozilla) delivers push notifications and holds the push endpoint for this device. By default a notification carries the sender name and a generic line, not message text. Only if you turn **Push previews** on and agree are the sender name and message text sent to the push service for notifications.
- **Optional tone assist** is off by default and the tone button is hidden. Without `OPENAI_API_KEY` it is not set up on the server. When you turn it on and agree in Settings, the selected text and your tone choice go to the model provider configured on the server (Freebuff's paid chat service) to rewrite it. Nothing is sent until you tap a tone; other messages and photos stay in Orbit.
- **No analytics, ads, remote fonts or third-party trackers.** Media URLs are signed links to this same site; there are no outside image or script hosts.

## Push endpoints

A push subscription is the endpoint URL and the two encryption keys the browser creates for this device, plus your notification choices: Push previews (off by default), Mute this room and Quiet hours (off by default; 22:00–07:00 on the device's clock, so the subscription also stores the device's UTC offset). It is stored with your member and circle ids, and with the public id of the session that created it, until you leave the circle, another member removes you, you turn notifications off on that device, you sign that device out, or the push service reports the subscription is gone (HTTP 404 or 410). Removed members and leavers have their subscriptions deleted in the same request. Signing out a device deletes the subscriptions linked to that session, so it gets no new push. Push subscriptions created before device sessions existed have no session link and stay until leave, removal or a push gone result.

## How long it stays

- **Messages, photos, voice notes and moments** stay until you delete them, leave the circle, or another member removes you.
- **Delete my data** (Settings) marks your own non-system messages as deleted, clears their text and media links, removes their media from R2, deletes your moments and removes your reactions. You stay in the circle. System join messages stay.
- **Leaving** deletes your membership, messages, media, moments, reactions, spot, push subscriptions and all sessions. Open devices clear their local token, snapshot and push on the leave update; offline devices clear on their next contact. The last member leaving deletes the circle and its data.
- **Removal** revokes your sessions, keys, subscriptions, spot and device card at once. Past messages and moments stay unless the circle chooses removal with content delete.
- **Device checkup cards** stay on your member row only while sharing is on. Turning **Device checkup** off deletes the stored card at once; leaving or removal also clears it. The card refreshes at launch and at most once an hour while sharing is on.
- **Reserved seats** last 30 days, count toward the six seats, and are purged after that. A member can release a reserved seat sooner.
- **Invite links** stop working after 24 hours; a one-time link stops after its first join. Expired rows are removed the next time a member makes a link for that circle, and all invite links are deleted with the circle or when its last member leaves.
- **Sign-in sessions** last one year, or end when you sign out a device, sign out other devices or rotate the sign-in key. A signed-out device's next request gets 401 and its client clears the local token and snapshot. The sign-in key still works to sign in again.
- **Rate-limit counters** are short-lived rows in D1 (minutes to hours) keyed by a hash or member id. They expire on their own; leaving, seat release, expired-seat cleanup and circle delete also remove the member's counters.

## Who sees phone numbers

Only the active members of your circle. A phone number is never shown on the join gate, in a removal or leave broadcast, or outside the circle. Tapping a number opens your own phone or message app.

## Your choices and rights

- **See and change:** Settings lets you view, change or clear your name, phone number, status note and shared spot. You can create or rotate your sign-in key, rename this device in Settings → **Signed-in devices**, sign out another signed-in device, or sign out all other devices. The current device signs out through **Sign out of this device**. None of these actions changes your sign-in key. The circle's first active member is the admin and can change the circle colour scheme in Settings → **Admin dashboard**; every change is logged on the circle.
- **Device checkup:** Settings → **Privacy** has a **Device checkup** switch, off by default. Turning it on opens a consent sheet and saves nothing until you agree. Settings → **This device** → **Device checkup** opens your own card and shows whether it is shared. Turning sharing off deletes the stored card; you can still read your own card on that device. The admin sees shared cards in Settings → **Admin dashboard**.
- **Access and export:** Settings → **Export my data** downloads a zip with `export.json` (your profile, circle, members, your signed-in session list with label, client kind, timestamps and a current marker, moments and the messages you can see) and `media/` with the original photos and voice notes attached to those messages. The export does not include other members' phone numbers or any token, token hash or sign-in secret.
- **Deletion:** you can delete your own messages, use Settings → **Delete my data** for all your own messages, media, moments and reactions, leave the circle, or (as the last member) delete the circle. Another member can remove you with or without your content.
- **Complaint or question:** contact the person who runs this Orbit site (the owner listed in `docs/OPERATIONS.md`) or open an issue in the project repository. If no owner is named yet, ask the person who invited you.

## Lost key rule

Your sign-in key is the account. Orbit stores only its SHA-256 hash, so it cannot show the key again. If you lose both the key and every signed-in device, another member must remove you and send a one-time rejoin link while the seat is reserved (30 days).

## What is not true

- Orbit is not end-to-end encrypted, anonymous, or a vault against the server operator or Cloudflare.
- Orbit has no legal compliance programme (GDPR/UK GDPR advice, DPA, data protection officer). Treat this note as an honest description for a small private circle, not legal advice.

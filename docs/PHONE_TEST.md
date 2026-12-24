# Orbit phone run sheet — under 5 minutes

The living spec is [docs/SPEC.md](SPEC.md). This run sheet is current.

Use the Orbit link in Chrome on one phone (Android in Chrome, or iPhone in Safari). Do each step once.
Tick **Pass** or **Fail** for every step. If a step fails, add one short note.

## Results

- Phone model: ______________________________
- Browser and version: ______________________________
- Installed as: [ ] WebAPK (Install app)  [ ] shortcut (Add to Home screen)
- Build hash: ______________________________
- Date: ______________________________

## Run sheet

1. **Open and sign in** — Step: Open the preview link in Chrome and sign in to a test circle. Expected: The room opens with the bottom bar for Chat, People, Moments, Play and Settings. Result: [ ] Pass [ ] Fail
2. **Install** — Step: Tap **Install Orbit**, or open Chrome's menu and tap **Install app**. Expected: The Orbit icon appears on the home screen. Result: [ ] Pass [ ] Fail
3. **Splash and icon** — Step: Close Chrome, then open Orbit from the home screen icon. Expected: A dark `#07060c` splash shows, the masked icon looks clean, the status bar is dark and no address bar shows. Result: [ ] Pass [ ] Fail
4. **Cold start** — Step: Close Orbit fully, then open it from the icon and time it. Expected: The last chat shows in under 1 second. Result: [ ] Pass [ ] Fail
5. **Share from another app** — Step: In Chrome or Messages, share a page with a title, text and link, plus one photo, to Orbit. Expected: Orbit opens a draft with the title, text and link, and a photo preview; nothing sends until **Send**; after **Send** the message shows in the chat. Result: [ ] Pass [ ] Fail
6. **Share only a photo** — Step: Share one photo only to Orbit, then tap **Not now**. Expected: The draft has the photo and no text; **Not now** closes it without sending. Result: [ ] Pass [ ] Fail
7. **New message shortcut** — Step: Long-press the Orbit icon and tap **New message**. Expected: The room opens with the composer ready and the keyboard up. Result: [ ] Pass [ ] Fail
8. **Moments shortcut** — Step: Long-press the Orbit icon and tap **Moments**. Expected: The Moments screen opens. Result: [ ] Pass [ ] Fail
9. **Badge** — Step: Put Orbit in the background, send a message from another device, then open Orbit and read the room. Expected: The home screen badge shows the unread count (or a dot if your launcher ignores counts), then the badge clears when you read the room. Result: [ ] Pass [ ] Fail
10. **Back gesture** — Step: Open Settings and press Back. Then open People, open a person, and press Back twice. Expected: Settings closes to the room; the person closes to People; People closes to the room. Result: [ ] Pass [ ] Fail
11. **Airplane mode** — Step: Load the room once, close Orbit, turn on airplane mode and open Orbit. Then turn airplane mode off. Expected: The last chat shows with the offline line, Send is off and a typed draft stays; the offline line goes away when you are back online. Result: [ ] Pass [ ] Fail
12. **Notifications** — Step: In Settings, turn on **Notifications** and allow the phone prompt. Tap **Send a test notification**. Close Orbit fully, then send a message from another device. Expected: The prompt appears only after your tap; the test notification arrives; the closed-app message notification arrives; tapping it opens the room. Result: [ ] Pass [ ] Fail

Send the results and the build hash back when you finish.

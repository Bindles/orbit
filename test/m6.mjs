// M6 unit checks: back sheet order, top-of-list overscroll containment, the
// cached offline page, share target fields and edge cases, shortcuts and badge.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { badgePlan, overlayBack, shareFields } from '../src/client/reliability.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

const appSource = readFileSync('src/client/app.ts', 'utf8')
const squashedApp = appSource.replace(/[ \n\t]+/g, ' ')
// Feature code and feature CSS live in lazy chunks; client-wide checks scan
// all of it, while core-only checks keep using appSource.
const featureSource = readdirSync('src/client/features')
  .filter((f) => f.endsWith('.ts'))
  .map((f) => readFileSync(join('src/client/features', f), 'utf8'))
  .join('\n')
const clientSource = appSource + '\n' + featureSource
const squashedClient = clientSource.replace(/[ \n\t]+/g, ' ')
const workerSource = readFileSync('src/worker.ts', 'utf8')
const css = (readFileSync('src/client/styles.css', 'utf8') + '\n' + readFileSync('src/client/chat.css', 'utf8') + '\n' + readFileSync('src/client/features.css', 'utf8') + '\n' + readFileSync('src/client/people.css', 'utf8')).replace(/[ \n\t]+/g, ' ')
const swSource = readFileSync('src/client/sw.js', 'utf8')
const offlineHtml = readFileSync('src/client/offline.html', 'utf8')
const offlineCss = readFileSync('src/client/offline.css', 'utf8')
const manifest = JSON.parse(readFileSync('src/client/manifest.webmanifest', 'utf8'))

// Back order for a parent sheet with one child: parent -> close -> room.
const backSteps = [overlayBack(true, 1), overlayBack(true, 0), overlayBack(false, 0)]
check(
  'back closes the top sheet, then the parent sheet, then the room',
  backSteps.join(',') === 'parent,close,room' &&
    squashedApp.includes("overlayBack(true, sheetStack.length) === 'parent'") &&
    squashedApp.includes('popSheet() overlayHistory = false pushOverlayHistory()'),
  backSteps.join(' -> '),
)

// Drag containment: root blocks reload, every scroll list contains overscroll,
// and no touch drag handler reloads the page.
const hasRule = (start, needle) =>
  css
    .split(start)
    .slice(1)
    .some((part) => {
      const end = part.indexOf('}')
      return end >= 0 && part.slice(0, end).includes(needle)
    })
const dragStart = appSource.indexOf('function wireSheetDrag')
const dragEnd = appSource.indexOf('function openSheet', dragStart)
const dragBody = dragStart >= 0 && dragEnd > dragStart ? appSource.slice(dragStart, dragEnd) : ''
const dragReload =
  appSource.includes("addEventListener('touchmove'") ||
  appSource.includes('addEventListener("touchmove"') ||
  dragBody.includes('location.reload')
check(
  'top-of-list drag is contained and cannot trigger a reload',
  hasRule('html, body {', 'overscroll-behavior: none') &&
    hasRule('.stage {', 'overscroll-behavior: contain') &&
    hasRule('.sheet {', 'overscroll-behavior: contain') &&
    hasRule('.palette-list {', 'overscroll-behavior: contain') &&
    hasRule('.share-preview {', 'overscroll-behavior: contain') &&
    !dragReload,
  'html/body none; stage, sheet, palette and share contain; no drag reload handler',
)

// Offline page: branded, one Try again action, no script, cached with the shell.
const tryAgainCount = offlineHtml.split('>Try again<').length - 1
const shellStart = swSource.indexOf('const SHELL = [')
const shellBlock = shellStart < 0 ? '' : swSource.slice(shellStart, swSource.indexOf(']', shellStart))
check(
  'offline page is branded, cached first and has one Try again action',
  tryAgainCount === 1 &&
    offlineHtml.includes('You are offline') &&
    offlineHtml.includes('href="/"') &&
    offlineHtml.includes('offline.css') &&
    !offlineHtml.toLowerCase().includes('<script') &&
    offlineCss.includes('#07060c') &&
    shellBlock.includes("'/offline.html'") &&
    shellBlock.includes("'/offline.css'") &&
    swSource.includes("caches.match('/offline.html')") &&
    swSource.includes('offline(true)'),
  'offline.html + offline.css in shell; cache match before fallback; one Try again link',
)

// Offline bar: same copy, plus a 44 px Retry that asks the server again.
const offlineBarOk =
  squashedApp.includes("class: 'offline-line'") &&
  squashedApp.includes("'You are offline. Messages send when you are back online.'") &&
  squashedApp.includes("class: 'offline-retry'") &&
  squashedApp.includes('export async function retryConnection') &&
  squashedApp.includes('await retryConnection()') &&
  squashedClient.includes("toast('Still offline. Try again.', 2800)") &&
  hasRule('.offline-line {', 'justify-content: space-between') &&
  hasRule('.offline-retry {', 'min-height: 44px') &&
  hasRule('.offline-retry {', 'min-width: 44px')
check(
  'offline bar keeps the read-only copy and offers a 44 px Retry',
  offlineBarOk,
  'offline line + Retry button wired to retryConnection; still-offline toast',
)

// Install surface: manifest, icon pixels, head meta and every iOS splash link
// point at real files and agree on the app colours.
const indexHtml = readFileSync('src/client/index.html', 'utf8')
const splashLinks = [...indexHtml.matchAll(/rel="apple-touch-startup-image"[^>]*href="([^"?]+)/g)].map((m) => m[1])
const pngSize = (name) => {
  const file = join('public', name)
  if (!existsSync(file)) return null
  const b = readFileSync(file)
  return b.length > 24 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null
}
const iconOk = (name, size) => {
  const dimensions = pngSize(name)
  return !!dimensions && dimensions[0] === size && dimensions[1] === size
}
const manifestOk =
  manifest.name === 'Orbit' &&
  manifest.short_name === 'Orbit' &&
  manifest.start_url === '/' &&
  manifest.display === 'standalone' &&
  manifest.theme_color === '#07060c' &&
  manifest.background_color === '#07060c' &&
  (manifest.icons || []).some((i) => i.src === '/icon-192.png' && i.sizes === '192x192' && i.purpose === 'any') &&
  (manifest.icons || []).some((i) => i.src === '/icon-512.png' && i.sizes === '512x512' && i.purpose === 'any') &&
  (manifest.icons || []).some((i) => i.src === '/icon-maskable.png' && i.sizes === '512x512' && i.purpose === 'maskable') &&
  (manifest.shortcuts || []).length >= 4 &&
  (manifest.shortcuts || []).every((s) => /^\/\?[a-z]+=/.test(s.url || '') && iconOk('icon-192.png', 192))
const installOk =
  iconOk('icon-192.png', 192) &&
  iconOk('icon-512.png', 512) &&
  iconOk('icon-maskable.png', 512) &&
  iconOk('apple-touch-icon.png', 180) &&
  indexHtml.includes('rel="manifest" href="/manifest.webmanifest"') &&
  indexHtml.includes('viewport-fit=cover') &&
  indexHtml.includes('name="theme-color" content="#07060c"') &&
  indexHtml.includes('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"') &&
  indexHtml.includes('name="apple-mobile-web-app-capable" content="yes"') &&
  splashLinks.length >= 20 &&
  splashLinks.every((src) => existsSync(join('public', src)))
check(
  'install manifest, icon pixels, splash links and head meta agree',
  manifestOk && installOk,
  `${splashLinks.length} splash links; icons 192/512/512 maskable/180 touch; standalone #07060c`,
)

// Android feel: safe areas cover notch sides as well as top/bottom, bounce is
// contained, and controls give press feedback.
const safeAreaOk =
  css.includes('--safe-l: env(safe-area-inset-left, 0px)') &&
  css.includes('--safe-r: env(safe-area-inset-right, 0px)') &&
  hasRule('html, body {', 'overflow: hidden') &&
  hasRule('html, body {', 'overscroll-behavior: none') &&
  hasRule('.app {', 'padding: var(--safe-t) var(--safe-r) calc(var(--nav) + var(--safe-b)) var(--safe-l)') &&
  hasRule('.app {', 'overscroll-behavior: none') &&
  hasRule('.nav {', 'calc(6px + var(--safe-r))') &&
  hasRule('.sheet {', 'calc(16px + var(--safe-r))') &&
  hasRule('.sheet .close {', 'calc(12px + var(--safe-r))') &&
  hasRule('.gate {', 'calc(20px + var(--safe-r))') &&
  hasRule('.gate {', 'overscroll-behavior: contain') &&
  hasRule('button:active, a.btn:active {', 'filter: brightness(1.08)') &&
  hasRule(
    '.person-main:active, .card-row:active, .palette-item:active, .install-card:active {',
    'transform: scale(0.985)',
  ) &&
  css.includes('-webkit-tap-highlight-color: transparent') &&
  hasRule('button, a {', 'touch-action: manipulation')
check(
  'safe areas cover all sides, bounce is contained and taps give feedback',
  safeAreaOk,
  'safe top/bottom/left/right on app, nav, sheet, gate; overscroll none/contain; active scale and brightness',
)

// Runtime check: when the shell cache misses and the network is gone, the SW
// returns the cached offline page with the Try again action.
const listeners = {}
const cachedOffline = new Response(offlineHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
const fakeCaches = {
  match: async (req) => {
    const raw = typeof req === 'string' ? req : req.url
    const path = new URL(raw, 'https://orbit.test').pathname
    return path === '/offline.html' ? cachedOffline.clone() : undefined
  },
  open: async () => ({ add: async () => undefined, keys: async () => [], match: async () => undefined }),
  keys: async () => [],
  delete: async () => true,
}
const fakeSelf = {
  addEventListener: (type, fn) => {
    listeners[type] = fn
  },
  location: { origin: 'https://orbit.test' },
  clients: { claim: async () => undefined, matchAll: async () => [] },
  skipWaiting: async () => undefined,
}
const offlineFetch = async () => {
  throw new Error('offline')
}
new Function('self', 'caches', 'URL', 'Request', 'Response', 'Headers', 'fetch', swSource)(
  fakeSelf,
  fakeCaches,
  URL,
  Request,
  Response,
  Headers,
  offlineFetch,
)
let offlineResponse = null
listeners.fetch({
  request: { url: 'https://orbit.test/', method: 'GET', mode: 'navigate' },
  respondWith: (promise) => {
    offlineResponse = promise
  },
  waitUntil: () => undefined,
})
const served = offlineResponse ? await offlineResponse : null
const servedText = served ? await served.text() : ''
check(
  'offline navigation with no shell returns the cached offline page',
  served?.status === 200 && servedText.includes('You are offline') && servedText.includes('Try again'),
  served ? `status ${served.status}, cached page with Try again` : 'no response',
)

// Share target runtime: run the SW share handler with an in-memory cache and
// read back the stored fields the app will load.
const sharePuts = new Map()
fakeCaches.open = async () => ({
  add: async () => undefined,
  keys: async () => [],
  match: async () => undefined,
  put: async (key, res) => {
    sharePuts.set(String(key), res.clone())
  },
  delete: async (key) => {
    sharePuts.delete(String(key))
    return true
  },
})
async function submitShare(fields, files = []) {
  const form = {
    get: (name) => (name in fields ? fields[name] : null),
    getAll: (name) => (name === 'media' ? files : []),
  }
  let responsePromise = null
  listeners.fetch({
    request: { url: 'https://orbit.test/share', method: 'POST', formData: async () => form },
    respondWith: (promise) => {
      responsePromise = promise
    },
    waitUntil: () => undefined,
  })
  const res = await responsePromise
  const location = res.headers.get('location') || ''
  const id = new URL(location, 'https://orbit.test').searchParams.get('share')
  const metaRes = id ? sharePuts.get(`/__share/${id}/meta`) : null
  return { status: res.status, location, id, meta: metaRes ? await metaRes.json() : null }
}
const image = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })

const fullShare = await submitShare(
  { title: 'Trip plan', text: 'Look at this', url: 'https://example.com/trip' },
  [image],
)
const fullFields = shareFields(fullShare.meta || {})
check(
  'share keeps title, text, link and image in the right fields',
  fullShare.status === 303 &&
    !!fullShare.id &&
    fullShare.meta?.title === 'Trip plan' &&
    fullShare.meta?.text === 'Look at this' &&
    fullShare.meta?.url === 'https://example.com/trip' &&
    fullShare.meta?.files?.length === 1 &&
    fullFields.body === 'Look at this\nhttps://example.com/trip' &&
    fullFields.source === 'Trip plan' &&
    clientSource.includes('const { body, source } = shareFields(meta)') &&
    clientSource.includes("if (source) preview.append(el('div', { class: 'share-source' }, source))"),
  fullFields.body ? 'title, text, link and one image reached the draft fields' : 'fields missing',
)

const emptyTitle = await submitShare({ title: '', text: 'A note', url: 'https://example.com/note' })
const emptyTitleFields = shareFields(emptyTitle.meta || {})
check(
  'empty title leaves the source blank and keeps text and link',
  emptyTitle.status === 303 &&
    emptyTitle.meta?.title === '' &&
    emptyTitleFields.source === '' &&
    emptyTitleFields.body === 'A note\nhttps://example.com/note',
  `source "${emptyTitleFields.source}"`,
)

const longUrl = `https://example.com/${'a'.repeat(3000)}`
const longShare = await submitShare({ url: longUrl })
const longFields = shareFields(longShare.meta || {})
check(
  'very long link is capped safely and kept as the body',
  longShare.status === 303 &&
    longShare.meta?.url?.length === 2000 &&
    longFields.body === longShare.meta?.url &&
    longFields.body.length <= 4000,
  `${longShare.meta?.url?.length || 0} chars kept`,
)

const onlyImage = await submitShare({}, [image])
const onlyImageFields = shareFields(onlyImage.meta || {})
check(
  'share with only an image has no body and keeps the image',
  onlyImage.status === 303 &&
    onlyImage.meta?.title === '' &&
    onlyImage.meta?.text === '' &&
    onlyImage.meta?.url === '' &&
    onlyImage.meta?.files?.length === 1 &&
    onlyImageFields.body === '' &&
    onlyImageFields.source === '',
  onlyImage.meta?.files?.length === 1 ? 'one image, empty body' : 'image missing',
)

const noText = await submitShare({ title: 'A page', url: 'https://example.com/page' })
const noTextFields = shareFields(noText.meta || {})
const titleOnlyFields = shareFields({ title: 'Only a title' })
check(
  'share with no text falls back to the link, then the title',
  noText.status === 303 &&
    noText.meta?.text === '' &&
    noTextFields.body === 'https://example.com/page' &&
    noTextFields.source === 'A page' &&
    titleOnlyFields.body === 'Only a title' &&
    titleOnlyFields.source === '',
  `body "${noTextFields.body}"`,
)

// T23: shortcuts open the right screen only after a fresh session boot.
const newMessageShortcut = (manifest.shortcuts || []).find((s) => s.name === 'New message')
const momentsShortcut = (manifest.shortcuts || []).find((s) => s.name === 'Moments')
const freshLaunchCalls = (squashedApp.match(/if \(fresh\) scheduleLaunch\(\)/g) || []).length
const homeStart = appSource.indexOf('function renderHome()')
const launchStart = appSource.indexOf('function scheduleLaunch()')
const homeBody = appSource.slice(homeStart, launchStart)
const launchBody = appSource.slice(launchStart, launchStart + 2800)
check(
  'New message and Moments shortcuts open after the session is ready',
  newMessageShortcut?.url === '/?reply=1' &&
    momentsShortcut?.url === '/?view=moments' &&
    freshLaunchCalls >= 2 &&
    !homeBody.includes('scheduleLaunch()') &&
    !homeBody.includes('openMoments()') &&
    launchBody.includes("else if (launchView === 'moments') setTimeout(() => { if (!sheetParts) openMoments() }, 320)") &&
    launchBody.includes('else if (reply)') &&
    launchBody.includes('textareaEl.focus({ preventScroll: true })') &&
    launchBody.includes("consumeLaunchParams(['view', 'invite', 'reply', 'where', 'a'])"),
  `${newMessageShortcut?.url || 'missing'}, ${momentsShortcut?.url || 'missing'}, ${freshLaunchCalls} fresh-boot launches`,
)

// T23: badge shows the unread count and clears when the room is read.
const badgeUi =
  squashedApp.includes('badgePlan(S.unread)') &&
  squashedApp.includes('nav.setAppBadge?.(n)') &&
  squashedApp.includes('nav.clearAppBadge?.()') &&
  squashedApp.includes('if (away) { S.unread++ updateBadge() }') &&
  squashedApp.includes('if (S.unread) { S.unread = 0 updateBadge() }') &&
  squashedApp.includes('S.unread = 0 S.awayNew = 0 updateBadge()')
check(
  'badge shows the unread count and clears when the room is read',
  badgePlan(3).count === 3 &&
    badgePlan(3).title === '(3) Orbit' &&
    badgePlan(0).count === 0 &&
    badgePlan(0).title === 'Orbit' &&
    badgePlan(-2).title === 'Orbit' &&
    badgeUi,
  'count title, setAppBadge, clearAppBadge and read clears present',
)

// Accessibility contracts: labels for icon-only controls, 44 px tap targets,
// readable dim text, focus return and focus trap for sheets.
const miniSource = readFileSync('src/client/mini.ts', 'utf8')
const miniCss = readFileSync('src/client/mini.css', 'utf8').replace(/[ \n\t]+/g, ' ')
const hasMiniRule = (start, needle) =>
  miniCss
    .split(start)
    .slice(1)
    .some((part) => {
      const end = part.indexOf('}')
      return end >= 0 && part.slice(0, end).includes(needle)
    })
const a11yLabels =
  squashedClient.includes("'aria-label': `Mark ${m.title} done`") &&
  squashedClient.includes("'aria-label': 'What'") &&
  squashedClient.includes("'aria-label': 'When (optional)'") &&
  miniSource.includes("input.setAttribute('aria-label', 'Quick message')")
const a11yTargets =
  hasRule('.moment .x {', 'min-width: 44px') &&
  hasRule('.moment .x {', 'min-height: 44px') &&
  hasRule('.edit-strip .x {', 'min-width: 44px') &&
  hasRule('.edit-strip .x {', 'min-height: 44px') &&
  hasRule('.emoji-choice {', 'min-width: 44px') &&
  hasRule('.share-copy a {', 'padding: 12px 4px') &&
  hasMiniRule('.head a {', 'width: 44px') &&
  hasMiniRule('.head a {', 'height: 44px') &&
  hasMiniRule('form button {', 'width: 44px') &&
  hasMiniRule('form button {', 'height: 44px') &&
  hasMiniRule('form input {', 'min-height: 44px') &&
  hasMiniRule('.widget-install-btn {', 'min-height: 44px') &&
  hasMiniRule('.note a, .note-link {', 'min-height: 44px')
const a11yContrast = css.includes('--dim: #8f87ad') && miniCss.includes('--dim: #8f87ad')
const sheetStart = appSource.indexOf('function openSheet')
const sheetEnd = appSource.indexOf('\nexport function ', sheetStart + 10)
const sheetBody = sheetStart >= 0 && sheetEnd > sheetStart ? appSource.slice(sheetStart, sheetEnd) : ''
const a11yFocus =
  sheetBody.includes("if (ev.key !== 'Tab') return") &&
  sheetBody.includes("const closeBtn = panel.querySelector<HTMLElement>('.close')") &&
  sheetBody.includes('if (panel.isConnected) closeBtn.focus({ preventScroll: true })') &&
  squashedApp.includes('if (restoreFocus && previous?.isConnected) previous.focus({ preventScroll: true })')
check(
  'accessibility labels, 44 px targets, contrast and sheet focus hold',
  a11yLabels && a11yTargets && a11yContrast && a11yFocus,
  `labels ${a11yLabels}, targets ${a11yTargets}, contrast ${a11yContrast}, focus ${a11yFocus}`,
)

// Keyboard message actions: rows are focusable, Enter/Space/Menu open the
// per-message menu, arrows/Tab cycle items, and closing returns focus to the row.
const keyboardMenu =
  appSource.includes('if (!m.deleted) node.tabIndex = 0') &&
  squashedApp.includes("target.classList?.contains('msg')") &&
  squashedApp.includes("if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'ContextMenu' && !(ev.shiftKey && ev.key === 'F10')) return") &&
  squashedApp.includes('openMessageMenu(hit.m, hit.node)') &&
  squashedApp.includes("if (ev.key !== 'Tab' && ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return") &&
  squashedApp.includes('items[(at + d + items.length) % items.length]?.focus()') &&
  squashedApp.includes('menuFocusReturn = node') &&
  squashedApp.includes('if (back?.isConnected) back.focus({ preventScroll: true })') &&
  squashedApp.includes('onclick: () => { closeMenu(); beginEdit(m) }')
check(
  'keyboard opens the message menu, cycles items and returns focus to the row',
  keyboardMenu,
  'tabindex on message rows; Enter/Space/Menu/Shift+F10; arrows/Tab wrap; focus return',
)

// Privacy choices: tone assist and push previews default off, push carries no
// message text unless the member agrees, and the tone button is hidden when off.
const privacyDefaults =
  clientSource.includes("tone: 'orbit.tone'") &&
  clientSource.includes("preview: 'orbit.push.preview'") &&
  squashedClient.includes("const toneOn = () => localStorage.getItem(LS.tone) === 'on'") &&
  squashedClient.includes("const previewOn = () => localStorage.getItem(LS.preview) === 'on'") &&
  squashedClient.includes('tonePref.checked = toneOn() && S.config.ai') &&
  squashedClient.includes('previewPref.checked = on') &&
  squashedClient.includes('toneBtn.hidden = !(toneOn() && S.config.ai') &&
  !clientSource.includes('toneBtn.disabled') &&
  squashedClient.includes('if (!toneOn() || !text) return') &&
  workerSource.includes('preview: body?.preview === true') &&
  workerSource.includes('parsed.preview === true') &&
  workerSource.includes("if (!preview) return { title: author, body: 'New message. Open Orbit to read it.' }")
check(
  'tone assist and push previews default off and hide the tone button when off',
  privacyDefaults,
  'local prefs default off; saved push preview flag defaults false; generic push body; hidden tone button',
)
const privacyAgree =
  squashedClient.includes("askPrivacy('Use tone assist?', TONE_NOTICE") &&
  squashedClient.includes("askPrivacy('Show push previews?', PREVIEW_NOTICE") &&
  squashedClient.includes("'Agree and turn on'") &&
  squashedClient.includes("'Not now'") &&
  squashedClient.includes("localStorage.setItem(LS.tone, 'on')") &&
  squashedClient.includes("localStorage.setItem(LS.preview, 'on')") &&
  squashedClient.includes("localStorage.setItem(LS.preview, 'off')") &&
  squashedClient.includes('pushBody(sub.toJSON())') &&
  squashedClient.includes("preview: previewOn()") &&
  clientSource.includes('an outside provider') &&
  clientSource.includes('Apple, Google or Mozilla') &&
  clientSource.includes('no message text')
check(
  'turning a privacy choice on opens the agree sheet and the warning names who gets the text',
  privacyAgree,
  'tone and push preview switches ask first; copy names outside provider, push service and no text when off',
)

// Notification wording matches what the browser can show: iPhone alerts open
// Orbit with no Reply button; Android and desktop alerts carry both actions.
const pushCopyPlatform =
  squashedClient.includes(
    "platformKind() === 'ios' ? 'iPhone alerts open Orbit. No Reply button.' : 'Android and desktop alerts have Reply and Open buttons.'",
  ) &&
  swSource.includes("{ action: 'reply', title: 'Reply' }") &&
  swSource.includes("{ action: 'open', title: 'Open Orbit' }") &&
  swSource.includes("event.action === 'reply' ? '/?reply=1' : base")
check(
  'notification copy names Reply and Open buttons only where alerts can show them',
  pushCopyPlatform,
  'iPhone note, Android/desktop note and the service worker actions line up',
)

// U8: README states the browser baseline, per-platform push limits and the
// Windows shell status, and matches the in-app wording.
const readme = readFileSync('README.md', 'utf8').replace(/[ \n\t]+/g, ' ')
const platformDocs =
  readme.includes('Current and previous major versions of Chrome, Edge and Safari.') &&
  readme.includes('Firefox is not a supported browser') &&
  readme.includes('iOS/iPadOS 16.4 or newer') &&
  readme.includes('Every push must show a notification') &&
  readme.includes('payloads over 4 KB fail') &&
  readme.includes('iPhone alerts do not show action buttons') &&
  readme.includes('Android Chrome alerts carry **Reply** and **Open Orbit** actions') &&
  readme.includes('**Preview only.** The Windows shell is an unsigned prototype') &&
  readme.includes('no installer, code signing or update path') &&
  readme.includes('iPhone alerts open Orbit with no Reply button') &&
  readme.includes('Android and desktop alerts have Reply and Open buttons.')
check(
  'README states the browser baseline, per-platform push limits and the Windows shell status',
  platformDocs,
  'baseline, iPhone and Android push limits, preview shell and the in-app notes line up',
)

// V1: the Windows shell window and shortcut label the preview build.
const desktopSource = readFileSync('desktop/src/main.rs', 'utf8')
const shortcutSource = readFileSync('desktop/make-shortcut.ps1', 'utf8')
check(
  'Windows shell labels the preview build',
  desktopSource.includes('.with_title("Orbit Preview")') &&
    shortcutSource.includes("'Orbit Preview - your circle, one tap away'"),
  'window title and shortcut description say Orbit Preview',
)

// U6 deploy-to-deploy: activating a new worker deletes old shell caches while
// keeping the current shell and share cache, and the app shows the update line.
const u6Listeners = {}
const u6Deleted = []
const u6Keys = ['orbit-__V__', 'orbit-oldbuild', 'orbit-share-v1']
const u6Caches = {
  match: async () => undefined,
  keys: async () => u6Keys.slice(),
  open: async () => ({
    add: async () => undefined,
    keys: async () => Array.from({ length: 40 }, (_, i) => `/k${i}`),
    match: async () => undefined,
    put: async () => undefined,
  }),
  delete: async (name) => {
    u6Deleted.push(name)
    return true
  },
}
const u6Self = {
  addEventListener: (type, fn) => {
    u6Listeners[type] = fn
  },
  location: { origin: 'https://orbit.test' },
  clients: { claim: async () => undefined, matchAll: async () => [] },
  skipWaiting: async () => undefined,
  registration: {},
}
new Function('self', 'caches', 'URL', 'Request', 'Response', 'Headers', 'fetch', swSource)(
  u6Self,
  u6Caches,
  URL,
  Request,
  Response,
  Headers,
  offlineFetch,
)
let u6Activate = null
u6Listeners.activate({ waitUntil: (promise) => (u6Activate = promise) })
await u6Activate
const deployCleanup =
  u6Deleted.includes('orbit-oldbuild') &&
  !u6Deleted.includes('orbit-__V__') &&
  !u6Deleted.includes('orbit-share-v1') &&
  swSource.includes("const VERSION = 'orbit-__V__'") &&
  squashedClient.includes("el('span', {}, 'Update available.')") &&
  squashedClient.includes("onclick: () => location.reload() }, 'Reload'") &&
  squashedClient.includes("navigator.serviceWorker.addEventListener('controllerchange'")
check(
  'a new deploy deletes old shell caches and shows Update available with Reload',
  deployCleanup,
  `deleted: ${u6Deleted.join(', ') || 'none'}; new shell and share cache kept`,
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM6 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

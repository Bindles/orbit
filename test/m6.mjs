// M6 unit checks: back sheet order, top-of-list overscroll containment and the
// cached branded offline page.
import { readFileSync } from 'node:fs'
import { overlayBack } from '../src/client/reliability.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

const appSource = readFileSync('src/client/app.ts', 'utf8')
const squashedApp = appSource.replace(/[ \n\t]+/g, ' ')
const css = readFileSync('src/client/styles.css', 'utf8').replace(/[ \n\t]+/g, ' ')
const swSource = readFileSync('src/client/sw.js', 'utf8')
const offlineHtml = readFileSync('src/client/offline.html', 'utf8')
const offlineCss = readFileSync('src/client/offline.css', 'utf8')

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

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM6 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

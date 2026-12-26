import { Database } from 'bun:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PhotonImage } from '@cf-wasm/photon/node'
import { privacyPage as privacyPageAsset } from '../src/privacy.ts'
import { keyNudgeDue } from '../src/client/key-nudge.ts'
import { appCsp, secure as secureResponse } from '../src/security.ts'

const BASE = 'http://127.0.0.1:8787'
const ORIGIN = BASE
let pass = 0
let fail = 0
const lines = []

const ok = (name, cond, extra = '') => {
  if (cond) {
    pass++
    lines.push(`  ok    ${name}`)
  } else {
    fail++
    lines.push(`  FAIL  ${name}${extra ? ' :: ' + extra : ''}`)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function sqliteFiles(dir) {
  const out = []
  let entries = []
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sqliteFiles(path))
    else if (entry.name.endsWith('.sqlite')) out.push(path)
  }
  return out
}

/** Local-only test helper: set a circle's removal wave fields in the local D1 file. */
async function setCircleWave(circleId, pending, waveAt, base) {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles('dev/.wrangler')) {
      try {
        const db = new Database(file)
        db.exec('PRAGMA busy_timeout = 1000')
        const result = db
          .query('UPDATE circles SET rt_pending = ?, rt_base = ?, rt_wave_at = ? WHERE id = ?')
          .run(pending, base, waveAt, circleId)
        db.close()
        if (result.changes > 0) return true
      } catch {
        /* another database file or a short lock: try again */
      }
    }
    await sleep(150)
  }
  return false
}

async function waitFor(fn, ms = 5000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const v = fn()
    if (v) return v
    await sleep(50)
  }
  return null
}

function jpegSize(buf) {
  let at = 2
  while (at + 9 < buf.length) {
    if (buf[at] !== 0xff) {
      at++
      continue
    }
    const marker = buf[at + 1]
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      at += 2
      continue
    }
    const length = buf.readUInt16BE(at + 2)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) }
    }
    at += 2 + length
  }
  return null
}

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Read a store-only zip with data descriptors: central directory + original bytes. */
function readZip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('not a zip')
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('no end of central directory')
  const count = buf.readUInt16LE(eocd + 10)
  let at = buf.readUInt32LE(eocd + 16)
  const entries = new Map()
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('bad central header')
    const flags = buf.readUInt16LE(at + 8)
    const method = buf.readUInt16LE(at + 10)
    const crc = buf.readUInt32LE(at + 16)
    const size = buf.readUInt32LE(at + 24)
    const nameLen = buf.readUInt16LE(at + 28)
    const extraLen = buf.readUInt16LE(at + 30)
    const commentLen = buf.readUInt16LE(at + 32)
    const offset = buf.readUInt32LE(at + 42)
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString('utf8')
    at += 46 + nameLen + extraLen + commentLen
    if (buf.readUInt32LE(offset) !== 0x04034b50) throw new Error('bad local header ' + name)
    const localFlags = buf.readUInt16LE(offset + 6)
    const localNameLen = buf.readUInt16LE(offset + 26)
    const localExtraLen = buf.readUInt16LE(offset + 28)
    const start = offset + 30 + localNameLen + localExtraLen
    const data = buf.subarray(start, start + size)
    if (method !== 0 || !(localFlags & 0x0800) || !(flags & 0x0008)) {
      throw new Error('unexpected zip encoding for ' + name)
    }
    const desc = start + size
    if (buf.readUInt32LE(desc) !== 0x08074b50 || buf.readUInt32LE(desc + 4) !== crc || buf.readUInt32LE(desc + 8) !== size) {
      throw new Error('bad data descriptor for ' + name)
    }
    if (crc32(data) !== crc) throw new Error('bad crc for ' + name)
    entries.set(name, { data, crc, flags: localFlags })
  }
  return entries
}

async function call(path, opts = {}) {
  const { method = 'GET', token, body, raw, binary, headers = {}, origin = ORIGIN } = opts
  const h = { ...headers }
  if (origin) h.origin = origin
  if (token) h.authorization = `Bearer ${token}`
  let payload = body
  if (body !== undefined && !raw) {
    h['content-type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  let res
  try {
    res = await fetch(BASE + path, { method, headers: h, body: payload })
  } catch (e) {
    return { status: 0, data: null, text: String(e), headers: new Headers() }
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  if (binary) return { status: res.status, data: null, text: '', bytes, headers: res.headers }
  const text = bytes.toString('utf8')
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    /* html */
  }
  return { status: res.status, data, text, headers: res.headers }
}

async function checkSwUpgrade(swText) {
  const listeners = {}
  const deleted = []
  const navigated = []
  let claimed = false
  let matchOptions = null
  const version = (swText.match(/const VERSION = '([^']+)'/) || [])[1] || ''
  const mine = { keys: async () => Array.from({ length: 64 }, (_, i) => ({ url: '/shell-' + i })) }
  const self = {
    addEventListener: (type, fn) => {
      listeners[type] = fn
    },
    location: { origin: 'https://example.test' },
    clients: {
      claim: async () => {
        claimed = true
      },
      matchAll: async (options) => {
        matchOptions = options
        return [
          {
            url: 'https://example.test/?rejoin=token',
            // Never resolves: awaiting this inside activate would deadlock activation.
            navigate: (url) => {
              navigated.push(url)
              return new Promise(() => {})
            },
          },
          {
            url: 'https://example.test/?invite=token',
            navigate: (url) => {
              navigated.push(url)
              return Promise.resolve()
            },
          },
          {
            url: 'https://example.test/',
            navigate: (url) => {
              navigated.push(url)
              return Promise.resolve()
            },
          },
        ]
      },
    },
  }
  const caches = {
    open: async (name) => {
      if (name !== version) throw new Error('opened unexpected cache ' + name)
      return mine
    },
    keys: async () => [version, 'orbit-old009', 'orbit-share-v1'],
    delete: async (name) => {
      deleted.push(name)
      return true
    },
  }
  new Function('self', 'caches', 'URL', swText)(self, caches, URL)
  if (!listeners.activate) return { ok: false, why: 'no activate listener' }
  let pending
  listeners.activate({ waitUntil: (p) => (pending = p) })
  const resolved = await Promise.race([
    Promise.resolve(pending).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 300)),
  ])
  const ok =
    resolved &&
    claimed &&
    version.startsWith('orbit-') &&
    deleted.length === 1 &&
    deleted[0] === 'orbit-old009' &&
    navigated.length === 2 &&
    navigated.includes('https://example.test/?rejoin=token') &&
    navigated.includes('https://example.test/?invite=token') &&
    !!matchOptions &&
    matchOptions.includeUncontrolled === true
  return { ok, why: JSON.stringify({ resolved, claimed, version, deleted, navigated, matchOptions }) }
}

async function checkSwInstall(swText) {
  const listeners = {}
  let skipped = false
  const added = []
  const cache = {
    add: async (req) => {
      if (typeof req === 'string') added.push({ url: req, cache: 'default' })
      else added.push({ url: new URL(req.url).pathname, cache: req.cache })
    },
  }
  const self = {
    addEventListener: (type, fn) => {
      listeners[type] = fn
    },
    location: { origin: 'https://example.test' },
    skipWaiting: async () => {
      skipped = true
    },
  }
  class FakeRequest {
    constructor(input, init = {}) {
      const raw = typeof input === 'string' ? input : input.url
      this.url = new URL(raw, 'https://example.test').href
      this.cache = init.cache || 'default'
    }
  }
  new Function('self', 'caches', 'URL', 'Request', swText)(self, { open: async () => cache }, URL, FakeRequest)
  if (!listeners.install) return { ok: false, why: 'no install listener' }
  let pending
  listeners.install({ waitUntil: (p) => (pending = p) })
  const resolved = await Promise.race([
    Promise.resolve(pending).then(
      () => true,
      (e) => String(e),
    ),
    new Promise((resolve) => setTimeout(() => resolve('timeout'), 300)),
  ])
  const shellBlock = (swText.match(/const SHELL = \[([\s\S]*?)\]/) || [])[1] || ''
  const expected = (shellBlock.match(/'[^']+'/g) || []).length
  const reload = added.filter((a) => a.cache === 'reload').map((a) => a.url)
  const ok =
    resolved === true &&
    skipped &&
    expected >= 5 &&
    added.length === expected &&
    reload.length === 1 &&
    reload.includes('/') &&
    added.filter((a) => a.cache === 'default').length === expected - 1
  return { ok, why: JSON.stringify({ resolved, skipped, expected, count: added.length, reload }) }
}

function socket(url) {
  return new Promise((resolve, reject) => {
    let ws
    try {
      ws = new WebSocket(url, { headers: { Origin: ORIGIN } })
    } catch (e) {
      reject(e)
      return
    }
    const messages = []
    const closing = []
    ws.onmessage = (ev) => {
      try {
        messages.push(JSON.parse(ev.data))
      } catch {
        /* ignore */
      }
    }
    ws.onclose = (e) => closing.push(`${e.code} ${e.reason}`)
    ws.onopen = () => resolve({ ws, messages, closing })
    ws.onerror = () => reject(new Error('socket error'))
    setTimeout(() => reject(new Error('socket timeout: ' + closing.join(','))), 6000)
  })
}

const run = async () => {
  lines.push('\nOrbit local smoke test\n')

  // static shell
  const home = await call('/', { origin: null })
  ok('shell serves HTML', home.status === 200 && home.text.includes('Orbit'))
  const js = await call('/app.js', { origin: null })
  ok('app bundle serves', js.status === 200 && js.text.length > 1000)
  // Lazy feature chunks hold Settings, share, media and other feature copy.
  let clientBundle = js.text
  for (const chunk of [...new Set(js.text.match(/chunks\/[A-Za-z0-9_-]+\.js/g) || [])]) {
    const res = await call('/' + chunk, { origin: null })
    if (res.status === 200) clientBundle += '\n' + res.text
  }
  const build = await call('/build.json', { origin: null })
  ok(
    'build info serves app version and build hash',
    build.status === 200 && build.data?.app === 'orbit' && !!build.data?.version && !!build.data?.build,
    [build.status, build.data],
  )
  const manifest = await call('/manifest.webmanifest', { origin: null })
  ok('manifest serves', manifest.status === 200 && manifest.data?.name === 'Orbit')
  ok(
    'main manifest has no chrome-less widget shortcut',
    !(manifest.data?.shortcuts || []).some((s) => String(s.url || '').startsWith('/mini')),
    JSON.stringify(manifest.data?.shortcuts),
  )
  ok(
    'manifest offers a native share target',
    manifest.data?.share_target?.action === '/share' &&
      manifest.data?.share_target?.method === 'POST' &&
      manifest.data?.share_target?.params?.files?.[0]?.name === 'media',
  )
  ok('manifest reuses an open app window', manifest.data?.launch_handler?.client_mode === 'navigate-existing')
  ok(
    'manifest shortcuts include a spark',
    (manifest.data?.shortcuts || []).some((s) => String(s.url || '').endsWith('/?view=play')),
  )
  const sw = await call('/sw.js', { origin: null })
  ok(
    'service worker accepts the share target',
    sw.status === 200 && sw.text.includes("url.pathname === '/share'") && sw.text.includes("getAll('media')"),
  )
  const swUpgrade = sw.status === 200 ? await checkSwUpgrade(sw.text) : { ok: false, why: 'sw fetch failed' }
  ok('service worker reloads rejoin and invite windows after a shell upgrade', swUpgrade.ok, swUpgrade.why)
  const swInstall = sw.status === 200 ? await checkSwInstall(sw.text) : { ok: false, why: 'sw fetch failed' }
  ok('service worker install caches only the first-screen shell and offline page', swInstall.ok, swInstall.why)
  const miniShell = await call('/mini', { origin: null })
  ok(
    'widget shell serves HTML',
    miniShell.status === 200 && miniShell.text.includes('/mini.js') && miniShell.text.includes('/mini.webmanifest'),
  )
  const miniManifest = await call('/mini.webmanifest', { origin: null })
  ok(
    'widget manifest is own installable surface',
    miniManifest.status === 200 &&
      miniManifest.data?.id === '/mini' &&
      miniManifest.data?.scope === '/mini' &&
      String(miniManifest.data?.start_url || '').startsWith('/mini?widget=1') &&
      miniManifest.data?.icons?.some((i) => i.src === '/widget-512.png'),
    JSON.stringify(miniManifest.data),
  )
  const miniJs = await call('/mini.js', { origin: null })
  ok('widget bundle serves', miniJs.status === 200 && miniJs.text.length > 1000)
  const miniIcon = await call('/widget-192.png', { origin: null, binary: true })
  ok('widget icon serves', miniIcon.status === 200 && miniIcon.bytes?.length > 1000)
  const privacyPage = await call('/privacy', { origin: null })
  const privacyCss = await call('/privacy.css', { origin: null })
  ok(
    'privacy page is a static note that needs no JavaScript',
    privacyPage.status === 200 &&
      privacyPage.text.includes('Privacy note') &&
      privacyPage.text.includes('What Orbit stores') &&
      privacyPage.text.includes('/privacy.css') &&
      !/<script/i.test(privacyPage.text) &&
      String(privacyPage.headers.get('content-type') || '').includes('text/html') &&
      privacyCss.status === 200 &&
      String(privacyCss.headers.get('content-type') || '').includes('text/css') &&
      sw.text.includes("url.pathname === '/privacy'"),
    String(privacyPage.status),
  )
  ok(
    'privacy page and the in-app sheet share the docs/PRIVACY.md text',
    privacyPage.text.includes('Lost key rule') &&
      privacyPage.text.includes('honest description for a small private circle') &&
      clientBundle.includes('Lost key rule') &&
      clientBundle.includes('honest description for a small private circle'),
  )

  // The preview host redirects a direct /privacy.html asset fetch to /privacy,
  // which is the same Worker route. The helper follows that redirect once.
  {
    const htmlPage = () => new Response('<!doctype html><title>Privacy</title>', { status: 200, headers: { 'content-type': 'text/html' } })
    const redirect = () => new Response(null, { status: 307, headers: { location: '/privacy' } })
    const fakeAssets = (step) => {
      const paths = []
      return {
        paths,
        fetch: async (r) => {
          const p = new URL(r.url).pathname
          paths.push(p)
          const status = step(p)
          return status === 200 ? htmlPage() : status === 307 ? redirect() : new Response('no', { status })
        },
      }
    }
    const testReq = new Request('https://orbit.test/privacy')
    const directAssets = fakeAssets(() => 200)
    const redirectAssets = fakeAssets((p) => (p === '/privacy.html' ? 307 : 200))
    const loopAssets = fakeAssets(() => 307)
    const direct = await privacyPageAsset(directAssets, testReq, new URL(testReq.url))
    const followed = await privacyPageAsset(redirectAssets, testReq, new URL(testReq.url))
    const loop = await privacyPageAsset(loopAssets, testReq, new URL(testReq.url))
    ok(
      'privacy helper follows the host redirect once and never loops',
      direct?.status === 200 &&
        followed?.status === 200 &&
        loop === null &&
        directAssets.paths.join(',') === '/privacy.html' &&
        redirectAssets.paths.join(',') === '/privacy.html,/privacy' &&
        loopAssets.paths.join(',') === '/privacy.html,/privacy',
      [directAssets.paths, redirectAssets.paths, loopAssets.paths].map((p) => p.join('>')).join(' | '),
    )
  }

  // The no-key offer returns after a week, and the badge stays in Settings.
  {
    const now = 1_800_000_000_000
    ok('no-key offer is due before any offer and for an old flag', keyNudgeDue(0, now) && keyNudgeDue(1, now), 'due')
    ok(
      'no-key offer waits seven days and then returns',
      !keyNudgeDue(now - 6 * 86400000, now) &&
        !keyNudgeDue(now - 1000, now) &&
        keyNudgeDue(now - 7 * 86400000, now),
      'window',
    )
    ok(
      'app bundle keeps the No sign-in key badge and blocked sign-out text',
      js.status === 200 && clientBundle.includes('No sign-in key') && clientBundle.includes('Make a sign-in key first'),
      'bundle text',
    )
  }

  // security headers on static files: strict CSP (no unsafe inline script), baseline headers
  const cspOf = (res) => String(res.headers.get('content-security-policy') || '')
  const baseHeaders = (res) =>
    res.headers.get('x-content-type-options') === 'nosniff' &&
    res.headers.get('referrer-policy') === 'same-origin' &&
    res.headers.get('x-frame-options') === 'SAMEORIGIN' &&
    /microphone=\(self\)/.test(String(res.headers.get('permissions-policy') || '')) &&
    !!cspOf(res)
  const homeCsp = cspOf(home)
  ok(
    'shell sends a strict CSP with a hashed inline style',
    homeCsp.includes("script-src 'self'") &&
      !/script-src[^;]*unsafe-inline/.test(homeCsp) &&
      /style-src 'self' 'sha256-[A-Za-z0-9+/=]+'/.test(homeCsp) &&
      homeCsp.includes("object-src 'none'") &&
      baseHeaders(home),
    homeCsp,
  )
  const immutableCache = (res) => String(res.headers.get('cache-control') || '').includes('immutable')
  const revalidateCache = (res) => {
    const value = String(res.headers.get('cache-control') || '')
    return value.includes('max-age=0') && value.includes('must-revalidate')
  }
  ok(
    'versioned JS/CSS are immutable; shell, sw.js and build probe revalidate',
    immutableCache(js) && immutableCache(sw) === false && revalidateCache(sw) && revalidateCache(home),
    JSON.stringify({
      js: js.headers.get('cache-control'),
      sw: sw.headers.get('cache-control'),
      home: home.headers.get('cache-control'),
    }),
  )
  ok(
    'mini, bundles, manifest, privacy page and its CSS, and service worker carry the headers',
    baseHeaders(miniShell) &&
      baseHeaders(js) &&
      baseHeaders(miniJs) &&
      baseHeaders(manifest) &&
      baseHeaders(privacyPage) &&
      baseHeaders(privacyCss) &&
      baseHeaders(sw) &&
      cspOf(miniShell).includes("script-src 'self'") &&
      cspOf(privacyPage).includes("script-src 'self'"),
    JSON.stringify({ js: cspOf(js), mini: cspOf(miniShell), privacy: cspOf(privacyPage) }),
  )
  // The preview host serves /sw.js through the Worker; local Wrangler serves
  // it from the asset layer with the generated _headers file, which hides a
  // Worker CSP bug. Call the Worker's own secure() with /sw.js directly.
  const workerCsp = (path, type) => {
    const req = new Request('https://orbit.test' + path)
    const res = new Response('', { headers: { 'content-type': type } })
    return cspOf(secureResponse(res, req, new URL(req.url), appCsp('test-hash')))
  }
  const swWorkerCsp = workerCsp('/sw.js', 'text/javascript; charset=utf-8')
  ok(
    'service worker CSP allows its own same-origin fetch on the served file and through the Worker',
    !cspOf(sw).includes("default-src 'none'") &&
      cspOf(sw).includes("connect-src 'self'") &&
      !swWorkerCsp.includes("default-src 'none'") &&
      swWorkerCsp.includes("connect-src 'self'"),
    `served: ${cspOf(sw)} | worker: ${swWorkerCsp}`,
  )
  ok(
    'Worker path never gives /sw.js default-src none',
    swWorkerCsp.startsWith("default-src 'self'") &&
      swWorkerCsp.includes("script-src 'self'") &&
      swWorkerCsp.includes("style-src 'self' 'sha256-test-hash'") &&
      !swWorkerCsp.includes("default-src 'none'"),
    swWorkerCsp,
  )
  ok(
    'Worker path keeps the plain CSP for other static files and gives HTML the app CSP',
    workerCsp('/app.js', 'text/javascript').startsWith("default-src 'none'") &&
      workerCsp('/styles.css', 'text/css').startsWith("default-src 'none'") &&
      workerCsp('/', 'text/html; charset=utf-8').startsWith("default-src 'self'") &&
      workerCsp('/', 'text/html; charset=utf-8').includes("connect-src 'self'"),
    JSON.stringify({ js: workerCsp('/app.js', 'text/javascript'), html: workerCsp('/', 'text/html; charset=utf-8') }),
  )
  const connectSrc = (homeCsp.match(/connect-src ([^;]+)/) || [])[1] || ''
  ok(
    'CSP connect-src lists only this origin and named WebSocket hosts, with no bare schemes',
    connectSrc.includes("'self'") &&
      connectSrc.includes('wss://orbit-1e0esj.freebuff.site') &&
      connectSrc.includes('wss://orbit-1e0esj-preview.freebuff.site') &&
      !/(^|\s)(https:|ws:|wss:|\*)(\s|$)/.test(connectSrc) &&
      workerCsp('/', 'text/html').includes(connectSrc),
    connectSrc,
  )
  const listingProbe = await Promise.all(
    ['/docs/', '/icons/', '/assets/', '/.git/', '/api/does-not-exist'].map((p) => call(p, { origin: null })),
  )
  ok(
    'static and API paths serve no directory listings',
    listingProbe.every((r) => !/(index of|directory listing|parent directory)/i.test(r.text)) &&
      listingProbe.every((r) => r.status === 401 || r.status === 404 || (r.status === 200 && r.text.includes('Orbit'))) &&
      (listingProbe[4].status === 401 || listingProbe[4].status === 404) &&
      ['unauthorized', 'not_found'].includes(listingProbe[4].data?.error),
    JSON.stringify(listingProbe.map((r) => [r.status, r.text.slice(0, 60)])),
  )
  const missingApi = await call('/api/does-not-exist', { origin: null })
  const missingAsset = await call('/no-such-file.js', { origin: null })
  ok(
    'unknown API and asset paths carry the baseline security headers',
    baseHeaders(missingApi) &&
      baseHeaders(missingAsset) &&
      cspOf(missingApi).startsWith("default-src 'none'") &&
      (missingAsset.status === 200
        ? cspOf(missingAsset).startsWith("default-src 'self'")
        : missingAsset.status === 404 && cspOf(missingAsset).startsWith("default-src 'none'")),
    JSON.stringify({ api: [missingApi.status, cspOf(missingApi)], asset: [missingAsset.status, cspOf(missingAsset)] }),
  )

  // config
  const cfg = await call('/api/config')
  ok('config', cfg.status === 200 && cfg.data.capacity === 6, JSON.stringify(cfg.data))
  ok(
    'API responses carry the baseline headers',
    baseHeaders(cfg) && cspOf(cfg).startsWith("default-src 'none'"),
    JSON.stringify([...cfg.headers]),
  )
  const httpsProbe = await call('/api/health', { origin: null, headers: { 'x-forwarded-proto': 'https' } })
  ok(
    'HSTS is sent on HTTPS responses only',
    !cfg.headers.get('strict-transport-security') &&
      String(httpsProbe.headers.get('strict-transport-security') || '').includes('max-age=31536000'),
    String(httpsProbe.headers.get('strict-transport-security')),
  )

  // auth guard
  const anon = await call('/api/me')
  ok('unauthenticated /api/me → 401', anon.status === 401, String(anon.status))

  // create
  const created = await call('/api/circle', { method: 'POST', body: { name: 'Buffy', circleName: 'The Orbit' } })
  ok('create circle', created.status === 200 && !!created.data?.token, JSON.stringify(created.data))
  const t1 = created.data.token
  const code = created.data.circle.code
  const circleId = created.data.circle.id
  const bootCheck = await call('/api/boot?limit=999', { token: t1 })
  ok(
    'boot response carries no session token and clamps its page limit',
    bootCheck.status === 200 &&
      !bootCheck.text.includes(t1) &&
      !JSON.stringify(bootCheck.data).includes('token') &&
      bootCheck.data.messages.length <= 120,
    String(bootCheck.status),
  )
  const bootFull = await call('/api/boot', { token: t1 })
  const bootHit = await call('/api/boot', { token: t1 })
  ok(
    'boot payload is cached for a short time and marked on the response',
    bootFull.status === 200 &&
      bootHit.status === 200 &&
      bootFull.headers.get('x-orbit-boot') === 'full' &&
      bootHit.headers.get('x-orbit-boot') === 'hit' &&
      bootHit.text === bootFull.text &&
      /no-store/.test(String(bootHit.headers.get('cache-control') || '')),
    JSON.stringify([bootFull.headers.get('x-orbit-boot'), bootHit.headers.get('x-orbit-boot'), bootHit.headers.get('cache-control')]),
  )
  const cacheMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'cache invalidation check', clientId: 'smoke-boot-cache' },
  })
  const bootAfterWrite = await call('/api/boot', { token: t1 })
  ok(
    'a write clears the cached boot payload',
    cacheMsg.status === 200 &&
      bootAfterWrite.status === 200 &&
      bootAfterWrite.headers.get('x-orbit-boot') === 'full' &&
      bootAfterWrite.data.messages.some((m) => m.id === cacheMsg.data?.message?.id),
    JSON.stringify([cacheMsg.status, bootAfterWrite.headers.get('x-orbit-boot')]),
  )
  const sessionCookie = String(created.headers.get('set-cookie') || '').split(';')[0]
  ok('create sets an HttpOnly session cookie', /^orbit_session=/.test(sessionCookie), sessionCookie.slice(0, 20))
  const cookieMe = await call('/api/me', { headers: { cookie: sessionCookie } })
  ok(
    'session cookie authenticates API',
    cookieMe.status === 200 && cookieMe.data?.me?.id === created.data.me.id,
    String(cookieMe.status),
  )
  const cookieEndpoint = await call('/api/session/cookie', { method: 'POST', token: t1 })
  ok(
    'session cookie endpoint refreshes the companion cookie',
    cookieEndpoint.status === 200 && /^orbit_session=/.test(String(cookieEndpoint.headers.get('set-cookie') || '')),
    String(cookieEndpoint.status),
  )
  const keySession = await call('/api/signin', { method: 'POST', body: { key: created.data.signInKey } })
  ok(
    'sign-in key opens a new session',
    keySession.status === 200 && keySession.data?.me?.id === created.data.me.id && keySession.data?.token !== t1,
    String(keySession.status),
  )
  const keyMe = await call('/api/me', { token: keySession.data?.token })
  ok('sign-in session authenticates API', keyMe.status === 200 && keyMe.data?.me?.id === created.data.me.id)
  const cookieCleared = await call('/api/session/cookie', { method: 'DELETE', token: keySession.data.token })
  ok(
    'sign-out can clear the companion cookie',
    cookieCleared.status === 200 && /Max-Age=0/.test(String(cookieCleared.headers.get('set-cookie') || '')),
    String(cookieCleared.status),
  )
  const revoked = await call('/api/me', { token: keySession.data.token })
  ok('sign-out revokes the session', revoked.status === 401, String(revoked.status))
  ok(
    'create returns a sign-in key',
    /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(String(created.data.signInKey || '')),
    String(created.data.signInKey),
  )
  ok('invite code is 7 chars', /^[A-Z0-9]{7}$/.test(code), code)
  ok('circle name kept', created.data.circle.name === 'The Orbit')

  // origin enforcement
  const badOrigin = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'nope' },
    origin: 'https://evil.example',
  })
  ok('foreign origin blocked → 403', badOrigin.status === 403, String(badOrigin.status))

  // join
  const join = await call('/api/join', { method: 'POST', body: { code, name: 'Ava' } })
  ok('join with code', join.status === 200 && !!join.data?.token)
  let t2 = join.data.token
  const me2 = join.data.me

  const joinBad = await call('/api/join', { method: 'POST', body: { code: 'ZZZZZZZ', name: 'Nobody' } })
  ok('bad code rejected', joinBad.status === 404 && joinBad.data.error === 'invalid_code')

  const joinDup = await call('/api/join', { method: 'POST', body: { code, name: 'Ava' } })
  ok('duplicate name rejected', joinDup.status === 409, joinDup.data?.error)

  // members
  const me = await call('/api/me', { token: t1 })
  ok('two members listed', me.data.members.length === 2, JSON.stringify(me.data.members?.length))
  const early = await call('/api/messages?limit=20', { token: t1 })
  ok(
    'system join message exists',
    early.status === 200 && early.data.messages.some((m) => m.kind === 'system' && m.body.includes('Ava joined')),
  )

  // messaging
  const sent = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'First light on the orbit ✨', clientId: 'smoke-1' },
  })
  ok('send text', sent.status === 200 && sent.data.message.body.includes('First light'), JSON.stringify(sent.data))
  const m1 = sent.data.message
  ok('sequence assigned', typeof m1.seq === 'number' && m1.seq > 0, String(m1.seq))

  const dupe = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'First light on the orbit ✨', clientId: 'smoke-1' },
  })
  ok('clientId dedupes', dupe.data?.message?.id === m1.id, `${dupe.data?.message?.id} vs ${m1.id}`)

  const list = await call('/api/messages?limit=50', { token: t2 })
  ok('history readable by other member', list.data.messages.some((m) => m.id === m1.id))

  const pulse = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'pulse', body: '💛', meta: { label: 'Love' }, clientId: 'smoke-2' },
  })
  ok('send pulse', pulse.status === 200 && pulse.data.message.kind === 'pulse')

  // edit + permissions
  const editOther = await call(`/api/messages/${m1.id}`, { method: 'PATCH', token: t2, body: { body: 'hijack' } })
  ok("cannot edit someone else's message", editOther.status === 403, String(editOther.status))
  const edit = await call(`/api/messages/${m1.id}`, { method: 'PATCH', token: t1, body: { body: 'First light, edited' } })
  ok('edit own message', edit.status === 200 && edit.data.body === 'First light, edited')

  // pin
  const pin = await call(`/api/messages/${m1.id}/pin`, { method: 'POST', token: t1, body: { pinned: true } })
  ok('pin message', pin.status === 200)
  const pinned = await call('/api/messages?limit=10', { token: t2 })
  ok('pinned returned', pinned.data.pinned?.id === m1.id, JSON.stringify(pinned.data.pinned))

  // read
  const read = await call('/api/read', { method: 'POST', token: t2, body: { seq: m1.seq } })
  ok('mark read', read.status === 200)

  // media
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  const up = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: png,
    headers: { 'content-type': 'image/png' },
  })
  ok('upload media', up.status === 200 && typeof up.data.key === 'string', JSON.stringify(up.data))
  const mediaKey = up.data.key
  ok('media key scoped to circle', mediaKey.startsWith(`m/${circleId}/`), mediaKey)

  const badType = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: png,
    headers: { 'content-type': 'text/html' },
  })
  ok('unsupported media rejected', badType.status === 415, String(badType.status))

  const foreignKey = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey: 'm/c_other/abcdef', clientId: 'smoke-x' },
  })
  ok("cannot attach another circle's media", foreignKey.status === 400, foreignKey.data?.error)

  const photoMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey, meta: { w: 1, h: 1 }, clientId: 'smoke-3' },
  })
  ok('photo message', photoMsg.status === 200 && !!photoMsg.data.message.mediaUrl, JSON.stringify(photoMsg.data))
  const url = photoMsg.data.message.mediaUrl
  const fetched = await call(url, { origin: null, raw: true })
  ok('signed media URL works', fetched.status === 200 && fetched.text.length > 0, String(fetched.status))
  ok(
    'signed media carries the security headers',
    baseHeaders(fetched) && cspOf(fetched).startsWith("default-src 'none'"),
    JSON.stringify([...fetched.headers]),
  )
  const tampered = url.replace(/s=([a-zA-Z0-9_-]{4})/, (m, p) => 's=' + (p[0] === 'a' ? 'b' : 'a') + p.slice(1))
  const bad = await call(tampered, { origin: null, raw: true })
  ok('tampered signature rejected', bad.status === 403, String(bad.status))

  // thumbnails: a real photo gets both sizes at upload; old photos generate lazily
  const fixture = readFileSync(new URL('./fixtures/photo.jpg', import.meta.url))
  const upPhoto = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: fixture,
    headers: { 'content-type': 'image/jpeg' },
  })
  ok('photo upload', upPhoto.status === 200 && upPhoto.data.size > 10000, JSON.stringify(upPhoto.data))
  const photo2 = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey: upPhoto.data.key, meta: { w: 800, h: 600 }, clientId: 'smoke-photo' },
  })
  ok('second photo message', photo2.status === 200 && !!photo2.data.message.mediaUrl)
  const media2 = photo2.data.message.mediaUrl
  const photoAgain = await call('/api/messages?limit=50', { token: t1 })
  const stablePhoto = photoAgain.data.messages.find((m) => m.id === photo2.data.message.id)
  ok('photo URL is stable within the week', stablePhoto?.mediaUrl === media2, JSON.stringify(stablePhoto?.mediaUrl))
  const thumb = (w) => media2.replace('/api/m/', '/api/t/') + `&w=${w}`
  const fullPhoto = await call(media2, { origin: null, binary: true })
  const t320 = await call(thumb(320), { origin: null, binary: true })
  const t640 = await call(thumb(640), { origin: null, binary: true })
  ok(
    '320 thumbnail generated at upload',
    t320.status === 200 && t320.headers.get('x-thumb') === 'cached' && t320.headers.get('content-type') === 'image/jpeg',
    `${t320.status} ${t320.headers.get('x-thumb')}`,
  )
  ok(
    'thumbnail is under half the full download',
    t320.bytes.length < fullPhoto.bytes.length / 2,
    `${t320.bytes.length} vs ${fullPhoto.bytes.length}`,
  )
  ok(
    '640 candidate is larger than 320',
    t640.status === 200 && t640.headers.get('x-thumb') === 'cached' && t640.bytes.length > t320.bytes.length,
    `${t640.bytes.length} vs ${t320.bytes.length}`,
  )
  const t480 = await call(thumb(480), { origin: null, binary: true })
  const t520 = await call(thumb(520), { origin: null, binary: true })
  ok(
    '480 candidate covers a 2x portrait',
    t480.status === 200 && t480.headers.get('x-thumb') === 'cached' && t480.bytes.length > t320.bytes.length && t480.bytes.length < t520.bytes.length,
    `${t480.bytes.length} vs ${t320.bytes.length}/${t520.bytes.length}`,
  )
  ok(
    '520 candidate sits between 480 and 640',
    t520.status === 200 && t520.headers.get('x-thumb') === 'cached' && t520.bytes.length > t480.bytes.length && t520.bytes.length < t640.bytes.length,
    `${t520.bytes.length} vs ${t480.bytes.length}/${t640.bytes.length}`,
  )
  const t320again = await call(thumb(320), { origin: null, binary: true })
  ok('thumbnail served from cache', t320again.headers.get('x-thumb') === 'cached')
  const thumbBadWidth = await call(thumb(400), { origin: null, binary: true })
  ok('thumbnail width is validated', thumbBadWidth.status === 400, String(thumbBadWidth.status))
  const thumbBadSig = await call(
    thumb(320).replace(/s=([a-zA-Z0-9_-]{4})/, (m, p) => 's=' + (p[0] === 'a' ? 'b' : 'a') + p.slice(1)),
    { origin: null, binary: true },
  )
  ok('thumbnail signature required', thumbBadSig.status === 403, String(thumbBadSig.status))
  const tinyThumb = await call(url.replace('/api/m/', '/api/t/') + '&w=320', { origin: null, binary: true })
  ok(
    'small image falls back to its original',
    tinyThumb.status === 200 && tinyThumb.headers.get('x-thumb') === 'original' && tinyThumb.headers.get('content-type') === 'image/png',
    `${tinyThumb.status} ${tinyThumb.headers.get('x-thumb')}`,
  )

  // deleting a photo also removes its original and every thumbnail
  const delPhoto = await call(`/api/messages/${photo2.data.message.id}/delete`, { method: 'POST', token: t1 })
  ok('delete photo message', delPhoto.status === 200, String(delPhoto.status))
  const goneOriginal = await call(media2, { origin: null, raw: true })
  ok('deleting a photo removes its original', goneOriginal.status === 404, String(goneOriginal.status))
  const goneThumbs = await Promise.all([320, 480, 520, 640].map((w) => call(thumb(w), { origin: null, raw: true })))
  ok(
    'deleting a photo removes every thumbnail width',
    goneThumbs.every((r) => r.status === 404),
    goneThumbs.map((r) => r.status).join(','),
  )

  // a camera photo stores its EXIF orientation; the thumbnail must be upright
  const exifBlock = Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000', 'hex')
  const exifFixture = Buffer.concat([fixture.subarray(0, 2), exifBlock, fixture.subarray(2)])
  const upExif = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: exifFixture,
    headers: { 'content-type': 'image/jpeg' },
  })
  ok('oriented photo upload', upExif.status === 200, JSON.stringify(upExif.data))
  const exifMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey: upExif.data.key, meta: { w: 595, h: 800 }, clientId: 'smoke-exif' },
  })
  ok('oriented photo message', exifMsg.status === 200 && !!exifMsg.data.message.mediaUrl)
  const exifThumb = await call(exifMsg.data.message.mediaUrl.replace('/api/m/', '/api/t/') + '&w=320', {
    origin: null,
    binary: true,
  })
  const exifDims = jpegSize(exifThumb.bytes)
  ok(
    'EXIF orientation 6 thumbnail is upright',
    exifThumb.status === 200 && exifDims?.width === 320 && exifDims?.height === 430,
    JSON.stringify(exifDims),
  )

  // a direct upload above the 4 MP decode guard stays on the original. A flat
  // 4.65MP image keeps the fixture small while still tripping the guard.
  const flatPixels = new Uint8Array(2500 * 1859 * 4)
  flatPixels.fill(235)
  const flatImage = new PhotonImage(flatPixels, 2500, 1859)
  const largePhoto = Buffer.from(flatImage.get_bytes_jpeg(70))
  flatImage.free()
  const upLarge = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: largePhoto,
    headers: { 'content-type': 'image/jpeg' },
  })
  ok('large photo upload', upLarge.status === 200, JSON.stringify(upLarge.data))
  const largeMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey: upLarge.data.key, meta: { w: 2500, h: 1859 }, clientId: 'smoke-large' },
  })
  const largeThumb = await call(largeMsg.data.message.mediaUrl.replace('/api/m/', '/api/t/') + '&w=320', {
    origin: null,
    binary: true,
  })
  ok(
    'over 4MP image falls back to the original',
    largeThumb.status === 200 && largeThumb.headers.get('x-thumb') === 'original' && largeThumb.headers.get('content-type') === 'image/jpeg',
    `${largeThumb.status} ${largeThumb.headers.get('x-thumb')}`,
  )

  // a transparent PNG must not become a black JPEG
  const transparent = readFileSync(new URL('./fixtures/photo-transparent.png', import.meta.url))
  const upTransparent = await call('/api/media', {
    method: 'POST',
    token: t1,
    raw: true,
    body: transparent,
    headers: { 'content-type': 'image/png' },
  })
  ok('transparent PNG upload', upTransparent.status === 200, JSON.stringify(upTransparent.data))
  const transparentMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'photo', mediaKey: upTransparent.data.key, meta: { w: 500, h: 500 }, clientId: 'smoke-transparent' },
  })
  const transparentThumb = await call(transparentMsg.data.message.mediaUrl.replace('/api/m/', '/api/t/') + '&w=320', {
    origin: null,
    binary: true,
  })
  const decoded = PhotonImage.new_from_byteslice(transparentThumb.bytes)
  const raw = decoded.get_raw_pixels()
  decoded.free()
  const corner = Array.from(raw.slice(0, 4))
  ok(
    'transparent PNG thumbnail flattens onto white',
    transparentThumb.status === 200 && transparentThumb.headers.get('x-thumb') === 'cached' && corner.every((v) => v === 255),
    JSON.stringify(corner),
  )

  // moments
  const moment = await call('/api/moments', {
    method: 'POST',
    token: t1,
    body: { title: 'Dinner at ours', at: Date.now() + 7200000 },
  })
  ok('add moment', moment.status === 200 && moment.data.moment.title === 'Dinner at ours')
  const moments = await call('/api/moments', { token: t2 })
  ok('moment visible to circle', moments.data.moments.some((x) => x.title === 'Dinner at ours'))
  const done = await call(`/api/moments/${moment.data.moment.id}/done`, { method: 'POST', token: t2 })
  ok('complete moment', done.status === 200)

  // ai
  const tone = await call('/api/tone', { method: 'POST', token: t1, body: { text: 'hey', tone: 'sweeter' } })
  ok('tone endpoint degrades without key', tone.status === 503 && tone.data.error === 'ai_not_configured', String(tone.status))

  // export: a plain zip with the manifest and the original media bytes
  const exportAnon = await call('/api/export', { origin: null })
  ok('export needs a session', exportAnon.status === 401, String(exportAnon.status))
  const exported = await call('/api/export', { token: t2, binary: true })
  ok(
    'export returns a zip attachment',
    exported.status === 200 &&
      exported.headers.get('content-type') === 'application/zip' &&
      /attachment; filename="orbit-.*\.zip"/.test(String(exported.headers.get('content-disposition') || '')),
    JSON.stringify({ status: exported.status, type: exported.headers.get('content-type') }),
  )
  let zip = null
  try {
    zip = readZip(exported.bytes)
  } catch (e) {
    zip = null
    lines.push('  zip parse error: ' + e.message)
  }
  let exportJson = null
  try {
    exportJson = zip ? JSON.parse(zip.get('export.json')?.data.toString('utf8') || 'null') : null
  } catch {
    exportJson = null
  }
  ok('export zip holds a valid manifest and readme', !!zip && zip.has('README.txt') && !!exportJson, String(zip ? zip.size : 0))
  ok(
    'export manifest carries profile, circle, members, messages and moments',
    exportJson?.profile?.id === me2.id &&
      exportJson?.profile?.name === 'Ava' &&
      exportJson?.circle?.id === circleId &&
      exportJson?.members?.some((m) => m.id === created.data.me.id) &&
      exportJson?.messages?.some((m) => m.id === m1.id && m.body === 'First light, edited') &&
      exportJson?.moments?.some((m) => m.title === 'Dinner at ours' && m.done === true),
    JSON.stringify({ keys: exportJson ? Object.keys(exportJson) : null }),
  )
  const mediaEntries = zip ? [...zip.keys()].filter((name) => name.startsWith('media/')) : []
  const photoExport = exportJson?.messages?.find((m) => m.id === photoMsg.data.message.id)
  const photoEntry = photoExport?.media && zip ? zip.get(photoExport.media.file) : null
  ok(
    'export includes the uploaded original bytes, not a signed link',
    mediaEntries.length >= 2 &&
      !!photoEntry &&
      Buffer.compare(photoEntry.data, png) === 0 &&
      String(photoExport.media.contentType).startsWith('image/') &&
      !String(photoExport.media.file).includes('/api/'),
    JSON.stringify({ entries: mediaEntries, media: photoExport?.media }),
  )
  const deletedMsg = exportJson?.messages?.some((m) => m.deleted !== undefined || m.id === photo2.data.message.id)
  ok('export leaves out deleted messages', deletedMsg === false, String(deletedMsg))

  // realtime
  const tk1 = await call('/api/rt/ticket', { method: 'POST', token: t1 })
  ok('ticket minted', tk1.status === 200 && !!tk1.data.websocketUrl, JSON.stringify(tk1.data))
  const tk2 = await call('/api/rt/ticket', { method: 'POST', token: t2 })

  let s1
  let s2
  try {
    s1 = await socket(tk1.data.websocketUrl)
    s2 = await socket(tk2.data.websocketUrl)
  } catch (e) {
    ok('websocket connects', false, String(e))
  }

  if (s1 && s2) {
    ok('websocket connects', true)
    const ready = await waitFor(() => s1.messages.find((m) => m.type === 'ready'))
    ok('ready frame received', !!ready, JSON.stringify(s1.messages.slice(0, 2)))

    const presence = await waitFor(() => s2.messages.find((m) => m.type === 'presence' && m.members.length >= 2))
    ok('presence lists both members', !!presence, JSON.stringify(s2.messages.filter((m) => m.type === 'presence').slice(-1)))

    // server-side publish after a D1 write
    const liveMsg = await call('/api/messages', {
      method: 'POST',
      token: t1,
      body: { kind: 'text', body: 'live delivery check', clientId: 'smoke-live' },
    })
    const delivered = await waitFor(() => s2.messages.find((m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === liveMsg.data.message.id))
    ok('new message pushed to the other member', !!delivered)

    // client broadcast
    s1.ws.send(JSON.stringify({ type: 'broadcast', event: 'typing', data: { name: 'Buffy' } }))
    const typing = await waitFor(() => s2.messages.find((m) => m.type === 'broadcast' && m.event === 'typing'))
    ok('typing broadcast relayed', !!typing && typing.userId === created.data.me.id, JSON.stringify(typing))

    // presence update
    s1.ws.send(JSON.stringify({ type: 'presence', data: { name: 'Buffy', hue: 18, state: 'idle' } }))
    const upd = await waitFor(() => s2.messages.find((m) => m.type === 'presence_update' && m.member?.data?.state === 'idle'))
    ok('presence update relayed', !!upd)

    s1.ws.close()
    s2.ws.close()
  }

  // removal: a member loses access, and optionally their content, while the seat stays reserved
  const avaOldKey = join.data.signInKey
  const cleoUp = await call('/api/media', {
    method: 'POST',
    token: t2,
    raw: true,
    body: fixture,
    headers: { 'content-type': 'image/jpeg' },
  })
  const cleoPhoto = await call('/api/messages', {
    method: 'POST',
    token: t2,
    body: { kind: 'photo', mediaKey: cleoUp.data.key, meta: { w: 800, h: 600 }, clientId: 'smoke-remove-photo' },
  })
  ok('removed member photo posted', cleoPhoto.status === 200 && !!cleoPhoto.data?.message?.mediaUrl, JSON.stringify(cleoPhoto.data))
  await call('/api/moments', { method: 'POST', token: t2, body: { title: 'Removed dinner', at: Date.now() + 3600000 } })
  const cleoMediaUrl = cleoPhoto.data.message.mediaUrl
  const cleoThumb = (w) => cleoMediaUrl.replace('/api/m/', '/api/t/') + '&w=' + w
  const tkRemoveOwner = await call('/api/rt/ticket', { method: 'POST', token: t1 })
  const tkRemoveGone = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  const tkRemoveSpare = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  let rOwner
  let rGone
  let rSpare
  let rFresh
  try {
    rOwner = await socket(tkRemoveOwner.data.websocketUrl)
    rGone = await socket(tkRemoveGone.data.websocketUrl)
    await waitFor(() => rOwner.messages.find((m) => m.type === 'ready'))
    await waitFor(() => rGone.messages.find((m) => m.type === 'ready'))
  } catch {
    rOwner = null
    rGone = null
  }
  ok('removal sockets connect', !!rOwner && !!rGone)
  const removed = await call(`/api/members/${me2.id}/remove`, { method: 'POST', token: t1, body: { deleteContent: true } })
  ok('remove member and delete content', removed.status === 200 && removed.data?.reserved?.id === me2.id, JSON.stringify(removed.data))
  const removedFrame = await waitFor(() =>
    rGone?.messages.find(
      (m) => m.type === 'broadcast' && m.event === 'member' && m.data?.action === 'remove' && m.data?.member?.id === me2.id,
    ),
  )
  ok('removal frame reaches the old room', !!removedFrame)
  const tkAfterRemove = await call('/api/rt/ticket', { method: 'POST', token: t1 })
  try {
    rFresh = await socket(tkAfterRemove.data.websocketUrl)
    await waitFor(() => rFresh.messages.find((m) => m.type === 'ready'))
    // A ticket minted before removal stays in the old room and cannot listen to
    // the rotated room even if it is redeemed after the removal.
    rSpare = await socket(tkRemoveSpare.data.websocketUrl)
    await waitFor(() => rSpare.messages.find((m) => m.type === 'ready'))
  } catch {
    rFresh = null
    rSpare = null
  }
  const roomMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'post-removal room check', clientId: 'smoke-remove-room' },
  })
  const freshDelivery = await waitFor(() =>
    rFresh?.messages.find(
      (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === roomMsg.data?.message?.id,
    ),
  )
  ok('message reaches the rotated room', !!freshDelivery, JSON.stringify(roomMsg.data))
  await sleep(700)
  const oldDelivered = [rOwner, rGone, rSpare].some((sock) =>
    (sock?.messages || []).some(
      (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === roomMsg.data?.message?.id,
    ),
  )
  ok('old room sockets are cut off after removal', !oldDelivered)
  rGone?.ws.send(JSON.stringify({ type: 'broadcast', event: 'typing', data: { name: 'Removed' } }))
  await sleep(700)
  const removedBroadcast = (rFresh?.messages || []).some(
    (m) => m.type === 'broadcast' && m.event === 'typing' && m.userId === me2.id,
  )
  ok('removed socket cannot broadcast into the rotated room', !removedBroadcast)
  rOwner?.ws.close()
  rGone?.ws.close()
  rSpare?.ws.close()
  rFresh?.ws.close()
  const cleoAfterRemove = await call('/api/me', { token: t2 })
  ok('removed member session is revoked', cleoAfterRemove.status === 401, String(cleoAfterRemove.status))
  const cleoKeySignIn = await call('/api/signin', { method: 'POST', body: { key: avaOldKey } })
  ok('removed member key cannot sign in', cleoKeySignIn.status === 401, String(cleoKeySignIn.status))
  const afterRemoveHistory = await call('/api/messages?limit=50', { token: t1 })
  ok(
    'removed member messages are gone',
    afterRemoveHistory.status === 200 && !afterRemoveHistory.data.messages.some((m) => m.memberId === me2.id),
    String(afterRemoveHistory.status),
  )
  const afterRemoveMoments = await call('/api/moments', { token: t1 })
  ok(
    'removed member moments are gone',
    afterRemoveMoments.status === 200 && !afterRemoveMoments.data.moments.some((m) => m.title === 'Removed dinner'),
  )
  const goneCleoMedia = await call(cleoMediaUrl, { origin: null, raw: true })
  const goneCleoThumbs = await Promise.all([320, 480, 520, 640].map((w) => call(cleoThumb(w), { origin: null, raw: true })))
  ok(
    'removed member media and thumbnails are gone',
    goneCleoMedia.status === 404 && goneCleoThumbs.every((r) => r.status === 404),
    [goneCleoMedia.status, ...goneCleoThumbs.map((r) => r.status)].join(','),
  )
  const ownerAfterRemove = await call('/api/me', { token: t1 })
  ok(
    'removed seat is reserved',
    ownerAfterRemove.status === 200 && ownerAfterRemove.data.reserved?.some((r) => r.id === me2.id),
    JSON.stringify(ownerAfterRemove.data.reserved),
  )
  const cleoLink = await call(`/api/members/${me2.id}/rejoin-link`, { method: 'POST', token: t1 })
  ok(
    'rejoin link is made',
    cleoLink.status === 200 && typeof cleoLink.data?.token === 'string' && cleoLink.data?.path?.includes('rejoin='),
    String(cleoLink.status),
  )
  const cleoBack = await call('/api/rejoin', { method: 'POST', body: { token: cleoLink.data.token } })
  ok(
    'rejoin restores the same member',
    cleoBack.status === 200 &&
      cleoBack.data?.me?.id === me2.id &&
      /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(String(cleoBack.data?.signInKey || '')),
    JSON.stringify(cleoBack.data?.me),
  )
  const cleoLinkAgain = await call('/api/rejoin', { method: 'POST', body: { token: cleoLink.data.token } })
  ok('rejoin link works once', cleoLinkAgain.status === 404, String(cleoLinkAgain.status))
  const cleoBackToken = cleoBack.data?.token
  t2 = cleoBackToken
  const cleoBackMe = await call('/api/me', { token: t2 })
  ok(
    'rejoined member is active again',
    cleoBackMe.status === 200 && cleoBackMe.data?.me?.id === me2.id && cleoBackMe.data?.me?.name === 'Ava',
    String(cleoBackMe.status),
  )

  // two removals at the same time share one room rotation and never hand out
  // an intermediate room; remaining clients reconnect to the final room only.
  const extraTargets = []
  for (const name of ['Nia', 'Ola']) {
    const joinedExtra = await call('/api/join', { method: 'POST', body: { code, name } })
    ok(
      `join ${name} for simultaneous removal`,
      joinedExtra.status === 200 && !!joinedExtra.data?.me?.id,
      String(joinedExtra.status),
    )
    if (joinedExtra.data?.me) extraTargets.push(joinedExtra.data.me)
  }
  const tkWatchRemoval = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  let watchRemove = null
  let baseRoom = ''
  try {
    watchRemove = await socket(tkWatchRemoval.data.websocketUrl)
    const ready = await waitFor(() => watchRemove.messages.find((m) => m.type === 'ready'))
    baseRoom = ready?.room || ''
  } catch {
    watchRemove = null
  }
  ok(
    'simultaneous removal observer connects',
    !!watchRemove && !!baseRoom,
    JSON.stringify({ status: tkWatchRemoval.status, baseRoom }),
  )
  const removeCalls = extraTargets.map((m) =>
    call(`/api/members/${m.id}/remove`, { method: 'POST', token: t1, body: { deleteContent: false } }),
  )
  const firstRemoveResponse = await Promise.race(removeCalls)
  const probeTk = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  let probeSocket = null
  let probeRoom = ''
  if (probeTk.status === 200) {
    try {
      probeSocket = await socket(probeTk.data.websocketUrl)
      const ready = await waitFor(() => probeSocket.messages.find((m) => m.type === 'ready'))
      probeRoom = ready?.room || ''
    } catch {
      probeSocket = null
    }
  }
  const removeResults = await Promise.all(removeCalls)
  ok(
    'two removals at the same time succeed',
    extraTargets.length === 2 && firstRemoveResponse.status === 200 && removeResults.every((r) => r.status === 200),
    JSON.stringify({ first: firstRemoveResponse.status, all: removeResults.map((r) => r.status) }),
  )
  for (const m of extraTargets) {
    const frame = await waitFor(() =>
      watchRemove?.messages.find(
        (msg) =>
          msg.type === 'broadcast' && msg.event === 'member' && msg.data?.action === 'remove' && msg.data?.member?.id === m.id,
      ),
    )
    ok(`simultaneous removal frame reaches old room: ${m.name}`, !!frame)
  }
  const tkFinalRemove = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  let finalRemoveSocket = null
  let finalRoom = ''
  if (tkFinalRemove.status === 200) {
    try {
      finalRemoveSocket = await socket(tkFinalRemove.data.websocketUrl)
      const ready = await waitFor(() => finalRemoveSocket.messages.find((m) => m.type === 'ready'))
      finalRoom = ready?.room || ''
    } catch {
      finalRemoveSocket = null
    }
  }
  ok(
    'ticket during simultaneous removals lands in the final room',
    !!probeRoom && !!finalRoom && probeRoom === finalRoom && finalRoom !== baseRoom,
    JSON.stringify({ baseRoom, probeRoom, finalRoom }),
  )
  const afterRemovalMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'after simultaneous removals', clientId: 'smoke-simultaneous-removal-msg' },
  })
  const finalDeliveryAfterRemove = await waitFor(() =>
    finalRemoveSocket?.messages.find(
      (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === afterRemovalMsg.data?.message?.id,
    ),
  )
  ok('remaining client receives messages in the final room', !!finalDeliveryAfterRemove, JSON.stringify(afterRemovalMsg.data))
  await sleep(500)
  ok(
    'pre-removal room is cut off after simultaneous removals',
    !watchRemove?.messages.some(
      (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === afterRemovalMsg.data?.message?.id,
    ),
  )
  watchRemove?.ws.close()
  probeSocket?.ws.close()
  finalRemoveSocket?.ws.close()
  for (const m of extraTargets) {
    await call(`/api/members/${m.id}/release`, { method: 'POST', token: t1, body: {} })
  }
  const staleWaveSet = await setCircleWave(circleId, 2, Date.now() - 120000, baseRoom)
  const staleTk = await call('/api/rt/ticket', { method: 'POST', token: t2 })
  await setCircleWave(circleId, 0, null, null)
  ok(
    'expired removal wave does not block tickets',
    staleWaveSet && staleTk.status === 200 && !!staleTk.data?.websocketUrl,
    JSON.stringify({ staleWaveSet, status: staleTk.status }),
  )

  // leave: the room must learn the id, but not the phone or a fresh place
  const askLeave = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'ask', meta: { to: me2.id, toName: 'Ava' } },
  })
  ok('ask targeting leaver created', askLeave.status === 200 && askLeave.data?.message?.kind === 'ask')
  // Wait for `ready` and prove the room is live with a presence round-trip
  // before the ephemeral leave frame. A late `ready` used to drop the frame.
  const tkLeave = await call('/api/rt/ticket', { method: 'POST', token: t1 })
  const sLeave = await socket(tkLeave.data.websocketUrl)
  const leaveReady = await waitFor(() => sLeave.messages.find((m) => m.type === 'ready'), 10000)
  let leaveLive = false
  if (leaveReady) {
    sLeave.ws.send(JSON.stringify({ type: 'presence', data: { name: 'LeaveProbe', hue: 18, state: 'idle' } }))
    leaveLive = !!(await waitFor(
      () => sLeave.messages.find((m) => m.type === 'presence_update' && m.member?.data?.name === 'LeaveProbe'),
      5000,
    ))
  }
  ok('leave socket live', leaveLive)
  await call('/api/me/phone', { method: 'PATCH', token: t2, body: { phone: '+31 6 777 8899' } })
  await call('/api/place', { method: 'POST', token: t2, body: { lat: 52.36, lng: 4.9 } })
  await call('/api/moments', { method: 'POST', token: t2, body: { title: 'Ava dinner', at: Date.now() + 3600000 } })
  const leaveUp = await call('/api/media', {
    method: 'POST',
    token: t2,
    raw: true,
    body: fixture,
    headers: { 'content-type': 'image/jpeg' },
  })
  const leavePhoto = await call('/api/messages', {
    method: 'POST',
    token: t2,
    body: { kind: 'photo', mediaKey: leaveUp.data.key, meta: { w: 800, h: 600 }, clientId: 'smoke-leave-photo' },
  })
  ok('leaver photo message', leavePhoto.status === 200 && !!leavePhoto.data.message.mediaUrl, JSON.stringify(leavePhoto.data))
  const leaveMediaUrl = leavePhoto.data.message.mediaUrl
  const leaveThumb = (w) => leaveMediaUrl.replace('/api/m/', '/api/t/') + '&w=' + w
  const deleteWhileTwo = await call('/api/circle', { method: 'DELETE', token: t1 })
  ok(
    'delete circle is refused while another member is active',
    deleteWhileTwo.status === 409 && deleteWhileTwo.data?.error === 'not_last_member',
    String(deleteWhileTwo.status),
  )
  const deleteForeign = await call('/api/circle', { method: 'DELETE', token: t1, origin: 'https://evil.example' })
  ok('delete circle rejects a foreign origin', deleteForeign.status === 403, String(deleteForeign.status))
  const leave = await call('/api/leave', { method: 'POST', token: t2 })
  const leaveFrame = await waitFor(
    () => sLeave.messages.find((m) => m.type === 'broadcast' && m.event === 'member' && m.data?.action === 'leave' && m.data?.member?.id === me2.id),
    10000,
  )
  ok('leave broadcast arrives', !!leaveFrame)
  ok(
    'leave frame hides place and phone',
    !!leaveFrame && !leaveFrame.data.member.place && !leaveFrame.data.member.phone,
    JSON.stringify(leaveFrame?.data?.member),
  )

  ok('leave circle', leave.status === 200)
  const goneLeaveMedia = await call(leaveMediaUrl, { origin: null, raw: true })
  ok('leaving removes their media', goneLeaveMedia.status === 404, String(goneLeaveMedia.status))
  const goneLeaveThumbs = await Promise.all([320, 480, 520, 640].map((w) => call(leaveThumb(w), { origin: null, raw: true })))
  ok(
    'leaving removes every thumbnail width',
    goneLeaveThumbs.every((r) => r.status === 404),
    goneLeaveThumbs.map((r) => r.status).join(','),
  )
  const momentsAfterLeave = await call('/api/moments', { token: t1 })
  ok(
    'leaving removes their moments',
    momentsAfterLeave.status === 200 && !momentsAfterLeave.data.moments.some((m) => m.title === 'Ava dinner'),
    JSON.stringify(momentsAfterLeave.data),
  )
  const afterLeaveHistory = await call('/api/messages?limit=50', { token: t1 })
  ok(
    'leaving target removes their asks',
    afterLeaveHistory.status === 200 &&
      !afterLeaveHistory.data.messages.some((m) => m.kind === 'ask' && m.meta?.to === me2.id),
  )
  const after = await call('/api/me', { token: t2 })
  ok('left member is unauthorized', after.status === 401, String(after.status))
  const remaining = await call('/api/me', { token: t1 })
  ok('circle still has the owner', remaining.data.members.length === 1)

  // Leave rotates the realtime room: the remaining client reconnects and the
  // old room stops getting new messages.
  const oldLeaveRoom = sLeave.messages.find((m) => m.type === 'ready')?.room || ''
  const tkLeaveFresh = await call('/api/rt/ticket', { method: 'POST', token: t1 })
  let sLeaveFresh = null
  try {
    sLeaveFresh = await socket(tkLeaveFresh.data.websocketUrl)
    await waitFor(() => sLeaveFresh.messages.find((m) => m.type === 'ready'))
  } catch {
    sLeaveFresh = null
  }
  const freshLeaveRoom = sLeaveFresh?.messages.find((m) => m.type === 'ready')?.room || ''
  const afterLeaveMsg = await call('/api/messages', {
    method: 'POST',
    token: t1,
    body: { kind: 'text', body: 'post-leave room check', clientId: 'smoke-leave-room' },
  })
  const freshLeaveDelivery = await waitFor(() =>
    sLeaveFresh?.messages.find(
      (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === afterLeaveMsg.data?.message?.id,
    ),
  )
  await sleep(600)
  const oldLeaveDelivery = sLeave.messages.some(
    (m) => m.type === 'broadcast' && m.event === 'msg' && m.data?.message?.id === afterLeaveMsg.data?.message?.id,
  )
  ok(
    'leave rotates the realtime room and cuts the old room off',
    !!oldLeaveRoom && !!freshLeaveRoom && oldLeaveRoom !== freshLeaveRoom && !!freshLeaveDelivery && !oldLeaveDelivery,
    JSON.stringify({ oldLeaveRoom, freshLeaveRoom, freshLeaveDelivery: !!freshLeaveDelivery, oldLeaveDelivery }),
  )
  sLeave.ws.close()
  sLeaveFresh?.ws.close()

  // the last member can delete the whole circle and its media
  const deletedCircle = await call('/api/circle', { method: 'DELETE', token: t1 })
  ok(
    'last member can delete the circle',
    deletedCircle.status === 200 && deletedCircle.data?.ok === true,
    JSON.stringify(deletedCircle.data),
  )
  ok('deleted circle revokes the session', (await call('/api/me', { token: t1 })).status === 401)
  ok(
    'deleted circle invite code stops working',
    (await call('/api/join', { method: 'POST', body: { code, name: 'Late' } })).status === 404,
  )
  ok(
    'deleted circle removes stored media',
    (await call(url, { origin: null, raw: true })).status === 404,
  )

  lines.push(`\n  ${pass} passed, ${fail} failed\n`)
  console.log(lines.join('\n'))
  process.exit(fail ? 1 : 0)
}

run().catch((e) => {
  console.log(lines.join('\n'))
  console.error('\nSMOKE CRASHED:', e)
  process.exit(2)
})

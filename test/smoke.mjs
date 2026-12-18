import { readFileSync } from 'node:fs'
import { PhotonImage } from '@cf-wasm/photon/node'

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
    navigated.length === 1 &&
    navigated[0] === 'https://example.test/?rejoin=token' &&
    !!matchOptions &&
    matchOptions.includeUncontrolled === true
  return { ok, why: JSON.stringify({ resolved, claimed, version, deleted, navigated, matchOptions }) }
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
  ok('service worker reloads rejoin windows after a shell upgrade', swUpgrade.ok, swUpgrade.why)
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

  // config
  const cfg = await call('/api/config')
  ok('config', cfg.status === 200 && cfg.data.capacity === 6, JSON.stringify(cfg.data))

  // auth guard
  const anon = await call('/api/me')
  ok('unauthenticated /api/me → 401', anon.status === 401, String(anon.status))

  // create
  const created = await call('/api/circle', { method: 'POST', body: { name: 'Buffy', circleName: 'The Orbit' } })
  ok('create circle', created.status === 200 && !!created.data?.token, JSON.stringify(created.data))
  const t1 = created.data.token
  const code = created.data.circle.code
  const circleId = created.data.circle.id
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
  sLeave.ws.close()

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

  lines.push(`\n  ${pass} passed, ${fail} failed\n`)
  console.log(lines.join('\n'))
  process.exit(fail ? 1 : 0)
}

run().catch((e) => {
  console.log(lines.join('\n'))
  console.error('\nSMOKE CRASHED:', e)
  process.exit(2)
})

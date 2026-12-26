// Orbit service worker — instant launches from disk, pushes, offline shell.
const VERSION = 'orbit-__V__'
const SHELL_MAX_BYTES = 2 * 1024 * 1024
const SHARE_CACHE = 'orbit-share-v1'
const SHARE_LIMIT = 4
const SHARE_BYTES = 12 * 1024 * 1024
// Keep three older shares; the one being accepted makes four.
const SHARE_KEEP = 3
const SHARE_TTL = 24 * 60 * 60 * 1000
const SHELL = [
  '/',
  '/app.js?v=__V__',
  /*__LAZY_CHUNKS__*/
  '/styles.css?v=__V__',
  '/chat.css?v=__V__',
  '/features.css?v=__V__',
  '/people.css?v=__V__',
  '/offline.html',
  '/offline.css',
  '/mini',
  '/mini.js?v=__V__',
  '/mini.css?v=__V__',
  '/manifest.webmanifest',
  '/mini.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable.png',
  '/apple-touch-icon.png',
  '/favicon.png',
  '/favicon.svg',
  '/widget-192.png',
  '/widget-512.png',
  '/widget-maskable.png',
  '/widget-apple-touch-icon.png',
]

// Versioned requests never change under the same URL, so they are safe to keep.
const HASHED = /[?&]v=[0-9a-f]{6,}/
// The two HTML documents pick the versioned assets a launch asks for, so a new
// worker always fetches them fresh. Everything else is content-versioned or
// revalidated by ETag (`max-age=0, must-revalidate`), so the HTTP cache can
// answer it instead of downloading the whole shell a second time on install.
const RELOAD = new Set(['/', '/mini'])

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION)
      // One failed URL must not cost the user the offline app: fill what we can
      // in parallel, and only take over when the whole shell landed. Sequential
      // cache.add() made a cold install wait for every round trip one by one.
      const results = await Promise.allSettled(
        SHELL.map((url) => cache.add(RELOAD.has(url) ? new Request(url, { cache: 'reload' }) : url)),
      )
      const complete = results.every((result) => result.status === 'fulfilled')
      let bytes = 0
      if (complete && typeof cache.keys === 'function') {
        for (const key of await cache.keys()) {
          const res = typeof cache.match === 'function' ? await cache.match(key) : null
          if (!res) continue
          bytes += Number(res.headers.get('content-length')) || (await res.clone().blob()).size
        }
      }
      // A sane ceiling for the offline shell; an oversized cache is cleared
      // instead of kept, leaving any complete older shell in place.
      if (complete && bytes <= SHELL_MAX_BYTES) await self.skipWaiting()
      else if (complete) await caches.delete(VERSION)
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const mine = await caches.open(VERSION)
      const count = (await mine.keys()).length
      const keys = await caches.keys()
      const oldShell = keys.some((k) => k !== VERSION && k !== SHARE_CACHE && k.indexOf('orbit-') === 0)
      const complete = count >= SHELL.length
      // Never delete a good previous shell while this one is still incomplete.
      if (complete) {
        await Promise.all(
          keys
            .filter((k) => k !== VERSION && k !== SHARE_CACHE && k.indexOf('orbit-') === 0)
            .map((k) => caches.delete(k)),
        )
      }
      await self.clients.claim()
      // A window still showing an older cached shell may already be sitting on
      // the old gate for a rejoin or invite link. Reload those URLs under this
      // worker, whose fetch handler asks the network first for them.
      if (complete && oldShell) {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        for (const client of windows) {
          try {
            // Do not await the navigation: activation has to finish before
            // this worker can serve the new page.
            const params = new URL(client.url).searchParams
            if (params.has('rejoin') || params.has('invite')) {
              void client.navigate(client.url).catch(() => undefined)
            }
          } catch {
            /* the window may already be closing */
          }
        }
      }
    })(),
  )
})

function keep(key, res) {
  if (!res || !res.ok) return res
  const copy = res.clone()
  caches.open(VERSION).then((c) => c.put(key, copy)).catch(() => undefined)
  return res
}

// A first launch with no shell and no network serves the cached branded page.
const OFFLINE_FALLBACK =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Offline</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;gap:10px;' +
  'padding:28px;background:#07060c;color:#d6d0e8;font:16px/1.5 system-ui,-apple-system,sans-serif;text-align:center">' +
  '<strong style="color:#ffb86b;font-size:18px">You are offline</strong>' +
  '<span style="color:#a79ec2">Reconnect and Orbit opens right where you left it.</span>' +
  '<a href="/" style="color:#ffb86b">Try again</a></body>'

function offline(page) {
  if (!page) return Promise.resolve(new Response('', { status: 503, statusText: 'offline' }))
  return caches.match('/offline.html').then((hit) => {
    if (hit) return hit
    return new Response(OFFLINE_FALLBACK, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
  })
}

// Start a network copy and keep the worker alive until it lands: without
// waitUntil the browser is free to kill the worker mid-refresh.
function refresh(event, key, request) {
  const job = fetch(request)
    .then((res) => keep(key, res))
    .catch(() => undefined)
  event.waitUntil(job)
  return job
}

// A force-closed sheet cannot run the app's cleanup. Keep only the newest few
// recent shares so a run of abandoned payloads cannot fill Cache Storage.
async function pruneShares(cache) {
  const keys = await cache.keys()
  const groups = new Map()
  for (const key of keys) {
    const match = new URL(key.url).pathname.match(/^\/__share\/([^/]+)\//)
    if (!match) continue
    const id = match[1]
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(key)
  }
  const entries = []
  for (const [id, group] of groups) {
    let at = 0
    try {
      const meta = await cache.match(`/__share/${id}/meta`)
      if (meta) at = Number((await meta.json()).at) || 0
    } catch (e) {
      /* a broken meta is stale by definition */
    }
    entries.push({ id, at, keys: group })
  }
  entries.sort((a, b) => a.at - b.at)
  const cutoff = Date.now() - SHARE_TTL
  const keep = new Set(entries.filter((entry) => entry.at >= cutoff).slice(-SHARE_KEEP).map((entry) => entry.id))
  await Promise.all(
    entries
      .filter((entry) => !keep.has(entry.id))
      .flatMap((entry) => entry.keys.map((key) => cache.delete(key))),
  )
}

// An Android/Chrome share sheet posts here when Orbit is chosen as the target.
// The payload is held in Cache Storage until the app has read it, then removed
// by the app. Only image files are accepted, and the same per-file ceiling as
// the upload endpoint applies before anything is stored.
async function acceptShare(request) {
  const form = await request.formData()
  const shared = form
    .getAll('media')
    .filter((value) => value && typeof value === 'object' && typeof value.size === 'number')
  const images = shared.filter((file) => /^image\//i.test(file.type || '') && file.size > 0)
  const withinLimit = images.filter((file) => file.size <= SHARE_BYTES)
  const files = withinLimit.slice(0, SHARE_LIMIT)
  const skipped = {
    unsupported: shared.length - images.length,
    tooBig: images.length - withinLimit.length,
    extra: Math.max(0, withinLimit.length - files.length),
  }
  const id =
    self.crypto && typeof self.crypto.randomUUID === 'function'
      ? self.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  const meta = {
    title: String(form.get('title') || '').trim().slice(0, 200),
    text: String(form.get('text') || '').trim().slice(0, 2000),
    url: String(form.get('url') || '').trim().slice(0, 2000),
    at: Date.now(),
    skipped,
    files: files.map((file, index) => ({
      key: `/__share/${id}/${index}`,
      name: String(file.name || `photo-${index + 1}`).slice(0, 120),
    })),
  }
  const cache = await caches.open(SHARE_CACHE)
  await pruneShares(cache).catch(() => undefined)
  const metaKey = `/__share/${id}/meta`
  try {
    await cache.put(metaKey, new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }))
    await Promise.all(
      files.map((file, index) =>
        cache.put(meta.files[index].key, new Response(file, { headers: { 'content-type': file.type || 'image/jpeg' } })),
      ),
    )
  } catch (e) {
    // A half-written share must not leave a meta entry that points at nothing.
    await cache.delete(metaKey).catch(() => undefined)
    await Promise.all(meta.files.map((file) => cache.delete(file.key).catch(() => undefined)))
    throw e
  }
  return Response.redirect(new URL(`/?share=${encodeURIComponent(id)}`, self.location.origin).href, 303)
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.method === 'POST' && url.pathname === '/share') {
    event.respondWith(
      acceptShare(request).catch(() => Response.redirect(new URL('/?share_error=1', self.location.origin).href, 303)),
    )
    return
  }
  if (request.method !== 'GET') return
  // API replies can carry device tokens and sessions: never store them.
  if (url.pathname.startsWith('/api/')) return
  // The privacy note is a plain static page: let the network serve it, so a
  // cached app shell never stands in for it (and old shells do not redirect
  // /privacy back into the cache).
  if (url.pathname === '/privacy' || url.pathname === '/privacy.html') return

  // A launch: answer from disk at once and refresh the shell in the
  // background, so the next open already carries any new deploy.
  if (request.mode === 'navigate') {
    // /mini.html redirects to /mini; cache the canonical URL.
    const key = url.pathname === '/mini' || url.pathname === '/mini.html' ? '/mini' : '/'
    // A one-time rejoin or invite link must work on the first open after a
    // deploy. Try the network first for it, and fall back to the cached shell
    // when offline.
    if (url.searchParams.has('rejoin') || url.searchParams.has('invite')) {
      const fresh = refresh(event, key, new Request(request, { cache: 'reload' }))
      event.respondWith(
        fresh.then((res) => res || caches.match(key).then((hit) => hit || offline(true))),
      )
      return
    }
    const job = refresh(event, key, request)
    event.respondWith(caches.match(key).then((hit) => hit || job.then((res) => res || offline(true))))
    return
  }

  // Versioned JS/CSS: straight from disk, no network at all.
  if (HASHED.test(url.search)) {
    event.respondWith(
      caches
        .match(request)
        .then((hit) => hit || fetch(request).then((res) => keep(request, res)).catch(() => offline(false))),
    )
    return
  }

  // Everything else: disk first, refreshed in the background.
  const job = refresh(event, request, request)
  event.respondWith(caches.match(request).then((hit) => hit || job.then((res) => res || offline(false))))
})

self.addEventListener('push', (event) => {
  let payload = { title: 'Orbit', body: 'A new signal arrived.', tag: 'orbit', url: '/' }
  if (event.data) {
    try {
      payload = Object.assign(payload, event.data.json())
    } catch (e) {
      payload.body = event.data.text() || payload.body
    }
  }
  event.waitUntil(
    (async () => {
      // If Orbit is already in front of them, the socket delivered it: buzzing
      // would be noise, not information.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (client.focused === true) {
          try {
            client.postMessage({ type: 'push', payload })
          } catch (e) {
            /* ignore */
          }
          return
        }
      }

      const urgent = payload.urgent === true
      await self.registration.showNotification(payload.title || 'Orbit', {
        body: payload.body || '',
        tag: payload.tag || 'orbit',
        renotify: true,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        data: { url: payload.url || '/' },
        actions: [
          { action: 'reply', title: 'Reply' },
          { action: 'open', title: 'Open Orbit' },
        ],
        vibrate: urgent ? [40, 60, 40, 60, 40] : [12, 40, 12],
        requireInteraction: urgent,
      })
      if (self.navigator && self.navigator.setAppBadge) {
        try {
          await self.navigator.setAppBadge()
        } catch (e) {
          /* unsupported */
        }
      }
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // A notification action lands with the same single-job rule as a tap: focus
  // Orbit if it is open, otherwise open it. Reply drops the caret in the box.
  const base = (event.notification.data && event.notification.data.url) || '/'
  const target = event.action === 'reply' ? '/?reply=1' : base
  const reply = event.action === 'reply'
  const targetUrl = new URL(target, self.location.origin)
  // The room, the where-am-I cue and Play can be handled in place; any other
  // deep link still gets a real navigation.
  const roomTarget =
    targetUrl.pathname === '/' &&
    (!targetUrl.search || targetUrl.search === '?where=1' || targetUrl.search === '?view=play')
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const full = all.filter((client) => {
        try {
          return !new URL(client.url).pathname.startsWith('/mini')
        } catch (e) {
          return true
        }
      })
      if (reply || roomTarget) {
        const client = full[0]
        if (!client) {
          await self.clients.openWindow(target)
          return
        }
        if ('focus' in client) await client.focus()
        try {
          // A normal message tap and Reply both focus the open room instead of
          // reloading it, so scroll position and a half-written draft survive.
          // Cold launches still use the target URL above.
          client.postMessage({ type: reply ? 'orbit:reply' : 'orbit:open', url: targetUrl.href })
          return
        } catch (e) {
          /* fall through to a normal navigation */
        }
      }
      for (const client of all) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            try {
              await client.navigate(target)
            } catch (e) {
              /* ignore */
            }
          }
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})

// No message handler on purpose: taking over before a complete shell exists is
// the one thing that could strand an installed app, so only install() decides.

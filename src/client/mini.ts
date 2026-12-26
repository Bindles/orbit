// Orbit Now — the compact surface. Same account, same circle, one tap.

import { TOKEN_KEY, isWidgetInstalled, markWidgetInstalled, platformKind } from './widget'

const lsGet = (k: string): string => {
  try {
    return localStorage.getItem(k) || ''
  } catch {
    return ''
  }
}
const lsSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* private mode */
  }
}
const lsDel = (k: string) => {
  try {
    localStorage.removeItem(k)
  } catch {
    /* private mode */
  }
}

const MT = {
  home: 'Keep it on your home screen',
  sheet: 'Add from Safari’s share sheet.',
  beside: 'One screen beside the full app.',
  share: 'My circle, one screen away.',
  ios: 'Safari: Share → Add to Home Screen.',
  android: 'Chrome menu → Install app.',
  desktop: 'Use your browser’s install button.',
  none: 'No signals yet.',
  quick: 'Quick message…',
  offline: 'Offline — showing the last update. ',
  glance: 'A glance, not the whole room. ',
  gate1: 'Sign in to Orbit on this device first.',
  gate2: 'Open Orbit, then tap its Widget link once.',
  deleted: 'message deleted',
  photo: 'Photo',
  voice: 'Voice note',
  signal: 'Signal',
  you: 'You',
  someone: 'Someone',
  again: 'Install again',
  open: 'Open Orbit',
}

type Me = { id: string; name: string; hue: number; lastReadSeq: number }
type Msg = { id: string; memberId: string; kind: string; body: string | null; meta: any; deleted: boolean; createdAt: number }
type Circle = { id: string; name: string; code: string }

const PULSES = [
  { emoji: '💛', label: 'Love' },
  { emoji: '🤗', label: 'Hug' },
  { emoji: '👋', label: 'Hey' },
  { emoji: '🚗', label: 'On my way' },
  { emoji: '☕', label: 'Coffee' },
  { emoji: '😴', label: 'Goodnight' },
]
const PULSE_ART: Record<string, string> = {
  '💛': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.1S3.8 15.2 3.8 9.5a4.6 4.6 0 0 1 8.2-2.9 4.6 4.6 0 0 1 8.2 2.9c0 5.7-8.2 10.6-8.2 10.6Z"/></svg>',
  '🤗': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="8" r="2.6"/><path d="M3.5 20c0-3.1 2-5.2 4.5-5.2 1.2 0 2.2.5 2.9 1.4M20.5 20c0-3.1-2-5.2-4.5-5.2-1.2 0-2.2.5-2.9 1.4"/><path d="M9.7 18.5c.6-1.1 1.4-1.7 2.3-1.7s1.7.6 2.3 1.7"/></svg>',
  '👋': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.7 11.4V6.2a1.5 1.5 0 0 1 3 0v4.5m0-4.9V4.6a1.5 1.5 0 0 1 3 0v6.1m0-4.2a1.5 1.5 0 0 1 3 0v7m0-3.4a1.5 1.5 0 0 1 3 0v4.8c0 3.4-2.3 5.6-5.7 5.6h-1.1c-1.7 0-2.9-.8-3.8-2.1L4.7 15c-.5-.8-.3-1.7.4-2.2.7-.5 1.6-.4 2.1.4l1.3 2"/></svg>',
  '🚗': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m5.2 16.5 1.2-5.1a2.2 2.2 0 0 1 2.1-1.7h7a2.2 2.2 0 0 1 2.1 1.7l1.2 5.1"/><path d="M4 16.5h16v3.1a1 1 0 0 1-1 1h-1.4a1 1 0 0 1-1-1v-1H7.4v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M7 13.5h10M7 9.7 8.2 5h7.6L17 9.7"/></svg>',
  '☕': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 9.2h12.4v5.4a5 5 0 0 1-5 5H9.2a5 5 0 0 1-5-5z"/><path d="M16.6 10.7h1.5a2.5 2.5 0 0 1 0 5h-1.5M7 5.5c0-1 .8-1.3.8-2.3M11 5.5c0-1 .8-1.3.8-2.3M15 5.5c0-1 .8-1.3.8-2.3M4.5 21.5h12"/></svg>',
  '😴': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 14.2A8.7 8.7 0 0 1 9.8 3.6 8.8 8.8 0 1 0 20.4 14.2Z"/><path d="M17.4 3.5v2.2M16.3 4.6h2.2"/></svg>',
}
const SEND_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.6 20.4 21 12 3.6 3.6l.1 6.6 11 1.8-11 1.8z"/></svg>'

let token = lsGet(TOKEN_KEY)
const SNAP_KEY = 'orbit.snap.v1'
const INSTALL_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v10.5m0 0 3.6-3.6M12 13.5 8.4 9.9"/><path d="M5 16.5V19a1.6 1.6 0 0 0 1.6 1.6h10.8A1.6 1.6 0 0 0 19 19v-2.5"/></svg>'
const SHARE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0 3.8 3.8M12 3 8.2 6.8"/><path d="M5 12v6.8A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2V12"/></svg>'
const standalone =
  (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
  (navigator as any).standalone === true
const params = new URLSearchParams(location.search)
const installIntent = params.get('install') === '1'
const fromOrbit = params.get('from') === 'orbit'
// "Standalone" also describes the full Orbit PWA. A launch from the full app
// therefore must not be taken as proof that this second icon is installed.
let installed = !installIntent && (fromOrbit ? isWidgetInstalled() : standalone || isWidgetInstalled())
let installEvent: any = null
let offline = false
let unauthorized = false
if (installed) markWidgetInstalled(true)

// The compact surface follows the same accent choice as the main app.
const THEMES: Record<string, { a: string; g: string }> = {
  amber: { a: '#ffb86b', g: '#ffd98e' },
  citrus: { a: '#d9ff70', g: '#f2ffc4' },
  rose: { a: '#ff7a9c', g: '#ffc2d1' },
  violet: { a: '#a78bfa', g: '#d5c7ff' },
  mint: { a: '#5eead4', g: '#b8fff4' },
  sky: { a: '#7cc7ff', g: '#c7e8ff' },
}
const storedTheme = lsGet('orbit.theme') || 'amber'
const customTheme = /^#[0-9a-f]{6}$/i.test(storedTheme) ? storedTheme : ''
const mixMini = (a: string, b: string, t: number) => {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)]
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)]
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}
const inkMini = (hex: string) => {
  const rgb = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? '#170a12' : '#fff9f2'
}
const accent = THEMES[storedTheme] || (customTheme ? { a: customTheme, g: mixMini(customTheme, '#ffffff', 0.55) } : THEMES.amber)
const accentInk = inkMini(accent.a)
const accentStyle = document.documentElement.style
accentStyle.setProperty('--amber', accent.a)
accentStyle.setProperty('--gold', accent.g)
accentStyle.setProperty('--accent-deep', mixMini(accent.a, '#12060f', 0.22))
accentStyle.setProperty('--accent-grad-start', accentInk === '#fff9f2' ? mixMini(accent.a, '#ffffff', 0.3) : accent.g)
accentStyle.setProperty('--accent-ink', accentInk)
const accentHex = accent.a.replace('#', '')
for (const tint of [14, 16, 45, 60]) {
  accentStyle.setProperty(
    `--amber-${tint}`,
    `rgba(${parseInt(accentHex.slice(0, 2), 16)}, ${parseInt(accentHex.slice(2, 4), 16)}, ${parseInt(accentHex.slice(4, 6), 16)}, ${tint / 100})`,
  )
}
const root = document.getElementById('mini')!
let me: Me | null = null
let circle: Circle | null = null
let members: Me[] = []
let messages: Msg[] = []
const presence = new Map<string, string>()
let ws: WebSocket | null = null
let retry = 0
let liveGen = 0
let retryTimer = 0

const el = (tag: string, cls?: string, text?: string): HTMLElement => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/)
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // A 401 from a request sent before a handoff token arrived must not clear
  // the newer token or show the gate over the room it just opened.
  const auth = token
  const res = await fetch(path, {
    method,
    headers: {
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && auth === token) {
    unauthorized = true
    endSession()
  }
  if (!res.ok) throw new Error(data.error || `http_${res.status}`)
  return data as T
}

async function rememberSession() {
  if (!token) return
  // Safari copies cookies into a Home Screen web app; localStorage can be
  // isolated. This HttpOnly companion survives the second install.
  try {
    await api('/api/session/cookie', 'POST')
  } catch {
    /* the local token still works if the cookie cannot be set */
  }
}

function summary(m: Msg): string {
  if (m.deleted) return MT.deleted
  if (m.kind === 'photo') return MT.photo
  if (m.kind === 'voice') return MT.voice
  if (m.kind === 'pulse') return m.meta?.label || MT.signal
  return m.body || ''
}

function readWidgetSnap(): { me: Me; circle: Circle; members: Me[]; messages: Msg[] } | null {
  try {
    const raw = lsGet(SNAP_KEY)
    if (!raw) return null
    const snap = JSON.parse(raw)
    if (!snap || !snap.me || !snap.circle || !Array.isArray(snap.members) || !Array.isArray(snap.messages)) return null
    if (Date.now() - Number(snap.at || 0) > 6 * 86400000) return null
    return { me: snap.me, circle: snap.circle, members: snap.members, messages: snap.messages.slice(-8) }
  } catch {
    return null
  }
}

function installRow(): HTMLElement {
  const kind = platformKind()
  const row = el('div', 'widget-install')
  const mark = el('span', 'widget-install-ic')
  mark.innerHTML = kind === 'ios' ? SHARE_ICON : INSTALL_ICON
  const copy = el('div', 'widget-install-copy')
  copy.append(
    el('b', '', MT.home),
    el('span', '', kind === 'ios' ? MT.sheet : MT.beside),
  )
  const add = el('button', 'widget-install-btn', 'Add') as HTMLButtonElement
  add.type = 'button'
  add.addEventListener('click', () => void installWidget(row, kind))
  row.append(mark, copy, add)
  return row
}

async function installWidget(row: HTMLElement, kind: 'ios' | 'android' | 'desktop') {
  if (installEvent) {
    const ev = installEvent
    installEvent = null
    try {
      ev.prompt()
      const choice = await ev.userChoice
      if (choice && choice.outcome === 'accepted') {
        installed = true
        markWidgetInstalled(true)
        if (me && circle) layout()
        else gate()
        return
      }
    } catch {
      /* fall through to the device cue */
    }
  } else if (kind === 'ios' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Orbit Now', text: MT.share, url: location.origin + '/mini' })
      return
    } catch (e) {
      if ((e as any)?.name === 'AbortError') return
    }
  }
  const old = row.querySelector('.widget-install-tip')
  if (old) {
    old.remove()
    return
  }
  const tip = el(
    'div',
    'widget-install-tip',
    kind === 'ios' ? MT.ios : kind === 'android' ? MT.android : MT.desktop,
  )
  row.append(tip)
}

function layout() {
  if (!circle || !me) return
  root.innerHTML = ''

  const head = el('div', 'head')
  const h1 = el('h1', '', circle.name)
  const live = el('span', 'live')
  live.append(el('i'))
  const here = members.filter((m) => m.id === me!.id || presence.get(m.id) === 'here').length
  live.append(document.createTextNode(`${here} here`))
  const open = el('a', '', '↗') as HTMLAnchorElement
  open.href = '/'
  open.setAttribute('aria-label', 'Open Orbit')
  head.append(h1, live, open)

  const ring = el('div', 'ring')
  const core = el('div', 'core', initials(me.name))
  core.style.background = `linear-gradient(150deg, hsl(${me.hue} 82% 66%), hsl(${me.hue + 36} 74% 50%))`
  core.style.color = '#170a12'
  ring.append(core)
  const others = members.filter((m) => m.id !== me!.id)
  others.forEach((m, i) => {
    const angle = -Math.PI / 2 + (i / Math.max(others.length, 1)) * Math.PI * 2
    const sat = el('div', `sat${presence.get(m.id) === 'here' ? '' : ' off'}`, initials(m.name))
    sat.style.setProperty('--h', String(m.hue))
    sat.style.left = `calc(50% + ${Math.cos(angle) * 52}px)`
    sat.style.top = `calc(50% + ${Math.sin(angle) * 46}px)`
    sat.style.transform = 'translate(-50%, -50%)'
    sat.style.position = 'absolute'
    ring.append(sat)
  })

  const peek = el('div', 'peek')
  const tail = messages.slice(-3)
  if (tail.length === 0) peek.append(el('div', 'line dim', MT.none))
  for (const m of tail) {
    const line = el('div', 'line')
    const who = members.find((x) => x.id === m.memberId)
    line.append(el('b', '', m.memberId === me!.id ? MT.you : who?.name || MT.someone))
    line.append(el('span', '', summary(m)))
    peek.append(line)
  }

  const grid = el('div', 'grid')
  for (const p of PULSES) {
    const tile = el('button', 'tile') as HTMLButtonElement
    tile.type = 'button'
    const mark = el('span', 'tile-ic')
    mark.innerHTML = PULSE_ART[p.emoji] || ''
    tile.append(mark, document.createTextNode(p.label))
    tile.addEventListener('click', async () => {
      if (navigator.vibrate) navigator.vibrate(10)
      tile.classList.add('sent')
      setTimeout(() => tile.classList.remove('sent'), 500)
      try {
        await api('/api/messages', 'POST', { kind: 'pulse', body: p.emoji, meta: { label: p.label }, clientId: `n_${Date.now()}` })
        await refresh()
      } catch {
        tile.classList.remove('sent')
      }
    })
    grid.append(tile)
  }

  const form = document.createElement('form')
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = MT.quick
  input.setAttribute('aria-label', 'Quick message')
  input.autocomplete = 'off'
  const send = el('button') as HTMLButtonElement
  send.type = 'submit'
  send.innerHTML = SEND_ICON
  send.setAttribute('aria-label', 'Send')
  form.append(input, send)
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault()
    const text = input.value.trim()
    if (!text) return
    input.value = ''
    try {
      await api('/api/messages', 'POST', { kind: 'text', body: text, clientId: `n_${Date.now()}` })
      await refresh()
    } catch {
      input.value = text
    }
  })

  const note = el('div', 'note')
  note.append(document.createTextNode(offline ? MT.offline : MT.glance))
  const full = el('a', '', MT.open) as HTMLAnchorElement
  full.href = '/'
  note.append(full)
  if (installed) {
    const again = el('button', 'note-link', MT.again) as HTMLButtonElement
    again.type = 'button'
    again.addEventListener('click', () => {
      installed = false
      markWidgetInstalled(false)
      layout()
    })
    note.append(document.createTextNode(' · '), again)
  }

  root.append(head, ring, peek, grid)
  if (!installed) root.append(installRow())
  root.append(form, note)
}

async function refresh() {
  const [feed, mine] = await Promise.all([
    api<{ messages: Msg[] }>('/api/messages?limit=8'),
    api<{ me: Me; circle: Circle; members: Me[] }>('/api/me'),
  ])
  offline = false
  messages = feed.messages
  me = mine.me
  circle = mine.circle
  members = mine.members
  layout()
}

function stopLive() {
  liveGen++
  window.clearTimeout(retryTimer)
  retry = 0
  try {
    ws?.close()
  } catch {
    /* ignore */
  }
  ws = null
}

function reconnectNow() {
  stopLive()
  connect()
}

function endSession() {
  stopLive()
  token = ''
  unauthorized = true
  offline = false
  me = null
  circle = null
  members = []
  messages = []
  presence.clear()
  try {
    lsDel(TOKEN_KEY)
    lsDel(SNAP_KEY)
    ;(navigator as any).clearAppBadge?.()
  } catch {
    /* private mode */
  }
  gate()
}

function connect() {
  const gen = ++liveGen
  api<{ websocketUrl: string; expiresAt: number }>('/api/rt/ticket', 'POST')
    .then((ticket) => {
      if (gen !== liveGen) return
      const socket = new WebSocket(ticket.websocketUrl)
      ws = socket
      socket.onopen = () => {
        if (gen === liveGen) retry = 0
      }
      socket.onmessage = (ev) => {
        if (gen !== liveGen) return
        let msg: any
        try {
          msg = JSON.parse(ev.data)
        } catch {
          return
        }
        if (msg.type === 'ready') {
          send({ type: 'presence', data: { name: me?.name, hue: me?.hue, state: 'here' } })
          return
        }
        if (msg.type === 'presence') {
          presence.clear()
          for (const member of msg.members || []) presence.set(member.userId, (member.data || {}).state || 'here')
          layout()
          return
        }
        if (msg.type === 'broadcast' && msg.event === 'member') {
          const action = msg.data?.action
          const member = msg.data?.member
          if (action === 'remove' || action === 'leave') {
            if (member?.id && member.id === me?.id) {
              endSession()
              return
            }
            if (action === 'remove') reconnectNow()
            void refresh().catch(() => undefined)
            return
          }
        }
        if (msg.type === 'broadcast' && (msg.event === 'msg' || msg.event === 'msg.del')) void refresh()
      }
      socket.onclose = () => {
        if (gen !== liveGen) return
        if (ws === socket) ws = null
        retry++
        retryTimer = window.setTimeout(() => {
          if (gen === liveGen) connect()
        }, Math.min(15000, 600 * Math.pow(1.7, retry)))
      }
      setTimeout(() => {
        if (gen !== liveGen) return
        try {
          socket.close()
        } catch {
          /* ignore */
        }
      }, 280000)
    })
    .catch(() => {
      if (gen !== liveGen) return
      retryTimer = window.setTimeout(() => {
        if (gen === liveGen) connect()
      }, 4000)
    })
}

function send(value: unknown) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(value))
}

function gate() {
  root.innerHTML = ''
  const box = el('div', 'peek')
  box.append(
    el('div', 'line', MT.gate1),
    el('div', 'line dim', MT.gate2),
  )
  const link = el('a', 'note', MT.open) as HTMLAnchorElement
  link.href = '/'
  root.append(box, link)
  // Installation does not need a session: let a signed-out device add the
  // second icon, then hand it the session from the full app when ready.
  if (!installed) root.append(installRow())
}

window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault()
  installEvent = ev
  if (me && circle) layout()
})

window.addEventListener('appinstalled', () => {
  installEvent = null
  installed = true
  markWidgetInstalled(true)
  if (me && circle) layout()
  else gate()
})

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined)
}

function fitMini() {
  const height = window.visualViewport ? window.visualViewport.height : window.innerHeight
  root.classList.toggle('compact', height < 520)
  if (height > 0) root.style.setProperty('--mini-vh', `${height}px`)
}
fitMini()
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitMini)
  window.visualViewport.addEventListener('scroll', fitMini)
}
window.addEventListener('resize', fitMini)

const snap = readWidgetSnap()
if (snap) {
  me = snap.me
  circle = snap.circle
  members = snap.members
  messages = snap.messages
  layout()
}

let wired = false
function wireRefresh() {
  if (wired) return
  wired = true
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh().catch(() => undefined)
  })
  window.addEventListener('online', () => {
    refresh().catch(() => undefined)
  })
}

function startAfterToken() {
  const mine = token
  if (token) void rememberSession()
  refresh()
    .then(() => {
      if (mine !== token) return
      connect()
      wireRefresh()
    })
    .catch(() => {
      if (mine !== token) return
      // No local token is fine when the installed mini carries the copied
      // HttpOnly cookie; a real 401 is the only thing that reaches the gate.
      if (unauthorized || (!token && !me)) {
        gate()
        return
      }
      offline = true
      if (me && circle) layout()
      else gate()
    })
}

// A full-app launch hands the session to this window over postMessage when the
// browser keeps separate storage for a Home Screen web app. The token never
// goes in a URL, history or referrer.
function announceReady() {
  try {
    window.opener?.postMessage({ type: 'orbit-mini-ready' }, location.origin)
  } catch {
    /* no opener or closed window */
  }
}
window.addEventListener('message', (ev) => {
  if (ev.origin !== location.origin || ev.source !== window.opener) return
  if (ev.data?.type !== 'orbit-handoff' || typeof ev.data.token !== 'string') return
  const value = ev.data.token
  if (!value || value.length > 512) return
  const changed = value !== token
  token = value
  try {
    lsSet(TOKEN_KEY, value)
  } catch {
    /* private mode: the in-memory token still works */
  }
  unauthorized = false
  if (changed) {
    stopLive()
    startAfterToken()
  }
})
announceReady()
window.addEventListener('load', announceReady)

startAfterToken()

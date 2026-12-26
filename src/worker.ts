// Orbit — Cloudflare Worker API.
// One circle of up to six people. D1 for history, R2 for media, managed
// realtime for live delivery, Web Push for the home screen.

import { pushSkip, sendPush, vapidPublicKey, type PushSub } from './push'
import { THUMB_WIDTHS, makeThumbnails, storeThumbs, thumbCirclePrefix, thumbKey } from './thumbs'
import { migrate } from './migrations'
import { privacyPage } from './privacy'
import { appCsp, secure as secureResponse } from './security'
import { zipResponse, type ZipEntry } from './zip'


type Env = {
  DB: D1Database
  FILES: R2Bucket
  REALTIME: DurableObjectNamespace
  ASSETS: Fetcher
  APP_ORIGIN?: string
  APP_SECRET?: string
  OPENAI_API_KEY?: string
  VAPID_JWK?: string
  VAPID_SUBJECT?: string
  TONE_MODEL?: string
}

const enc = new TextEncoder()
const CAPACITY = 6
const HUES = [18, 340, 265, 158, 42, 205]
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
// Crockford base32: no I, L, O or U, so a key read aloud or from paper is
// unambiguous. Sixteen characters is 80 bits.
const SIGN_IN_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const SIGN_IN_KEY_LENGTH = 16
const SESSION_TTL = 365 * 86400000
const MAX_UPLOAD = 12 * 1024 * 1024
const MAX_TEXT = 4000
const EDIT_WINDOW = 15 * 60 * 1000
const ASK_TTL = 7 * 86400000
const KINDS = new Set(['text', 'pulse', 'voice', 'photo', 'system', 'ask', 'spark'])
const REACTIONS = new Set(['❤️', '😂', '👍', '😮', '🙏'])
const STATES = new Set(['here', 'busy', 'away', 'sleep'])
// A shared spot is a neighbourhood, not a doorstep: roughly 100 m, and it goes
// stale on its own so "where are you" only ever means "right now".
const PLACE_TTL = 30 * 60 * 1000
// A removed member's seat stays reserved for 30 days so a one-time link can
// bring the same person back without losing their place in the circle.
const RESERVE_TTL = 30 * 86400000
// Invite links always expire within a day. A one-time link also stops after
// its first join; a 24-hour link can seat more than one person until then.
const INVITE_TTL = 24 * 3600 * 1000
// A removal wave is short. If a request dies before releasing its slot, the
// timestamp lets tickets and later removals recover instead of blocking forever.
const REMOVAL_WAVE_TTL = 60_000
// A removal that lands just after its neighbour finished still shares that
// wave's single room rotation instead of rotating a second time. Tickets only
// wait while a request is in flight; a pending-0 wave is just this short join
// window, and a later removal starts a fresh wave.
const WAVE_JOIN_WINDOW = 50
const MEDIA_TYPES = /^(image\/(jpeg|png|webp|gif|avif|heic)|audio\/(webm|mp4|x-m4a|mpeg|ogg|wav|aac))$/i

/* ------------------------------------------------------------------ */
/* responses                                                          */
/* ------------------------------------------------------------------ */

const json = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

const fail = (error: string, status = 400): Response => json({ error }, status)

/* ------------------------------------------------------------------ */
/* small utilities                                                    */
/* ------------------------------------------------------------------ */

const rand = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n))

const hex = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0')
  return s
}

const b64u = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function sha256hex(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value))))
}

function newCode(): string {
  let s = ''
  const bytes = rand(7)
  for (let i = 0; i < 7; i++) s += ALPHABET[bytes[i] % ALPHABET.length]
  return s
}

function normaliseCode(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

function newSignInKey(): string {
  const bytes = rand(SIGN_IN_KEY_LENGTH)
  let s = ''
  for (let i = 0; i < SIGN_IN_KEY_LENGTH; i++) s += SIGN_IN_ALPHABET[bytes[i] % SIGN_IN_ALPHABET.length]
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12)}`
}

function normaliseSignInKey(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
}

const signInKeyHash = (key: string): Promise<string> => sha256hex(`orbit-sign-in:${normaliseSignInKey(key)}`)

type IssuedAuth = {
  token: string
  signInKey: string
  tokenHash: string
  anchor: string
  keyHash: string
}

async function issueAuth(): Promise<IssuedAuth> {
  const token = b64u(rand(32))
  const signInKey = newSignInKey()
  return {
    token,
    signInKey,
    tokenHash: await sha256hex(token),
    // members.token_hash is only a legacy anchor now. Sessions own the token,
    // so one person can stay signed in on more than one device.
    anchor: await sha256hex(b64u(rand(32))),
    keyHash: await signInKeyHash(signInKey),
  }
}

const SESSION_CLIENTS = new Set(['web', 'mini', 'desktop'])
const DEVICE_LABEL_MAX = 40
const LAST_SEEN_STEP = 3600_000

// A short client-built device label. No control characters or angle brackets,
// trimmed to 40 characters; anything else is ignored and the row has no label.
function cleanDeviceLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const label = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, DEVICE_LABEL_MAX)
  return label || null
}

function cleanClient(raw: unknown): string {
  return typeof raw === 'string' && SESSION_CLIENTS.has(raw) ? raw : 'web'
}

// A session id is an opaque public id, not a credential: 22 base64url
// characters (migration-backfilled ids are 22 hex characters).
const SESSION_ID_RE = /^[A-Za-z0-9_-]{22}$/

// A renamed label is rejected, not fixed up, when it is empty, too long or
// holds control characters or angle brackets.
function validSessionLabel(raw: unknown): string | null {
  if (typeof raw !== 'string' || /[\u0000-\u001f\u007f<>]/.test(raw)) return null
  const label = raw.trim()
  if (!label || label.length > DEVICE_LABEL_MAX) return null
  return label
}

type DeviceSessionRow = {
  id: string
  label: string | null
  client: string | null
  created_at: number
  last_seen_at: number | null
}

const sessionOut = (row: DeviceSessionRow, currentId: string) => ({
  id: row.id,
  label: row.label || 'Device',
  client: row.client || 'web',
  createdAt: row.created_at,
  lastSeenAt: row.last_seen_at ?? row.created_at,
  current: row.id === currentId,
})

const bySessionOrder = (a: ReturnType<typeof sessionOut>, b: ReturnType<typeof sessionOut>): number =>
  Number(b.current) - Number(a.current) || b.lastSeenAt - a.lastSeenAt

// One owner for every session insert: create, join, sign-in and rejoin. Each
// session gets an opaque public id (not a credential), the device label, the
// client kind and a first last-seen time.
function sessionInsert(
  env: Env,
  input: { tokenHash: string; memberId: string; now: number; label?: string | null; client?: string },
  guard?: { sql: string; params: unknown[] },
) {
  return env.DB.prepare(
    `INSERT INTO sessions (token_hash, member_id, created_at, id, label, client, last_seen_at)
     SELECT ?, ?, ?, ?, ?, ?, ?${guard ? ` WHERE ${guard.sql}` : ''}`,
  ).bind(
    input.tokenHash,
    input.memberId,
    input.now,
    b64u(rand(16)),
    input.label ?? null,
    input.client ?? 'web',
    input.now,
    ...(guard ? guard.params : []),
  )
}

// One owner for the member row and its first session, shared by create and join.
function memberRows(
  env: Env,
  input: {
    id: string
    circleId: string
    name: string
    hue: number
    now: number
    auth: IssuedAuth
    label?: string | null
    client?: string
  },
) {
  return [
    env.DB.prepare(
      'INSERT INTO members (id, circle_id, name, hue, token_hash, created_at, last_read_seq, recovery_hash) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
    ).bind(input.id, input.circleId, input.name, input.hue, input.auth.anchor, input.now, input.auth.keyHash),
    sessionInsert(env, {
      tokenHash: input.auth.tokenHash,
      memberId: input.id,
      now: input.now,
      label: input.label,
      client: input.client,
    }),
  ]
}

const siteOrigin = (req: Request, env: Env): string =>
  (env.APP_ORIGIN || new URL(req.url).origin).replace(/\/+$/, '')

function clientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    'local'
  )
}

/* ------------------------------------------------------------------ */
/* HTTP security                                                      */
/* ------------------------------------------------------------------ */

// Every response — shell, scripts, styles, media and API — carries the same
// baseline headers. APP_CSP also covers /sw.js so the service worker can
// fetch the shell; see security.ts for the policy choice.
const APP_CSP = appCsp(__CSP_STYLE_HASH__)
const secure = (res: Response, req: Request, url = new URL(req.url)): Response =>
  secureResponse(res, req, url, APP_CSP)

function sameOrigin(req: Request, env: Env): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return false
  return origin.replace(/\/+$/, '') === siteOrigin(req, env)
}

/* ------------------------------------------------------------------ */
/* schema                                                             */
/* ------------------------------------------------------------------ */

let booted: Promise<void> | null = null

// Schema changes live in src/migrations.ts. Boot reads schema_migrations and
// runs only pending steps; it does not inspect tables and columns on a normal
// cold start (only the one-time baseline step does, when adopting an old DB).
const EXPIRY_CHECK_SQL = `SELECT
  (SELECT COUNT(*) FROM sessions WHERE created_at < ?) AS expired_sessions,
  (SELECT COUNT(*) FROM members WHERE removed_at IS NOT NULL AND removed_at <= ?) AS expired_seats`

// Expired sessions and reserved seats are swept when present.
function cleanupStatements(env: Env) {
  const cutoff = Date.now() - SESSION_TTL
  return [
    env.DB.prepare('DELETE FROM subs WHERE session_id IN (SELECT id FROM sessions WHERE created_at < ?)').bind(cutoff),
    env.DB.prepare('DELETE FROM sessions WHERE created_at < ?').bind(cutoff),
    // Reserved seats expire after 30 days and the old row goes with them,
    // along with any rate-limit counters keyed by that member id.
    env.DB.prepare(
      "DELETE FROM attempts WHERE substr(k, instr(k, ':') + 1) IN (SELECT id FROM members WHERE removed_at IS NOT NULL AND removed_at <= ?)",
    ).bind(Date.now() - RESERVE_TTL),
    env.DB.prepare('DELETE FROM members WHERE removed_at IS NOT NULL AND removed_at <= ?').bind(Date.now() - RESERVE_TTL),
  ]
}

async function sweepExpired(env: Env): Promise<void> {
  try {
    const now = Date.now()
    const due = await env.DB.prepare(EXPIRY_CHECK_SQL)
      .bind(now - SESSION_TTL, now - RESERVE_TTL)
      .first<{ expired_sessions?: number; expired_seats?: number }>()
    if (Number(due?.expired_sessions || 0) > 0 || Number(due?.expired_seats || 0) > 0) {
      await env.DB.batch(cleanupStatements(env))
    }
  } catch (e) {
    // Housekeeping must never fail or delay a request. Auth still rejects an
    // expired session on its own; this only removes old rows.
    console.error('orbit expiry sweep error', e)
  }
}

function boot(env: Env, ctx: ExecutionContext): Promise<void> {
  if (!booted) {
    booted = (async () => {
      // Wait only for the schema check the request needs. Expired-session and
      // expired-seat sweeping runs after the response, so the first cold
      // request does not pay an extra serial D1 round trip.
      await migrate(env.DB)
      ctx.waitUntil(sweepExpired(env))
    })().catch((e) => {
      booted = null
      throw e
    })
  }
  return booted
}

// A short-lived boot cache keeps repeat opens and fresh tabs off D1. The key
// carries only the session token hash (never the token), and every write bumps
// the generation so the same isolate never serves data from before that write.
// The edge copy lets another isolate skip even the schema check while fresh.
const BOOT_CACHE_TTL_MS = 10_000
const BOOT_CACHEABLE_LIMIT = 60
const BOOT_EXTRAS_GRACE_MS = 250
const bootMemCache = new Map<string, { at: number; body: string }>()
let bootGeneration = 0

type EdgeCache = {
  match(req: Request): Promise<Response | undefined>
  put(req: Request, res: Response): Promise<void>
}

function bootEdgeCache(): EdgeCache | null {
  try {
    const c = (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default
    return c || null
  } catch {
    return null
  }
}

const bootCacheRequest = (generation: number, hash: string, limit: number, origin: string) =>
  new Request(`${origin}/__orbit_boot_cache/v1/${generation}/${hash}/${limit}`)

async function readBootCache(hash: string, limit: number, origin: string): Promise<string | null> {
  const now = Date.now()
  const key = `${bootGeneration}:${hash}:${limit}:${origin}`
  const mem = bootMemCache.get(key)
  if (mem) {
    if (now - mem.at < BOOT_CACHE_TTL_MS) return mem.body
    bootMemCache.delete(key)
  }
  const edge = bootEdgeCache()
  if (!edge) return null
  try {
    const res = await edge.match(bootCacheRequest(bootGeneration, hash, limit, origin))
    if (!res) return null
    const at = Number(res.headers.get('x-orbit-cached-at') || 0)
    const body = await res.text()
    if (!at || now - at >= BOOT_CACHE_TTL_MS) return null
    if (bootMemCache.size > 200) bootMemCache.clear()
    bootMemCache.set(key, { at, body })
    return body
  } catch {
    return null
  }
}

async function writeBootCache(
  hash: string,
  limit: number,
  origin: string,
  generation: number,
  body: string,
): Promise<void> {
  if (generation !== bootGeneration) return
  const at = Date.now()
  const key = `${generation}:${hash}:${limit}:${origin}`
  if (bootMemCache.size > 200) bootMemCache.clear()
  bootMemCache.set(key, { at, body })
  const edge = bootEdgeCache()
  if (!edge) return
  try {
    await edge.put(
      bootCacheRequest(generation, hash, limit, origin),
      new Response(body, {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': `public, max-age=${Math.ceil(BOOT_CACHE_TTL_MS / 1000)}`,
          'x-orbit-cached-at': String(at),
        },
      }),
    )
  } catch {
    // The edge cache is an optimization; a failed put must not fail the boot.
  }
}

function bootJson(body: string, mode: string, started: number, dbMs: number): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-orbit-boot': mode,
      'server-timing': `boot;dur=${Math.round(performance.now() - started)}, boot-db;dur=${Math.round(dbMs)}`,
    },
  })
}

/* ------------------------------------------------------------------ */
/* rate limiting                                                      */
/* ------------------------------------------------------------------ */

// One atomic statement replaces the old read-then-write pair: one fewer D1
// round trip on every limited route, and two racing requests cannot both read
// the same count. The WHERE keeps a denied request read-only instead of
// writing a new count on every 429.
const ATTEMPT_UPSERT = `ON CONFLICT(k) DO UPDATE SET
  n = CASE WHEN attempts.reset_at <= ? THEN 1 ELSE attempts.n + 1 END,
  reset_at = CASE WHEN attempts.reset_at <= ? THEN ? ELSE attempts.reset_at END
WHERE attempts.reset_at <= ? OR attempts.n < ?
RETURNING n`

async function allow(env: Env, key: string, max: number, windowMs: number): Promise<boolean> {
  const now = Date.now()
  const resetAt = now + windowMs
  const row = await env.DB.prepare(
    `INSERT INTO attempts (k, n, reset_at) VALUES (?, 1, ?)
     ${ATTEMPT_UPSERT}`,
  )
    .bind(key, resetAt, now, now, resetAt, now, max)
    .first<{ n: number }>()
  return !!row && row.n <= max
}

/* ------------------------------------------------------------------ */
/* signing (media URLs)                                               */
/* ------------------------------------------------------------------ */

const keyCache = new Map<string, CryptoKey>()

async function hmacKey(env: Env, origin: string): Promise<CryptoKey> {
  // No derived fallback: a missing secret must fail loudly, not quietly sign
  // media URLs with a key anyone can compute from the public origin.
  const secret = env.APP_SECRET
  if (!secret) throw new Error(`APP_SECRET is not configured (origin ${origin})`)
  const cached = keyCache.get(secret)
  if (cached) return cached
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  keyCache.set(secret, key)
  return key
}

let sigCacheSecret = ''
const sigCache = new Map<string, string>()

async function mediaSignature(env: Env, origin: string, circleId: string, exp: number): Promise<string> {
  // Expiry snaps to the end of the week, so every message row and every media
  // request asks for the same HMAC. Keep it for the life of this isolate.
  if (sigCacheSecret !== env.APP_SECRET) {
    sigCache.clear()
    sigCacheSecret = env.APP_SECRET || ''
  }
  const cacheKey = `${circleId}:${exp}`
  const cached = sigCache.get(cacheKey)
  if (cached) return cached
  const key = await hmacKey(env, origin)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`media:${circleId}:${exp}`))
  const out = b64u(new Uint8Array(sig).slice(0, 16))
  if (sigCache.size >= 512) sigCache.clear()
  sigCache.set(cacheKey, out)
  return out
}

const MEDIA_TTL = 7 * 24 * 3600 * 1000

async function mediaUrl(env: Env, origin: string, key: string | null): Promise<string | null> {
  if (!key) return null
  const parts = key.split('/')
  if (parts.length < 3) return null
  const circleId = parts[1]
  // Signing with Date.now() + TTL gave every response a new URL, so the
  // private, immutable caches never hit after a relaunch. Expire at the end of
  // the current week instead: every response in the same week produces the same
  // URL, and a reopened app reuses the cached photo and thumbnail bytes.
  const exp = Math.ceil((Date.now() + 1) / MEDIA_TTL) * MEDIA_TTL
  const sig = await mediaSignature(env, origin, circleId, exp)
  return `/api/m/${key}?e=${exp}&s=${sig}`
}

/* ------------------------------------------------------------------ */
/* realtime                                                           */
/* ------------------------------------------------------------------ */

type RoomKey = { id: string; rt_room?: string | null }
const roomFor = (circle: RoomKey): string =>
  circle.rt_room ? `circle:${circle.id}:${circle.rt_room}` : `circle:${circle.id}`

function hub(env: Env): DurableObjectStub {
  return env.REALTIME.get(env.REALTIME.idFromName('hub'))
}

const hubRequest = (env: Env, path: string, body: string): Promise<Response> =>
  hub(env).fetch(
    new Request(`https://realtime/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    }),
  )

// A burst can empty the helper's short publish bucket; spread retries over a
// short backoff so an event still reaches open sockets.
async function hubPost(env: Env, path: string, body: string): Promise<Response> {
  let res = await hubRequest(env, path, body)
  for (let attempt = 0; res.status === 429 && attempt < 4; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)))
    res = await hubRequest(env, path, body)
  }
  return res
}

// Ticket minting shares the helper's bucket with publishes, so a rapid message
// burst can leave it short of tokens for a moment. Poll quickly instead of
// sitting out long publish backoffs, and keep trying until the route deadline
// rather than failing a reconnect with 503 after one long wait.
async function hubTicket(env: Env, body: string, deadline: number): Promise<Response> {
  for (;;) {
    const res = await hubRequest(env, 'ticket', body)
    if (res.status !== 429) return res
    const left = deadline - Date.now()
    if (left <= 0) return res
    await new Promise((resolve) => setTimeout(resolve, Math.min(60, Math.max(15, left))))
  }
}

async function sendEvent(env: Env, room: string, event: string, data: unknown): Promise<void> {
  const body = JSON.stringify({ room, event, data })
  try {
    await hubPost(env, 'publish', body)
  } catch {
    /* realtime is best-effort */
  }
}

async function sendCircleEvents(
  env: Env,
  circleId: string,
  events: Array<{ event: string; data: unknown }>,
): Promise<void> {
  try {
    // A request can finish after a removal rotated the room. Resolve the
    // current room at publish time so an event never lands in the old room
    // alongside the removed socket.
    const row = await env.DB.prepare('SELECT rt_room FROM circles WHERE id = ?')
      .bind(circleId)
      .first<{ rt_room?: string | null }>()
    if (!row) return
    const room = roomFor({ id: circleId, rt_room: row.rt_room })
    for (const item of events) await sendEvent(env, room, item.event, item.data)
  } catch {
    /* realtime is best-effort */
  }
}

function publish(env: Env, ctx: ExecutionContext, circleId: string, event: string, data: unknown): void {
  // The response must not wait for the Durable Object.
  ctx.waitUntil(sendCircleEvents(env, circleId, [{ event, data }]))
}

// Routes that publish several events send them in order in one background task.
function publishAll(env: Env, ctx: ExecutionContext, circleId: string, events: Array<{ event: string; data: unknown }>): void {
  if (events.length === 0) return
  ctx.waitUntil(sendCircleEvents(env, circleId, events))
}

// Removal still has to tell the old room that the member is gone before the
// remaining clients reconnect to the rotated room.
function publishRoom(env: Env, ctx: ExecutionContext, room: string, events: Array<{ event: string; data: unknown }>): void {
  if (events.length === 0) return
  ctx.waitUntil(
    (async () => {
      for (const item of events) await sendEvent(env, room, item.event, item.data)
    })(),
  )
}

/* ------------------------------------------------------------------ */
/* models                                                             */
/* ------------------------------------------------------------------ */

type MemberRow = {
  id: string
  circle_id: string
  name: string
  hue: number
  token_hash: string
  created_at: number
  last_read_seq: number
  phone?: string | null
  state?: string | null
  state_at?: number | null
  place_lat?: number | null
  place_lng?: number | null
  place_acc?: number | null
  place_at?: number | null
  place_label?: string | null
  note?: string | null
  recovery_hash?: string | null
  removed_at?: number | null
  removed_by?: string | null
  rejoin_hash?: string | null
  device?: string | null
}

type InviteRow = {
  token_hash: string
  circle_id: string
  created_by: string
  created_at: number
  expires_at: number
  one_time: number
  used_at: number | null
  used_by: string | null
}

type MessageRow = {
  id: string
  circle_id: string
  seq: number
  member_id: string
  kind: string
  body: string | null
  media_key: string | null
  meta: string | null
  client_id: string | null
  created_at: number
  edited_at: number | null
  deleted: number
  pinned: number
}

type MemberOut = {
  id: string
  name: string
  hue: number
  joinedAt: number
  lastReadSeq: number
  phone: string | null
  note: string | null
  state: string | null
  stateAt: number
  place: { lat: number; lng: number; acc: number; at: number; label: string | null } | null
  hasPlace?: boolean
  hasKey?: boolean
}

const memberOut = (m: MemberRow): MemberOut => {
  const fresh = !!m.place_at && Date.now() - m.place_at < PLACE_TTL
  return {
    id: m.id,
    name: m.name,
    hue: m.hue,
    joinedAt: m.created_at,
    lastReadSeq: m.last_read_seq || 0,
    phone: m.phone || null,
    note: m.note || null,
    state: m.state && STATES.has(m.state) ? m.state : null,
    stateAt: m.state_at || 0,
    place:
      fresh && m.place_lat != null && m.place_lng != null
        ? {
            lat: m.place_lat,
            lng: m.place_lng,
            acc: m.place_acc || 0,
            at: m.place_at || 0,
            label: m.place_label || null,
          }
        : null,
  }
}

// Key presence belongs to the signed-in member only; it is not part of another
// member's profile or a room event.
const selfOut = (m: MemberRow): MemberOut => ({ ...memberOut(m), hasKey: !!m.recovery_hash })

// "Where are you" is reciprocal: you see other people's spots only while you
// share your own. Everyone always sees their own.
function withPlaces(viewer: MemberRow, rows: MemberRow[]) {
  const sharing = !!viewer.place_at && Date.now() - viewer.place_at < PLACE_TTL
  return rows.map((row) => {
    const out = memberOut(row)
    // hasPlace survives redaction: knowing that someone is sharing is not the
    // same as knowing where they are.
    out.hasPlace = !!out.place
    if (!sharing && row.id !== viewer.id) out.place = null
    return out
  })
}

// Realtime frames go to the whole room, so they carry a flag instead of
// coordinates; clients that are sharing refetch the list behind the same rule.
function memberEvent(m: MemberRow) {
  const out = memberOut(m)
  const hasPlace = !!out.place
  return { ...out, place: null, hasPlace }
}

// Unanswered asks stop showing after a week; answered asks stay in history.
const isOpenMsg = (row: MessageRow) =>
  row.kind !== 'ask' || !!(row.meta && row.meta.includes('"answer":')) || row.created_at >= Date.now() - ASK_TTL

async function messageOut(env: Env, origin: string, row: MessageRow) {
  let meta: Record<string, unknown> = {}
  if (row.meta) {
    try {
      meta = JSON.parse(row.meta)
    } catch {
      meta = {}
    }
  }
  return {
    id: row.id,
    seq: row.seq,
    memberId: row.member_id,
    kind: row.kind,
    body: row.deleted ? null : row.body,
    mediaUrl: row.deleted ? null : await mediaUrl(env, origin, row.media_key),
    meta,
    clientId: row.client_id,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deleted: !!row.deleted,
    pinned: !!row.pinned,
  }
}

function cookieValue(req: Request, name: string): string {
  const raw = req.headers.get('cookie') || ''
  for (const part of raw.split(';')) {
    const cut = part.indexOf('=')
    if (cut < 0) continue
    if (part.slice(0, cut).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(cut + 1).trim())
    } catch {
      return ''
    }
  }
  return ''
}

function requestToken(req: Request): string {
  const header = req.headers.get('authorization') || ''
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim()
    if (token) return token
  }
  return cookieValue(req, 'orbit_session')
}

type CircleRow = {
  id: string
  code: string
  name: string
  created_at: number
  admin?: string | null
  rt_room?: string | null
  rt_pending?: number
  rt_wave_at?: number | null
}
type AuthRow = MemberRow & {
  session_at: number
  session_id?: string | null
  session_last_seen?: number | null
  circle_code: string
  circle_name: string
  circle_created_at: number
  circle_admin?: string | null
  circle_rt_room?: string | null
  circle_rt_pending?: number | null
  circle_rt_wave_at?: number | null
}
type Session = { member: MemberRow; circle: CircleRow; sessionId: string }
type TokenRef = { token: string; hash: string }

// Auth, circle lookup and rate-limit statements all live in one D1 batch per
// request. Each query repeats the indexed token lookup instead of paying a
// separate round trip to pass an id from one query to the next.
const AUTH_SQL = `SELECT m.*, s.created_at AS session_at, s.id AS session_id, s.last_seen_at AS session_last_seen, c.code AS circle_code, c.name AS circle_name, c.created_at AS circle_created_at, c.admin AS circle_admin, c.rt_room AS circle_rt_room, c.rt_pending AS circle_rt_pending, c.rt_wave_at AS circle_rt_wave_at
  FROM sessions s JOIN members m ON m.id = s.member_id JOIN circles c ON c.id = m.circle_id
  WHERE s.token_hash = ? AND m.removed_at IS NULL`
const CIRCLE_BY_SESSION = `(SELECT m.circle_id FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND m.removed_at IS NULL)`
const MEMBER_BY_SESSION = `(SELECT m.id FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL)`

const ATMO_KEYS = ['midnight', 'dawn', 'grove', 'tide']
async function isOwner(env: Env, circleId: string, memberId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    'SELECT id FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC LIMIT 1',
  )
    .bind(circleId)
    .first<{ id: string }>()
  return row?.id === memberId
}
function adminState(raw: unknown) {
  try {
    const s = JSON.parse(String(raw || ''))
    return { atmo: ATMO_KEYS.includes(s?.atmo) ? String(s.atmo) : 'midnight', log: Array.isArray(s?.log) ? s.log : [] }
  } catch {
    return { atmo: 'midnight', log: [] }
  }
}
const circleOut = (c: { id: string; name: string; code: string; created_at: number; admin?: unknown }) => ({
  id: c.id,
  name: c.name,
  code: c.code,
  createdAt: c.created_at,
  atmo: adminState(c.admin).atmo,
})

function resultRows<T>(part: D1Result | undefined): T[] {
  return ((part?.results || []) as unknown as T[])
}

async function tokenRef(req: Request): Promise<TokenRef | null> {
  const token = requestToken(req)
  if (token.length < 40 || token.length > 128) return null
  return { token, hash: await sha256hex(token) }
}

/** Read a bounded body without letting a caller buffer an unbounded stream. */
async function readBounded(req: Request, max: number): Promise<{ text?: string; tooLarge?: boolean }> {
  const declared = Number(req.headers.get('content-length') || 0)
  if (declared > max) return { tooLarge: true }
  if (!req.body) return { text: '' }
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) {
        await reader.cancel().catch(() => undefined)
        return { tooLarge: true }
      }
      chunks.push(value)
    }
  } catch {
    return { text: '' }
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.byteLength
  }
  return { text: new TextDecoder().decode(bytes) }
}

/** Read a small JSON body without letting an unauthenticated caller buffer an unbounded stream. */
async function readJsonLimited(req: Request): Promise<any> {
  const body = await readBounded(req, 4096)
  if (body.tooLarge || !body.text) return null
  try {
    return JSON.parse(body.text)
  } catch {
    return null
  }
}

function toSession(row: AuthRow): Session {
  return {
    member: row,
    sessionId: row.session_id || '',
    circle: {
      id: row.circle_id,
      code: row.circle_code,
      name: row.circle_name,
      created_at: row.circle_created_at,
      admin: row.circle_admin ?? null,
      rt_room: row.circle_rt_room ?? null,
      rt_pending: Number(row.circle_rt_pending || 0),
      rt_wave_at: row.circle_rt_wave_at ?? null,
    },
  }
}

// Record last seen at most once per hour per session, off the request path
// where a batch already resolved auth. The guarded UPDATE writes nothing when
// another request just touched the row.
function touchSession(env: Env, ctx: ExecutionContext, ref: TokenRef, lastSeen: number | null | undefined): void {
  const now = Date.now()
  if (lastSeen && now - Number(lastSeen) < LAST_SEEN_STEP) return
  ctx.waitUntil(
    env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ? AND (last_seen_at IS NULL OR last_seen_at < ?)')
      .bind(now, ref.hash, now - LAST_SEEN_STEP)
      .run()
      .catch(() => undefined),
  )
}

function resolveAuth(env: Env, ctx: ExecutionContext, ref: TokenRef, part: D1Result | undefined): Session | null {
  const row = resultRows<AuthRow>(part)[0]
  if (!row) return null
  if (row.session_at < Date.now() - SESSION_TTL) {
    ctx.waitUntil(
      env.DB.batch([
        env.DB.prepare('DELETE FROM subs WHERE session_id = ?').bind(row.session_id),
        env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(ref.hash),
      ]).catch(() => undefined),
    )
    return null
  }
  touchSession(env, ctx, ref, row.session_last_seen)
  return toSession(row)
}

function allowBySessionStmt(
  env: Env,
  hash: string,
  prefix: string,
  max: number,
  windowMs: number,
  now = Date.now(),
  guard?: { sql: string; value: unknown },
) {
  const resetAt = now + windowMs
  const cutoff = now - SESSION_TTL
  return env.DB.prepare(
    `INSERT INTO attempts (k, n, reset_at)
     SELECT ? || m.id, 1, ?
     FROM sessions s JOIN members m ON m.id = s.member_id
     WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL${guard ? ` AND ${guard.sql}` : ''}
     ${ATTEMPT_UPSERT}`,
  ).bind(prefix, resetAt, hash, cutoff, ...(guard ? [guard.value] : []), now, now, resetAt, now, max)
}

// One counter for the whole circle, so six members cannot each spend a full
// personal quota at the same time. Counter rows are tiny and expire with the
// window; circle delete sweeps the row.
function allowByCircleStmt(
  env: Env,
  hash: string,
  prefix: string,
  max: number,
  windowMs: number,
  now = Date.now(),
) {
  const resetAt = now + windowMs
  const cutoff = now - SESSION_TTL
  return env.DB.prepare(
    `INSERT INTO attempts (k, n, reset_at)
     SELECT ? || m.circle_id, 1, ?
     FROM sessions s JOIN members m ON m.id = s.member_id
     WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL
     ${ATTEMPT_UPSERT}`,
  ).bind(prefix, resetAt, hash, cutoff, now, now, resetAt, now, max)
}

function limitedOutcome(
  env: Env,
  ctx: ExecutionContext,
  ref: TokenRef,
  parts: D1Result[],
  allowAt: number,
  max: number,
): { ok: true; session: Session } | { ok: false; response: Response } {
  const session = resolveAuth(env, ctx, ref, parts[0])
  if (!session) return { ok: false, response: fail('unauthorized', 401) }
  const allowRow = resultRows<{ n: number }>(parts[allowAt])[0]
  if (!allowRow || allowRow.n > max) return { ok: false, response: fail('rate_limited', 429) }
  return { ok: true, session }
}

async function startLimited(
  req: Request,
  env: Env,
  ctx: ExecutionContext,
  limit: { prefix: string; max: number; windowMs: number },
): Promise<{ ok: true; session: Session; ref: TokenRef } | { ok: false; response: Response }> {
  const ref = await tokenRef(req)
  if (!ref) return { ok: false, response: fail('unauthorized', 401) }
  if (!sameOrigin(req, env)) return { ok: false, response: fail('origin_denied', 403) }
  const parts = await env.DB.batch([
    env.DB.prepare(AUTH_SQL).bind(ref.hash),
    allowBySessionStmt(env, ref.hash, limit.prefix, limit.max, limit.windowMs),
  ])
  const outcome = limitedOutcome(env, ctx, ref, parts, 1, limit.max)
  return outcome.ok ? { ...outcome, ref } : outcome
}

async function auth(req: Request, env: Env): Promise<Session | null> {
  const ref = await tokenRef(req)
  if (!ref) return null
  const row = await env.DB.prepare(AUTH_SQL).bind(ref.hash).first<AuthRow>()
  if (!row) return null
  if (row.session_at < Date.now() - SESSION_TTL) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM subs WHERE session_id = ?').bind(row.session_id),
      env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(ref.hash),
    ])
    return null
  }
  const now = Date.now()
  if (!row.session_last_seen || now - Number(row.session_last_seen) >= LAST_SEEN_STEP) {
    await env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ? AND (last_seen_at IS NULL OR last_seen_at < ?)')
      .bind(now, ref.hash, now - LAST_SEEN_STEP)
      .run()
  }
  return toSession(row)
}

type WaveStateRow = {
  member_id: string
  circle_id: string
  rt_room?: string | null
  rt_pending?: number | null
  rt_wave_at?: number | null
}

function waveActive(circle: { rt_pending?: number | null; rt_wave_at?: number | null }, now = Date.now()): boolean {
  return (
    Number(circle.rt_pending || 0) > 0 &&
    (circle.rt_wave_at == null || Number(circle.rt_wave_at) > now - REMOVAL_WAVE_TTL)
  )
}

async function loadWaveState(env: Env, hash: string): Promise<WaveStateRow | null> {
  return env.DB.prepare(
    `SELECT m.id AS member_id, m.circle_id AS circle_id, c.rt_room AS rt_room, c.rt_pending AS rt_pending, c.rt_wave_at AS rt_wave_at
     FROM sessions s JOIN members m ON m.id = s.member_id JOIN circles c ON c.id = m.circle_id
     WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL`,
  )
    .bind(hash, Date.now() - SESSION_TTL)
    .first<WaveStateRow>()
}

function applyWaveState(circle: CircleRow, row: WaveStateRow) {
  circle.id = row.circle_id
  circle.rt_room = row.rt_room ?? null
  circle.rt_pending = Number(row.rt_pending || 0)
  circle.rt_wave_at = row.rt_wave_at ?? null
}

function sessionCookie(req: Request, env: Env, token: string, maxAge: number): string {
  const secure = siteOrigin(req, env).startsWith('https://') ? '; Secure' : ''
  return `orbit_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

function withCookie(res: Response, cookie: string): Response {
  const headers = new Headers(res.headers)
  headers.append('set-cookie', cookie)
  return new Response(res.body, { status: res.status, headers })
}

async function loadCircle(env: Env, circleId: string) {
  return env.DB.prepare('SELECT * FROM circles WHERE id = ?').bind(circleId).first<{
    id: string
    code: string
    name: string
    created_at: number
    rt_room?: string | null
  }>()
}

async function loadMembers(env: Env, circleId: string): Promise<MemberRow[]> {
  const rows = await env.DB.prepare(
    'SELECT * FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC',
  )
    .bind(circleId)
    .all<MemberRow>()
  return rows.results || []
}

type ReservedOut = {
  id: string
  name: string
  hue: number
  removedAt: number
  expiresAt: number
}

type ReservedRow = { id: string; name: string; hue: number; removed_at: number }
const RESERVED_SQL =
  'SELECT id, name, hue, removed_at FROM members WHERE circle_id = ? AND removed_at IS NOT NULL AND removed_at > ? ORDER BY removed_at ASC, created_at ASC'

const reservedOut = (rows: ReservedRow[] | undefined): ReservedOut[] =>
  (rows || []).map((r) => ({
    id: r.id,
    name: r.name,
    hue: r.hue,
    removedAt: r.removed_at,
    expiresAt: r.removed_at + RESERVE_TTL,
  }))

async function loadReserved(env: Env, circleId: string): Promise<ReservedOut[]> {
  const rows = await env.DB.prepare(RESERVED_SQL).bind(circleId, Date.now() - RESERVE_TTL).all<ReservedRow>()
  return reservedOut(rows.results as ReservedRow[])
}

type StaleReaction = { id: string; seq: number; meta: string }

function stripReactionsFromRows(rows: Array<{ id: string; seq: number; meta: string }>, memberId: string): StaleReaction[] {
  const stale: StaleReaction[] = []
  for (const row of rows) {
    let meta: Record<string, any>
    try {
      meta = row.meta ? JSON.parse(row.meta) : {}
    } catch {
      continue
    }
    if (meta?.reactions && typeof meta.reactions === 'object' && memberId in meta.reactions) {
      delete meta.reactions[memberId]
      stale.push({ id: row.id, seq: row.seq, meta: JSON.stringify(meta) })
    }
  }
  return stale
}

/* ------------------------------------------------------------------ */
/* push fan-out                                                       */
/* ------------------------------------------------------------------ */

function pushCopy(
  msg: { kind: string; body: string | null; meta: Record<string, unknown> },
  author: string,
  preview: boolean,
) {
  if (msg.kind === 'ask') {
    return { title: `${author} is asking`, body: 'Where are you? Tap to share.' }
  }
  if (msg.kind === 'spark') {
    return {
      title: `${author} sparked something`,
      body: preview ? String(msg.body || 'A prompt.').slice(0, 140) : 'Open Orbit to see it.',
    }
  }
  if (!preview) return { title: author, body: 'New message. Open Orbit to read it.' }
  const text =
    msg.kind === 'pulse'
      ? String(msg.meta?.label || msg.body || 'sent a signal')
      : msg.kind === 'voice'
        ? 'Voice note'
        : msg.kind === 'photo'
          ? 'Photo'
          : String(msg.body || '').slice(0, 140)
  return { title: author, body: text }
}

async function fanoutPush(env: Env, ctx: ExecutionContext, circleId: string, exceptMember: string, msg: any, author: string) {
  if (!env.VAPID_JWK) return
  const cutoff = Date.now() - SESSION_TTL
  const rows = await env.DB.prepare(
    'SELECT s.member_id, s.endpoint, s.data FROM subs s LEFT JOIN sessions ses ON ses.id = s.session_id ' +
      'WHERE s.circle_id = ? AND s.member_id != ? AND (s.session_id IS NULL OR (ses.id IS NOT NULL AND ses.created_at >= ?))',
  )
    .bind(circleId, exceptMember, cutoff)
    .all<{ member_id: string; endpoint: string; data: string }>()
  let subs = rows.results || []
  // Being asked or dared directly is not news to the other four people.
  const direct =
    (msg.kind === 'ask' || msg.kind === 'spark') && msg.meta && typeof msg.meta.to === 'string'
      ? msg.meta.to
      : ''
  if (direct) subs = subs.filter((row) => row.member_id === direct)
  if (subs.length === 0) return
  const base = {
    tag: `orbit-${circleId}`,
    url: msg.kind === 'ask' ? '/?where=1' : msg.kind === 'spark' ? '/?view=play' : '/',
    seq: msg.seq,
    kind: msg.kind,
    urgent: msg.kind === 'ask',
  }
  ctx.waitUntil(
    (async () => {
      for (const row of subs) {
        let parsed: PushSub
        try {
          parsed = JSON.parse(row.data)
        } catch {
          continue
        }
        if (pushSkip(parsed, msg.kind)) continue
        const result = await sendPush(env, parsed, { ...base, ...pushCopy(msg, author, parsed.preview === true) })
        if (result === 'gone') {
          await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(row.endpoint).run()
        }
      }
    })(),
  )
}

/* ------------------------------------------------------------------ */
/* API                                                                */
/* ------------------------------------------------------------------ */

// R2 and Response want an ArrayBuffer in the Workers lib; Photon returns a
// Uint8Array, so copy it into a plain buffer at the boundary.
const thumbBody = (data: Uint8Array): ArrayBuffer => new Uint8Array(data).buffer

function thumbHeaders(type: string, length: number, source: string, width: number): Headers {
  const headers = new Headers()
  headers.set('content-type', type)
  headers.set('cache-control', 'private, max-age=604800, immutable')
  headers.set('content-length', String(length))
  headers.set('x-thumb', source)
  headers.set('x-thumb-width', String(width))
  return headers
}

function thumbResponse(object: R2ObjectBody, source: string, width: number): Response {
  return new Response(object.body, {
    status: 200,
    headers: thumbHeaders(object.httpMetadata?.contentType || 'image/jpeg', object.size, source, width),
  })
}

async function checkMedia(
  env: Env,
  origin: string,
  key: string,
  exp: number,
  sig: string,
): Promise<Response | null> {
  if (!key || !exp || exp < Date.now()) return fail('expired', 403)
  const parts = key.split('/')
  if (parts.length < 3 || parts[0] !== 'm') return fail('not_found', 404)
  const expected = await mediaSignature(env, origin, parts[1], exp)
  if (expected !== sig) return fail('forbidden', 403)
  return null
}

// Delete originals and every generated thumbnail in chunks of 500 keys. R2
// accepts at most 1000 keys per delete call (5 keys per media item), so one
// call silently failed for large rooms. A failed chunk throws: callers remove
// media before their D1 rows so the same request can be retried safely.
const MEDIA_DELETE_CHUNK = 500

async function deleteMedia(env: Env, keys: Array<string | null | undefined>): Promise<void> {
  const all = new Set<string>()
  for (const key of keys) {
    if (!key) continue
    all.add(key)
    for (const width of THUMB_WIDTHS) all.add(thumbKey(key, width))
  }
  const list = [...all]
  for (let i = 0; i < list.length; i += MEDIA_DELETE_CHUNK) {
    await env.FILES.delete(list.slice(i, i + MEDIA_DELETE_CHUNK))
  }
}

// Delete every object under a circle's media or thumbnail prefix, including
// uploads that were never attached to a message. R2 has no delete-by-prefix:
// list every page first, then delete in chunks.
async function deleteMediaPrefix(env: Env, prefix: string): Promise<void> {
  const keys: string[] = []
  let cursor: string | undefined
  for (;;) {
    const listed = await env.FILES.list({ prefix, cursor, limit: 1000 })
    for (const object of listed.objects || []) keys.push(object.key)
    if (!listed.truncated || !listed.cursor) break
    cursor = listed.cursor
  }
  for (let i = 0; i < keys.length; i += MEDIA_DELETE_CHUNK) {
    await env.FILES.delete(keys.slice(i, i + MEDIA_DELETE_CHUNK))
  }
}

/* ------------------------------------------------------------------ */
/* export archive                                                     */
/* ------------------------------------------------------------------ */

const MEDIA_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/aac': 'aac',
}

function publicConfig(env: Env) {
  return {
    pushKey: vapidPublicKey(env.VAPID_JWK),
    ai: !!env.OPENAI_API_KEY,
    capacity: CAPACITY,
    name: 'Orbit',
    version: __APP_VERSION__,
    build: __BUILD_HASH__,
  }
}

/* ------------------------------------------------------------------ */
/* backup, restore and saved copies */
const BACKUP_FORMAT = 'orbit-backup'
const BACKUP_MAX = 256 * 1024
const ROLLBACK_MAX = 64 * 1024
const ROLLBACK_KEEP = 8
const ROLLBACK_ID = /^r_[a-z0-9_]{6,36}$/
const dec = new TextDecoder()

function backupMembers(raw: any) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > CAPACITY) return null
  const ids = new Set<string>()
  const members: any[] = []
  for (const m of raw) {
    if (!m || typeof m.id !== 'string' || !m.id || m.id.length > 64 || ids.has(m.id)) return null
    const name = cleanName(m.name)
    const hue = Number(m.hue)
    const created = Number(m.created_at)
    if (!name || !Number.isInteger(hue) || hue < 0 || hue > 360 || !Number.isFinite(created) || created <= 0) return null
    ids.add(m.id)
    members.push({ id: m.id, name, hue, created_at: created })
  }
  return { ids, members }
}

function backupContent(raw: any, ids?: Set<string>) {
  if (!raw || !Array.isArray(raw.messages) || !Array.isArray(raw.moments)) return null
  if (raw.messages.length > 1000 || raw.moments.length > 200) return null
  const messages: any[] = []
  const moments: any[] = []
  for (const m of raw.messages) {
    if (!m || typeof m.id !== 'string' || !m.id || !KINDS.has(String(m.kind))) return null
    if (typeof m.member_id !== 'string' || !m.member_id || (ids && !ids.has(m.member_id))) return null
    const seq = Number(m.seq)
    const created = Number(m.created_at)
    const edited = m.edited_at == null ? null : Number(m.edited_at)
    if (!Number.isInteger(seq) || seq < 1 || !Number.isFinite(created) || created <= 0) return null
    if (edited !== null && !Number.isFinite(edited)) return null
    if (m.body != null && (typeof m.body !== 'string' || m.body.length > MAX_TEXT * 2)) return null
    if (m.meta != null && typeof m.meta !== 'string') return null
    messages.push({ ...m, seq, created_at: created, edited_at: edited, meta: m.meta || '{}', pinned: m.pinned ? 1 : 0 })
  }
  for (const m of raw.moments) {
    const title = typeof m?.title === 'string' ? m.title.trim() : ''
    const created = Number(m?.created_at)
    const at = m?.at == null ? null : Number(m.at)
    if (!m || typeof m.id !== 'string' || !m.id || !title || title.length > 120) return null
    if (!Number.isFinite(created) || created <= 0 || (at !== null && !Number.isFinite(at))) return null
    if (typeof m.created_by !== 'string' || !m.created_by || (ids && !ids.has(m.created_by))) return null
    moments.push({
      ...m,
      title,
      created_at: created,
      at,
      kind: m.kind === 'note' ? 'note' : 'moment',
      done: m.done ? 1 : 0,
    })
  }
  return { messages, moments }
}

async function writeContent(env: Env, circleId: string, content: any, map?: Map<string, string>) {
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('DELETE FROM messages WHERE circle_id = ?').bind(circleId),
    env.DB.prepare('DELETE FROM moments WHERE circle_id = ?').bind(circleId),
  ]
  for (const m of content.messages) {
    const member = map ? map.get(m.member_id) : m.member_id
    if (!member) return false
    stmts.push(
      env.DB.prepare(
        'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, media_key, meta, client_id, created_at, edited_at, deleted, pinned) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(
        map ? `m_${hex(rand(8))}` : m.id,
        circleId,
        m.seq,
        member,
        m.kind,
        m.body ?? null,
        map ? null : (m.media_key ?? null),
        m.meta,
        map ? null : (m.client_id ?? null),
        m.created_at,
        m.edited_at ?? null,
        map ? 0 : m.deleted ? 1 : 0,
        m.pinned ? 1 : 0,
      ),
    )
  }
  for (const m of content.moments) {
    const member = map ? map.get(m.created_by) : m.created_by
    if (!member) return false
    stmts.push(
      env.DB.prepare(
        'INSERT INTO moments (id, circle_id, title, at, kind, created_by, created_at, done) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(map ? `t_${hex(rand(8))}` : m.id, circleId, m.title, m.at ?? null, m.kind, member, m.created_at, m.done ? 1 : 0),
    )
  }
  for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40))
  return true
}

async function makeBackup(env: Env, circle: CircleRow): Promise<string | null> {
  const parts = await env.DB.batch([
    env.DB.prepare(
      'SELECT id, seq, member_id, kind, body, meta, created_at, edited_at, pinned FROM messages WHERE circle_id = ? AND deleted = 0 ORDER BY seq ASC LIMIT 1001',
    ).bind(circle.id),
    env.DB.prepare('SELECT id, title, at, kind, created_by, created_at, done FROM moments WHERE circle_id = ? ORDER BY created_at ASC LIMIT 201').bind(
      circle.id,
    ),
    env.DB.prepare('SELECT id, name, hue, created_at FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC LIMIT 7').bind(
      circle.id,
    ),
  ])
  const messages = resultRows<any>(parts[0])
  const moments = resultRows<any>(parts[1])
  const members = resultRows<any>(parts[2])
  if (messages.length > 1000 || moments.length > 200 || members.length > CAPACITY) return null
  const text = JSON.stringify({
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    circle: { name: circle.name, atmo: adminState(circle.admin).atmo },
    members,
    messages,
    moments,
  })
  return enc.encode(text).byteLength > BACKUP_MAX ? null : text
}

function parseBackup(raw: any) {
  if (!raw || raw.format !== BACKUP_FORMAT || raw.version !== 1) return null
  const name = cleanCircleName(raw.circle?.name)
  const parsed = backupMembers(raw.members)
  if (!name || !parsed) return null
  const content = backupContent(raw, parsed.ids)
  if (!content) return null
  return {
    name,
    atmo: ATMO_KEYS.includes(raw.circle?.atmo) ? raw.circle.atmo : 'midnight',
    members: parsed.members,
    ...content,
  }
}

async function applyBackup(env: Env, circle: CircleRow, ownerId: string, backup: any) {
  const own = backup.members[0]
  const map = new Map<string, string>([[own.id, ownerId]])
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('UPDATE circles SET name = ?, admin = ? WHERE id = ?').bind(
      backup.name,
      JSON.stringify({ atmo: backup.atmo, log: adminState(circle.admin).log }),
      circle.id,
    ),
    env.DB.prepare(
      'UPDATE members SET name = ?, hue = ?, created_at = ?, removed_at = NULL, removed_by = NULL WHERE id = ? AND circle_id = ?',
    ).bind(own.name, own.hue, own.created_at, ownerId, circle.id),
  ]
  let order = 0
  for (const m of backup.members.slice(1)) {
    const id = `u_${hex(rand(9))}`
    map.set(m.id, id)
    stmts.push(
      env.DB.prepare(
        'INSERT INTO members (id, circle_id, name, hue, token_hash, created_at, last_read_seq) VALUES (?, ?, ?, ?, ?, ?, 0)',
      ).bind(id, circle.id, m.name, m.hue, await sha256hex(b64u(rand(32))), Math.max(m.created_at, own.created_at + ++order)),
    )
  }
  for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40))
  await writeContent(env, circle.id, { messages: backup.messages, moments: backup.moments }, map)
  return { messages: backup.messages.length, members: backup.members.length, moments: backup.moments.length, atmo: backup.atmo }
}

async function saveRollback(env: Env, circleId: string, kind: string, label: string, by: string, data: unknown) {
  const at = Date.now()
  const id = `r_${at.toString(36)}_${hex(rand(3))}`
  const meta = { id, kind, label, by, at: String(at) }
  const body = JSON.stringify(data)
  if (enc.encode(body).byteLength > ROLLBACK_MAX) return null
  await env.FILES.put(`b/${circleId}/${id}.json`, body, {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: meta,
  })
  const listed = await env.FILES.list({ prefix: `b/${circleId}/`, include: ['customMetadata'] })
  const keys = (listed.objects || []).map((o) => o.key).sort()
  for (const key of keys.slice(0, Math.max(0, keys.length - ROLLBACK_KEEP))) await env.FILES.delete(key)
  return { id, kind, label, by, at }
}

async function saveContentCopy(env: Env, circleId: string, label: string, by: string) {
  const parts = await env.DB.batch([
    env.DB.prepare('SELECT * FROM messages WHERE circle_id = ? ORDER BY seq ASC LIMIT 1001').bind(circleId),
    env.DB.prepare('SELECT * FROM moments WHERE circle_id = ? ORDER BY created_at ASC LIMIT 201').bind(circleId),
  ])
  const messages = resultRows<any>(parts[0])
  const moments = resultRows<any>(parts[1])
  if (messages.length > 1000 || moments.length > 200) return null
  return saveRollback(env, circleId, 'content', label, by, { messages, moments })
}

async function listRollbacks(env: Env, circleId: string) {
  const listed = await env.FILES.list({ prefix: `b/${circleId}/`, include: ['customMetadata'] })
  return (listed.objects || [])
    .map((o) => {
      const m = o.customMetadata || {}
      return { id: m.id || '', kind: m.kind || '', label: m.label || '', by: m.by || '', at: Number(m.at || 0) }
    })
    .filter((c) => ROLLBACK_ID.test(c.id))
    .sort((a, b) => b.at - a.at)
}

async function restoreContent(env: Env, circleId: string, data: any) {
  const content = backupContent(data)
  return content ? writeContent(env, circleId, content) : false
}

async function api(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const path = url.pathname
  const method = req.method
  const origin = siteOrigin(req, env)

  if (method === 'GET' && path === '/api/health') {
    return json({ ok: true, service: 'orbit', version: __APP_VERSION__, build: __BUILD_HASH__, time: Date.now() })
  }

  if (method === 'GET' && path === '/api/config') {
    return json(publicConfig(env))
  }

  /* ---- signed media (no bearer token: the URL is the capability) ---- */
  if (method === 'GET' && path.startsWith('/api/m/')) {
    const key = path.slice('/api/m/'.length)
    const exp = Number(url.searchParams.get('e') || 0)
    const sig = url.searchParams.get('s') || ''
    const checked = await checkMedia(env, origin, key, exp, sig)
    if (checked) return checked

    const range = req.headers.get('range')
    let object: R2ObjectBody | null
    try {
      object = await env.FILES.get(key, range ? { range: req.headers } : undefined)
    } catch {
      return fail('not_found', 404)
    }
    if (!object) return fail('not_found', 404)

    const headers = new Headers()
    headers.set('content-type', object.httpMetadata?.contentType || 'application/octet-stream')
    headers.set('cache-control', 'private, max-age=604800, immutable')
    headers.set('accept-ranges', 'bytes')
    headers.set('x-content-type-options', 'nosniff')
    if (range && object.range) {
      const start = object.range.offset
      const length = object.range.length
      headers.set('content-range', `bytes ${start}-${start + length - 1}/${object.size}`)
      headers.set('content-length', String(length))
      return new Response(object.body, { status: 206, headers })
    }
    headers.set('content-length', String(object.size))
    return new Response(object.body, { status: 200, headers })
  }

  /* ---- signed, server-generated thumbnails (same capability as media) ---- */
  if (method === 'GET' && path.startsWith('/api/t/')) {
    const key = path.slice('/api/t/'.length)
    const exp = Number(url.searchParams.get('e') || 0)
    const sig = url.searchParams.get('s') || ''
    const checked = await checkMedia(env, origin, key, exp, sig)
    if (checked) return checked

    const requested = Number(url.searchParams.get('w') || 0)
    const width = THUMB_WIDTHS.find((w) => w === requested)
    if (!width) return fail('invalid_width', 400)

    // New uploads already have every size. An older photo generates them on
    // its first view, so every photo in the stream can use the small source.
    const cached = await env.FILES.get(thumbKey(key, width))
    if (cached) return thumbResponse(cached, 'cached', width)

    const full = await env.FILES.get(key)
    if (!full) return fail('not_found', 404)
    const bytes = new Uint8Array(await full.arrayBuffer())
    const thumbs = makeThumbnails(bytes)
    if (thumbs) {
      // Serving the thumbnail matters more than caching it; a failed write
      // still lets this view succeed, and the next request retries.
      try {
        await storeThumbs(env.FILES, key, thumbs)
      } catch {
        /* serve from memory */
      }
      const data = thumbs.get(width)
      if (data) {
        return new Response(thumbBody(data), {
          status: 200,
          headers: thumbHeaders('image/jpeg', data.byteLength, 'generated', width),
        })
      }
    }

    // Small or undecodable sources (a tiny PNG, AVIF, HEIC) keep working by
    // falling back to the full image already read above, rather than a second
    // R2 fetch for the same bytes.
    return new Response(thumbBody(bytes), {
      status: 200,
      headers: thumbHeaders(full.httpMetadata?.contentType || 'image/jpeg', bytes.byteLength, 'original', width),
    })
  }

  /* ---- creating and joining a circle (no session yet) ---- */
  if (method === 'POST' && path === '/api/circle') {
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const ip = await sha256hex(`ip:${clientIp(req)}:${origin}`)
    if (!(await allow(env, `new:${ip}`, 8, 3600_000))) return fail('rate_limited', 429)

    const body = (await req.json().catch(() => null)) as any
    const name = cleanName(body?.name)
    const circleName = cleanCircleName(body?.circleName)
    if (!name) return fail('invalid_name')
    if (!circleName) return fail('invalid_circle_name')

    const circleId = `c_${hex(rand(9))}`
    let code = newCode()
    for (let i = 0; i < 4; i++) {
      const clash = await env.DB.prepare('SELECT id FROM circles WHERE code = ?').bind(code).first()
      if (!clash) break
      code = newCode()
    }
    const memberId = `u_${hex(rand(9))}`
    const auth = await issueAuth()
    const now = Date.now()
    const label = cleanDeviceLabel(body?.device)
    const client = cleanClient(body?.client)

    await env.DB.batch([
      env.DB.prepare('INSERT INTO circles (id, code, name, created_at) VALUES (?, ?, ?, ?)').bind(
        circleId,
        code,
        circleName,
        now,
      ),
      ...memberRows(env, { id: memberId, circleId, name, hue: HUES[0], now, auth, label, client }),
      env.DB.prepare(
        'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)',
      ).bind(`s_${hex(rand(8))}`, circleId, memberId, 'system', `${name} started the orbit`, now),
    ])

    const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(memberId).first<MemberRow>()
    return withCookie(
      json({
        token: auth.token,
        signInKey: auth.signInKey,
        me: selfOut(member!),
        circle: { id: circleId, name: circleName, code, createdAt: now },
        members: [memberOut(member!)],
        reserved: [],
      }),
      sessionCookie(req, env, auth.token, 31536000),
    )
  }

  if (method === 'POST' && path === '/api/join') {
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const ip = await sha256hex(`ip:${clientIp(req)}:${origin}`)
    if (!(await allow(env, `join:${ip}`, 12, 600_000))) return fail('rate_limited', 429)

    const body = (await req.json().catch(() => null)) as any
    const name = cleanName(body?.name)
    const rawInvite = typeof body?.invite === 'string' ? body.invite.trim() : ''
    const usingInvite = rawInvite.length > 0
    const code = usingInvite ? '' : normaliseCode(body?.code)
    if (!name) return fail('invalid_name')
    if (usingInvite) {
      if (rawInvite.length < 20 || rawInvite.length > 128) return fail('invalid_invite', 404)
    } else if (code.length !== 7) {
      return fail('invalid_code')
    }

    const now = Date.now()
    const cutoff = now - RESERVE_TTL
    let circle: { id: string; code: string; name: string; created_at: number } | null = null
    let inviteHash = ''
    let inviteOneTime = false
    if (usingInvite) {
      inviteHash = await sha256hex(`orbit-invite:${rawInvite}`)
      const invite = await env.DB.prepare('SELECT * FROM invites WHERE token_hash = ?')
        .bind(inviteHash)
        .first<InviteRow>()
      if (!invite || Number(invite.expires_at) <= now || (invite.one_time && invite.used_at)) {
        return fail('invalid_invite', 404)
      }
      inviteOneTime = !!invite.one_time
      circle = await env.DB.prepare('SELECT id, code, name, created_at FROM circles WHERE id = ?')
        .bind(invite.circle_id)
        .first<{ id: string; code: string; name: string; created_at: number }>()
      if (!circle) return fail('invalid_invite', 404)
    } else {
      circle = await env.DB.prepare('SELECT id, code, name, created_at FROM circles WHERE code = ?')
        .bind(code)
        .first<{ id: string; code: string; name: string; created_at: number }>()
      if (!circle) return fail('invalid_code', 404)
    }

    const memberId = `u_${hex(rand(9))}`
    const auth = await issueAuth()
    const systemId = `s_${hex(rand(8))}`
    const circleId = circle.id
    const label = cleanDeviceLabel(body?.device)
    const client = cleanClient(body?.client)
    // Expired seats go first in the same batch, so the guards below count only
    // active members and still-valid reserved seats (reserved seats count
    // toward the six seats during their 30 days).
    const from = 'FROM members WHERE circle_id = ? AND (removed_at IS NULL OR removed_at > ?)'
    const seatFree = `(SELECT COUNT(*) ${from}) < ?`
    const nameFree =
      'NOT EXISTS (SELECT 1 FROM members WHERE circle_id = ? AND lower(name) = lower(?) AND (removed_at IS NULL OR removed_at > ?))'
    const statements: D1PreparedStatement[] = [
      env.DB.prepare('DELETE FROM members WHERE circle_id = ? AND removed_at IS NOT NULL AND removed_at <= ?').bind(circleId, cutoff),
    ]
    // One guarded D1 batch owns the whole join: the one-time claim, the seat
    // and name checks, the member row, its session and the system line commit
    // together. A refused or racing join cannot burn a link or take a seventh
    // seat. The claim carries the same seat/name guards, so a full circle or
    // taken name leaves a one-time link unused for a later attempt.
    if (usingInvite && inviteOneTime) {
      statements.push(
        env.DB.prepare(
          `UPDATE invites SET used_at = ?, used_by = ?
           WHERE token_hash = ? AND one_time = 1 AND used_at IS NULL AND expires_at > ?
             AND ${seatFree} AND ${nameFree}`,
        ).bind(now, memberId, inviteHash, now, circleId, cutoff, CAPACITY, circleId, name, cutoff),
      )
    }
    const memberAt = statements.length
    const memberGuard = usingInvite
      ? inviteOneTime
        ? 'AND EXISTS (SELECT 1 FROM invites WHERE token_hash = ? AND used_at = ? AND used_by = ? AND expires_at > ?)'
        : 'AND EXISTS (SELECT 1 FROM invites WHERE token_hash = ? AND one_time = 0 AND expires_at > ?)'
      : ''
    statements.push(
      env.DB.prepare(
        `INSERT INTO members (id, circle_id, name, hue, token_hash, created_at, last_read_seq, recovery_hash) SELECT ?, ?, ?, CASE (SELECT COUNT(*) ${from}) WHEN 0 THEN ${HUES[0]} WHEN 1 THEN ${HUES[1]} WHEN 2 THEN ${HUES[2]} WHEN 3 THEN ${HUES[3]} WHEN 4 THEN ${HUES[4]} ELSE ${HUES[5]} END, ?, ?, 0, ? WHERE EXISTS (SELECT 1 FROM circles WHERE id = ?) AND ${seatFree} AND ${nameFree} ${memberGuard}`,
      ).bind(
        memberId,
        circleId,
        name,
        circleId,
        cutoff,
        auth.anchor,
        now,
        auth.keyHash,
        circleId,
        circleId,
        cutoff,
        CAPACITY,
        circleId,
        name,
        cutoff,
        ...(usingInvite ? (inviteOneTime ? [inviteHash, now, memberId, now] : [inviteHash, now]) : []),
      ),
    )
    const msgAt = statements.length
    statements.push(
      env.DB.prepare(
        `INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at)
         SELECT ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE circle_id = ?), ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM members WHERE id = ?) RETURNING *`,
      ).bind(systemId, circleId, circleId, memberId, 'system', `${name} joined the orbit`, now, memberId),
    )
    statements.push(
      sessionInsert(env, { tokenHash: auth.tokenHash, memberId, now, label, client }, {
        sql: 'EXISTS (SELECT 1 FROM members WHERE id = ?)',
        params: [memberId],
      }),
    )
    const activeAt = statements.length
    statements.push(
      env.DB.prepare('SELECT * FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC').bind(circleId),
    )
    const reservedAt = statements.length
    statements.push(env.DB.prepare(RESERVED_SQL).bind(circleId, cutoff))

    const parts = await env.DB.batch(statements)
    if ((parts[memberAt].meta?.changes || 0) !== 1) {
      // Explain why nothing was written without letting a bad invite probe
      // whether a circle code exists. A link still unused after a refusal was
      // blocked by a full circle or a taken name, not by the link itself.
      if (usingInvite) {
        const freshInvite = await env.DB.prepare('SELECT * FROM invites WHERE token_hash = ?')
          .bind(inviteHash)
          .first<InviteRow>()
        if (!freshInvite || Number(freshInvite.expires_at) <= now) return fail('invalid_invite', 404)
        if (inviteOneTime && freshInvite.used_at != null && freshInvite.used_by !== memberId) {
          return fail('invalid_invite', 404)
        }
      }
      const freshCircle = await env.DB.prepare('SELECT id FROM circles WHERE id = ?').bind(circleId).first()
      if (!freshCircle) return fail(usingInvite ? 'invalid_invite' : 'invalid_code', 404)
      const seated = await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(circleId, cutoff).first<{ n: number }>()
      if (Number(seated?.n || 0) >= CAPACITY) return fail('circle_full', 409)
      const taken = await env.DB.prepare(
        'SELECT 1 AS ok FROM members WHERE circle_id = ? AND lower(name) = lower(?) AND (removed_at IS NULL OR removed_at > ?) LIMIT 1',
      )
        .bind(circleId, name, cutoff)
        .first()
      if (taken) return fail('name_taken', 409)
      if (usingInvite) return fail('invalid_invite', 404)
      throw new Error('join insert failed')
    }
    const active = resultRows<MemberRow>(parts[activeAt])
    const member = active.find((m) => m.id === memberId)
    if (!member)       throw new Error('join member missing')
    const joined = resultRows<MessageRow>(parts[msgAt])[0] || null
    const joinEvents: Array<{ event: string; data: unknown }> = [
      { event: 'member', data: { action: 'join', member: memberEvent(member) } },
    ]
    if (joined) joinEvents.push({ event: 'msg', data: { message: await messageOut(env, origin, joined) } })
    publishAll(env, ctx, circleId, joinEvents)

    return withCookie(
      json({
        token: auth.token,
        signInKey: auth.signInKey,
        me: selfOut(member),
        circle: circleOut(circle),
        members: withPlaces(member, active),
        reserved: reservedOut(resultRows<ReservedRow>(parts[reservedAt])),
      }),
      sessionCookie(req, env, auth.token, 31536000),
    )
  }

  if (method === 'POST' && path === '/api/signin') {
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const ip = await sha256hex(`ip:${clientIp(req)}:${origin}`)
    if (!(await allow(env, `signin:${ip}`, 20, 600_000))) return fail('rate_limited', 429)

    const body = (await req.json().catch(() => null)) as any
    const key = normaliseSignInKey(body?.key)
    if (key.length !== SIGN_IN_KEY_LENGTH) return fail('invalid_key', 401)
    const found = await env.DB.prepare('SELECT * FROM members WHERE recovery_hash = ?')
      .bind(await signInKeyHash(key))
      .first<MemberRow>()
    if (!found || found.removed_at) return fail('invalid_key', 401)
    const joinedCircle = await loadCircle(env, found.circle_id)
    if (!joinedCircle) return fail('invalid_key', 401)

    const token = b64u(rand(32))
    const now = Date.now()
    await sessionInsert(env, {
      tokenHash: await sha256hex(token),
      memberId: found.id,
      now,
      label: cleanDeviceLabel(body?.device),
      client: cleanClient(body?.client),
    }).run()
    const everyone = await loadMembers(env, joinedCircle.id)

    return withCookie(
      json({
        token,
        me: selfOut(found),
        circle: circleOut(joinedCircle),
        members: withPlaces(found, everyone),
        reserved: await loadReserved(env, joinedCircle.id),
      }),
      sessionCookie(req, env, token, 31536000),
    )
  }

  // A one-time link brings a removed member back with the same id, name and
  // seat. The token is stored hashed, works once, and expires with the seat.
  if (method === 'POST' && path === '/api/rejoin') {
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const ip = await sha256hex(`ip:${clientIp(req)}:${origin}`)
    if (!(await allow(env, `rejoin:${ip}`, 20, 600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const raw = typeof body?.token === 'string' ? body.token.trim() : ''
    if (raw.length < 20 || raw.length > 128) return fail('invalid_rejoin', 404)
    const rejoinHash = await sha256hex(`orbit-rejoin:${raw}`)
    const now = Date.now()
    const cutoff = now - RESERVE_TTL
    // Lookup, expired-seat cleanup and the one-time link claim share one D1
    // batch. The UPDATE guard keeps an expired or missing circle from consuming
    // a link that must still fail, and exactly one racing request can win.
    const first = await env.DB.batch([
      env.DB.prepare('SELECT * FROM members WHERE rejoin_hash = ?').bind(rejoinHash),
      env.DB.prepare('SELECT c.* FROM circles c JOIN members m ON m.circle_id = c.id WHERE m.rejoin_hash = ?').bind(rejoinHash),
      env.DB.prepare('DELETE FROM members WHERE rejoin_hash = ? AND removed_at IS NOT NULL AND removed_at <= ?').bind(rejoinHash, cutoff),
      env.DB.prepare(
        `UPDATE members SET rejoin_hash = NULL
         WHERE rejoin_hash = ? AND removed_at IS NOT NULL AND removed_at > ?
           AND EXISTS (SELECT 1 FROM circles c WHERE c.id = members.circle_id)`,
      ).bind(rejoinHash, cutoff),
    ])
    const found = resultRows<MemberRow>(first[0])[0]
    const joinedCircle = resultRows<{
      id: string
      code: string
      name: string
      created_at: number
      rt_room?: string | null
    }>(first[1])[0]
    if (!found || !found.removed_at || found.removed_at <= cutoff || !joinedCircle) return fail('invalid_rejoin', 404)
    if ((first[3].meta?.changes || 0) !== 1) return fail('invalid_rejoin', 404)
    const fresh = await issueAuth()
    const systemId = `s_${hex(rand(8))}`
    const label = cleanDeviceLabel(body?.device)
    const client = cleanClient(body?.client)
    // Restore the seat, add the session and write the system line in one
    // batch, then read the active list and reserved seats from its last two
    // statements. The RETURNING row removes the extra system-message SELECT.
    const write = await env.DB.batch([
      env.DB.prepare(
        'UPDATE members SET removed_at = NULL, removed_by = NULL, rejoin_hash = NULL, recovery_hash = ?, token_hash = ? WHERE id = ? AND removed_at IS NOT NULL',
      ).bind(fresh.keyHash, fresh.anchor, found.id),
      sessionInsert(env, { tokenHash: fresh.tokenHash, memberId: found.id, now, label, client }),
      env.DB.prepare(
        'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ? FROM messages WHERE circle_id = ? RETURNING *',
      ).bind(systemId, joinedCircle.id, found.id, 'system', `${found.name} is back in the orbit`, now, joinedCircle.id),
      env.DB.prepare('SELECT * FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC').bind(joinedCircle.id),
      env.DB.prepare(RESERVED_SQL).bind(joinedCircle.id, cutoff),
    ])
    const active = resultRows<MemberRow>(write[3])
    const updated = active.find((m) => m.id === found.id) || null
    if ((write[0].meta?.changes || 0) !== 1 || !updated) {
      // A release or circle delete raced the claim: undo the session and line.
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(fresh.tokenHash),
        env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(systemId),
      ])
      return fail('invalid_rejoin', 404)
    }
    const joined = resultRows<MessageRow>(write[2])[0] || null
    const joinEvents: Array<{ event: string; data: unknown }> = [
      { event: 'member', data: { action: 'join', member: memberEvent(updated) } },
    ]
    if (joined) joinEvents.push({ event: 'msg', data: { message: await messageOut(env, origin, joined) } })
    publishAll(env, ctx, joinedCircle.id, joinEvents)
    return withCookie(
      json({
        token: fresh.token,
        signInKey: fresh.signInKey,
        me: selfOut(updated),
        circle: {
          id: joinedCircle.id,
          name: joinedCircle.name,
          code: joinedCircle.code,
          createdAt: joinedCircle.created_at,
        },
        members: withPlaces(updated, active),
        reserved: reservedOut(resultRows<ReservedRow>(write[4])),
      }),
      sessionCookie(req, env, fresh.token, 31536000),
    )
  }

  /* ---- batched session routes ---- */
  // The hottest routes fold auth, the rate limit and their own query into one
  // D1 batch (one round trip). A guarded write checks the counter before the
  // batch's rate-limit statement changes it, so a denied request writes nothing.

  if (path === '/api/me' && method === 'GET') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    const parts = await env.DB.batch([
      env.DB.prepare(AUTH_SQL).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NULL ORDER BY created_at ASC`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT id, name, hue, removed_at FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NOT NULL AND removed_at > ? ORDER BY removed_at ASC, created_at ASC`,
      ).bind(ref.hash, Date.now() - RESERVE_TTL),
    ])
    const session = resolveAuth(env, ctx, ref, parts[0])
    if (!session) return fail('unauthorized', 401)
    const { member, circle } = session
    return json({
      me: selfOut(member),
      circle: circleOut(circle),
      members: withPlaces(member, resultRows<MemberRow>(parts[1])),
      reserved: reservedOut(resultRows<ReservedRow>(parts[2])),
    })
  }

  if (path === '/api/boot' && method === 'GET') {
    const started = performance.now()
    const raw = url.searchParams.get('limit')
    const asked = raw === null || raw.trim() === '' ? NaN : Number(raw)
    const limit = Number.isFinite(asked) ? Math.min(120, Math.max(10, Math.trunc(asked))) : 60
    const now = Date.now()
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    const generation = bootGeneration
    const cacheable = limit === BOOT_CACHEABLE_LIMIT
    if (cacheable) {
      const hit = await readBootCache(ref.hash, limit, origin)
      if (hit) return bootJson(hit, 'hit', started, 0)
    }
    // A cache hit needs neither the schema check nor D1. On a miss, make sure
    // the schema is ready first (a fresh database still migrates before use).
    await boot(env, ctx)
    const dbStart = performance.now()
    // Counts, spark ids and the random old-memory pick are not needed to paint
    // the room. Start them beside the core batch so a slow extras query can
    // return a fast partial instead of holding the whole first screen.
    const extrasPromise = env.DB.batch([
      env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN kind != 'system' THEN 1 ELSE 0 END), 0) AS messages,
           COALESCE(SUM(CASE WHEN kind = 'photo' THEN 1 ELSE 0 END), 0) AS photos
         FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND deleted = 0`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT id, created_at FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND kind = 'spark' AND deleted = 0 ORDER BY created_at DESC LIMIT 20`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND deleted = 0 AND kind IN ('text','pulse','spark') AND created_at < ? ORDER BY RANDOM() LIMIT 6`,
      ).bind(ref.hash, now - 3 * 86400000),
    ]).catch((e) => {
      console.error('orbit boot extras error', e)
      return null
    })
    const core = await env.DB.batch([
      env.DB.prepare(AUTH_SQL).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NULL ORDER BY created_at ASC`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} ORDER BY seq DESC LIMIT ?`,
      ).bind(ref.hash, limit),
      env.DB.prepare(
        `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND pinned = 1 AND deleted = 0 LIMIT 1`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM moments WHERE circle_id = ${CIRCLE_BY_SESSION} AND done = 0 ORDER BY at IS NULL, at ASC, created_at ASC LIMIT 40`,
      ).bind(ref.hash),
      env.DB.prepare(
        `SELECT id, name, hue, removed_at FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NOT NULL AND removed_at > ? ORDER BY removed_at ASC, created_at ASC`,
      ).bind(ref.hash, now - RESERVE_TTL),
    ])
    const session = resolveAuth(env, ctx, ref, core[0])
    if (!session) return fail('unauthorized', 401)
    const { member, circle } = session
    const rows = resultRows<MessageRow>(core[2]).slice().reverse().filter(isOpenMsg)
    const pinnedRow = resultRows<MessageRow>(core[3])[0]
    const base = {
      me: selfOut(member),
      circle: circleOut(circle),
      members: withPlaces(member, resultRows<MemberRow>(core[1])),
      messages: await Promise.all(rows.map((r) => messageOut(env, origin, r))),
      pinned: pinnedRow ? await messageOut(env, origin, pinnedRow) : null,
      moments: resultRows<any>(core[4]).map((m) => ({
        id: m.id,
        title: m.title,
        at: m.at,
        kind: m.kind,
        createdBy: m.created_by,
        createdAt: m.created_at,
      })),
      reserved: reservedOut(resultRows<ReservedRow>(core[5])),
      config: publicConfig(env),
    }
    const extras = await Promise.race([
      extrasPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), BOOT_EXTRAS_GRACE_MS)),
    ])
    const fullFrom = async (parts: D1Result[]) => {
      const countRow = (resultRows<Record<string, unknown>>(parts[0])[0] || {}) as Record<string, unknown>
      return JSON.stringify({
        ...base,
        counts: { messages: Number(countRow.messages) || 0, photos: Number(countRow.photos) || 0 },
        sparks: resultRows<{ id: string; created_at: number }>(parts[1]).map((r) => ({ id: r.id, createdAt: r.created_at })),
        memories: await Promise.all(resultRows<MessageRow>(parts[2]).map((r) => messageOut(env, origin, r))),
      })
    }
    if (!extras) {
      const partial = JSON.stringify({
        ...base,
        counts: { messages: 0, photos: 0 },
        sparks: [],
        memories: [],
        partial: true,
      })
      if (cacheable) {
        ctx.waitUntil(
          extrasPromise
            .then(async (done) => {
              if (done) await writeBootCache(ref.hash, limit, origin, generation, await fullFrom(done))
            })
            .catch(() => undefined),
        )
      }
      return bootJson(partial, 'partial', started, performance.now() - dbStart)
    }
    const body = await fullFrom(extras)
    if (cacheable) await writeBootCache(ref.hash, limit, origin, generation, body)
    return bootJson(body, 'full', started, performance.now() - dbStart)
  }

  if (path === '/api/messages' && method === 'GET') {
    const raw = url.searchParams.get('limit')
    const asked = raw === null || raw.trim() === '' ? NaN : Number(raw)
    const limit = Number.isFinite(asked) ? Math.min(Math.max(Math.trunc(asked), 1), 200) : 60
    const before = Number(url.searchParams.get('before') || 0)
    const after = Number(url.searchParams.get('after') || 0)
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    const page =
      after > 0
        ? env.DB.prepare(
            `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND seq > ? ORDER BY seq ASC LIMIT ?`,
          ).bind(ref.hash, after, 200)
        : before > 0
          ? env.DB.prepare(
              `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND seq < ? ORDER BY seq DESC LIMIT ?`,
            ).bind(ref.hash, before, limit)
          : env.DB.prepare(
              `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} ORDER BY seq DESC LIMIT ?`,
            ).bind(ref.hash, limit)
    const parts = await env.DB.batch([
      env.DB.prepare(AUTH_SQL).bind(ref.hash),
      page,
      env.DB.prepare(
        `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND pinned = 1 AND deleted = 0 LIMIT 1`,
      ).bind(ref.hash),
    ])
    const session = resolveAuth(env, ctx, ref, parts[0])
    if (!session) return fail('unauthorized', 401)
    const { member } = session
    let rows = resultRows<MessageRow>(parts[1]).filter(isOpenMsg)
    if (after <= 0) rows = rows.slice().reverse()
    const pinnedRow = resultRows<MessageRow>(parts[2])[0]
    return json({
      messages: await Promise.all(rows.map((r) => messageOut(env, origin, r))),
      pinned: pinnedRow ? await messageOut(env, origin, pinnedRow) : null,
      me: selfOut(member),
    })
  }

  if (path === '/api/moments' && method === 'GET') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    const parts = await env.DB.batch([
      env.DB.prepare(AUTH_SQL).bind(ref.hash),
      env.DB.prepare(
        `SELECT * FROM moments WHERE circle_id = ${CIRCLE_BY_SESSION} AND done = 0 ORDER BY at IS NULL, at ASC, created_at ASC LIMIT 40`,
      ).bind(ref.hash),
    ])
    const session = resolveAuth(env, ctx, ref, parts[0])
    if (!session) return fail('unauthorized', 401)
    return json({
      moments: resultRows<any>(parts[1]).map((m) => ({
        id: m.id,
        title: m.title,
        at: m.at,
        kind: m.kind,
        createdBy: m.created_by,
        createdAt: m.created_at,
      })),
    })
  }

  if (path === '/api/messages' && method === 'POST') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const kind = String(body?.kind || 'text')
    const clientId = typeof body?.clientId === 'string' ? body.clientId.slice(0, 48) : null
    const mediaKey = typeof body?.mediaKey === 'string' ? body.mediaKey : null
    let text = typeof body?.body === 'string' ? body.body.trim() : ''
    let invalid: string | null = null
    if (!KINDS.has(kind) || kind === 'system') invalid = 'invalid_kind'
    let metaObj: Record<string, any> = {}
    let meta = '{}'
    let targetId: string | null = null
    if (!invalid) {
      if ((kind === 'text' || kind === 'spark') && !text) invalid = 'empty'
      if (!invalid && text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT)
      if (!invalid && (kind === 'voice' || kind === 'photo') && !mediaKey) invalid = 'media_required'
      if (!invalid) {
        if (kind === 'pulse') text = text.slice(0, 40)
        metaObj = body?.meta && typeof body.meta === 'object' ? JSON.parse(JSON.stringify(body.meta)) : {}
        if ((kind === 'ask' || kind === 'spark') && metaObj.to) targetId = String(metaObj.to)
        meta = JSON.stringify(metaObj).slice(0, 2000)
      }
    }
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const allowStmt = allowBySessionStmt(env, ref.hash, 'msg:', 120, 60_000, now)
    const roomAllowStmt = allowByCircleStmt(env, ref.hash, 'roommsg:', 300, 60_000, now)
    if (invalid) {
      const parts = await env.DB.batch([env.DB.prepare(AUTH_SQL).bind(ref.hash), allowStmt, roomAllowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 120)
      if (!outcome.ok) return outcome.response
      const roomRow = resultRows<{ n: number }>(parts[2])[0]
      if (!roomRow || roomRow.n > 300) return fail('rate_limited', 429)
      return fail(invalid)
    }
    const id = `m_${hex(rand(9))}`
    const binds: unknown[] = [id, kind, text || null, mediaKey, meta, clientId, now, ref.hash, cutoff]
    const conditions = [
      "NOT EXISTS (SELECT 1 FROM attempts WHERE k = ? || m.id AND reset_at > ? AND n >= ?)",
      "NOT EXISTS (SELECT 1 FROM attempts WHERE k = ? || m.circle_id AND reset_at > ? AND n >= ?)",
    ]
    binds.push('msg:', now, 120, 'roommsg:', now, 300)
    if (clientId) {
      conditions.push('NOT EXISTS (SELECT 1 FROM messages WHERE circle_id = m.circle_id AND client_id = ?)')
      binds.push(clientId)
    }
    if (mediaKey) {
      conditions.push("substr(?, 1, length(m.circle_id) + 3) = 'm/' || m.circle_id || '/'")
      binds.push(mediaKey)
    }
    if (targetId) {
      conditions.push('EXISTS (SELECT 1 FROM members WHERE id = ? AND circle_id = m.circle_id AND removed_at IS NULL)')
      binds.push(targetId)
    }
    const insert = env.DB.prepare(
      `INSERT INTO messages (id, circle_id, seq, member_id, kind, body, media_key, meta, client_id, created_at) SELECT ?, m.circle_id, (SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE circle_id = m.circle_id), m.id, ?, ?, ?, ?, ?, ? FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL AND ${conditions.join(' AND ')} RETURNING *`,
    ).bind(...binds)
    let parts: D1Result[]
    try {
      parts = await env.DB.batch([env.DB.prepare(AUTH_SQL).bind(ref.hash), insert, allowStmt, roomAllowStmt])
    } catch (e) {
      if (clientId) {
        const existing = await env.DB.prepare(
          `SELECT * FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND client_id = ?`,
        )
          .bind(ref.hash, clientId)
          .first<MessageRow>()
        if (existing) return json({ message: await messageOut(env, origin, existing) })
      }
      throw e
    }
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 120)
    if (!outcome.ok) return outcome.response
    const roomRow = resultRows<{ n: number }>(parts[3])[0]
    if (!roomRow || roomRow.n > 300) return fail('rate_limited', 429)
    const { member, circle } = outcome.session
    let row: MessageRow | null = resultRows<MessageRow>(parts[1])[0] || null
    if (!row) {
      if (mediaKey && !mediaKey.startsWith(`m/${circle.id}/`)) return fail('invalid_media')
      if (targetId) {
        const target = await env.DB.prepare(
          'SELECT id FROM members WHERE id = ? AND circle_id = ? AND removed_at IS NULL',
        )
          .bind(targetId, circle.id)
          .first()
        if (!target) return fail('invalid_target')
      }
      if (clientId) {
        const existing = await env.DB.prepare(
          'SELECT * FROM messages WHERE circle_id = ? AND client_id = ?',
        )
          .bind(circle.id, clientId)
          .first<MessageRow>()
        if (existing) return json({ message: await messageOut(env, origin, existing) })
      }
      row = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first<MessageRow>()
    }
    if (!row)       throw new Error('message insert failed')
    const out = await messageOut(env, origin, row)
    publish(env, ctx, circle.id, 'msg', { message: out })
    ctx.waitUntil(
      (async () => {
        try {
          await env.DB.prepare('UPDATE members SET last_read_seq = ? WHERE id = ? AND last_read_seq < ?')
            .bind(out.seq, member.id, out.seq)
            .run()
        } catch {
          /* the sender reads it locally anyway */
        }
        await fanoutPush(env, ctx, circle.id, member.id, out, member.name)
      })(),
    )
    return json({ message: out })
  }

  if (path === '/api/state' && method === 'POST') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const state = body?.state === null ? null : String(body?.state || '')
    const valid = state === null || STATES.has(state)
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'state:', 30, 600_000, now)
    if (!valid) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 30)
      if (!outcome.ok) return outcome.response
      return fail('invalid_state')
    }
    const update = env.DB.prepare(
      `UPDATE members SET state = ?, state_at = ?
       WHERE id = ${MEMBER_BY_SESSION}
         AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'state:' || members.id AND reset_at > ? AND n >= ?)`,
    ).bind(state, now, ref.hash, cutoff, now, 30)
    const freshStmt = env.DB.prepare(`SELECT * FROM members WHERE id = ${MEMBER_BY_SESSION}`).bind(ref.hash, cutoff)
    const parts = await env.DB.batch([authStmt, update, allowStmt, freshStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 30)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const fresh = resultRows<MemberRow>(parts[3])[0] || member
    publish(env, ctx, circle.id, 'member', { action: 'state', member: memberEvent(fresh) })
    return json({ me: selfOut(fresh) })
  }

  if (path === '/api/read' && method === 'POST') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const seq = Number(body?.seq || 0)
    const valid = Number.isFinite(seq) && seq > 0
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'read:', 240, 600_000, now)
    if (!valid) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 240)
      if (!outcome.ok) return outcome.response
      return fail('invalid_seq')
    }
    const update = env.DB.prepare(
      `UPDATE members SET last_read_seq = ?
       WHERE id = ${MEMBER_BY_SESSION} AND last_read_seq < ?
         AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'read:' || members.id AND reset_at > ? AND n >= ?)`,
    ).bind(seq, ref.hash, cutoff, seq, now, 240)
    const parts = await env.DB.batch([authStmt, update, allowStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 240)
    if (!outcome.ok) return outcome.response
    publish(env, ctx, outcome.session.circle.id, 'read', { memberId: outcome.session.member.id, seq })
    return json({ ok: true })
  }

  if (path === '/api/place' && (method === 'POST' || method === 'DELETE')) {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    let lat = 0
    let lng = 0
    let acc = 0
    let label: string | null = null
    let valid = true
    if (method === 'POST') {
      const body = (await req.json().catch(() => null)) as any
      lat = Number(body?.lat)
      lng = Number(body?.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        valid = false
      } else {
        acc = Math.max(0, Math.min(50000, Number(body?.acc) || 0))
        label = typeof body?.label === 'string' ? body.label.trim().slice(0, 40) || null : null
      }
    }
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'place:', 180, 3_600_000, now)
    if (!valid) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 180)
      if (!outcome.ok) return outcome.response
      return fail('invalid_place')
    }
    const update =
      method === 'POST'
        ? env.DB.prepare(
            `UPDATE members SET place_lat = ?, place_lng = ?, place_acc = ?, place_at = ?, place_label = ? WHERE id = ${MEMBER_BY_SESSION} AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'place:' || members.id AND reset_at > ? AND n >= ?)`,
          ).bind(Math.round(lat * 1000) / 1000, Math.round(lng * 1000) / 1000, acc, now, label, ref.hash, cutoff, now, 180)
        : env.DB.prepare(
            `UPDATE members SET place_lat = NULL, place_lng = NULL, place_acc = NULL, place_at = NULL, place_label = NULL WHERE id = ${MEMBER_BY_SESSION} AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'place:' || members.id AND reset_at > ? AND n >= ?)`,
          ).bind(ref.hash, cutoff, now, 180)
    const freshStmt = env.DB.prepare(`SELECT * FROM members WHERE id = ${MEMBER_BY_SESSION}`).bind(ref.hash, cutoff)
    const parts = await env.DB.batch([authStmt, update, allowStmt, freshStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 180)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const fresh = resultRows<MemberRow>(parts[3])[0] || member
    publish(env, ctx, circle.id, 'member', { action: 'place', member: memberEvent(fresh) })
    return json({ me: selfOut(fresh) })
  }

  if (path === '/api/me/phone' && method === 'PATCH') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const phone = cleanPhone(body?.phone)
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'phone:', 30, 3_600_000, now)
    if (phone === null) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 30)
      if (!outcome.ok) return outcome.response
      return fail('invalid_phone')
    }
    const update = env.DB.prepare(
      `UPDATE members SET phone = ?
       WHERE id = ${MEMBER_BY_SESSION}
         AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'phone:' || members.id AND reset_at > ? AND n >= ?)`,
    ).bind(phone, ref.hash, cutoff, now, 30)
    const freshStmt = env.DB.prepare(`SELECT * FROM members WHERE id = ${MEMBER_BY_SESSION}`).bind(ref.hash, cutoff)
    const parts = await env.DB.batch([authStmt, update, allowStmt, freshStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 30)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const fresh = resultRows<MemberRow>(parts[3])[0] || member
    publish(env, ctx, circle.id, 'member', { action: 'update', member: memberEvent(fresh) })
    return json({ me: selfOut(fresh) })
  }

  if (path === '/api/me/note' && method === 'PATCH') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const note = cleanNote(body?.note)
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'note:', 30, 3_600_000, now)
    if (note === null) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 30)
      if (!outcome.ok) return outcome.response
      return fail('invalid_note')
    }
    const update = env.DB.prepare(
      `UPDATE members SET note = ?
       WHERE id = ${MEMBER_BY_SESSION}
         AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'note:' || members.id AND reset_at > ? AND n >= ?)`,
    ).bind(note, ref.hash, cutoff, now, 30)
    const freshStmt = env.DB.prepare(`SELECT * FROM members WHERE id = ${MEMBER_BY_SESSION}`).bind(ref.hash, cutoff)
    const parts = await env.DB.batch([authStmt, update, allowStmt, freshStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 30)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const fresh = resultRows<MemberRow>(parts[3])[0] || member
    publish(env, ctx, circle.id, 'member', { action: 'update', member: memberEvent(fresh) })
    return json({ me: selfOut(fresh) })
  }

  if (path === '/api/me' && method === 'PATCH') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = (await req.json().catch(() => null)) as any
    const name = cleanName(body?.name)
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'name:', 20, 3_600_000, now)
    if (!name) {
      const parts = await env.DB.batch([authStmt, allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 20)
      if (!outcome.ok) return outcome.response
      return fail('invalid_name')
    }
    const update = env.DB.prepare(
      `UPDATE members SET name = ? WHERE id = ${MEMBER_BY_SESSION} AND NOT EXISTS (SELECT 1 FROM members x WHERE x.circle_id = members.circle_id AND x.id != members.id AND lower(x.name) = lower(?) AND (x.removed_at IS NULL OR x.removed_at > ?)) AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'name:' || members.id AND reset_at > ? AND n >= ?)`,
    ).bind(name, ref.hash, cutoff, name, now - RESERVE_TTL, now, 20)
    const freshStmt = env.DB.prepare(`SELECT * FROM members WHERE id = ${MEMBER_BY_SESSION}`).bind(ref.hash, cutoff)
    const parts = await env.DB.batch([authStmt, update, allowStmt, freshStmt])
    const outcome = limitedOutcome(env, ctx, ref, parts, 2, 20)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const fresh = resultRows<MemberRow>(parts[3])[0] || member
    if (fresh.name !== name) return fail('name_taken', 409)
    publish(env, ctx, circle.id, 'member', { action: 'update', member: memberEvent(fresh) })
    return json({ me: selfOut(fresh) })
  }

  const reactMatch = path.match(/^\/api\/messages\/([A-Za-z0-9_]+)\/react$/)
  if (reactMatch && method === 'POST') {
    const id = reactMatch[1]
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const body = await readJsonLimited(req)
    const emoji = String(body?.emoji || '')
    const validEmoji = REACTIONS.has(emoji)
    const now = Date.now()
    const cutoff = now - SESSION_TTL
    // One atomic UPDATE toggles this member's reaction in place. The batch
    // still resolves auth, the message and the rate limit in one round trip;
    // the guarded UPDATE runs before the allow statement increments.
    const base = `CASE WHEN json_valid(meta) AND json_type(meta) = 'object'
      THEN CASE WHEN json_type(meta, '$.reactions') = 'object' THEN meta ELSE json_set(meta, '$.reactions', json('{}')) END
      ELSE json_set('{}', '$.reactions', json('{}')) END`
    const actor = '(SELECT member_id FROM actor)'
    const rowStmt = env.DB.prepare(
      `SELECT id, seq FROM messages WHERE id = ? AND circle_id = ${CIRCLE_BY_SESSION}`,
    ).bind(id, ref.hash)
    const allowStmt = allowBySessionStmt(env, ref.hash, 'react:', 120, 60_000, now, {
      sql: 'EXISTS (SELECT 1 FROM messages WHERE id = ? AND circle_id = m.circle_id)',
      value: id,
    })
    const parts: D1Result[] = validEmoji
      ? await env.DB.batch([
          env.DB.prepare(AUTH_SQL).bind(ref.hash),
          rowStmt,
          env.DB.prepare(
            `WITH actor AS (SELECT mem.id AS member_id, mem.circle_id AS circle_id FROM sessions s JOIN members mem ON mem.id = s.member_id WHERE s.token_hash = ? AND s.created_at >= ? AND mem.removed_at IS NULL) UPDATE messages SET meta = CASE WHEN json_extract(${base}, '$.reactions.' || ${actor}) = ? THEN json_remove(${base}, '$.reactions.' || ${actor}) ELSE json_set(${base}, '$.reactions.' || ${actor}, ?) END WHERE id = ? AND circle_id = (SELECT circle_id FROM actor) AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'react:' || ${actor} AND reset_at > ? AND n >= ?) RETURNING meta`,
          ).bind(ref.hash, cutoff, emoji, emoji, id, now, 120),
          allowStmt,
        ])
      : await env.DB.batch([env.DB.prepare(AUTH_SQL).bind(ref.hash), rowStmt, allowStmt])
    const session = resolveAuth(env, ctx, ref, parts[0])
    if (!session) return fail('unauthorized', 401)
    const row = resultRows<{ id: string; seq: number }>(parts[1])[0]
    if (!row) return fail('not_found', 404)
    const allowRow = resultRows<{ n: number }>(parts[validEmoji ? 3 : 2])[0]
    if (!allowRow || allowRow.n > 120) return fail('rate_limited', 429)
    if (!validEmoji) return fail('invalid_emoji')
    const updated = resultRows<{ meta: string }>(parts[2])[0]
    if (!updated)       throw new Error('reaction update failed')
    let meta: Record<string, any> = {}
    try {
      meta = updated.meta ? JSON.parse(updated.meta) : {}
    } catch {
      meta = { reactions: {} }
    }
    publish(env, ctx, session.circle.id, 'msg.meta', { id, meta, seq: row.seq })
    return json({ ok: true, meta })
  }

  if (path === '/api/rt/ticket' && method === 'POST') {
    const started = await startLimited(req, env, ctx, { prefix: 'rt:', max: 40, windowMs: 60_000 })
    if (!started.ok) return started.response
    const { session, ref } = started
    const deadline = Date.now() + 5000
    try {
      for (;;) {
        const now = Date.now()
        if (now > deadline) return fail('realtime_unavailable', 503)
        if (waveActive(session.circle, now)) {
          await new Promise((resolve) => setTimeout(resolve, 40))
          const fresh = await loadWaveState(env, ref.hash)
          if (!fresh) return fail('unauthorized', 401)
          applyWaveState(session.circle, fresh)
          continue
        }
        const ticketRoom = session.circle.rt_room ?? null
        const body = JSON.stringify({
          room: roomFor(session.circle),
          userId: session.member.id,
          origin,
          publish: true,
          presence: true,
          ttlSeconds: 300,
        })
        const res = await hubTicket(env, body, deadline)
        if (!res.ok) return fail('realtime_unavailable', 503)
        const ticket = (await res.json()) as { websocketUrl: string; expiresAt: number }
        // A removal can start while the hub mints the ticket. Never return a
        // ticket for a room that a removal wave is rotating away from; discard
        // it and retry against the stable room.
        const check = await env.DB.prepare('SELECT rt_room, rt_pending, rt_wave_at FROM circles WHERE id = ?')
          .bind(session.circle.id)
          .first<{ rt_room?: string | null; rt_pending?: number | null; rt_wave_at?: number | null }>()
        if (check && !waveActive(check) && (check.rt_room ?? null) === ticketRoom) {
          return json(ticket)
        }
        const fresh = await loadWaveState(env, ref.hash)
        if (!fresh) return fail('unauthorized', 401)
        applyWaveState(session.circle, fresh)
      }
    } catch {
      return fail('realtime_unavailable', 503)
    }
  }

  if (path === '/api/media' && method === 'POST') {
    const started = await startLimited(req, env, ctx, { prefix: 'up:', max: 120, windowMs: 3_600_000 })
    if (!started.ok) return started.response
    const { circle } = started.session
    const declared = Number(req.headers.get('content-length') || 0)
    if (declared > MAX_UPLOAD) return fail('too_large', 413)
    const contentType = (req.headers.get('content-type') || '').split(';')[0].trim()
    if (!MEDIA_TYPES.test(contentType)) return fail('unsupported_media', 415)
    const buf = await req.arrayBuffer()
    if (buf.byteLength === 0) return fail('empty', 400)
    if (buf.byteLength > MAX_UPLOAD) return fail('too_large', 413)
    const key = `m/${circle.id}/${hex(rand(16))}`
    await env.FILES.put(key, buf, {
      httpMetadata: { contentType, cacheControl: 'private, max-age=31536000, immutable' },
    })
    if (contentType.startsWith('image/')) {
      ctx.waitUntil(
        (async () => {
          await new Promise((resolve) => setTimeout(resolve, 0))
          try {
            const thumbs = makeThumbnails(new Uint8Array(buf))
            if (thumbs) await storeThumbs(env.FILES, key, thumbs)
          } catch {
            /* the signed thumbnail route retries on the first view */
          }
        })(),
      )
    }
    return json({ key, size: buf.byteLength })
  }

  if (path === '/api/leave' && method === 'POST') {
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    if (!sameOrigin(req, env)) return fail('origin_denied', 403)
    const now = Date.now()
    const authStmt = env.DB.prepare(AUTH_SQL).bind(ref.hash)
    const countStmt = env.DB.prepare(
      `SELECT COUNT(*) AS n FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NULL`,
    ).bind(ref.hash)
    const mediaStmt = env.DB.prepare(
      `SELECT media_key FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND media_key IS NOT NULL AND (member_id = (SELECT member_id FROM sessions WHERE token_hash = ?) OR (SELECT COUNT(*) FROM members WHERE circle_id = messages.circle_id AND removed_at IS NULL) <= 1)`,
    ).bind(ref.hash, ref.hash)
    const reactionsStmt = env.DB.prepare(
      `SELECT id, seq, meta FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION} AND member_id != (SELECT member_id FROM sessions WHERE token_hash = ?) AND meta LIKE '%"reactions"%' AND meta LIKE '%' || (SELECT member_id FROM sessions WHERE token_hash = ?) || '%'`,
    ).bind(ref.hash, ref.hash, ref.hash)
    const parts = await env.DB.batch([
      authStmt,
      allowBySessionStmt(env, ref.hash, 'leave:', 5, 3_600_000, now),
      countStmt,
      mediaStmt,
      reactionsStmt,
    ])
    const outcome = limitedOutcome(env, ctx, ref, parts, 1, 5)
    if (!outcome.ok) return outcome.response
    const { member, circle } = outcome.session
    const oldRoom = roomFor(circle)
    const nextRoom = hex(rand(12))
    const count = resultRows<{ n: number }>(parts[2])[0]
    const last = Number(count?.n || 0) <= 1
    // The query already scopes media to this member, or to the whole room for
    // the last member, so these are the keys safe to delete.
    const mediaKeys = resultRows<{ media_key: string }>(parts[3]).map((r) => r.media_key)
    const staleReactions = last
      ? []
      : stripReactionsFromRows(resultRows<{ id: string; seq: number; meta: string }>(parts[4]), member.id)
    // Member-keyed rate-limit rows go with the member (and with every member
    // when the whole circle is erased).
    const attemptIds = last
      ? (await env.DB.prepare('SELECT id FROM members WHERE circle_id = ?').bind(circle.id).all<{ id: string }>()).results?.map(
          (row) => row.id,
        ) || []
      : [member.id]
    const statements = [
      last
        ? env.DB.prepare('DELETE FROM members WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM members WHERE id = ? AND circle_id = ?').bind(member.id, circle.id),
      env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(member.id),
      ...(last
        ? []
        : [
            env.DB.prepare(
              'UPDATE circles SET rt_room = ? WHERE id = ? AND NOT (rt_pending > 0 AND (rt_wave_at IS NULL OR rt_wave_at > ?))',
            ).bind(nextRoom, circle.id, now - REMOVAL_WAVE_TTL),
          ]),
      ...(attemptIds.length
        ? [
            env.DB.prepare(
              `DELETE FROM attempts WHERE substr(k, instr(k, ':') + 1) IN (${attemptIds.map(() => '?').join(', ')})`,
            ).bind(...attemptIds),
          ]
        : []),
      last
        ? env.DB.prepare('DELETE FROM subs WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM subs WHERE member_id = ?').bind(member.id),
      // Also remove asks aimed at the leaver: otherwise the asker keeps a
      // dangling "waiting for an answer" card for someone who is gone.
      last
        ? env.DB.prepare('DELETE FROM messages WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare("DELETE FROM messages WHERE circle_id = ? AND (member_id = ? OR (kind = 'ask' AND meta LIKE ?))").bind(
            circle.id,
            member.id,
            `%"to":"${member.id}"%`,
          ),
      last
        ? env.DB.prepare('DELETE FROM moments WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM moments WHERE circle_id = ? AND created_by = ?').bind(circle.id, member.id),
      ...staleReactions.map((row) => env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ? AND circle_id = ?').bind(row.meta, row.id, circle.id)),
      ...(last
        ? [
            env.DB.prepare('DELETE FROM invites WHERE circle_id = ?').bind(circle.id),
            env.DB.prepare('DELETE FROM circles WHERE id = ?').bind(circle.id),
          ]
        : [
            // Two members leaving at the same moment can both see a count above
            // one. The sweep runs in the same batch after this member row is
            // gone, so an empty circle can never accept a join.
            env.DB.prepare(
              'DELETE FROM circles WHERE id = ? AND NOT EXISTS (SELECT 1 FROM members WHERE circle_id = ? AND removed_at IS NULL)',
            ).bind(circle.id, circle.id),
          ]),
    ]
    // Remove media before the rows: a failed R2 delete leaves the member in
    // place so the leave request can be retried. Missing keys are a no-op.
    // The last member takes every object under the circle's prefixes with it,
    // including uploads that were never attached to a message.
    if (last) {
      await deleteMediaPrefix(env, `m/${circle.id}/`)
      await deleteMediaPrefix(env, thumbCirclePrefix(circle.id))
      await deleteMediaPrefix(env, `b/${circle.id}/`)
    } else {
      await deleteMedia(env, mediaKeys)
    }
    const results = await env.DB.batch(statements)
    let circleGone = last
    if (!last) {
      circleGone = Number(results[results.length - 1]?.meta?.changes || 0) > 0
      if (circleGone) {
        // Two leavers raced: clear anything the shared circle still held,
        // including media still referenced by rows this sweep deletes.
        const leftovers = await env.DB.prepare(
          'SELECT media_key FROM messages WHERE circle_id = ? AND media_key IS NOT NULL',
        )
          .bind(circle.id)
          .all<{ media_key: string }>()
        await deleteMedia(env, (leftovers.results || []).map((r) => r.media_key))
        await deleteMediaPrefix(env, `m/${circle.id}/`)
        await deleteMediaPrefix(env, thumbCirclePrefix(circle.id))
        await deleteMediaPrefix(env, `b/${circle.id}/`)
        await env.DB.batch([
          env.DB.prepare(
            "DELETE FROM attempts WHERE substr(k, instr(k, ':') + 1) IN (SELECT id FROM members WHERE circle_id = ?)",
          ).bind(circle.id),
          env.DB.prepare('DELETE FROM attempts WHERE k = ?').bind(`roommsg:${circle.id}`),
          env.DB.prepare('DELETE FROM invites WHERE circle_id = ?').bind(circle.id),
          env.DB.prepare('DELETE FROM messages WHERE circle_id = ?').bind(circle.id),
          env.DB.prepare('DELETE FROM moments WHERE circle_id = ?').bind(circle.id),
          env.DB.prepare('DELETE FROM subs WHERE circle_id = ?').bind(circle.id),
          env.DB.prepare('DELETE FROM members WHERE circle_id = ?').bind(circle.id),
        ])
      }
    }
    if (!circleGone) {
      // A departure frame only needs an id on the other clients. It must never
      // carry the member's phone or a still-fresh place to the room.
      const leaveEvents: Array<{ event: string; data: unknown }> = [
        { event: 'member', data: { action: 'leave', member: { id: member.id, name: member.name } } },
      ]
      for (const row of staleReactions) {
        leaveEvents.push({ event: 'msg.meta', data: { id: row.id, meta: JSON.parse(row.meta), seq: row.seq } })
      }
      // Tell the old room before remaining clients reconnect. Rotating the room
      // cuts the leaver's open sockets off from every later message.
      publishRoom(env, ctx, oldRoom, leaveEvents)
    }
    return json({ ok: true })
  }

  if (path === '/api/me/delete-data' && method === 'POST') {
    const started = await startLimited(req, env, ctx, { prefix: 'wipe:', max: 3, windowMs: 3_600_000 })
    if (!started.ok) return started.response
    const { member, circle } = started.session
    const own = await env.DB.prepare(
      "SELECT id, seq, media_key, deleted FROM messages WHERE circle_id = ? AND member_id = ? AND kind != 'system'",
    )
      .bind(circle.id, member.id)
      .all<{ id: string; seq: number; media_key: string | null; deleted: number }>()
    const mediaKeys = (own.results || []).map((r) => r.media_key).filter((k): k is string => !!k)
    const momentRows = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM moments WHERE circle_id = ? AND created_by = ?',
    )
      .bind(circle.id, member.id)
      .first<{ n: number }>()
    const reactionRows = await env.DB.prepare(
      'SELECT id, seq, meta FROM messages WHERE circle_id = ? AND member_id != ? AND meta LIKE ?',
    )
      .bind(circle.id, member.id, `%${member.id}%`)
      .all<{ id: string; seq: number; meta: string }>()
    const staleReactions = stripReactionsFromRows(reactionRows.results || [], member.id)
    const saved = await saveContentCopy(env, circle.id, 'Before delete my data', member.name)
    if (!saved) return fail('backup_too_large', 413)
    // Media goes first: a failed R2 delete leaves the rows in place so the
    // person can retry the action.
    await deleteMedia(env, mediaKeys)
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE messages SET deleted = 1, body = NULL, media_key = NULL, meta = '{}', pinned = 0, edited_at = NULL WHERE circle_id = ? AND member_id = ? AND kind != 'system'",
      ).bind(circle.id, member.id),
      env.DB.prepare('DELETE FROM moments WHERE circle_id = ? AND created_by = ?').bind(circle.id, member.id),
      ...staleReactions.map((row) => env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ? AND circle_id = ?').bind(row.meta, row.id, circle.id)),
    ])
    const events: Array<{ event: string; data: unknown }> = []
    for (const row of own.results || []) {
      if (!row.deleted) events.push({ event: 'msg.del', data: { id: row.id } })
    }
    for (const row of staleReactions) {
      events.push({ event: 'msg.meta', data: { id: row.id, meta: JSON.parse(row.meta), seq: row.seq } })
    }
    if (Number(momentRows?.n || 0) > 0) events.push({ event: 'moments', data: { action: 'refresh' } })
    publishAll(env, ctx, circle.id, events)
    return json({
      ok: true,
      messages: (own.results || []).filter((r) => !r.deleted).length,
      moments: Number(momentRows?.n || 0),
      media: mediaKeys.length,
    })
  }

  /* ---- everything below needs a session ---- */
  const session = await auth(req, env)
  if (!session) return fail('unauthorized', 401)
  const { member, circle } = session

  const mutate = method !== 'GET' && method !== 'HEAD'
  if (mutate && !sameOrigin(req, env)) return fail('origin_denied', 403)

  // Device sessions (M4). Every route acts on the signed-in member's own
  // sessions only. A session id is not a credential and grants no access;
  // unknown and other-member ids both return 404.
  if (path === '/api/sessions' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT id, label, client, created_at, last_seen_at FROM sessions WHERE member_id = ?')
      .bind(member.id)
      .all<DeviceSessionRow>()
    const sessions = (rows.results || []).map((row) => sessionOut(row, session.sessionId))
    sessions.sort(bySessionOrder)
    return json({ sessions })
  }

  if (path === '/api/sessions/signout-others') {
    if (method !== 'POST') return fail('method_not_allowed', 405)
    if (!(await allow(env, `session-end-others:${member.id}`, 10, 3600_000))) return fail('rate_limited', 429)
    const tokenHash = await sha256hex(requestToken(req))
    const anchor = await sha256hex(b64u(rand(32)))
    // Subs of the ended sessions go first: once the session rows are gone
    // there is no way to tell which subscriptions they owned. The current
    // session, its subs and the sign-in key hash stay untouched.
    const parts = await env.DB.batch([
      env.DB.prepare(
        'DELETE FROM subs WHERE member_id = ? AND session_id IN (SELECT id FROM sessions WHERE member_id = ? AND token_hash != ?)',
      ).bind(member.id, member.id, tokenHash),
      env.DB.prepare(
        'UPDATE members SET token_hash = ? WHERE id = ? AND token_hash IN (SELECT token_hash FROM sessions WHERE member_id = ? AND token_hash != ?)',
      ).bind(anchor, member.id, member.id, tokenHash),
      env.DB.prepare('DELETE FROM sessions WHERE member_id = ? AND token_hash != ?').bind(member.id, tokenHash),
    ])
    return json({ ok: true, signedOut: Number(parts[2]?.meta?.changes || 0) })
  }

  const sessionPathId = path.startsWith('/api/sessions/') ? path.slice('/api/sessions/'.length) : ''
  if (sessionPathId && !sessionPathId.includes('/')) {
    if (method !== 'PATCH' && method !== 'DELETE') return fail('method_not_allowed', 405)
    const limitKey = method === 'PATCH' ? 'session-rename' : 'session-end'
    // The limit is spent before validation or any write, so a denied call
    // changes no session, subscription or sign-in key.
    if (!(await allow(env, `${limitKey}:${member.id}`, 30, 3600_000))) return fail('rate_limited', 429)
    const body = method === 'PATCH' ? ((await req.json().catch(() => null)) as any) : null
    const label = method === 'PATCH' ? validSessionLabel(body?.label) : null
    if (method === 'PATCH' && label === null) return fail('invalid_label')
    if (!SESSION_ID_RE.test(sessionPathId)) return fail('not_found', 404)
    const target = await env.DB.prepare(
      'SELECT id, token_hash, label, client, created_at, last_seen_at FROM sessions WHERE id = ? AND member_id = ?',
    )
      .bind(sessionPathId, member.id)
      .first<DeviceSessionRow & { token_hash: string }>()
    if (!target) return fail('not_found', 404)
    if (method === 'PATCH') {
      await env.DB.prepare('UPDATE sessions SET label = ? WHERE id = ? AND member_id = ?')
        .bind(label, sessionPathId, member.id)
        .run()
      return json({ ok: true, session: sessionOut({ ...target, label }, session.sessionId) })
    }
    // DELETE: remove the session and its push subscriptions; rotate the
    // legacy anchor if it still holds this session's token, as sign-out does.
    const res = json({ ok: true })
    await env.DB.batch([
      env.DB.prepare('DELETE FROM subs WHERE member_id = ? AND session_id = ?').bind(member.id, sessionPathId),
      env.DB.prepare('UPDATE members SET token_hash = ? WHERE id = ? AND token_hash = ?').bind(
        await sha256hex(b64u(rand(32))),
        member.id,
        target.token_hash,
      ),
      env.DB.prepare('DELETE FROM sessions WHERE id = ? AND member_id = ?').bind(sessionPathId, member.id),
    ])
    return target.id === session.sessionId ? withCookie(res, sessionCookie(req, env, '', 0)) : res
  }

  // Export everything this member can see as a plain zip: JSON plus the
  // original media files, not only signed links that expire.
  if (path === '/api/export' && method === 'GET') {
    if (!(await allow(env, `export:${member.id}`, 6, 3600_000))) return fail('rate_limited', 429)
    const now = Date.now()
    const parts = await env.DB.batch([
      env.DB.prepare('SELECT * FROM messages WHERE circle_id = ? AND deleted = 0 ORDER BY seq ASC').bind(circle.id),
      env.DB.prepare('SELECT * FROM moments WHERE circle_id = ? ORDER BY created_at ASC').bind(circle.id),
      env.DB.prepare('SELECT id, name, hue, created_at, removed_at FROM members WHERE circle_id = ? ORDER BY created_at ASC').bind(
        circle.id,
      ),
      env.DB.prepare('SELECT id, label, client, created_at, last_seen_at FROM sessions WHERE member_id = ?').bind(member.id),
    ])
    const rows = resultRows<MessageRow>(parts[0]).filter(isOpenMsg)
    const momentRows = resultRows<any>(parts[1])
    const memberRows = resultRows<{ id: string; name: string; hue: number; created_at: number; removed_at: number | null }>(
      parts[2],
    )
    const sessionRows = resultRows<DeviceSessionRow>(parts[3])
      .map((row) => sessionOut(row, session.sessionId))
      .sort(bySessionOrder)
    // head() gives each media object's content type without downloading it, so
    // the file gets a real extension and the zip can stream the bytes in one
    // pass when it reaches that entry.
    const mediaFiles = new Map<string, { file: string; type: string; key: string }>()
    await Promise.all(
      rows
        .filter((row) => row.media_key)
        .map(async (row) => {
          const key = row.media_key as string
          try {
            const object = await env.FILES.head(key)
            if (!object) return
            const type = (object.httpMetadata?.contentType || 'application/octet-stream').toLowerCase()
            const ext = MEDIA_EXT[type] || 'bin'
            mediaFiles.set(row.id, {
              file: `media/${String(row.seq).padStart(5, '0')}-${row.id}.${ext}`,
              type,
              key,
            })
          } catch {
            /* a missing object is simply left out of the archive */
          }
        }),
    )
    const exportedMessages = rows.map((row) => {
      let meta: Record<string, unknown> = {}
      try {
        meta = row.meta ? JSON.parse(row.meta) : {}
      } catch {
        meta = {}
      }
      const media = mediaFiles.get(row.id)
      return {
        id: row.id,
        seq: row.seq,
        memberId: row.member_id,
        kind: row.kind,
        body: row.body,
        meta,
        createdAt: row.created_at,
        editedAt: row.edited_at,
        pinned: !!row.pinned,
        media: media ? { file: media.file, contentType: media.type } : null,
      }
    })
    const archive = {
      exportedAt: new Date(now).toISOString(),
      version: __APP_VERSION__,
      build: __BUILD_HASH__,
      profile: {
        id: member.id,
        name: member.name,
        hue: member.hue,
        joinedAt: member.created_at,
        phone: member.phone || null,
        note: member.note || null,
        state: member.state || null,
        hasKey: !!member.recovery_hash,
      },
      circle: { id: circle.id, name: circle.name, code: circle.code, createdAt: circle.created_at },
      members: memberRows.map((m) => ({
        id: m.id,
        name: m.name,
        hue: m.hue,
        joinedAt: m.created_at,
        removedAt: m.removed_at ?? null,
      })),
      moments: momentRows.map((m) => ({
        id: m.id,
        title: m.title,
        at: m.at ?? null,
        kind: m.kind,
        createdBy: m.created_by,
        createdAt: m.created_at,
        done: !!m.done,
      })),
      sessions: sessionRows,
      messages: exportedMessages,
    }
    const readme = [
      'Orbit export',
      '',
      'export.json: profile, circle, members, moments, messages.',
      'media/: photos and voice notes.',
      'Keep this zip private.',
    ].join('\n')
    const today = new Date(now).toISOString().slice(0, 10)
    const safe = circle.name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'circle'
    const entries: ZipEntry[] = [
      { name: 'README.txt', open: async () => enc.encode(readme) },
      { name: 'export.json', open: async () => enc.encode(JSON.stringify(archive, null, 2)) },
      ...[...mediaFiles.values()].map((media) => ({
        name: media.file,
        // Stream the original straight into the zip; the writer computes the
        // CRC as bytes pass and never holds a whole file in memory.
        open: async () => {
          try {
            const object = await env.FILES.get(media.key)
            return object ? object.body : null
          } catch {
            return null
          }
        },
      })),
    ]
    return zipResponse(`orbit-${safe}-${today}.zip`, entries)
  }

  // Owner-only circle backup, restore into an empty circle, and saved copies.
  if (path === '/api/backup' && method === 'GET') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `backup:${member.id}`, 6, 3600_000))) return fail('rate_limited', 429)
    const text = await makeBackup(env, circle)
    if (text === null) return fail('backup_too_large', 413)
    return new Response(text, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="orbit-backup.json"',
        'cache-control': 'no-store',
      },
    })
  }

  if (path === '/api/restore' && method === 'POST') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `restore:${member.id}`, 12, 3600_000))) return fail('rate_limited', 429)
    const body = await readBounded(req, BACKUP_MAX)
    if (body.tooLarge) return fail('backup_too_large', 413)
    let raw: any = null
    try {
      raw = JSON.parse(body.text || '')
    } catch {
      return fail('invalid_backup')
    }
    const backup = parseBackup(raw)
    if (!backup) return fail('invalid_backup')
    const state = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM members WHERE circle_id = ?) AS members,
              (SELECT COUNT(*) FROM members WHERE circle_id = ? AND removed_at IS NULL) AS active,
              (SELECT COUNT(*) FROM messages WHERE circle_id = ? AND kind != 'system') AS user_messages,
              (SELECT COUNT(*) FROM messages WHERE circle_id = ? AND media_key IS NOT NULL) AS media,
              (SELECT COUNT(*) FROM moments WHERE circle_id = ?) AS moments`,
    )
      .bind(circle.id, circle.id, circle.id, circle.id, circle.id)
      .first<any>()
    if (
      Number(state?.members || 0) !== 1 ||
      Number(state?.active || 0) !== 1 ||
      Number(state?.user_messages || 0) !== 0 ||
      Number(state?.media || 0) !== 0 ||
      Number(state?.moments || 0) !== 0
    )
      return fail('circle_not_empty', 409)
    const restored = await applyBackup(env, circle, member.id, backup)
    publish(env, ctx, circle.id, 'circle', { atmo: restored.atmo })
    publish(env, ctx, circle.id, 'moments', { action: 'refresh' })
    return json({ ok: true, restored })
  }

  if (path === '/api/rollback' && method === 'GET') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `rollback-list:${member.id}`, 60, 3600_000))) return fail('rate_limited', 429)
    return json({ copies: await listRollbacks(env, circle.id) })
  }

  const rollbackMatch = path.match(/^\/api\/rollback\/([A-Za-z0-9_]+)\/restore$/)
  if (rollbackMatch && method === 'POST') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `rollback:${member.id}`, 12, 3600_000))) return fail('rate_limited', 429)
    const id = rollbackMatch[1]
    if (!ROLLBACK_ID.test(id)) return fail('not_found', 404)
    const object = await env.FILES.get(`b/${circle.id}/${id}.json`)
    if (!object) return fail('not_found', 404)
    const kind = object.customMetadata?.kind
    if (kind !== 'settings' && kind !== 'content') return fail('not_found', 404)
    let data: any = null
    try {
      data = JSON.parse(dec.decode(await object.arrayBuffer()))
    } catch {
      return fail('not_found', 404)
    }
    const saved =
      kind === 'settings'
        ? await saveRollback(env, circle.id, 'settings', 'Before restore', member.name, { admin: adminState(circle.admin) })
        : await saveContentCopy(env, circle.id, 'Before restore', member.name)
    if (!saved) return fail('backup_too_large', 413)
    if (kind === 'settings') {
      const state = adminState(JSON.stringify(data?.admin))
      await env.DB.prepare('UPDATE circles SET admin = ? WHERE id = ?')
        .bind(JSON.stringify({ atmo: state.atmo, log: state.log.slice(0, 8) }), circle.id)
        .run()
      publish(env, ctx, circle.id, 'circle', { atmo: state.atmo })
      return json({ ok: true, restored: 'settings', atmo: state.atmo, saved })
    }
    if (!(await restoreContent(env, circle.id, data))) return fail('not_found', 404)
    publish(env, ctx, circle.id, 'moments', { action: 'refresh' })
    return json({ ok: true, restored: 'content', saved })
  }

  // The last active member can erase the circle in one step after a confirm.
  if (path === '/api/circle' && method === 'DELETE') {
    if (!(await allow(env, `deletecircle:${member.id}`, 3, 3600_000))) return fail('rate_limited', 429)
    const active = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE circle_id = ? AND removed_at IS NULL')
      .bind(circle.id)
      .first<{ n: number }>()
    if (Number(active?.n || 0) > 1) return fail('not_last_member', 409)
    // Erase every object under the circle's prefixes: originals, thumbnails
    // and uploads that were never attached to a message.
    await deleteMediaPrefix(env, `m/${circle.id}/`)
    await deleteMediaPrefix(env, thumbCirclePrefix(circle.id))
    await deleteMediaPrefix(env, `b/${circle.id}/`)
    await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM attempts WHERE substr(k, instr(k, ':') + 1) IN (SELECT id FROM members WHERE circle_id = ?)",
      ).bind(circle.id),
      env.DB.prepare('DELETE FROM attempts WHERE k = ?').bind(`roommsg:${circle.id}`),
      env.DB.prepare('DELETE FROM sessions WHERE member_id IN (SELECT id FROM members WHERE circle_id = ?)').bind(circle.id),
      env.DB.prepare('DELETE FROM subs WHERE circle_id = ?').bind(circle.id),
      env.DB.prepare('DELETE FROM invites WHERE circle_id = ?').bind(circle.id),
      env.DB.prepare('DELETE FROM messages WHERE circle_id = ?').bind(circle.id),
      env.DB.prepare('DELETE FROM moments WHERE circle_id = ?').bind(circle.id),
      env.DB.prepare('DELETE FROM members WHERE circle_id = ?').bind(circle.id),
      env.DB.prepare('DELETE FROM circles WHERE id = ?').bind(circle.id),
    ])
    return json({ ok: true })
  }

  // The installed mini can lose localStorage while Safari's cookie jar survives
  // Add to Home Screen. Keep this cookie HttpOnly; the API accepts either the
  // bearer token (full app) or this copied cookie (home-screen surface).
  if (path === '/api/session/cookie') {
    if (method === 'POST') {
      if (!(await allow(env, `cookie:${member.id}`, 120, 3600_000))) return fail('rate_limited', 429)
      const token = requestToken(req)
      if (!token) return fail('unauthorized', 401)
      // The cookie is renewed for a year; slide the session to match so the
      // mini never holds a fresh cookie for an expired row.
      await env.DB.prepare('UPDATE sessions SET created_at = ? WHERE token_hash = ?')
        .bind(Date.now(), await sha256hex(token))
        .run()
      return withCookie(json({ ok: true }), sessionCookie(req, env, token, 31536000))
    }
    if (method === 'DELETE') {
      if (!(await allow(env, `signout:${member.id}`, 30, 3600_000))) return fail('rate_limited', 429)
      // Signing out now revokes the token on the server, not only in this tab.
      const tokenHash = await sha256hex(requestToken(req))
      await env.DB.batch([
        env.DB.prepare(
          'DELETE FROM subs WHERE member_id = ? AND session_id IN (SELECT id FROM sessions WHERE token_hash = ?)',
        ).bind(member.id, tokenHash),
        env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash),
        env.DB.prepare('UPDATE members SET token_hash = ? WHERE id = ? AND token_hash = ?').bind(
          await sha256hex(b64u(rand(32))),
          member.id,
          tokenHash,
        ),
      ])
      return withCookie(json({ ok: true }), sessionCookie(req, env, '', 0))
    }
    return fail('method_not_allowed', 405)
  }

  // One key to return on a new device. Making a new key signs the old one out
  // everywhere else, and invalidates the legacy anchor if it held this token.
  if (path === '/api/me/key' && method === 'POST') {
    const body = (await req.json().catch(() => null)) as any
    // A tab that still thinks this member has no key must not rotate one made
    // on another device. Replacement is a separate, explicit request.
    if (member.recovery_hash && body?.replace !== true) return fail('key_exists', 409)
    if (!(await allow(env, `key:${member.id}`, 6, 3600_000))) return fail('rate_limited', 429)
    const signInKey = newSignInKey()
    const tokenHash = await sha256hex(requestToken(req))
    await env.DB.batch([
      env.DB.prepare(
        'DELETE FROM subs WHERE member_id = ? AND session_id IN (SELECT id FROM sessions WHERE member_id = ? AND token_hash != ?)',
      ).bind(member.id, member.id, tokenHash),
      env.DB.prepare('UPDATE members SET recovery_hash = ?, token_hash = ? WHERE id = ?').bind(
        await signInKeyHash(signInKey),
        await sha256hex(b64u(rand(32))),
        member.id,
      ),
      env.DB.prepare('DELETE FROM sessions WHERE member_id = ? AND token_hash != ?').bind(member.id, tokenHash),
    ])
    return json({ signInKey })
  }

  // Device checkup: each member shares a small card of what the browser can
  // read; the admin (first active member) sees all shared cards, others only
  // their own. Turning sharing off clears the stored card.
  if (path === '/api/checkup' && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
    if (method === 'GET') {
      const all = resultRows<MemberRow>(
        await env.DB.prepare(
          'SELECT id, name, device FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC',
        )
          .bind(circle.id)
          .all<MemberRow>(),
      )
      const admin = all[0]?.id === member.id
      const cards: unknown[] = []
      for (const r of all) {
        if ((admin || r.id === member.id) && r.device)
          try {
            cards.push({ id: r.id, name: r.name, ...JSON.parse(String(r.device)) })
          } catch { /* member has not shared a card */ }
      }
      return json({ cards })
    }
    if (!(await allow(env, `checkup:${member.id}`, 30, 3600_000))) return fail('rate_limited', 429)
    if (method === 'DELETE') {
      await env.DB.prepare('UPDATE members SET device = NULL WHERE id = ?').bind(member.id).run()
      return json({ ok: true })
    }
    const b = ((await req.json().catch(() => null)) || {}) as any
    const n = (v: unknown, m: number) => (typeof v === 'number' && v >= 0 && v <= m ? Math.round(v) : null)
    const s = (v: unknown, r: RegExp) => (typeof v === 'string' && r.test(v) ? v : null)
    const data = {
      bat: n(b.bat, 100),
      chg: typeof b.chg === 'boolean' ? b.chg : null,
      free: n(b.free, 1e15),
      net: s(b.net, /^[a-z0-9-]{1,12}$/),
      ver: s(b.ver, /^[a-z0-9._-]{1,16}$/i),
      perm: s(b.perm, /^(granted|denied|default|unsupported)$/),
      at: Date.now(),
    }
    await env.DB.prepare('UPDATE members SET device = ? WHERE id = ?').bind(JSON.stringify(data), member.id).run()
    return json(data)
  }

  // Admin dashboard: the circle's first active member is the admin. One JSON
  // column holds the circle colour scheme and a short log of every change.
  if (path === '/api/admin' && (method === 'GET' || method === 'POST')) {
    const first = await env.DB.prepare(
      'SELECT id FROM members WHERE circle_id = ? AND removed_at IS NULL ORDER BY created_at ASC LIMIT 1',
    )
      .bind(circle.id)
      .first<{ id: string }>()
    if (first?.id !== member.id) return fail('not_admin', 403)
    let state = adminState(circle.admin)
    if (method === 'POST') {
      if (!(await allow(env, `admin:${member.id}`, 30, 3600_000))) return fail('rate_limited', 429)
      const body = (await req.json().catch(() => null)) as any
      const atmo = String(body?.atmo || '')
      if (!ATMO_KEYS.includes(atmo)) return fail('invalid_atmo')
      if (atmo !== state.atmo) {
        const saved = await saveRollback(env, circle.id, 'settings', `Colour: ${state.atmo} to ${atmo}`, member.name, { admin: state })
        if (!saved) return fail('backup_too_large', 413)
        state = { atmo, log: [[atmo, member.name, Date.now()], ...state.log].slice(0, 8) }
        await env.DB.prepare('UPDATE circles SET admin = ? WHERE id = ?').bind(JSON.stringify(state), circle.id).run()
        publish(env, ctx, circle.id, 'circle', { atmo })
      }
    }
    return json(state)
  }

  if (path === '/api/invite' && method === 'POST') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `invite:${member.id}`, 6, 3600_000))) return fail('rate_limited', 429)
    let code = newCode()
    for (let i = 0; i < 4; i++) {
      const clash = await env.DB.prepare('SELECT id FROM circles WHERE code = ?').bind(code).first()
      if (!clash) break
      code = newCode()
    }
    await env.DB.prepare('UPDATE circles SET code = ? WHERE id = ?').bind(code, circle.id).run()
    return json({ code })
  }

  // Invite links: one-time or reusable for 24 hours. Tokens are stored hashed
  // and only work while the circle has a free seat.
  if (path === '/api/invites' && method === 'POST') {
    if (!(await isOwner(env, circle.id, member.id))) return fail('not_admin', 403)
    if (!(await allow(env, `invitelink:${member.id}`, 12, 3600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const oneTime = body?.mode !== 'day'
    const now = Date.now()
    const seats = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM members WHERE circle_id = ? AND (removed_at IS NULL OR removed_at > ?)',
    )
      .bind(circle.id, now - RESERVE_TTL)
      .first<{ n: number }>()
    if (Number(seats?.n || 0) >= CAPACITY) return fail('circle_full', 409)
    const token = b64u(rand(24))
    const expiresAt = now + INVITE_TTL
    const tokenHash = await sha256hex(`orbit-invite:${token}`)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM invites WHERE circle_id = ? AND expires_at <= ?').bind(circle.id, now),
      env.DB.prepare(
        'INSERT INTO invites (token_hash, circle_id, created_by, created_at, expires_at, one_time) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(tokenHash, circle.id, member.id, now, expiresAt, oneTime ? 1 : 0),
    ])
    return json({ token, path: `/?invite=${encodeURIComponent(token)}`, expiresAt, mode: oneTime ? 'once' : 'day' })
  }

  const memberAction = path.match(/^\/api\/members\/([A-Za-z0-9_]+)\/(remove|rejoin-link|release)$/)
  if (memberAction && method === 'POST') {
    const targetId = memberAction[1]
    const action = memberAction[2]
    let target: MemberRow | null = null
    let allowRow: { n: number } | null = null
    if (action === 'remove') {
      const ref = await tokenRef(req)
      if (!ref) return fail('unauthorized', 401)
      // Target lookup and the rate attempt share one D1 batch. The attempt is
      // guarded by the target existing in the actor's circle so a missing
      // target does not spend quota; a removed target still reports 404 after
      // the limit check, as before.
      const pre = await env.DB.batch([
        env.DB.prepare('SELECT * FROM members WHERE id = ? AND circle_id = ?').bind(targetId, circle.id),
        allowBySessionStmt(env, ref.hash, 'remove:', 10, 3600_000, Date.now(), {
          sql: 'EXISTS (SELECT 1 FROM members t WHERE t.id = ? AND t.circle_id = m.circle_id)',
          value: targetId,
        }),
      ])
      target = resultRows<MemberRow>(pre[0])[0] || null
      if (!target) return fail('not_found', 404)
      allowRow = resultRows<{ n: number }>(pre[1])[0] || null
    } else {
      target =
        (await env.DB.prepare('SELECT * FROM members WHERE id = ? AND circle_id = ?')
          .bind(targetId, circle.id)
          .first<MemberRow>()) || null
      if (!target) return fail('not_found', 404)
    }

    if (action === 'remove') {
      if (!allowRow || allowRow.n > 10) return fail('rate_limited', 429)
      if (target.id === member.id) return fail('cannot_remove_self')
      if (target.removed_at) return fail('not_found', 404)
      const body = (await req.json().catch(() => null)) as any
      const deleteContent = body?.deleteContent === true
      const now = Date.now()
      // Join the circle's removal wave before touching R2 or rows. While a wave
      // is in flight, new realtime tickets wait for its final room. The first
      // removal records the room clients occupy in rt_base and starts
      // rt_wave_at; its batch rotates rt_room once, and later removals in the
      // same wave share that room instead of writing an intermediate one. A
      // request that lands inside WAVE_JOIN_WINDOW after the last one released
      // also joins that wave instead of rotating again. A stale wave past
      // REMOVAL_WAVE_TTL is replaced so a dead request cannot block tickets
      // forever.
      const waveCutoff = now - REMOVAL_WAVE_TTL
      const joinCutoff = now - WAVE_JOIN_WINDOW
      const liveWave = '(rt_pending > 0 AND (rt_wave_at IS NULL OR rt_wave_at > ?))'
      const joinWave = '(rt_wave_at IS NOT NULL AND rt_wave_at > ? AND rt_base IS NOT NULL)'
      const registered = await env.DB.prepare(
        `UPDATE circles SET rt_pending = CASE WHEN ${liveWave} THEN rt_pending + 1 ELSE 1 END, rt_base = CASE WHEN ${liveWave} OR ${joinWave} THEN rt_base ELSE rt_room END, rt_wave_at = CASE WHEN ${liveWave} OR ${joinWave} THEN rt_wave_at ELSE ? END WHERE id = ? RETURNING rt_room, rt_base, rt_pending, rt_wave_at`,
      )
        .bind(waveCutoff, waveCutoff, joinCutoff, waveCutoff, joinCutoff, now, circle.id)
        .first<{ rt_room?: string | null; rt_base?: string | null; rt_pending?: number; rt_wave_at?: number | null }>()
      if (!registered) return fail('not_found', 404)
      const oldRoomRaw = registered.rt_base ?? null
      const roomAtRegister = registered.rt_room ?? null
      const waveAt = registered.rt_wave_at ?? null
      const oldRoom = roomFor({ id: circle.id, rt_room: oldRoomRaw })
      try {
        // Let requests that arrived together join this wave before the first
        // removal rotates and closes it.
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (deleteContent) {
          const saved = await saveContentCopy(env, circle.id, `Before removing ${target.name}`, member.name)
          if (!saved) return fail('backup_too_large', 413)
        }
        // Remove media before the rows so a failed R2 delete can be retried.
        const mediaRows = deleteContent
          ? (
              await env.DB.prepare(
                'SELECT media_key FROM messages WHERE circle_id = ? AND member_id = ? AND media_key IS NOT NULL',
              )
                .bind(circle.id, target.id)
                .all<{ media_key: string }>()
            ).results || []
          : []
        const systemId = `s_${hex(rand(8))}`
        const systemBody = deleteContent
          ? `${target.name} was removed and their messages were deleted`
          : `${target.name} was removed from the orbit`
        // Media goes first so a failed R2 delete leaves the member removable again.
        await deleteMedia(env, mediaRows.map((r) => r.media_key))
        // Strip-reaction scan and the atomic claim share one D1 batch: the
        // SELECT sees the old reactions, the UPDATE returns the removed row
        // (or no row if another remover won).
        const claimHash = await sha256hex(b64u(rand(32)))
        const claimParts = await env.DB.batch([
          env.DB.prepare('SELECT id, seq, meta FROM messages WHERE circle_id = ? AND member_id != ? AND meta LIKE ?').bind(
            circle.id,
            target.id,
            `%${target.id}%`,
          ),
          env.DB.prepare(
            `UPDATE members SET removed_at = ?, removed_by = ?, recovery_hash = NULL, rejoin_hash = NULL, token_hash = ?, phone = NULL, note = NULL, state = NULL, state_at = NULL, place_lat = NULL, place_lng = NULL, place_acc = NULL, place_at = NULL, place_label = NULL, device = NULL WHERE id = ? AND circle_id = ? AND removed_at IS NULL RETURNING *`,
          ).bind(now, member.id, claimHash, target.id, circle.id),
        ])
        const staleReactions = stripReactionsFromRows(
          resultRows<{ id: string; seq: number; meta: string }>(claimParts[0]),
          target.id,
        )
        const removedRow = resultRows<MemberRow>(claimParts[1])[0] || null
        if (!removedRow) return fail('not_found', 404)
        const nextRoom = hex(rand(12))
        const statements = [
          // Rotate the room once per wave, in the same batch as the removal.
          // The first successful removal changes rt_room away from rt_base;
          // concurrent removals then fail this guard and keep the same final
          // room instead of overwriting it with an intermediate one. Every
          // removal still cuts its target's old room access at once because
          // the wave's first rotation already moved the circle off rt_base.
          env.DB.prepare(
            'UPDATE circles SET rt_room = ? WHERE id = ? AND rt_pending > 0 AND rt_wave_at IS ? AND rt_room IS ?',
          ).bind(nextRoom, circle.id, waveAt, oldRoomRaw),
          env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(target.id),
          env.DB.prepare('DELETE FROM subs WHERE member_id = ?').bind(target.id),
          // An ask aimed at a removed member would wait forever, so it always goes.
          env.DB.prepare("DELETE FROM messages WHERE circle_id = ? AND kind = 'ask' AND meta LIKE ?").bind(
            circle.id,
            `%"to":"${target.id}"%`,
          ),
          ...staleReactions.map((row) => env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ? AND circle_id = ?').bind(row.meta, row.id, circle.id)),
          env.DB.prepare(
            'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ? FROM messages WHERE circle_id = ? RETURNING *',
          ).bind(systemId, circle.id, member.id, 'system', systemBody, now, circle.id),
        ]
        const systemAt = statements.length - 1
        if (deleteContent) {
          statements.push(
            env.DB.prepare('DELETE FROM messages WHERE circle_id = ? AND member_id = ?').bind(circle.id, target.id),
            env.DB.prepare('DELETE FROM moments WHERE circle_id = ? AND created_by = ?').bind(circle.id, target.id),
          )
        }
        const batchParts = await env.DB.batch(statements)
        const systemRow = resultRows<MessageRow>(batchParts[systemAt])[0] || null
        const removeEvents: Array<{ event: string; data: unknown }> = [
          {
            event: 'member',
            data: { action: 'remove', member: memberEvent(removedRow), deleteContent },
          },
        ]
        if (systemRow) removeEvents.push({ event: 'msg', data: { message: await messageOut(env, origin, systemRow) } })
        for (const row of staleReactions) {
          removeEvents.push({ event: 'msg.meta', data: { id: row.id, meta: JSON.parse(row.meta), seq: row.seq } })
        }
        publishRoom(env, ctx, oldRoom, removeEvents)
        // A removal that joined after the wave had already rotated publishes
        // to the pre-wave room above and to the final room, so clients that
        // reconnected during the join window still see the event live.
        if (roomAtRegister !== null && roomAtRegister !== oldRoomRaw) {
          publishRoom(env, ctx, roomFor({ id: circle.id, rt_room: roomAtRegister }), removeEvents)
        }
        return json({
          ok: true,
          reserved: {
            id: target.id,
            name: target.name,
            hue: target.hue,
            removedAt: now,
            expiresAt: now + RESERVE_TTL,
          },
        })
      } finally {
        // Leave the wave only after the batch and event publish are queued.
        // Keep rt_base and rt_wave_at for the short join window; the wave
        // timestamp keeps an expired request from touching a newer wave.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await env.DB.prepare(
              'UPDATE circles SET rt_pending = rt_pending - 1 WHERE id = ? AND rt_pending > 0 AND rt_wave_at IS ?',
            )
              .bind(circle.id, waveAt)
              .run()
            break
          } catch {
            if (attempt === 2) break
            await new Promise((resolve) => setTimeout(resolve, 25))
          }
        }
      }
    }

    if (!target.removed_at || target.removed_at <= Date.now() - RESERVE_TTL) return fail('not_found', 404)
    if (action === 'rejoin-link') {
      if (!(await allow(env, `rejoinlink:${member.id}`, 20, 3600_000))) return fail('rate_limited', 429)
      const token = b64u(rand(24))
      const saved = await env.DB.prepare(
        'UPDATE members SET rejoin_hash = ? WHERE id = ? AND circle_id = ? AND removed_at IS NOT NULL AND removed_at > ?',
      )
        .bind(await sha256hex(`orbit-rejoin:${token}`), target.id, circle.id, Date.now() - RESERVE_TTL)
        .run()
      if ((saved.meta?.changes || 0) !== 1) return fail('not_found', 404)
      return json({
        token,
        path: `/?rejoin=${encodeURIComponent(token)}`,
        expiresAt: target.removed_at + RESERVE_TTL,
      })
    }

    if (!(await allow(env, `release:${member.id}`, 20, 3600_000))) return fail('rate_limited', 429)
    const dropped = await env.DB.batch([
      env.DB.prepare(
        'DELETE FROM members WHERE id = ? AND circle_id = ? AND removed_at IS NOT NULL AND removed_at > ?',
      ).bind(target.id, circle.id, Date.now() - RESERVE_TTL),
      env.DB.prepare("DELETE FROM attempts WHERE substr(k, instr(k, ':') + 1) = ?").bind(target.id),
    ])
    if ((dropped[0]?.meta?.changes || 0) !== 1) return fail('not_found', 404)
    publish(env, ctx, circle.id, 'member', { action: 'release', member: { id: target.id, name: target.name } })
    return json({ ok: true })
  }

  const messageMatch = path.match(/^\/api\/messages\/([A-Za-z0-9_]+)(\/[a-z]+)?$/)
  if (messageMatch) {
    const id = messageMatch[1]
    const action = messageMatch[2] || ''
    const row = await env.DB.prepare('SELECT * FROM messages WHERE id = ? AND circle_id = ?')
      .bind(id, circle.id)
      .first<MessageRow>()
    if (!row) return fail('not_found', 404)

    if (action === '' && (method === 'PATCH' || method === 'PUT')) {
      if (!(await allow(env, `edit:${member.id}`, 60, 600_000))) return fail('rate_limited', 429)
      if (row.member_id !== member.id) return fail('forbidden', 403)
      if (row.kind !== 'text' && row.kind !== 'pulse' && row.kind !== 'spark') return fail('not_editable', 409)
      if (Date.now() - row.created_at > EDIT_WINDOW) return fail('edit_window_closed', 409)
      const body = (await req.json().catch(() => null)) as any
      const text = typeof body?.body === 'string' ? body.body.trim().slice(0, MAX_TEXT) : ''
      if (!text) return fail('empty')
      const now = Date.now()
      await env.DB.prepare('UPDATE messages SET body = ?, edited_at = ? WHERE id = ? AND circle_id = ?').bind(text, now, id, circle.id).run()
      publish(env, ctx, circle.id, 'msg.edit', { id, body: text, editedAt: now, seq: row.seq })
      return json({ ok: true, body: text, editedAt: now })
    }

    if (action === '/delete' && method === 'POST') {
      if (!(await allow(env, `del:${member.id}`, 60, 600_000))) return fail('rate_limited', 429)
      if (row.member_id !== member.id) return fail('forbidden', 403)
      // Media first: if R2 fails, the row stays and the delete can be retried.
      if (row.media_key) await deleteMedia(env, [row.media_key])
      await env.DB.prepare(
        'UPDATE messages SET deleted = 1, body = NULL, media_key = NULL, pinned = 0 WHERE id = ? AND circle_id = ?',
      )
        .bind(id, circle.id)
        .run()
      publish(env, ctx, circle.id, 'msg.del', { id, seq: row.seq })
      return json({ ok: true })
    }

    if (action === '/answer' && method === 'POST') {
      if (!(await allow(env, `answer:${member.id}`, 60, 600_000))) return fail('rate_limited', 429)
      if (row.kind !== 'ask') return fail('not_ask', 409)
      if (row.deleted || !isOpenMsg(row)) return fail('not_found', 404)
      let meta: Record<string, any> = {}
      try {
        meta = row.meta ? JSON.parse(row.meta) : {}
      } catch {
        meta = {}
      }
      const to = typeof meta.to === 'string' ? meta.to : ''
      // Only the person asked, and only when there is someone to ask.
      if (!to) return fail('no_target', 409)
      if (to !== member.id) return fail('forbidden', 403)
      const body = (await req.json().catch(() => null)) as any
      meta.answer = { by: member.id, at: Date.now(), value: body?.value === 'yes' ? 'yes' : 'no' }
      const packed = JSON.stringify(meta).slice(0, 2000)
      await env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ? AND circle_id = ?').bind(packed, id, circle.id).run()
      publish(env, ctx, circle.id, 'msg.meta', { id, meta, seq: row.seq })
      return json({ ok: true, meta })
    }

    if (action === '/pin' && method === 'POST') {
      if (!(await allow(env, `pin:${member.id}`, 30, 600_000))) return fail('rate_limited', 429)
      const body = (await req.json().catch(() => null)) as any
      const pinned = body?.pinned !== false
      await env.DB.prepare('UPDATE messages SET pinned = 0 WHERE circle_id = ?').bind(circle.id).run()
      if (pinned) await env.DB.prepare('UPDATE messages SET pinned = 1 WHERE id = ? AND circle_id = ?').bind(id, circle.id).run()
      publish(env, ctx, circle.id, 'pin', { id: pinned ? id : null })
      return json({ ok: true, pinned })
    }
  }

  if (path === '/api/moments' && method === 'POST') {
    if (!(await allow(env, `moment:${member.id}`, 60, 3600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const title = String(body?.title || '').trim().slice(0, 120)
    if (!title) return fail('empty')
    const at = body?.at ? Number(body.at) : null
    if (at !== null && (!Number.isFinite(at) || at < 0)) return fail('invalid_time')
    const now = Date.now()
    const id = `t_${hex(rand(8))}`
    await env.DB.prepare(
      'INSERT INTO moments (id, circle_id, title, at, kind, created_by, created_at, done) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
    )
      .bind(id, circle.id, title, at, body?.kind === 'note' ? 'note' : 'moment', member.id, now)
      .run()
    const moment = { id, title, at, kind: body?.kind === 'note' ? 'note' : 'moment', createdBy: member.id, createdAt: now }
    publish(env, ctx, circle.id, 'moments', { action: 'add', moment })
    return json({ moment })
  }

  const momentMatch = path.match(/^\/api\/moments\/([A-Za-z0-9_]+)(\/done)?$/)
  if (momentMatch && method === 'POST' && momentMatch[2]) {
    if (!(await allow(env, `momentdone:${member.id}`, 120, 3600_000))) return fail('rate_limited', 429)
    const id = momentMatch[1]
    const row = await env.DB.prepare('SELECT * FROM moments WHERE id = ? AND circle_id = ?')
      .bind(id, circle.id)
      .first<any>()
    if (!row) return fail('not_found', 404)
    await env.DB.prepare('UPDATE moments SET done = 1 WHERE id = ? AND circle_id = ?').bind(id, circle.id).run()
    publish(env, ctx, circle.id, 'moments', { action: 'done', id })
    return json({ ok: true })
  }

  if (momentMatch && !momentMatch[2] && (method === 'PATCH' || method === 'PUT' || method === 'DELETE')) {
    if (!(await allow(env, `moment:${member.id}`, 60, 3600_000))) return fail('rate_limited', 429)
    const id = momentMatch[1]
    const row = await env.DB.prepare('SELECT * FROM moments WHERE id = ? AND circle_id = ?')
      .bind(id, circle.id)
      .first<any>()
    if (!row) return fail('not_found', 404)
    if (row.created_by !== member.id) return fail('forbidden', 403)
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM moments WHERE id = ? AND circle_id = ?').bind(id, circle.id).run()
      publish(env, ctx, circle.id, 'moments', { action: 'done', id })
      return json({ ok: true })
    }
    const body = (await req.json().catch(() => null)) as any
    const title = String(body?.title ?? '').trim().slice(0, 120)
    if (!title) return fail('empty')
    const at = body?.at === undefined ? row.at : body.at ? Number(body.at) : null
    if (at !== null && (!Number.isFinite(at) || at < 0)) return fail('invalid_time')
    const kind = body?.kind === 'note' ? 'note' : row.kind
    await env.DB.prepare('UPDATE moments SET title = ?, at = ?, kind = ? WHERE id = ? AND circle_id = ?').bind(title, at, kind, id, circle.id).run()
    const moment = { id, title, at, kind, createdBy: row.created_by, createdAt: row.created_at }
    publish(env, ctx, circle.id, 'moments', { action: 'edit', id, moment })
    return json({ moment })
  }

  if (path === '/api/tone' && method === 'POST') {
    if (!(await allow(env, `tone:${member.id}`, 40, 3600_000))) return fail('rate_limited', 429)
    if (!env.OPENAI_API_KEY) return fail('ai_not_configured', 503)
    const body = (await req.json().catch(() => null)) as any
    const text = String(body?.text || '').trim().slice(0, 600)
    const tone = String(body?.tone || 'sweeter').slice(0, 20)
    if (!text) return fail('empty')
    const model = env.TONE_MODEL || 'deepseek-v4-flash'
    const system =
      'Rewrite the chat message in the requested tone. Reply with only the rewrite. Keep emoji and language. Max 300 characters.'
    try {
      const res = await fetch('https://freebuff.com/api/v1/paid/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: `Tone: ${tone}\nMessage: ${text}` },
          ],
          temperature: 0.7,
          max_tokens: 220,
        }),
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) return fail('ai_unavailable', 502)
      const data = (await res.json()) as any
      let out = String(data?.choices?.[0]?.message?.content || '').trim()
      out = out.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim()
      if (!out) return fail('ai_unavailable', 502)
      return json({ text: out.slice(0, 600) })
    } catch {
      return fail('ai_unavailable', 502)
    }
  }

  if (path === '/api/push/subscribe' && method === 'POST') {
    if (!(await allow(env, `push:${member.id}`, 60, 3600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const endpoint = String(body?.endpoint || '')
    const p256dh = String(body?.keys?.p256dh || '')
    const auth_key = String(body?.keys?.auth || '')
    if (!endpoint.startsWith('https://') || !p256dh || !auth_key) return fail('invalid_subscription')
    const tz = Math.max(-840, Math.min(840, body?.tz | 0))
    const data = JSON.stringify({
      endpoint,
      keys: { p256dh, auth: auth_key },
      preview: body?.preview === true,
      muted: body?.muted === true,
      quiet: body?.quiet === true,
      tz,
    })
    await env.DB.prepare(
      'INSERT INTO subs (endpoint, member_id, circle_id, data, created_at, session_id) VALUES (?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, circle_id = excluded.circle_id, data = excluded.data, session_id = excluded.session_id',
    )
      .bind(endpoint, member.id, circle.id, data, Date.now(), session.sessionId || null)
      .run()
    return json({ ok: true })
  }

  if (path === '/api/push/unsubscribe' && method === 'POST') {
    if (!(await allow(env, `push:${member.id}`, 60, 3600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const endpoint = String(body?.endpoint || '')
    if (endpoint) {
      await env.DB.prepare('DELETE FROM subs WHERE endpoint = ? AND member_id = ?')
        .bind(endpoint, member.id)
        .run()
    }
    return json({ ok: true })
  }

  if (path === '/api/push/test' && method === 'POST') {
    if (!(await allow(env, `pushtest:${member.id}`, 12, 600_000))) return fail('rate_limited', 429)
    if (!env.VAPID_JWK) return fail('push_not_configured', 503)
    const cutoff = Date.now() - SESSION_TTL
    const rows = await env.DB.prepare(
      'SELECT s.endpoint, s.data FROM subs s LEFT JOIN sessions ses ON ses.id = s.session_id ' +
        'WHERE s.member_id = ? AND (s.session_id IS NULL OR (ses.id IS NOT NULL AND ses.created_at >= ?))',
    )
      .bind(member.id, cutoff)
      .all<{ endpoint: string; data: string }>()
    const subs = rows.results || []
    const results: string[] = []
    for (const row of subs) {
      const res = await sendPush(env, JSON.parse(row.data) as PushSub, {
        title: 'Orbit',
        body: 'Push works on this device.',
        tag: 'orbit-test',
        url: '/',
      })
      results.push(res)
    }
    return json({ sent: results.length, results })
  }

  return fail('not_found', 404)
}

/* ------------------------------------------------------------------ */
/* validation helpers                                                 */
/* ------------------------------------------------------------------ */

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/\s+/g, ' ').trim()
  if (name.length < 1 || name.length > 24) return null
  if (/[\u0000-\u001f\u007f<>]/.test(name)) return null
  return name
}

function cleanNote(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const note = value.replace(/\s+/g, ' ').trim()
  if (!note) return ''
  if (note.length > 80) return null
  if (/[\u0000-\u001f\u007f<>]/.test(note)) return null
  return note
}

// Stored as typed so the person recognises their own formatting; the client
// strips separators for the tel: link. Three to fifteen digits covers local
// numbers and E.164. An empty value is a deliberate clear, not a bad number.
function cleanPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const phone = value.replace(/\s+/g, ' ').trim()
  if (!phone) return ''
  if (phone.length > 24) return null
  if (!/^\+?[0-9][0-9\s().-]*[0-9]$/.test(phone)) return null
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 3 || digits.length > 15) return null
  return phone
}

function cleanCircleName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.replace(/\s+/g, ' ').trim()
  if (name.length < 1 || name.length > 40) return null
  if (/[\u0000-\u001f\u007f<>]/.test(name)) return null
  return name
}

/* ------------------------------------------------------------------ */
/* entry                                                              */
/* ------------------------------------------------------------------ */

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    const method = req.method

    // The hosted platform upgrades this path before it reaches tenant code; handling it
    // here too keeps the same socket working behind any proxy and in local dev.
    if (url.pathname === '/.well-known/freebuff/realtime') {
      try {
        return await hub(env).fetch(req)
      } catch {
        return new Response('realtime unavailable', { status: 503 })
      }
    }

    if (url.pathname.startsWith('/api/')) {
      if (method === 'OPTIONS') return secure(new Response(null, { status: 204 }), req, url)
      if (!env.APP_SECRET) return secure(fail('not_configured', 503), req, url)
      try {
        // Health, config and signed media never touch D1: a probe should not
        // pay for schema setup on a cold isolate.
        const needsDb =
          url.pathname !== '/api/health' &&
          url.pathname !== '/api/config' &&
          !url.pathname.startsWith('/api/m/') &&
          !url.pathname.startsWith('/api/t/')
        // A boot cache hit needs no schema check or D1; the boot route checks
        // the cache first and calls boot() itself on a miss.
        const bootRoute = url.pathname === '/api/boot' && method === 'GET'
        if (needsDb && !bootRoute) await boot(env, ctx)
        const res = await api(req, env, ctx, url)
        if (method !== 'GET' && res.status < 400) {
          bootGeneration++
          bootMemCache.clear()
        }
        return secure(res, req, url)
      } catch (e) {
        console.error('orbit api error', url.pathname, e)
        return secure(fail('server_error', 500), req, url)
      }
    }

    // A share-target hit reaches the Worker when no service worker controls
    // the page. The payload stays client-side; return to the app with a plain
    // error instead of an asset 404.
    if (url.pathname === '/share' && (method === 'GET' || method === 'POST')) {
      const target = method === 'POST' ? '/?share_error=1' : '/'
      return secure(Response.redirect(new URL(target, url).toString(), 303), req, url)
    }

    // The privacy note is a static page built from docs/PRIVACY.md: no script
    // and no session needed, so it also works with JavaScript off.
    if (method === 'GET' && (url.pathname === '/privacy' || url.pathname === '/privacy.html')) {
      const page = await privacyPage(env.ASSETS, req, url)
      if (page) return secure(page, req, url)
    }

    // Serve the built shell; fall back to the app for client routes.
    const asset = await env.ASSETS.fetch(req)
    const res =
      asset.status === 404 && method === 'GET' && !url.pathname.includes('.')
        ? await env.ASSETS.fetch(new Request(new URL('/', url).toString(), req))
        : asset
    return secure(res, req, url)
  },
}

// Orbit — Cloudflare Worker API.
// One circle of up to six people. D1 for history, R2 for media, managed
// realtime for live delivery, Web Push for the home screen.

import { sendPush, vapidPublicKey, type PushSub } from './push'
import { THUMB_WIDTHS, makeThumbnails, storeThumbs, thumbKey } from './thumbs'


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
const KINDS = new Set(['text', 'pulse', 'voice', 'photo', 'system', 'ask', 'spark'])
const REACTIONS = new Set(['❤️', '😂', '👍', '😮', '🙏'])
const STATES = new Set(['here', 'busy', 'away', 'sleep'])
// A shared spot is a neighbourhood, not a doorstep: roughly 100 m, and it goes
// stale on its own so "where are you" only ever means "right now".
const PLACE_TTL = 30 * 60 * 1000
// A removed member's seat stays reserved for 30 days so a one-time link can
// bring the same person back without losing their place in the circle.
const RESERVE_TTL = 30 * 86400000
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

// One owner for the member row and its first session, shared by create and join.
function memberRows(
  env: Env,
  input: { id: string; circleId: string; name: string; hue: number; now: number; auth: IssuedAuth },
) {
  return [
    env.DB.prepare(
      'INSERT INTO members (id, circle_id, name, hue, token_hash, created_at, last_read_seq, recovery_hash) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
    ).bind(input.id, input.circleId, input.name, input.hue, input.auth.anchor, input.now, input.auth.keyHash),
    env.DB.prepare('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)').bind(
      input.auth.tokenHash,
      input.id,
      input.now,
    ),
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

function secure(res: Response): Response {
  const headers = new Headers(res.headers)
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'same-origin')
  headers.set('x-frame-options', 'SAMEORIGIN')
  headers.set('permissions-policy', 'microphone=(self), camera=(self), geolocation=()')
  return new Response(res.body, { status: res.status, headers })
}

function sameOrigin(req: Request, env: Env): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return false
  return origin.replace(/\/+$/, '') === siteOrigin(req, env)
}

/* ------------------------------------------------------------------ */
/* schema                                                             */
/* ------------------------------------------------------------------ */

let booted: Promise<void> | null = null

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS circles (
     id TEXT PRIMARY KEY,
     code TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     rt_room TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS members (
     id TEXT PRIMARY KEY,
     circle_id TEXT NOT NULL,
     name TEXT NOT NULL,
     hue INTEGER NOT NULL,
     token_hash TEXT NOT NULL UNIQUE,
     created_at INTEGER NOT NULL,
     last_read_seq INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS members_circle ON members(circle_id)`,
  `CREATE TABLE IF NOT EXISTS messages (
     id TEXT PRIMARY KEY,
     circle_id TEXT NOT NULL,
     seq INTEGER NOT NULL,
     member_id TEXT NOT NULL,
     kind TEXT NOT NULL,
     body TEXT,
     media_key TEXT,
     meta TEXT,
     client_id TEXT,
     created_at INTEGER NOT NULL,
     edited_at INTEGER,
     deleted INTEGER NOT NULL DEFAULT 0,
     pinned INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS messages_circle_seq ON messages(circle_id, seq)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS messages_client ON messages(circle_id, client_id)`,
  `CREATE TABLE IF NOT EXISTS moments (
     id TEXT PRIMARY KEY,
     circle_id TEXT NOT NULL,
     title TEXT NOT NULL,
     at INTEGER,
     kind TEXT NOT NULL DEFAULT 'moment',
     created_by TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     done INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS moments_circle ON moments(circle_id, at)`,
  `CREATE TABLE IF NOT EXISTS subs (
     endpoint TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     circle_id TEXT NOT NULL,
     data TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS subs_circle ON subs(circle_id)`,
  `CREATE TABLE IF NOT EXISTS attempts (
     k TEXT PRIMARY KEY,
     n INTEGER NOT NULL,
     reset_at INTEGER NOT NULL
   )`,
  // One row per signed-in device. The raw token is never stored.
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS sessions_member ON sessions(member_id)`,
]

// Columns added after the first release. D1 has no ADD COLUMN IF NOT EXISTS, so
// each one is applied once. The schema check derives its column list from this
// table and the CREATE TABLE text, so the two cannot drift apart.
const MEMBER_ALTERS = [
  ['state', 'TEXT'],
  ['state_at', 'INTEGER'],
  ['place_lat', 'REAL'],
  ['place_lng', 'REAL'],
  ['place_acc', 'REAL'],
  ['place_at', 'INTEGER'],
  ['place_label', 'TEXT'],
  ['phone', 'TEXT'],
  ['note', 'TEXT'],
  ['recovery_hash', 'TEXT'],
  ['removed_at', 'INTEGER'],
  ['removed_by', 'TEXT'],
  ['rejoin_hash', 'TEXT'],
] as const
const CIRCLE_ALTERS = [['rt_room', 'TEXT']] as const
const ALTERS = [
  ...MEMBER_ALTERS.map(([column, type]) => ({
    table: 'members',
    column,
    sql: `ALTER TABLE members ADD COLUMN ${column} ${type}`,
  })),
  ...CIRCLE_ALTERS.map(([column, type]) => ({
    table: 'circles',
    column,
    sql: `ALTER TABLE circles ADD COLUMN ${column} ${type}`,
  })),
]
const LATE_INDEXES = [
  'CREATE UNIQUE INDEX IF NOT EXISTS members_recovery ON members(recovery_hash)',
  'CREATE INDEX IF NOT EXISTS members_rejoin ON members(rejoin_hash)',
]
const SCHEMA_TABLES = Array.from(SCHEMA.join('\n').matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1])
const SCHEMA_INDEXES = Array.from(
  [...SCHEMA, ...LATE_INDEXES].join('\n').matchAll(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS (\w+)/g),
  (m) => m[1],
)
const MEMBERS_SQL = SCHEMA.find((sql) => /^CREATE TABLE IF NOT EXISTS members\b/.test(sql)) || ''
const MEMBER_COLUMNS = [
  ...Array.from(MEMBERS_SQL.matchAll(/^\s+(\w+)\s+(?:TEXT|INTEGER|REAL)\b/gm), (m) => m[1]),
  ...MEMBER_ALTERS.map(([column]) => column),
]
const CIRCLES_SQL = SCHEMA.find((sql) => /^CREATE TABLE IF NOT EXISTS circles\b/.test(sql)) || ''
const CIRCLE_COLUMNS = [
  ...Array.from(CIRCLES_SQL.matchAll(/^\s+(\w+)\s+(?:TEXT|INTEGER|REAL)\b/gm), (m) => m[1]),
  ...CIRCLE_ALTERS.map(([column]) => column),
]

const sqlNames = (names: readonly string[]): string => names.map((name) => `'${name}'`).join(', ')
const SCHEMA_CHECK_SQL = `SELECT
  (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN (${sqlNames(SCHEMA_TABLES)})) AS tables,
  (SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name IN (${sqlNames(SCHEMA_INDEXES)})) AS indexes,
  (SELECT group_concat(name, ',') FROM pragma_table_info('members')) AS member_columns,
  (SELECT group_concat(name, ',') FROM pragma_table_info('circles')) AS circle_columns,
  (SELECT COUNT(*) FROM sessions WHERE created_at < ?) AS expired_sessions,
  (SELECT COUNT(*) FROM members WHERE removed_at IS NOT NULL AND removed_at <= ?) AS expired_seats,
  (SELECT COUNT(*) FROM members m WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE s.member_id = m.id)) AS legacy_sessions`
const LEGACY_SESSION_SQL =
  'INSERT OR IGNORE INTO sessions (token_hash, member_id, created_at) SELECT token_hash, id, created_at FROM members m WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE s.member_id = m.id)'

// Old isolates ran a schema create batch, 13 failing ALTER statements and a
// cleanup batch in sequence on the first request. One read-only check now
// proves the schema is current; only a fresh or old database runs DDL.
function cleanupStatements(env: Env) {
  return [
    // Tokens issued before sessions existed still work: give each one a
    // session row once. A signed-out or rotated legacy token is moved off
    // members.token_hash, so this can never bring it back.
    env.DB.prepare(LEGACY_SESSION_SQL),
    env.DB.prepare('DELETE FROM sessions WHERE created_at < ?').bind(Date.now() - SESSION_TTL),
    // Reserved seats expire after 30 days and the old row goes with them.
    env.DB.prepare('DELETE FROM members WHERE removed_at IS NOT NULL AND removed_at <= ?').bind(Date.now() - RESERVE_TTL),
  ]
}

function boot(env: Env): Promise<void> {
  if (!booted) {
    booted = (async () => {
      const now = Date.now()
      const info = await env.DB.prepare(SCHEMA_CHECK_SQL)
        .bind(now - SESSION_TTL, now - RESERVE_TTL)
        .first<{
          tables: number
          indexes: number
          member_columns?: string | null
          circle_columns?: string | null
          expired_sessions?: number
          expired_seats?: number
          legacy_sessions?: number
        }>()
      const haveMembers = new Set(String(info?.member_columns || '').split(',').filter(Boolean))
      const haveCircles = new Set(String(info?.circle_columns || '').split(',').filter(Boolean))
      const complete =
        Number(info?.tables) === SCHEMA_TABLES.length &&
        Number(info?.indexes) === SCHEMA_INDEXES.length &&
        MEMBER_COLUMNS.every((column) => haveMembers.has(column)) &&
        CIRCLE_COLUMNS.every((column) => haveCircles.has(column))
      if (complete) {
        const needsCleanup =
          Number(info?.expired_sessions) > 0 ||
          Number(info?.expired_seats) > 0 ||
          Number(info?.legacy_sessions) > 0
        if (needsCleanup) await env.DB.batch(cleanupStatements(env))
        return
      }
      await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)))
      const missing = ALTERS.filter(({ table, column }) =>
        !(table === 'members' ? haveMembers : haveCircles).has(column),
      )
      if (missing.length) await env.DB.batch(missing.map(({ sql }) => env.DB.prepare(sql)))
      await env.DB.batch([
        ...LATE_INDEXES.map((sql) => env.DB.prepare(sql)),
        ...cleanupStatements(env),
      ])
    })().catch((e) => {
      booted = null
      throw e
    })
  }
  return booted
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

// A burst can empty the helper's short publish bucket; spread retries over a
// short backoff so an event still reaches open sockets.
async function hubPost(env: Env, path: string, body: string): Promise<Response> {
  const send = () =>
    hub(env).fetch(
      new Request(`https://realtime/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    )
  let res = await send()
  for (let attempt = 0; res.status === 429 && attempt < 4; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)))
    res = await send()
  }
  return res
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

type CircleRow = { id: string; code: string; name: string; created_at: number; rt_room?: string | null }
type AuthRow = MemberRow & {
  session_at: number
  circle_code: string
  circle_name: string
  circle_created_at: number
  circle_rt_room?: string | null
}
type Session = { member: MemberRow; circle: CircleRow }
type TokenRef = { token: string; hash: string }

// Auth, circle lookup and rate-limit statements all live in one D1 batch per
// request. Each query repeats the indexed token lookup instead of paying a
// separate round trip to pass an id from one query to the next.
const AUTH_SQL = `SELECT m.*, s.created_at AS session_at, c.code AS circle_code, c.name AS circle_name, c.created_at AS circle_created_at, c.rt_room AS circle_rt_room
  FROM sessions s JOIN members m ON m.id = s.member_id JOIN circles c ON c.id = m.circle_id
  WHERE s.token_hash = ? AND m.removed_at IS NULL`
const CIRCLE_BY_SESSION = `(SELECT m.circle_id FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND m.removed_at IS NULL)`
const MEMBER_BY_SESSION = `(SELECT m.id FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL)`

function resultRows<T>(part: D1Result | undefined): T[] {
  return ((part?.results || []) as unknown as T[])
}

async function tokenRef(req: Request): Promise<TokenRef | null> {
  const token = requestToken(req)
  if (token.length < 40 || token.length > 128) return null
  return { token, hash: await sha256hex(token) }
}

/** Read a small JSON body without letting an unauthenticated caller buffer an unbounded stream. */
async function readJsonLimited(req: Request): Promise<any> {
  const maxBytes = 4096
  const declared = Number(req.headers.get('content-length') || 0)
  if (declared > maxBytes || !req.body) return null
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  }
  try {
    const bytes = new Uint8Array(size)
    let at = 0
    for (const chunk of chunks) {
      bytes.set(chunk, at)
      at += chunk.byteLength
    }
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

function toSession(row: AuthRow): Session {
  return {
    member: row,
    circle: {
      id: row.circle_id,
      code: row.circle_code,
      name: row.circle_name,
      created_at: row.circle_created_at,
      rt_room: row.circle_rt_room ?? null,
    },
  }
}

function resolveAuth(env: Env, ctx: ExecutionContext, ref: TokenRef, part: D1Result | undefined): Session | null {
  const row = resultRows<AuthRow>(part)[0]
  if (!row) return null
  if (row.session_at < Date.now() - SESSION_TTL) {
    ctx.waitUntil(
      env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .bind(ref.hash)
        .run()
        .catch(() => undefined),
    )
    return null
  }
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
): Promise<{ ok: true; session: Session } | { ok: false; response: Response }> {
  const ref = await tokenRef(req)
  if (!ref) return { ok: false, response: fail('unauthorized', 401) }
  if (!sameOrigin(req, env)) return { ok: false, response: fail('origin_denied', 403) }
  const parts = await env.DB.batch([
    env.DB.prepare(AUTH_SQL).bind(ref.hash),
    allowBySessionStmt(env, ref.hash, limit.prefix, limit.max, limit.windowMs),
  ])
  return limitedOutcome(env, ctx, ref, parts, 1, limit.max)
}

async function auth(req: Request, env: Env): Promise<Session | null> {
  const ref = await tokenRef(req)
  if (!ref) return null
  const row = await env.DB.prepare(AUTH_SQL).bind(ref.hash).first<AuthRow>()
  if (!row) return null
  if (row.session_at < Date.now() - SESSION_TTL) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(ref.hash).run()
    return null
  }
  return toSession(row)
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

/** Drop one member's reactions from everyone else's messages in the circle. */
async function stripMemberReactions(env: Env, circleId: string, memberId: string): Promise<StaleReaction[]> {
  const rows = await env.DB.prepare(
    'SELECT id, seq, meta FROM messages WHERE circle_id = ? AND member_id != ? AND meta LIKE ?',
  )
    .bind(circleId, memberId, `%${memberId}%`)
    .all<{ id: string; seq: number; meta: string }>()
  return stripReactionsFromRows(rows.results || [], memberId)
}

/* ------------------------------------------------------------------ */
/* push fan-out                                                       */
/* ------------------------------------------------------------------ */

function pushCopy(msg: { kind: string; body: string | null; meta: Record<string, unknown> }, author: string) {
  if (msg.kind === 'ask') {
    return { title: `${author} is asking`, body: 'Where are you? Tap to share your spot.' }
  }
  if (msg.kind === 'spark') {
    return { title: `${author} sparked something`, body: String(msg.body || 'A little prompt for the circle.').slice(0, 140) }
  }
  const preview =
    msg.kind === 'pulse'
      ? String(msg.meta?.label || msg.body || 'sent a signal')
      : msg.kind === 'voice'
        ? 'Voice note'
        : msg.kind === 'photo'
          ? 'Photo'
          : String(msg.body || '').slice(0, 140)
  return { title: author, body: preview }
}

async function fanoutPush(env: Env, ctx: ExecutionContext, circleId: string, exceptMember: string, msg: any, author: string) {
  if (!env.VAPID_JWK) return
  const rows = await env.DB.prepare(
    'SELECT member_id, endpoint, data FROM subs WHERE circle_id = ? AND member_id != ?',
  )
    .bind(circleId, exceptMember)
    .all<{ member_id: string; endpoint: string; data: string }>()
  let subs = rows.results || []
  // Being asked or dared directly is not news to the other four people.
  const direct =
    (msg.kind === 'ask' || msg.kind === 'spark') && msg.meta && typeof msg.meta.to === 'string'
      ? msg.meta.to
      : ''
  if (direct) subs = subs.filter((row) => row.member_id === direct)
  if (subs.length === 0) return
  const { title, body } = pushCopy(msg, author)
  const payload = {
    title,
    body,
    tag: `orbit-${circleId}`,
    url: msg.kind === 'ask' ? '/?where=1' : '/',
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
        const result = await sendPush(env, parsed, payload)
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
  headers.set('x-content-type-options', 'nosniff')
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

    await env.DB.batch([
      env.DB.prepare('INSERT INTO circles (id, code, name, created_at) VALUES (?, ?, ?, ?)').bind(
        circleId,
        code,
        circleName,
        now,
      ),
      ...memberRows(env, { id: memberId, circleId, name, hue: HUES[0], now, auth }),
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
    const code = normaliseCode(body?.code)
    if (!name) return fail('invalid_name')
    if (code.length !== 7) return fail('invalid_code')

    const circle = await env.DB.prepare('SELECT * FROM circles WHERE code = ?')
      .bind(code)
      .first<{ id: string; code: string; name: string; created_at: number; rt_room?: string | null }>()
    if (!circle) return fail('invalid_code', 404)

    const now = Date.now()
    // Reserved seats count toward the six seats during their 30 days; after
    // that the old row can go.
    await env.DB.prepare('DELETE FROM members WHERE circle_id = ? AND removed_at IS NOT NULL AND removed_at <= ?')
      .bind(circle.id, now - RESERVE_TTL)
      .run()
    const seatRows = await env.DB.prepare('SELECT id, name FROM members WHERE circle_id = ?')
      .bind(circle.id)
      .all<{ id: string; name: string }>()
    const seated = seatRows.results || []
    if (seated.length >= CAPACITY) return fail('circle_full', 409)
    if (seated.some((m) => m.name.toLowerCase() === name.toLowerCase())) return fail('name_taken', 409)

    const memberId = `u_${hex(rand(9))}`
    const auth = await issueAuth()
    const hue = HUES[seated.length % HUES.length]

    const systemId = `s_${hex(rand(8))}`
    await env.DB.batch([
      ...memberRows(env, { id: memberId, circleId: circle.id, name, hue, now, auth }),
      env.DB.prepare(
        'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ? FROM messages WHERE circle_id = ?',
      ).bind(systemId, circle.id, memberId, 'system', `${name} joined the orbit`, now, circle.id),
    ])

    const fresh = await loadMembers(env, circle.id)
    const member = fresh.find((m) => m.id === memberId)!
    // Publish the real row so every join has its own id and sequence; a shared
    // placeholder id would make each new join overwrite the previous one.
    const joined = await env.DB.prepare('SELECT * FROM messages WHERE id = ?')
      .bind(systemId)
      .first<MessageRow>()
    const joinEvents: Array<{ event: string; data: unknown }> = [
      { event: 'member', data: { action: 'join', member: memberEvent(member) } },
    ]
    if (joined) joinEvents.push({ event: 'msg', data: { message: await messageOut(env, origin, joined) } })
    publishAll(env, ctx, circle.id, joinEvents)

    return withCookie(
      json({
        token: auth.token,
        signInKey: auth.signInKey,
        me: selfOut(member),
        circle: { id: circle.id, name: circle.name, code: circle.code, createdAt: circle.created_at },
        members: withPlaces(member, fresh),
        reserved: await loadReserved(env, circle.id),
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
    await env.DB.prepare('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)')
      .bind(await sha256hex(token), found.id, now)
      .run()
    const everyone = await loadMembers(env, joinedCircle.id)

    return withCookie(
      json({
        token,
        me: selfOut(found),
        circle: { id: joinedCircle.id, name: joinedCircle.name, code: joinedCircle.code, createdAt: joinedCircle.created_at },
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
    const found = await env.DB.prepare('SELECT * FROM members WHERE rejoin_hash = ?')
      .bind(await sha256hex(`orbit-rejoin:${raw}`))
      .first<MemberRow>()
    const now = Date.now()
    if (!found || !found.removed_at || found.removed_at <= now - RESERVE_TTL) {
      if (found && found.removed_at && found.removed_at <= now - RESERVE_TTL) {
        await env.DB.prepare('DELETE FROM members WHERE id = ? AND removed_at IS NOT NULL AND removed_at <= ?')
          .bind(found.id, now - RESERVE_TTL)
          .run()
      }
      return fail('invalid_rejoin', 404)
    }
    const joinedCircle = await loadCircle(env, found.circle_id)
    if (!joinedCircle) return fail('invalid_rejoin', 404)
    // Consume the link before any other write: exactly one request can win.
    const claim = await env.DB.prepare(
      'UPDATE members SET rejoin_hash = NULL WHERE id = ? AND rejoin_hash = ? AND removed_at IS NOT NULL AND removed_at > ?',
    )
      .bind(found.id, await sha256hex(`orbit-rejoin:${raw}`), now - RESERVE_TTL)
      .run()
    if ((claim.meta?.changes || 0) !== 1) return fail('invalid_rejoin', 404)
    const fresh = await issueAuth()
    const systemId = `s_${hex(rand(8))}`
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE members SET removed_at = NULL, removed_by = NULL, rejoin_hash = NULL, recovery_hash = ?, token_hash = ? WHERE id = ? AND removed_at IS NOT NULL',
      ).bind(fresh.keyHash, fresh.anchor, found.id),
      env.DB.prepare('INSERT INTO sessions (token_hash, member_id, created_at) VALUES (?, ?, ?)').bind(
        fresh.tokenHash,
        found.id,
        now,
      ),
      env.DB.prepare(
        'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ? FROM messages WHERE circle_id = ?',
      ).bind(systemId, joinedCircle.id, found.id, 'system', `${found.name} is back in the orbit`, now, joinedCircle.id),
    ])
    const updated = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(found.id).first<MemberRow>()
    if (!updated || updated.removed_at) {
      // A release or circle delete raced the claim: undo the session and line.
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(fresh.tokenHash),
        env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(systemId),
      ])
      return fail('invalid_rejoin', 404)
    }
    const active = await loadMembers(env, joinedCircle.id)
    const joined = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(systemId).first<MessageRow>()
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
        reserved: await loadReserved(env, joinedCircle.id),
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
      circle: { id: circle.id, name: circle.name, code: circle.code, createdAt: circle.created_at },
      members: withPlaces(member, resultRows<MemberRow>(parts[1])),
      reserved: reservedOut(resultRows<ReservedRow>(parts[2])),
    })
  }

  if (path === '/api/boot' && method === 'GET') {
    const raw = url.searchParams.get('limit')
    const asked = raw === null || raw.trim() === '' ? NaN : Number(raw)
    const limit = Number.isFinite(asked) ? Math.min(120, Math.max(10, Math.trunc(asked))) : 60
    const now = Date.now()
    const ref = await tokenRef(req)
    if (!ref) return fail('unauthorized', 401)
    const parts = await env.DB.batch([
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
      env.DB.prepare(
        `SELECT id, name, hue, removed_at FROM members WHERE circle_id = ${CIRCLE_BY_SESSION} AND removed_at IS NOT NULL AND removed_at > ? ORDER BY removed_at ASC, created_at ASC`,
      ).bind(ref.hash, now - RESERVE_TTL),
    ])
    const session = resolveAuth(env, ctx, ref, parts[0])
    if (!session) return fail('unauthorized', 401)
    const { member, circle } = session
    const rows = resultRows<MessageRow>(parts[2]).slice().reverse()
    const pinnedRow = resultRows<MessageRow>(parts[3])[0]
    const countRow = (resultRows<Record<string, unknown>>(parts[5])[0] || {}) as Record<string, unknown>
    return json({
      me: selfOut(member),
      circle: { id: circle.id, name: circle.name, code: circle.code, createdAt: circle.created_at },
      members: withPlaces(member, resultRows<MemberRow>(parts[1])),
      messages: await Promise.all(rows.map((r) => messageOut(env, origin, r))),
      pinned: pinnedRow ? await messageOut(env, origin, pinnedRow) : null,
      moments: resultRows<any>(parts[4]).map((m) => ({
        id: m.id,
        title: m.title,
        at: m.at,
        kind: m.kind,
        createdBy: m.created_by,
        createdAt: m.created_at,
      })),
      counts: { messages: Number(countRow.messages) || 0, photos: Number(countRow.photos) || 0 },
      sparks: resultRows<{ id: string; created_at: number }>(parts[6]).map((r) => ({ id: r.id, createdAt: r.created_at })),
      memories: await Promise.all(resultRows<MessageRow>(parts[7]).map((r) => messageOut(env, origin, r))),
      reserved: reservedOut(resultRows<ReservedRow>(parts[8])),
      config: publicConfig(env),
    })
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
    let rows = resultRows<MessageRow>(parts[1])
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
    if (invalid) {
      const parts = await env.DB.batch([env.DB.prepare(AUTH_SQL).bind(ref.hash), allowStmt])
      const outcome = limitedOutcome(env, ctx, ref, parts, 1, 120)
      if (!outcome.ok) return outcome.response
      return fail(invalid)
    }
    const id = `m_${hex(rand(9))}`
    const binds: unknown[] = [id, kind, text || null, mediaKey, meta, clientId, now, ref.hash, cutoff]
    const conditions = ["NOT EXISTS (SELECT 1 FROM attempts WHERE k = ? || m.id AND reset_at > ? AND n >= ?)"]
    binds.push('msg:', now, 120)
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
      `INSERT INTO messages (id, circle_id, seq, member_id, kind, body, media_key, meta, client_id, created_at)
       SELECT ?, m.circle_id, (SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE circle_id = m.circle_id),
              m.id, ?, ?, ?, ?, ?, ?
       FROM sessions s JOIN members m ON m.id = s.member_id
       WHERE s.token_hash = ? AND s.created_at >= ? AND m.removed_at IS NULL
         AND ${conditions.join(' AND ')}
       RETURNING *`,
    ).bind(...binds)
    let parts: D1Result[]
    try {
      parts = await env.DB.batch([env.DB.prepare(AUTH_SQL).bind(ref.hash), insert, allowStmt])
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
    if (!row) throw new Error('message insert returned no row')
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
        label = typeof body?.label === 'string' ? body.label.slice(0, 40) : null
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
            `UPDATE members SET place_lat = ?, place_lng = ?, place_acc = ?, place_at = ?, place_label = ?
             WHERE id = ${MEMBER_BY_SESSION}
               AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'place:' || members.id AND reset_at > ? AND n >= ?)`,
          ).bind(Math.round(lat * 1000) / 1000, Math.round(lng * 1000) / 1000, acc, now, label, ref.hash, cutoff, now, 180)
        : env.DB.prepare(
            `UPDATE members SET place_lat = NULL, place_lng = NULL, place_acc = NULL, place_at = NULL, place_label = NULL
             WHERE id = ${MEMBER_BY_SESSION}
               AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'place:' || members.id AND reset_at > ? AND n >= ?)`,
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
      `UPDATE members SET name = ?
       WHERE id = ${MEMBER_BY_SESSION}
         AND NOT EXISTS (SELECT 1 FROM members x WHERE x.circle_id = members.circle_id AND x.id != members.id
           AND lower(x.name) = lower(?) AND (x.removed_at IS NULL OR x.removed_at > ?))
         AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'name:' || members.id AND reset_at > ? AND n >= ?)`,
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
            `WITH actor AS (
               SELECT mem.id AS member_id, mem.circle_id AS circle_id
               FROM sessions s JOIN members mem ON mem.id = s.member_id
               WHERE s.token_hash = ? AND s.created_at >= ? AND mem.removed_at IS NULL
             )
             UPDATE messages SET meta = CASE
               WHEN json_extract(${base}, '$.reactions.' || ${actor}) = ?
                 THEN json_remove(${base}, '$.reactions.' || ${actor})
               ELSE json_set(${base}, '$.reactions.' || ${actor}, ?)
             END
             WHERE id = ? AND circle_id = (SELECT circle_id FROM actor)
               AND NOT EXISTS (SELECT 1 FROM attempts WHERE k = 'react:' || ${actor} AND reset_at > ? AND n >= ?)
             RETURNING meta`,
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
    if (!updated) throw new Error('reaction update returned no row')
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
    const { member, circle } = started.session
    try {
      const body = JSON.stringify({
        room: roomFor(circle),
        userId: member.id,
        origin,
        publish: true,
        presence: true,
        ttlSeconds: 300,
      })
      const res = await hubPost(env, 'ticket', body)
      if (!res.ok) return fail('realtime_unavailable', 503)
      const ticket = (await res.json()) as { websocketUrl: string; expiresAt: number }
      return json(ticket)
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
      `SELECT media_key FROM messages
       WHERE circle_id = ${CIRCLE_BY_SESSION} AND media_key IS NOT NULL
         AND (member_id = (SELECT member_id FROM sessions WHERE token_hash = ?)
           OR (SELECT COUNT(*) FROM members WHERE circle_id = messages.circle_id AND removed_at IS NULL) <= 1)`,
    ).bind(ref.hash, ref.hash)
    const reactionsStmt = env.DB.prepare(
      `SELECT id, seq, meta FROM messages WHERE circle_id = ${CIRCLE_BY_SESSION}
        AND member_id != (SELECT member_id FROM sessions WHERE token_hash = ?)
        AND meta LIKE '%"reactions"%'
        AND meta LIKE '%' || (SELECT member_id FROM sessions WHERE token_hash = ?) || '%'`,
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
    const count = resultRows<{ n: number }>(parts[2])[0]
    const last = Number(count?.n || 0) <= 1
    // The query already scopes media to this member, or to the whole room for
    // the last member, so these are the keys safe to delete.
    const mediaKeys = resultRows<{ media_key: string }>(parts[3]).map((r) => r.media_key)
    const staleReactions = last
      ? []
      : stripReactionsFromRows(resultRows<{ id: string; seq: number; meta: string }>(parts[4]), member.id)
    const statements = [
      last
        ? env.DB.prepare('DELETE FROM members WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM members WHERE id = ?').bind(member.id),
      env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(member.id),
      last
        ? env.DB.prepare('DELETE FROM subs WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM subs WHERE member_id = ?').bind(member.id),
      // Also remove asks aimed at the leaver: otherwise the asker keeps a
      // dangling "waiting for an answer" card for someone who is gone.
      last
        ? env.DB.prepare('DELETE FROM messages WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare("DELETE FROM messages WHERE member_id = ? OR (kind = 'ask' AND meta LIKE ?)").bind(
            member.id,
            `%"to":"${member.id}"%`,
          ),
      last
        ? env.DB.prepare('DELETE FROM moments WHERE circle_id = ?').bind(circle.id)
        : env.DB.prepare('DELETE FROM moments WHERE circle_id = ? AND created_by = ?').bind(circle.id, member.id),
      ...staleReactions.map((row) => env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ?').bind(row.meta, row.id)),
      ...(last
        ? [env.DB.prepare('DELETE FROM circles WHERE id = ?').bind(circle.id)]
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
    await deleteMedia(env, mediaKeys)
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
        await env.DB.batch([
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
      publishAll(env, ctx, circle.id, leaveEvents)
    }
    return json({ ok: true })
  }

  /* ---- everything below needs a session ---- */
  const session = await auth(req, env)
  if (!session) return fail('unauthorized', 401)
  const { member, circle } = session

  const mutate = method !== 'GET' && method !== 'HEAD'
  if (mutate && !sameOrigin(req, env)) return fail('origin_denied', 403)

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
      // Signing out now revokes the token on the server, not only in this tab.
      const tokenHash = await sha256hex(requestToken(req))
      await env.DB.batch([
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
      env.DB.prepare('UPDATE members SET recovery_hash = ?, token_hash = ? WHERE id = ?').bind(
        await signInKeyHash(signInKey),
        await sha256hex(b64u(rand(32))),
        member.id,
      ),
      env.DB.prepare('DELETE FROM sessions WHERE member_id = ? AND token_hash != ?').bind(member.id, tokenHash),
    ])
    return json({ signInKey })
  }

  if (path === '/api/invite' && method === 'POST') {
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

  const memberAction = path.match(/^\/api\/members\/([A-Za-z0-9_]+)\/(remove|rejoin-link|release)$/)
  if (memberAction && method === 'POST') {
    const targetId = memberAction[1]
    const action = memberAction[2]
    const target = await env.DB.prepare('SELECT * FROM members WHERE id = ? AND circle_id = ?')
      .bind(targetId, circle.id)
      .first<MemberRow>()
    if (!target) return fail('not_found', 404)

    if (action === 'remove') {
      if (!(await allow(env, `remove:${member.id}`, 10, 3600_000))) return fail('rate_limited', 429)
      if (target.id === member.id) return fail('cannot_remove_self')
      if (target.removed_at) return fail('not_found', 404)
      const body = (await req.json().catch(() => null)) as any
      const deleteContent = body?.deleteContent === true
      const now = Date.now()
      // Remove media before the rows so a failed R2 delete can be retried.
      const mediaRows = deleteContent
        ? await env.DB.prepare(
            'SELECT media_key FROM messages WHERE circle_id = ? AND member_id = ? AND media_key IS NOT NULL',
          )
            .bind(circle.id, target.id)
            .all<{ media_key: string }>()
        : { results: [] as Array<{ media_key: string }> }
      const staleReactions = await stripMemberReactions(env, circle.id, target.id)
      const systemId = `s_${hex(rand(8))}`
      const systemBody = deleteContent
        ? `${target.name} was removed and their messages were deleted`
        : `${target.name} was removed from the orbit`
      // Media goes first so a failed R2 delete leaves the member removable again.
      await deleteMedia(env, (mediaRows.results || []).map((r) => r.media_key))
      // Claim the row atomically: two removers cannot both win.
      const claim = await env.DB.prepare(
        `UPDATE members SET removed_at = ?, removed_by = ?, recovery_hash = NULL, rejoin_hash = NULL,
           token_hash = ?, phone = NULL, note = NULL, state = NULL, state_at = NULL,
           place_lat = NULL, place_lng = NULL, place_acc = NULL, place_at = NULL, place_label = NULL
         WHERE id = ? AND circle_id = ? AND removed_at IS NULL`,
      )
        .bind(now, member.id, await sha256hex(b64u(rand(32))), target.id, circle.id)
        .run()
      if ((claim.meta?.changes || 0) !== 1) return fail('not_found', 404)
      const oldRoom = roomFor(circle)
      const nextRoom = hex(rand(12))
      const statements = [
        // Every removal moves the remaining members to a fresh room. The
        // removed socket and any unused ticket stay in the old room and get
        // no future broadcasts, without waiting for the ticket to expire.
        env.DB.prepare('UPDATE circles SET rt_room = ? WHERE id = ?').bind(nextRoom, circle.id),
        env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(target.id),
        env.DB.prepare('DELETE FROM subs WHERE member_id = ?').bind(target.id),
        // An ask aimed at a removed member would wait forever, so it always goes.
        env.DB.prepare("DELETE FROM messages WHERE circle_id = ? AND kind = 'ask' AND meta LIKE ?").bind(
          circle.id,
          `%"to":"${target.id}"%`,
        ),
        ...staleReactions.map((row) => env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ?').bind(row.meta, row.id)),
        env.DB.prepare(
          'INSERT INTO messages (id, circle_id, seq, member_id, kind, body, created_at) SELECT ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ? FROM messages WHERE circle_id = ?',
        ).bind(systemId, circle.id, member.id, 'system', systemBody, now, circle.id),
      ]
      if (deleteContent) {
        statements.push(
          env.DB.prepare('DELETE FROM messages WHERE circle_id = ? AND member_id = ?').bind(circle.id, target.id),
          env.DB.prepare('DELETE FROM moments WHERE circle_id = ? AND created_by = ?').bind(circle.id, target.id),
        )
      }
      await env.DB.batch(statements)
      const removedRow = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(target.id).first<MemberRow>()
      const systemRow = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(systemId).first<MessageRow>()
      const removeEvents: Array<{ event: string; data: unknown }> = [
        {
          event: 'member',
          data: { action: 'remove', member: memberEvent(removedRow || target), deleteContent },
        },
      ]
      if (systemRow) removeEvents.push({ event: 'msg', data: { message: await messageOut(env, origin, systemRow) } })
      for (const row of staleReactions) {
        removeEvents.push({ event: 'msg.meta', data: { id: row.id, meta: JSON.parse(row.meta), seq: row.seq } })
      }
      publishRoom(env, ctx, oldRoom, removeEvents)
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
    const dropped = await env.DB.prepare(
      'DELETE FROM members WHERE id = ? AND circle_id = ? AND removed_at IS NOT NULL AND removed_at > ?',
    )
      .bind(target.id, circle.id, Date.now() - RESERVE_TTL)
      .run()
    if ((dropped.meta?.changes || 0) !== 1) return fail('not_found', 404)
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
      await env.DB.prepare('UPDATE messages SET body = ?, edited_at = ? WHERE id = ?').bind(text, now, id).run()
      publish(env, ctx, circle.id, 'msg.edit', { id, body: text, editedAt: now, seq: row.seq })
      return json({ ok: true, body: text, editedAt: now })
    }

    if (action === '/delete' && method === 'POST') {
      if (!(await allow(env, `del:${member.id}`, 60, 600_000))) return fail('rate_limited', 429)
      if (row.member_id !== member.id) return fail('forbidden', 403)
      // Media first: if R2 fails, the row stays and the delete can be retried.
      if (row.media_key) await deleteMedia(env, [row.media_key])
      await env.DB.prepare(
        'UPDATE messages SET deleted = 1, body = NULL, media_key = NULL, pinned = 0 WHERE id = ?',
      )
        .bind(id)
        .run()
      publish(env, ctx, circle.id, 'msg.del', { id, seq: row.seq })
      return json({ ok: true })
    }

    if (action === '/answer' && method === 'POST') {
      if (!(await allow(env, `answer:${member.id}`, 60, 600_000))) return fail('rate_limited', 429)
      if (row.kind !== 'ask') return fail('not_ask', 409)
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
      await env.DB.prepare('UPDATE messages SET meta = ? WHERE id = ?').bind(packed, id).run()
      publish(env, ctx, circle.id, 'msg.meta', { id, meta, seq: row.seq })
      return json({ ok: true, meta })
    }

    if (action === '/pin' && method === 'POST') {
      if (!(await allow(env, `pin:${member.id}`, 30, 600_000))) return fail('rate_limited', 429)
      const body = (await req.json().catch(() => null)) as any
      const pinned = body?.pinned !== false
      await env.DB.prepare('UPDATE messages SET pinned = 0 WHERE circle_id = ?').bind(circle.id).run()
      if (pinned) await env.DB.prepare('UPDATE messages SET pinned = 1 WHERE id = ?').bind(id).run()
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
  if (momentMatch && method === 'POST') {
    if (!(await allow(env, `momentdone:${member.id}`, 120, 3600_000))) return fail('rate_limited', 429)
    const id = momentMatch[1]
    const row = await env.DB.prepare('SELECT * FROM moments WHERE id = ? AND circle_id = ?')
      .bind(id, circle.id)
      .first<any>()
    if (!row) return fail('not_found', 404)
    await env.DB.prepare('UPDATE moments SET done = 1 WHERE id = ?').bind(id).run()
    publish(env, ctx, circle.id, 'moments', { action: 'done', id })
    return json({ ok: true })
  }

  if (path === '/api/tone' && method === 'POST') {
    if (!env.OPENAI_API_KEY) return fail('ai_not_configured', 503)
    if (!(await allow(env, `tone:${member.id}`, 40, 3600_000))) return fail('rate_limited', 429)
    const body = (await req.json().catch(() => null)) as any
    const text = String(body?.text || '').trim().slice(0, 600)
    const tone = String(body?.tone || 'sweeter').slice(0, 20)
    if (!text) return fail('empty')
    const model = env.TONE_MODEL || 'deepseek-v4-flash'
    const system =
      'You rewrite short messages for a tiny private chat between close friends and partners. ' +
      'Rewrite the message in the requested tone. Reply with ONLY the rewritten message: ' +
      'no quotation marks, no explanation, no preamble, no signature. Keep emoji only if they were already there. ' +
      'Stay under 300 characters and keep the original language.'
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
      if (!res.ok) {
        console.warn('tone upstream', res.status, (await res.text().catch(() => '')).slice(0, 200))
        return fail('ai_unavailable', 502)
      }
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
    const data = JSON.stringify({ endpoint, keys: { p256dh, auth: auth_key } })
    await env.DB.prepare(
      'INSERT INTO subs (endpoint, member_id, circle_id, data, created_at) VALUES (?, ?, ?, ?, ?) ' +
        'ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, circle_id = excluded.circle_id, data = excluded.data',
    )
      .bind(endpoint, member.id, circle.id, data, Date.now())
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
    const rows = await env.DB.prepare('SELECT endpoint, data FROM subs WHERE member_id = ?')
      .bind(member.id)
      .all<{ endpoint: string; data: string }>()
    const subs = rows.results || []
    const results: string[] = []
    for (const row of subs) {
      const res = await sendPush(env, JSON.parse(row.data) as PushSub, {
        title: 'Orbit',
        body: 'Signals are live on this device.',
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
      if (method === 'OPTIONS') return new Response(null, { status: 204 })
      if (!env.APP_SECRET) return secure(fail('not_configured', 503))
      try {
        // Health, config and signed media never touch D1: a probe should not
        // pay for schema setup on a cold isolate.
        const needsDb =
          url.pathname !== '/api/health' &&
          url.pathname !== '/api/config' &&
          !url.pathname.startsWith('/api/m/') &&
          !url.pathname.startsWith('/api/t/')
        if (needsDb) await boot(env)
        return secure(await api(req, env, ctx, url))
      } catch (e) {
        console.error('orbit api error', url.pathname, e)
        return secure(fail('server_error', 500))
      }
    }

    // Serve the built shell; fall back to the app for client routes.
    const asset = await env.ASSETS.fetch(req)
    if (asset.status === 404 && method === 'GET' && !url.pathname.includes('.')) {
      return env.ASSETS.fetch(new Request(new URL('/', url).toString(), req))
    }
    return asset
  },
}

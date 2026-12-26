// Web Push for Workers: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291).
// No dependencies, no Node shims — only WebCrypto.
const enc = new TextEncoder()
const subtle = crypto.subtle

/** WebCrypto's DOM typings want an ArrayBuffer-backed view; our byte arrays are always that. */
const bs = (value: Uint8Array): BufferSource => value as unknown as BufferSource

export const b64u = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const unb64u = (value: string): Uint8Array =>
  Uint8Array.from(
    atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')),
    (c) => c.charCodeAt(0),
  )

function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bits: number): Promise<Uint8Array> {
  const key = await subtle.importKey('raw', bs(ikm), 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: bs(salt), info: bs(info) }, key, bits))
}

export type PushSub = {
  endpoint: string
  keys: { p256dh: string; auth: string }
  preview?: boolean
  muted?: boolean
  quiet?: boolean
  tz?: number
}

/** Whether this device should skip a chat alert for this message kind. */
export function pushSkip(sub: PushSub, kind: string, now = Date.now()): boolean {
  const hour = new Date(now + (sub.tz || 0) * 6e4).getUTCHours()
  return !!(sub.muted || (sub.quiet && kind !== 'ask' && (hour >= 22 || hour < 7)))
}

function point(jwk: any): Uint8Array | null {
  if (!jwk?.x || !jwk?.y) return null
  const p = cat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y))
  return p.length === 65 ? p : null
}

/** The public half of the VAPID keypair, as the browser needs it. */
export function vapidPublicKey(jwkJson: string | undefined): string | null {
  if (!jwkJson) return null
  try {
    const p = point(JSON.parse(jwkJson))
    return p ? b64u(p) : null
  } catch {
    return null
  }
}

async function vapidHeader(endpoint: string, jwkJson: string, sub: string): Promise<string | null> {
  let jwk: any
  let pub: Uint8Array | null
  try {
    jwk = JSON.parse(jwkJson)
    pub = point(jwk)
  } catch {
    return null
  }
  if (!pub || !jwk.d) return null
  const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const header = b64u(enc.encode('{"typ":"JWT","alg":"ES256"}'))
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub })))
  const input = `${header}.${claims}`
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bs(enc.encode(input))))
  return `vapid t=${input}.${b64u(sig)}, k=${b64u(pub)}`
}

/** Encrypts a payload for one subscription using the aes128gcm content encoding. */
export async function encryptPayload(sub: PushSub, payload: Uint8Array): Promise<Uint8Array | null> {
  try {
    const ua = unb64u(sub.keys.p256dh)
    const auth = unb64u(sub.keys.auth)
    if (ua.length !== 65 || auth.length !== 16) return null
    const eph = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    const pub = new Uint8Array(await subtle.exportKey('raw', eph.publicKey))
    const peer = await subtle.importKey('raw', bs(ua), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
    const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: peer }, eph.privateKey, 256))
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), ua, pub), 256)
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 128)
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 96)
    const aes = await subtle.importKey('raw', bs(cek), 'AES-GCM', false, ['encrypt'])
    const cipher = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: bs(nonce) }, aes, bs(cat(payload, new Uint8Array([2])))))
    const rs = new Uint8Array(4)
    new DataView(rs.buffer).setUint32(0, 4096, false)
    return cat(salt, rs, new Uint8Array([pub.length]), pub, cipher)
  } catch {
    return null
  }
}

export type PushResult = 'ok' | 'gone' | 'error'

export async function sendPush(env: { VAPID_JWK?: string; VAPID_SUBJECT?: string }, sub: PushSub, message: Record<string, unknown>): Promise<PushResult> {
  if (!env.VAPID_JWK) return 'error'
  try {
    if (new URL(sub.endpoint).protocol !== 'https:') return 'error'
    const auth = await vapidHeader(sub.endpoint, env.VAPID_JWK, env.VAPID_SUBJECT || 'mailto:orbit@freebuff.site')
    if (!auth) return 'error'
    const body = await encryptPayload(sub, enc.encode(JSON.stringify(message)))
    if (!body) return 'error'
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: { TTL: '86400', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: auth, Urgency: 'high' },
      body: bs(body),
      signal: AbortSignal.timeout(8000),
    })
    return res.status === 200 || res.status === 201 ? 'ok' : res.status === 404 || res.status === 410 ? 'gone' : 'error'
  } catch {
    return 'error'
  }
}

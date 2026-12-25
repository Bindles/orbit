// Web Push for Workers: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291).
// No dependencies, no Node shims — only WebCrypto, which every Worker has.

const enc = new TextEncoder()

/** WebCrypto's DOM typings want an ArrayBuffer-backed view; our byte arrays are always that. */
const bs = (value: Uint8Array): BufferSource => value as unknown as BufferSource

export function b64u(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function unb64u(value: string): Uint8Array {
  const s = value.replace(/-/g, '+').replace(/_/g, '/')
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  const raw = atob(s + pad)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function cat(...parts: Uint8Array[]): Uint8Array {
  let len = 0
  for (const p of parts) len += p.length
  const out = new Uint8Array(len)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bits: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', bs(ikm), 'HKDF', false, ['deriveBits'])
  const out = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: bs(salt), info: bs(info) },
    key,
    bits,
  )
  return new Uint8Array(out)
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

/** The public half of the VAPID keypair, as the browser needs it. */
export function vapidPublicKey(jwkJson: string | undefined): string | null {
  if (!jwkJson) return null
  try {
    const jwk = JSON.parse(jwkJson)
    if (!jwk.x || !jwk.y) return null
    const point = cat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y))
    if (point.length !== 65) return null
    return b64u(point)
  } catch {
    return null
  }
}

async function vapidHeader(endpoint: string, jwkJson: string, sub: string): Promise<string | null> {
  let jwk: JsonWebKey
  try {
    jwk = JSON.parse(jwkJson)
  } catch {
    return null
  }
  if (!jwk.x || !jwk.y || !jwk.d) return null
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const aud = new URL(endpoint).origin
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64u(
    enc.encode(
      JSON.stringify({
        aud,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub,
      }),
    ),
  )
  const signingInput = `${header}.${claims}`
  const sig = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      enc.encode(signingInput) as unknown as BufferSource,
    ),
  )
  const pub = vapidPublicKey(jwkJson)
  if (!pub) return null
  return `vapid t=${signingInput}.${b64u(sig)}, k=${pub}`
}

/** Encrypts a payload for one subscription using the aes128gcm content encoding. */
export async function encryptPayload(sub: PushSub, payload: Uint8Array): Promise<Uint8Array | null> {
  try {
    const uaPublic = unb64u(sub.keys.p256dh)
    const authSecret = unb64u(sub.keys.auth)
    if (uaPublic.length !== 65 || authSecret.length !== 16) return null

    const eph = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair
    const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey))
    const uaKey = await crypto.subtle.importKey(
      'raw',
      bs(uaPublic),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    )
    const shared = new Uint8Array(
      await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256),
    )
    const salt = crypto.getRandomValues(new Uint8Array(16))

    const ikm = await hkdf(
      authSecret,
      shared,
      cat(enc.encode('WebPush: info\u0000'), uaPublic, asPublic),
      256,
    )
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\u0000'), 128)
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\u0000'), 96)

    // Single final record: payload followed by the 0x02 last-record delimiter.
    const record = cat(payload, new Uint8Array([2]))
    const aes = await crypto.subtle.importKey('raw', bs(cek), 'AES-GCM', false, ['encrypt'])
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(nonce) }, aes, bs(record)),
    )

    const rs = new Uint8Array(4)
    new DataView(rs.buffer).setUint32(0, 4096, false)
    return cat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher)
  } catch {
    return null
  }
}

export type PushResult = 'ok' | 'gone' | 'error'

export async function sendPush(
  env: { VAPID_JWK?: string; VAPID_SUBJECT?: string },
  sub: PushSub,
  message: Record<string, unknown>,
): Promise<PushResult> {
  if (!env.VAPID_JWK) return 'error'
  let endpointHost: string
  try {
    const u = new URL(sub.endpoint)
    if (u.protocol !== 'https:') return 'error'
    endpointHost = u.host
  } catch {
    return 'error'
  }
  try {
    const auth = await vapidHeader(
      sub.endpoint,
      env.VAPID_JWK,
      env.VAPID_SUBJECT || 'mailto:orbit@freebuff.site',
    )
    if (!auth) return 'error'
    const body = await encryptPayload(sub, enc.encode(JSON.stringify(message)))
    if (!body) return 'error'
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        TTL: '86400',
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        Authorization: auth,
        Urgency: 'high',
      },
      body: bs(body),
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 201 || res.status === 200) return 'ok'
    if (res.status === 404 || res.status === 410) return 'gone'
    console.warn('push rejected', res.status, endpointHost)
    return 'error'
  } catch (e) {
    console.warn('push failed', endpointHost, String(e).slice(0, 120))
    return 'error'
  }
}

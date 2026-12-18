// Creates the two server secrets Orbit needs, writing them straight to disk.
// Values are never printed: `sites_set_secret` reads the files by path.
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dir = path.join(root, '.secrets')
await mkdir(dir, { recursive: true })

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
// Keep only what the Worker imports.
const trimmed = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }
await writeFile(path.join(dir, 'vapid_jwk.json'), JSON.stringify(trimmed))

const bytes = crypto.getRandomValues(new Uint8Array(32))
const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
await writeFile(path.join(dir, 'app_secret.txt'), hex)

console.log('  .secrets/vapid_jwk.json   (VAPID_PRIVATE_JWK)')
console.log('  .secrets/app_secret.txt   (APP_SECRET)')

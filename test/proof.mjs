// T19 Android proof: checks the M5 acceptance bar in one run.
// Run after a build: `bun run test:proof`. No server or browser needed.
import { readFile, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const pub = path.join(root, 'dist', 'public')
const checks = []
const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail })

async function text(file) {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return null
  }
}

const app = await text(path.join(pub, 'app.js'))
const swBuilt = await text(path.join(pub, 'sw.js'))
const swSource = await text(path.join(root, 'src', 'client', 'sw.js'))
const appSource = await text(path.join(root, 'src', 'client', 'app.ts'))
const manifestText = await text(path.join(pub, 'manifest.webmanifest'))
const sw = swBuilt ?? swSource ?? ''
const offlineHtml = await text(path.join(root, 'src', 'client', 'offline.html'))
const offlineCss = await text(path.join(root, 'src', 'client', 'offline.css'))

// 1. App bundle gzip at least 1.5 kB under the 50 kB budget.
const LIMIT = 50 * 1024
const MARGIN = 1536
if (!app) {
  check('app gzip at least 1.5 kB under 50 kB', false, 'dist/public/app.js missing — run bun run build first')
} else {
  const gz = gzipSync(app, { level: 9 }).length
  check(
    'app gzip at least 1.5 kB under 50 kB',
    gz <= LIMIT - MARGIN,
    `${gz.toLocaleString('en-US')} B / ${LIMIT.toLocaleString('en-US')} B (${(LIMIT - gz).toLocaleString('en-US')} B under)`,
  )
}

// 2. Shell cache list: same-origin static paths only, no API or token URLs.
const shellBlock = sw.match(/const SHELL\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? ''
const shell = [...shellBlock.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1])
const badShell = shell.filter((url) => {
  if (!url.startsWith('/') || url.startsWith('//')) return true
  if (/^\/api(\/|$|\?)/.test(url)) return true
  if (/[?&](token|key|code|invite|rejoin|auth|session|jwt)=/i.test(url)) return true
  if (/bearer|token|secret/i.test(url)) return true
  return false
})
check(
  'shell cache list has no API or token URLs',
  shell.length >= 5 && badShell.length === 0,
  badShell.length ? `bad: ${badShell.join(', ')}` : `${shell.length} shell entries, all static`,
)

// 3. Manifest fields.
let manifest = null
try {
  manifest = manifestText ? JSON.parse(manifestText) : null
} catch {
  manifest = null
}
const icons = manifest?.icons ?? []
const hasIcon = (sizes, purpose) =>
  icons.some((icon) => icon.sizes === sizes && icon.type === 'image/png' && (!purpose || icon.purpose === purpose))
const manifestProblems = []
if (!manifest) manifestProblems.push('missing or invalid manifest')
else {
  if (manifest.name !== 'Orbit') manifestProblems.push('name')
  if (manifest.short_name !== 'Orbit') manifestProblems.push('short_name')
  if (manifest.start_url !== '/') manifestProblems.push('start_url')
  if (manifest.display !== 'standalone') manifestProblems.push('display')
  if (manifest.theme_color !== '#07060c') manifestProblems.push('theme_color')
  if (manifest.background_color !== '#07060c') manifestProblems.push('background_color')
  if (!hasIcon('192x192', 'any')) manifestProblems.push('icon 192 any')
  if (!hasIcon('512x512', 'any')) manifestProblems.push('icon 512 any')
  if (!hasIcon('512x512', 'maskable')) manifestProblems.push('icon 512 maskable')
  for (const icon of icons) {
    if (icon.src && !(await stat(path.join(pub, icon.src))).isFile()) manifestProblems.push(`file ${icon.src}`)
  }
}
check(
  'manifest fields correct',
  manifestProblems.length === 0,
  manifestProblems.length ? manifestProblems.join(', ') : 'name, start url, standalone, colours, 192/512/maskable icons',
)

// 4. Share target present.
const share = manifest?.share_target
const files = share?.params?.files?.[0] ?? {}
const shareOk =
  share?.action === '/share' &&
  share?.method === 'POST' &&
  share?.enctype === 'multipart/form-data' &&
  share?.params?.title === 'title' &&
  share?.params?.text === 'text' &&
  share?.params?.url === 'url' &&
  files.name === 'media' &&
  Array.isArray(files.accept) &&
  files.accept.includes('image/*')
check(
  'share target present',
  shareOk,
  shareOk ? 'POST /share multipart (title, text, url, media image/*)' : `share_target: ${JSON.stringify(share)}`,
)

// 5. Service worker registered and shipped with a fetch handler.
const registerInSource = /serviceWorker\.register\(\s*['"]\/sw\.js['"]/.test(appSource ?? '')
const register = registerInSource || /serviceWorker\.register\(\s*['"]\/sw\.js['"]/.test(app ?? '')
const swHasFetch = /addEventListener\(\s*['"]fetch['"]/.test(sw)
check(
  'service worker registered',
  register && swHasFetch && !!swBuilt,
  !swBuilt ? 'dist/public/sw.js missing' : register ? 'register(/sw.js) in app; fetch handler in worker' : 'register call missing',
)

// 6. Offline fallback present (cached branded page, navigation fallback and in-app offline line).
const offlinePage =
  /You are offline/.test(offlineHtml ?? '') &&
  /Try again/.test(offlineHtml ?? '') &&
  !/<script/i.test(offlineHtml ?? '') &&
  !!offlineCss &&
  shell.includes('/offline.html') &&
  shell.includes('/offline.css')
const offlineFallback =
  /caches\.match\(['"]\/offline\.html['"]\)/.test(sw) && /offline\(true\)/.test(sw) && /status:\s*200/.test(sw)
const offlineLine =
  /You are offline\. Messages send when you are back online\./.test(appSource ?? '') &&
  /You are offline/.test(app ?? '') &&
  /offline-retry/.test(appSource ?? '') &&
  /class: ?['"]offline-retry['"]/.test(app ?? '') &&
  /Still offline\. Try again\./.test(app ?? '') &&
  /retryConnection:/.test(app ?? '')
check(
  'offline fallback present',
  offlinePage && offlineFallback && offlineLine,
  offlinePage && offlineFallback && offlineLine
    ? 'cached offline page with Try again + navigation fallback; app offline line with Retry'
    : 'offline page, navigation fallback or app offline line/Retry missing',
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name} — ${item.detail}`)
}
console.log(`\nM5 proof: ${checks.length - failed}/${checks.length} checks passed`)
process.exit(failed ? 1 : 0)

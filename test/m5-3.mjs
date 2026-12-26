// M5.3 unit checks: error boundary copy, self-check output, storage caps and
// the clear-local-data plan.
import { readFileSync } from 'node:fs'
import {
  FAULT_TEXT,
  SNAP_LIMIT,
  clearPlan,
  faultView,
  selfCheckLines,
  snapshotFits,
} from '../src/client/reliability.ts'
import { safeStorage } from '../src/client/storage.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

const fault = faultView()
const appSource = readFileSync('src/client/app.ts', 'utf8')
check(
  'error boundary shows one plain line with Reload and no raw error',
  fault.text === FAULT_TEXT &&
    !fault.text.includes('\n') &&
    fault.action === 'Reload' &&
    /addEventListener\('error', fail\)/.test(appSource) &&
    /addEventListener\('unhandledrejection', fail\)/.test(appSource) &&
    /id: 'fault'/.test(appSource),
  `${fault.text} [${fault.action}]`,
)

const goodInput = {
  version: '0.9.0',
  build: 'abcdef1234',
  workerOk: true,
  swActive: true,
  pushKey: true,
  pushSupported: true,
  pushPermission: 'granted',
  pushSubscribed: true,
  sessionAt: 1_700_000_000_000,
  now: 1_700_000_000_000 + 2 * 86400_000,
}
const good = selfCheckLines(goodInput)
const labels = good.map((l) => l.label)
check(
  'self-check returns five pass lines with version, worker, worker state, push and session age',
  good.length === 5 &&
    ['App version', 'Worker reachable', 'Service worker active', 'Push state', 'Session age'].every((label, i) => labels[i] === label) &&
    good.every((l) => l.pass) &&
    good[0].detail.includes('0.9.0') &&
    good[0].detail.includes('abcdef1234') &&
    good[3].detail === 'On' &&
    good[4].detail === '2 d',
  good.map((l) => `${l.label}:${l.pass ? 'Pass' : 'Fail'}`).join(', '),
)

const bad = selfCheckLines({
  ...goodInput,
  version: '',
  build: '',
  workerOk: false,
  swActive: false,
  pushPermission: 'denied',
  sessionAt: null,
})
check(
  'self-check shows plain fail lines and no secret fields',
  bad.every((l) => !l.pass) &&
    bad[0].detail === 'Not reported' &&
    bad[1].detail === 'No answer' &&
    bad[2].detail === 'Not active' &&
    bad[3].detail === 'Blocked' &&
    bad[4].detail === 'Unavailable' &&
    bad.every((l) => Object.keys(l).sort().join(',') === 'detail,label,pass') &&
    !JSON.stringify(bad).toLowerCase().includes('token'),
  bad.map((l) => l.detail).join(', '),
)

check(
  'snapshot cap accepts the limit and rejects one character over',
  SNAP_LIMIT === 96 * 1024 && snapshotFits('x'.repeat(SNAP_LIMIT)) && !snapshotFits('x'.repeat(SNAP_LIMIT + 1)),
  `${SNAP_LIMIT} chars`,
)

const plan = clearPlan(
  ['orbit.token', 'orbit.snap.v1', 'orbit.draft.c1', 'orbit.fs', 'orbit.sound', 'other'],
  ['orbit-abc123', 'orbit-share-v1', 'third-party-cache'],
)
check(
  'clear-data path removes snapshot, drafts and orbit caches but keeps sign-in and prefs',
  plan.keys.sort().join(',') === 'orbit.draft.c1,orbit.snap.v1' &&
    plan.caches.sort().join(',') === 'orbit-abc123,orbit-share-v1' &&
    !plan.keys.includes('orbit.token') &&
    !plan.keys.includes('orbit.fs') &&
    !plan.caches.includes('third-party-cache'),
  `${plan.keys.join(', ')} | ${plan.caches.join(', ')}`,
)

// Guarded storage: blocked localStorage must not stop startup or lose settings.
const blocked = safeStorage(
  Object.defineProperty({}, 'localStorage', {
    get() {
      throw new Error('SecurityError')
    },
  }),
)
blocked.setItem('orbit.theme', 'violet')
blocked.setItem('orbit.draft.c1', 'hello')
blocked.removeItem('orbit.draft.c1')
check(
  'safe storage falls back to memory when localStorage is blocked',
  blocked.getItem('orbit.theme') === 'violet' &&
    blocked.getItem('orbit.draft.c1') === null &&
    blocked.getItem('missing') === null &&
    blocked.keys().join(',') === 'orbit.theme',
  blocked.keys().join(','),
)

let stored = { 'orbit.theme': 'amber' }
const full = safeStorage({
  localStorage: {
    getItem: (k) => stored[k] ?? null,
    setItem: (k, v) => {
      if (k === 'orbit.snap.v1') throw new Error('QuotaExceededError')
      stored[k] = v
    },
    removeItem: (k) => delete stored[k],
  },
})
full.setItem('orbit.snap.v1', 'large')
full.setItem('orbit.theme', 'mint')
check(
  'safe storage keeps a write in memory when the disk is full',
  full.getItem('orbit.snap.v1') === 'large' &&
    full.getItem('orbit.theme') === 'mint' &&
    stored['orbit.theme'] === 'mint' &&
    full.keys().includes('orbit.snap.v1'),
  full.keys().join(','),
)

const miniSource = readFileSync('src/client/mini.ts', 'utf8')
check(
  'startup guards: app storage is wrapped, boot failure leaves the boot screen, mini reads are guarded',
  /const localStorage = safeStorage\(window\)/.test(appSource) &&
    /boot\(\)\.then\(\s*\n\s*\(\) => hideBoot\(\),\s*\n\s*\(e\) => \{\s*\n\s*hideBoot\(\)/.test(appSource) &&
    /const lsGet = /.test(miniSource) &&
    /lsGet\(TOKEN_KEY\)/.test(miniSource) &&
    /lsGet\('orbit.theme'\)/.test(miniSource),
  'storage wrapper, boot catch, mini helpers',
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM5.3 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

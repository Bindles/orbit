// Lazy chunk loader checks: one fetch per chunk, failure clears the slot,
// reports the error and the next call retries. Also checks the shipped split:
// every feature is a dynamic import precached by the service worker, and the
// failure path shows a clear message.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { lazyLoader } from '../src/client/lazy.ts'

let pass = 0
let fail = 0
const check = (name, cond, detail = '') => {
  if (cond) {
    pass++
    console.log(`ok   ${name}`)
  } else {
    fail++
    console.log(`FAIL ${name}${detail ? ' :: ' + detail : ''}`)
  }
}

// Concurrent taps share one in-flight fetch.
let loads = 0
const loadOnce = lazyLoader(
  async () => {
    loads++
    return { ok: true }
  },
  () => undefined,
)
const [a, b, c] = await Promise.all([loadOnce(), loadOnce(), loadOnce()])
check('lazy loader fetches once for concurrent callers', loads === 1 && a === b && b === c && a.ok, { loads })

// A rejected load reports once, clears the slot, and the next call retries.
let attempts = 0
let errors = 0
let lastError = null
const flaky = lazyLoader(
  async () => {
    attempts++
    if (attempts === 1) throw new Error('network down')
    return { loaded: attempts }
  },
  (err) => {
    errors++
    lastError = err
  },
)
let firstFailed = false
try {
  await flaky()
} catch (err) {
  firstFailed = err instanceof Error && err.message === 'network down'
}
const retried = await flaky()
check(
  'failed chunk load reports, clears the slot and retries on the next tap',
  firstFailed && errors === 1 && lastError?.message === 'network down' && attempts === 2 && retried.loaded === 2,
  { attempts, errors, firstFailed },
)
// A successful load is cached for later calls.
const again = await flaky()
check('successful chunk load stays cached', attempts === 2 && again === retried, { attempts })

// Shipped split: core uses dynamic imports for feature chunks, the worker
// precaches them, and a failure shows a clear message instead of silence.
const appSource = readFileSync('src/client/app.ts', 'utf8')
const featureFiles = readdirSync('src/client/features').filter((f) => f.endsWith('.ts'))
const dynamicImports = [...appSource.matchAll(/import\('\.\/features\/([a-z]+)'\)/g)].map((m) => m[1])
check(
  'every feature is a lazy dynamic import outside the core startup path',
  featureFiles.length >= 5 &&
    ['play', 'people', 'moments', 'settings', 'install', 'admin', 'admintools', 'gate', 'share', 'locate', 'palette', 'media', 'live'].every((n) =>
      dynamicImports.includes(n),
    ) &&
    appSource.includes("const loadInstall = lazyLoader(chunkLoad(() => import('./features/install')), lazyError)") &&
    appSource.includes("const loadAdminTools = lazyLoader(chunkLoad(() => import('./features/admintools')), lazyError)") &&
    appSource.includes('runPart(loadAdminTools, (x) => x.openCheckup())') &&
    appSource.includes('runPart(loadAdmin, (x) => x.openAdmin())') &&
    !/^import .*features\//m.test(appSource),
  { featureFiles: featureFiles.length, dynamicImports },
)
const swSource = readFileSync('src/client/sw.js', 'utf8')
const buildSource = readFileSync('scripts/build.mjs', 'utf8')
check(
  'service worker caches hashed feature chunks and lazy CSS on use and precaches only the first-screen shell',
  swSource.includes("'/app.js?v=__V__'") &&
    !swSource.includes('/*__LAZY_CHUNKS__*/') &&
    swSource.includes('HASHED.test(url.pathname + url.search)') &&
    swSource.includes('keep(request, res)') &&
    swSource.includes("'/offline.html'") &&
    buildSource.includes('chunkNames'),
)
check(
  'shell data (icons, prompt decks, empty art) is lazy JSON fetched after first screen and chat CSS loads after first screen',
  appSource.includes("fetch('/shell.json' + assetVer())") &&
    appSource.includes("loadCss('chat.css')") &&
    appSource.includes("loadCss('features.css')") &&
    !appSource.includes('people.css') &&
    buildSource.includes("writeFile(path.join(pub, 'shell.json'), shellJson") &&
    !/^import .*shell'/m.test(appSource) &&
    !/^import .*features\//m.test(appSource) &&
    appSource.includes("window.addEventListener(name, kickIdle"),
)
check(
  'failed chunk load shows a clear retry message',
  appSource.includes("const lazyError = () => toast('Could not load. Try again.', 2600)") &&
    appSource.includes('lazyLoader('),
)

console.log(`\nLazy chunk checks: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)

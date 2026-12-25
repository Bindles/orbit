// One command for the browser end-to-end suite.
// Builds the app, reuses a healthy local server on :8787 or starts and stops
// its own, resets rate limits, and runs Playwright with Chromium, Firefox or
// WebKit. Default: all three; select one with `--browser chromium|firefox|webkit`.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const bun = process.execPath
const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:8787'
const SCREENSHOT_PATTERN = 'test-results/e2e/<browser>/<test-slug>.png'
const BROWSERS = ['chromium', 'firefox', 'webkit']

let server = null
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function run(args) {
  const result = spawnSync(bun, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    throw new Error(`bun ${args.join(' ')} failed with exit code ${result.status ?? 'unknown'}`)
  }
}

async function healthy() {
  try {
    const res = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitHealthy(maxMs) {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    if (await healthy()) return true
    await sleep(300)
  }
  return false
}

function stop(child) {
  if (!child || child.exitCode !== null || child.killed) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      try {
        child.kill('SIGTERM')
      } catch {
        /* already gone */
      }
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stop(server)
    process.exit(130)
  })
}

function parseArgs(argv) {
  let build = true
  let browser = 'all'
  const passthrough = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--no-build') {
      build = false
      continue
    }
    if (arg === '--browser' || arg.startsWith('--browser=')) {
      const value = arg === '--browser' ? argv[++i] : arg.slice('--browser='.length)
      if (!value) throw new Error('--browser needs one of: all, chromium, firefox, webkit')
      const name = value.toLowerCase()
      if (name !== 'all' && !BROWSERS.includes(name)) {
        throw new Error(`Unknown browser "${value}". Use: all, chromium, firefox, webkit`)
      }
      browser = name
      continue
    }
    if (arg === '--only') {
      const value = argv[++i]
      if (!value) throw new Error('--only needs a test name')
      passthrough.push('--grep', value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      continue
    }
    passthrough.push(arg)
  }
  return { build, browser, passthrough }
}

function resetAttempts() {
  const result = spawnSync(bun, ['run', 'test:reset'], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) {
    throw new Error(`bun run test:reset failed with exit code ${result.status ?? 'unknown'}`)
  }
}

let code = 0
const started = Date.now()

try {
  const { build, browser, passthrough } = parseArgs(process.argv.slice(2))
  if (build) run(['run', 'build'])

  if (await healthy()) {
    console.log('\n  Using the local server already on 127.0.0.1:8787\n')
  } else {
    console.log('\n  Starting the local server...\n')
    server = spawn(bun, ['run', 'local'], {
      cwd: root,
      stdio: 'inherit',
      detached: process.platform !== 'win32',
    })
    if (!(await waitHealthy(120_000))) {
      throw new Error('The local server did not become healthy within 120 seconds.')
    }
  }

  // A fresh local D1 has no tables until the Worker boots; health skips that.
  await fetch(BASE + '/api/me')
    .then((res) => res.text())
    .catch(() => undefined)
  resetAttempts()
  const selected = browser === 'all' ? BROWSERS : [browser]
  for (const name of selected) {
    console.log(`\n  Running the browser end-to-end suite (${name})...\n`)
    const result = spawnSync(bun, ['run', 'playwright', 'test', `--project=${name}`, ...passthrough], {
      cwd: root,
      stdio: 'inherit',
    })
    if ((result.status ?? 1) !== 0) code = 1
    resetAttempts()
  }
  if (code !== 0) {
    console.error('\nE2E FAILED (one or more browsers failed).')
    console.error(`Failure screenshot pattern: ${SCREENSHOT_PATTERN}`)
  }
} catch (e) {
  console.error('\nE2E FAILED: ' + (e?.message || e))
  code = 1
} finally {
  stop(server)
  try {
    resetAttempts()
  } catch (e) {
    console.error('Could not clear local rate-limit attempts: ' + (e?.message || e))
  }
}

if (code === 0) {
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`\nE2E PASSED in ${seconds}s. No test circles left behind (each test cleans up in its fixture).\n`)
} else {
  console.error(`Elapsed: ${((Date.now() - started) / 1000).toFixed(1)}s\n`)
}
process.exit(code)

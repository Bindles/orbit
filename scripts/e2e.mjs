// One command for the browser end-to-end suite.
// Builds the app, reuses a healthy local server on :8787 or starts and stops
// its own, resets rate limits, and runs Playwright with Chromium.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const bun = process.execPath
const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:8787'
const SCREENSHOT_PATTERN = 'test-results/e2e/<test-title>.png'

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
  const passthrough = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--no-build') {
      build = false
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
  return { build, passthrough }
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
  const { build, passthrough } = parseArgs(process.argv.slice(2))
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

  resetAttempts()
  console.log('\n  Running the browser end-to-end suite...\n')
  const result = spawnSync(bun, ['run', 'playwright', 'test', ...passthrough], {
    cwd: root,
    stdio: 'inherit',
  })
  code = result.status ?? 1
  if (code !== 0) {
    console.error(`\nE2E FAILED (exit code ${code}).`)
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

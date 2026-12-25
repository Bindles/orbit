// One command for every check: types, build, reset, feature tests, smoke tests.
// It reuses a healthy local server on :8787, or starts and stops its own.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const bun = process.execPath
const BASE = 'http://127.0.0.1:8787'

let server = null
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function run(args) {
  const result = spawnSync(bun, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) throw new Error(`bun ${args.join(' ')} failed with exit code ${result.status ?? 'unknown'}`)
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

let code = 0

try {
  run(['run', 'typecheck'])
  run(['run', 'build'])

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

  // Health and config skip schema setup, so a fresh local D1 still has no
  // tables. Ask an API route to boot the Worker and run migrations first.
  await fetch(BASE + '/api/me')
    .then((res) => res.text())
    .catch(() => undefined)

  run(['run', 'test:reset'])
  run(['run', 'test'])
} catch (e) {
  console.error('\nCHECK FAILED: ' + (e?.message || e))
  code = 1
} finally {
  stop(server)
}

process.exit(code)

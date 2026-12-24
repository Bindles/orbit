// Local-only launch and navigation timing for the production build.
// Runs 5 cold launches in Chromium with a phone profile and 4x CPU throttle,
// prints each run and the median, and removes its test circle afterwards.
// Usage: bun run build && bun run perf:launch
import { spawn, spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, devices } from 'playwright'

const root = join(import.meta.dirname, '..')
const BASE = process.env.PERF_BASE_URL || 'http://127.0.0.1:8787'
const RUNS = Number(process.env.PERF_RUNS || 5)
const CPU_RATE = Number(process.env.PERF_CPU_RATE || 4)
const SEED_MESSAGES = 60
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let server = null

function sqliteFiles(dir) {
  const out = []
  let entries = []
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const file = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sqliteFiles(file))
    else if (entry.name.endsWith('.sqlite')) out.push(file)
  }
  return out
}

async function resetAttempts() {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles(join(root, 'dev', '.wrangler'))) {
      try {
        const db = new DatabaseSync(file)
        try {
          db.exec('PRAGMA busy_timeout = 1000')
          db.exec('DELETE FROM attempts')
          return
        } finally {
          db.close()
        }
      } catch {
        /* wrong file or a short lock: try again */
      }
    }
    await sleep(150)
  }
  throw new Error('Could not clear local rate limits.')
}

async function healthy() {
  try {
    const res = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

async function ensureServer() {
  if (await healthy()) return
  console.log('Starting the local server...')
  server = spawn(process.execPath, ['run', 'local'], {
    cwd: root,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
  })
  for (let i = 0; i < 300; i++) {
    if (await healthy()) return
    await sleep(400)
  }
  throw new Error('The local server did not become healthy.')
}

function stopServer() {
  if (!server || server.exitCode !== null || server.killed) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try {
      server.kill('SIGTERM')
    } catch {
      /* already gone */
    }
  }
}

async function api(method, pathName, { token, body } = {}) {
  const headers = { origin: BASE }
  if (token) headers.authorization = `Bearer ${token}`
  let payload
  if (body !== undefined) {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const res = await fetch(BASE + pathName, { method, headers, body: payload })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) throw new Error(`${method} ${pathName} returned ${res.status}: ${text.slice(0, 200)}`)
  return data
}

async function seed() {
  await resetAttempts()
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const created = await api('POST', '/api/circle', {
    body: { name: 'Perf Owner', circleName: `Perf ${stamp}`, device: 'Perf phone', client: 'web' },
  })
  const token = created.token
  const lastBody = `Perf seed ${SEED_MESSAGES} ${stamp}`
  for (let i = 1; i <= SEED_MESSAGES; i++) {
    await api('POST', '/api/messages', {
      token,
      body: {
        kind: 'text',
        body: i === SEED_MESSAGES ? lastBody : `Perf seed ${i} ${stamp}`,
        clientId: `perf-${stamp}-${i}`,
      },
    })
  }
  return { token, circle: created.circle, lastBody }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const round = (n) => Math.round(n * 10) / 10

async function oneRun(browser, fixture, run) {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    deviceScaleFactor: 2,
    locale: 'en-US',
  })
  await context.addInitScript(
    ({ token, circleName }) => {
      try {
        localStorage.setItem('orbit.token', token)
      } catch {
        /* storage is available on the app origin */
      }
      const perf = { roomOpen: null, usable: null }
      window.__perf = perf
      const paintCheck = () => {
        const stage = document.querySelector('.stage')
        if (perf.roomOpen == null) {
          const h1 = document.querySelector('.top h1')
          if (stage && h1 && h1.textContent?.trim() === circleName && stage.getBoundingClientRect().width > 0) {
            perf.roomOpen = performance.now()
          }
        }
        if (perf.usable == null) {
          const textarea = document.querySelector('.composer textarea')
          const row = [...document.querySelectorAll('.msg')].find((item) => {
            const rect = item.getBoundingClientRect()
            return rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight
          })
          if (textarea && stage && row && textarea.getBoundingClientRect().width > 0) {
            perf.usable = performance.now()
          }
        }
        if (perf.roomOpen == null || perf.usable == null) requestAnimationFrame(paintCheck)
      }
      requestAnimationFrame(paintCheck)
    },
    { token: fixture.token, circleName: fixture.circle.name },
  )
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })

  await page.goto(BASE + '/', { waitUntil: 'commit' })
  await page.waitForFunction(() => window.__perf && window.__perf.usable != null, undefined, { timeout: 20_000 })
  const launch = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime
    const paints = performance.getEntriesByType('paint')
    return {
      paint: fcp ?? paints[0]?.startTime ?? null,
      roomOpen: window.__perf.roomOpen,
      usable: window.__perf.usable,
    }
  })

  await page.locator('.composer textarea').waitFor({ state: 'visible', timeout: 10_000 })
  const body = `Perf send ${run + 1} ${Date.now()}`
  await page.locator('.composer textarea').fill(body)
  await page.locator('.composer .cbtn.send').waitFor({ state: 'visible', timeout: 10_000 })
  const sendMs = await page.evaluate(
    (text) =>
      new Promise((resolve, reject) => {
        const button = document.querySelector('.composer .cbtn.send')
        if (!button) return reject(new Error('send button missing'))
        const start = performance.now()
        button.click()
        const deadline = start + 15_000
        const check = () => {
          const rows = [...document.querySelectorAll('.msg')].filter((row) => row.textContent?.includes(text))
          const done = rows.some((row) => !row.querySelector('.meta-line')?.textContent?.includes('sending…'))
          if (done) {
            requestAnimationFrame(() => resolve(performance.now() - start))
            return
          }
          if (performance.now() > deadline) return reject(new Error('send timeout'))
          requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      }),
    body,
  )

  await page.locator('.nav-btn[data-view="people"]').click()
  await page.locator('.sheet:not([hidden])').waitFor({ state: 'visible', timeout: 10_000 })
  const backMs = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const start = performance.now()
        history.back()
        const deadline = start + 10_000
        const check = () => {
          const sheet = document.querySelector('.sheet')
          const stage = document.querySelector('.stage')
          const textarea = document.querySelector('.composer textarea')
          if (!sheet && stage && textarea && textarea.getBoundingClientRect().width > 0) {
            requestAnimationFrame(() => resolve(performance.now() - start))
            return
          }
          if (performance.now() > deadline) return reject(new Error('back timeout'))
          requestAnimationFrame(check)
        }
        requestAnimationFrame(check)
      }),
  )

  await context.close()
  return {
    'first paint (FCP)': launch.paint,
    'first room open': launch.roomOpen,
    'usable room list': launch.usable,
    'send and see message': sendMs,
    'back to the list': backMs,
  }
}

async function cleanup(token) {
  try {
    await api('DELETE', '/api/circle', { token })
  } catch (e) {
    console.error('Perf circle cleanup failed: ' + e.message)
  }
}

let exitCode = 0
try {
  await ensureServer()
  const fixture = await seed()
  const browser = await chromium.launch()
  const runs = []
  try {
    for (let i = 0; i < RUNS; i++) {
      const result = await oneRun(browser, fixture, i)
      runs.push(result)
      console.log(
        `run ${i + 1}: ` +
          Object.entries(result)
            .map(([key, value]) => `${key} ${value == null ? 'n/a' : round(value) + ' ms'}`)
            .join(', '),
      )
    }
  } finally {
    await browser.close()
    await cleanup(fixture.token)
  }

  const keys = Object.keys(runs[0])
  console.log(
    `\nChromium ${devices['Pixel 7'].viewport.width}x${devices['Pixel 7'].viewport.height}, ` +
      `deviceScaleFactor 2, 4x CPU throttle, ${RUNS} runs (median):`,
  )
  console.log('| Metric | Median | Runs (ms) |')
  console.log('| --- | ---: | --- |')
  for (const key of keys) {
    const values = runs.map((run) => run[key]).filter((value) => value != null)
    console.log(
      `| ${key} | ${values.length ? round(median(values)) + ' ms' : 'n/a'} | ` +
        `${values.map((value) => round(value)).join(', ')} |`,
    )
  }
} catch (e) {
  console.error('Perf run failed: ' + (e?.message || e))
  exitCode = 1
} finally {
  stopServer()
}
process.exit(exitCode)

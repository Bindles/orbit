// Shared Playwright fixtures for the end-to-end suite.
// Every test gets a fresh browser context and its own test circle. Cleanup
// deletes that circle through the API and checks that the old token and key
// no longer work, so a failed step does not leave data behind.
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs/promises'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test as base, expect } from 'playwright/test'

export const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:8787'

function uniqueStamp() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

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

// Local-only test helper: each test gets a fresh circle, and circle creation
// is limited to 8/hour per IP. Clear the local rate-limit rows before each
// test so the full suite (and a single test) can always create its circle.
async function resetLocalAttempts() {
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of sqliteFiles(join(process.cwd(), 'dev', '.wrangler'))) {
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
        /* wrong database file or a short lock: try again */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error('Could not clear local rate limits before the test circle.')
}

async function request(method, pathName, { token, body } = {}) {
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
  return { status: res.status, ok: res.ok, data, text }
}

async function must(method, pathName, options, expected = 200) {
  const res = await request(method, pathName, options)
  if (res.status !== expected) {
    throw new Error(
      `${method} ${pathName} expected ${expected}, got ${res.status}: ${String(res.text || '').slice(0, 240)}`,
    )
  }
  return res.data
}

export async function createCircle() {
  await resetLocalAttempts()
  const circleName = `E2E ${uniqueStamp()}`
  const data = await must('POST', '/api/circle', {
    body: { name: 'E2E Owner', circleName, device: 'E2E Playwright', client: 'web' },
  })
  const extras = []
  const left = new Set()

  const circle = {
    circle: data.circle,
    owner: { token: data.token, key: data.signInKey, me: data.me },
    members: [data.me],
    extras,
    left,
    markLeft(id) {
      left.add(id)
    },
    async addMember(name = 'Ava', options = {}) {
      const body = options.invite
        ? { name, invite: options.invite, device: 'E2E Playwright', client: 'web' }
        : { name, code: data.circle.code, device: 'E2E Playwright', client: 'web' }
      const joined = await must('POST', '/api/join', { body })
      const member = { token: joined.token, key: joined.signInKey, me: joined.me }
      extras.push(member)
      circle.members.push(joined.me)
      return member
    },
    async seedMessage(body, token = data.token) {
      const res = await must('POST', '/api/messages', {
        token,
        body: { kind: 'text', body, clientId: `e2e-${uniqueStamp()}` },
      })
      return res.message
    },
    async cleanup() {
      const problems = []
      for (const extra of extras) {
        if (left.has(extra.me.id)) continue
        const res = await request('POST', '/api/leave', { token: extra.token, body: {} })
        if (![200, 401, 404].includes(res.status)) {
          problems.push(`leave ${extra.me.name} returned ${res.status}`)
        }
      }
      const deleted = await request('DELETE', '/api/circle', { token: data.token })
      if (![200, 401, 404].includes(deleted.status)) {
        problems.push(`delete circle returned ${deleted.status}`)
      }
      const oldSession = await request('GET', '/api/me', { token: data.token })
      if (oldSession.status !== 401) {
        problems.push(`old session still active (${oldSession.status})`)
      }
      const oldKey = await request('POST', '/api/signin', { body: { key: data.signInKey } })
      if (oldKey.status !== 401) {
        problems.push(`old key still signs in (${oldKey.status})`)
      }
      if (problems.length) throw new Error(`Test circle cleanup failed: ${problems.join('; ')}`)
    },
  }
  return circle
}

export const test = base.extend({
  page: async ({ page }, use) => {
    // Destructive steps (leave the circle) use a confirm dialog.
    page.on('dialog', (dialog) => void dialog.accept())
    await use(page)
  },
  circle: async ({}, use) => {
    const circle = await createCircle()
    await use(circle)
    await circle.cleanup()
  },
})

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === 'passed' || testInfo.status === 'skipped') return
  const browser = testInfo.project.name || 'browser'
  const dir = join('test-results', 'e2e', browser)
  const file = join(dir, `${slugify(testInfo.title)}.png`)
  try {
    await fs.mkdir(dir, { recursive: true })
    await page.screenshot({ path: file, fullPage: true, timeout: 5000 })
    await testInfo.attach('failure screenshot', { path: file, contentType: 'image/png' })
    console.log(`\nFailure screenshot (${browser}): ${file.replace(/\\/g, '/')}\n`)
  } catch (e) {
    console.error(`Could not save failure screenshot: ${e?.message || e}`)
  }
})

export { expect }

export async function enterRoom(page, circle, token = circle.owner.token) {
  await page.addInitScript((value) => {
    try {
      localStorage.setItem('orbit.token', value)
    } catch {
      /* storage is available on the app origin */
    }
  }, token)
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.stage')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.composer textarea')).toBeVisible()
  await expect(page.locator('.top h1')).toHaveText(circle.circle.name)
}

export async function openView(page, view) {
  await page.locator(`.nav-btn[data-view="${view}"]`).click()
}

export function visibleSheet(page) {
  return page.locator('.sheet:not([hidden])')
}

export function messageRow(page, text) {
  return page.locator('.msg').filter({ hasText: text }).first()
}

export { request }

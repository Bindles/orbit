// Local-only chat performance audit: seeds 50 rooms and 500 messages in one
// room into the local D1 database, opens the room in headless Brave, and
// reports open time, scroll frame timings, JS heap and snapshot size.
// Run with the local app build present: `bun run build && bun run perf:audit`.
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { Database } from 'bun:sqlite'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const BASE = 'http://127.0.0.1:8787'
const BRAVE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe'
const CDP_PORT = 9334
const ROOM_COUNT = 50
const TARGET_MESSAGES = 500

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const sha256 = (value) => createHash('sha256').update(value).digest('hex')

function sqliteFiles(dir) {
  const out = []
  let entries = []
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sqliteFiles(p))
    else if (entry.name.endsWith('.sqlite')) out.push(p)
  }
  return out
}

async function withLocalDb(fn) {
  const files = sqliteFiles(path.join(root, 'dev/.wrangler'))
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const file of files) {
      let db
      try {
        db = new Database(file)
        db.exec('PRAGMA busy_timeout = 3000')
        const hasCircles = db
          .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'circles'")
          .get()
        if (!hasCircles) {
          db.close()
          continue
        }
        const result = fn(db)
        db.close()
        return result
      } catch (e) {
        try {
          db?.close()
        } catch {}
      }
    }
    await sleep(200)
  }
  throw new Error('local D1 database with circles table not found')
}

function cleanupRooms(db) {
  db.exec("DELETE FROM messages WHERE circle_id LIKE 'perf_%'")
  db.exec("DELETE FROM sessions WHERE member_id LIKE 'perf_%'")
  db.exec("DELETE FROM members WHERE circle_id LIKE 'perf_%'")
  db.exec("DELETE FROM circles WHERE id LIKE 'perf_%'")
}

async function seed() {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = sha256(token)
  const anchor = sha256(randomBytes(32).toString('base64url'))
  const recovery = sha256(randomBytes(32).toString('base64url'))
  const now = Date.now()
  const targetId = 'perf_target'
  const ownerId = 'perf_owner'
  const otherId = 'perf_other'
  await withLocalDb((db) => {
    db.exec('BEGIN')
    try {
      cleanupRooms(db)
      const circle = db.query(
        'INSERT INTO circles (id, code, name, created_at, rt_room, rt_pending) VALUES (?, ?, ?, ?, NULL, 0)',
      )
      const member = db.query(
        `INSERT INTO members (id, circle_id, name, hue, token_hash, created_at, last_read_seq, recovery_hash, state, state_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'here', ?)`,
      )
      const session = db.query(
        `INSERT INTO sessions (token_hash, member_id, created_at, id, label, client, last_seen_at)
         VALUES (?, ?, ?, ?, 'Perf desktop', 'web', ?)`,
      )
      const message = db.query(
        `INSERT INTO messages (id, circle_id, seq, member_id, kind, body, media_key, meta, client_id, created_at, deleted, pinned)
         VALUES (?, ?, ?, ?, 'text', ?, NULL, '{}', NULL, ?, 0, 0)`,
      )
      circle.run(targetId, 'PERFROOM', 'Perf room', now)
      member.run(ownerId, targetId, 'Owner', 18, anchor, now, TARGET_MESSAGES, recovery, now)
      member.run(otherId, targetId, 'Ava', 340, sha256(randomBytes(32).toString('base64url')), now, 0, sha256(randomBytes(32).toString('base64url')), now)
      session.run(tokenHash, ownerId, now, randomBytes(16).toString('base64url').slice(0, 22), now)
      for (let i = 1; i <= TARGET_MESSAGES; i++) {
        const text = `Message ${i}: a normal chat line with a few words to measure layout and the stored snapshot.`
        message.run(
          `perf_m_${String(i).padStart(4, '0')}`,
          targetId,
          i,
          i % 2 ? ownerId : otherId,
          text,
          now - (TARGET_MESSAGES - i) * 120000,
        )
      }
      for (let r = 1; r < ROOM_COUNT; r++) {
        const id = `perf_room_${String(r).padStart(2, '0')}`
        const mid = `perf_member_${String(r).padStart(2, '0')}`
        circle.run(id, `PERF${String(r).padStart(2, '0')}`, `Room ${String(r).padStart(2, '0')}`, now - r * 3600000)
        member.run(mid, id, `Owner ${r}`, (r * 37) % 360, sha256(randomBytes(32).toString('base64url')), now, 2, sha256(randomBytes(32).toString('base64url')), now)
        for (let j = 1; j <= 2; j++) {
          message.run(
            `perf_msg_${String(r).padStart(2, '0')}_${j}`,
            id,
            j,
            mid,
            `Room ${r} message ${j}`,
            now - j * 60000,
          )
        }
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    const rooms = db.query("SELECT COUNT(*) AS n FROM circles WHERE id LIKE 'perf_%'").get().n
    const targetCount = db.query("SELECT COUNT(*) AS n FROM messages WHERE circle_id = 'perf_target'").get().n
    if (rooms !== ROOM_COUNT || targetCount !== TARGET_MESSAGES) {
      throw new Error(`seed mismatch: rooms ${rooms}, messages ${targetCount}`)
    }
  })
  return token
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
  if (await healthy()) return null
  console.log('Starting local server for the audit...')
  const child = spawn(process.execPath, ['run', 'local'], { cwd: root, stdio: 'ignore', detached: process.platform !== 'win32' })
  for (let i = 0; i < 90; i++) {
    if (await healthy()) return child
    await sleep(1000)
  }
  killTree(child)
  throw new Error('local server did not become healthy')
}

function killTree(child) {
  if (!child || child.exitCode !== null || child.killed) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try {
      child.kill('SIGTERM')
    } catch {}
  }
}

async function waitForJson(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return await res.json()
    } catch {}
    await sleep(250)
  }
  throw new Error(`no CDP response from ${url}`)
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let id = 0
    const pending = new Map()
    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const callId = ++id
          return new Promise((res, rej) => {
            pending.set(callId, { res, rej })
            ws.send(JSON.stringify({ id: callId, method, params }))
          })
        },
        close() {
          try {
            ws.close()
          } catch {}
        },
      })
    })
    ws.addEventListener('error', (e) => reject(new Error('CDP websocket error: ' + e?.message)))
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) rej(new Error(msg.error.message || 'CDP error'))
        else res(msg.result)
      }
    })
  })
}

async function main() {
  if (!existsSync(BRAVE)) throw new Error(`Brave not found at ${BRAVE}`)
  const server = await ensureServer()
  const token = await seed()
  const profile = mkdtempSync(path.join(tmpdir(), 'orbit-perf-'))
  let brave
  let cdp
  let page
  let cleanupDone = false
  const cleanup = async () => {
    if (cleanupDone) return
    cleanupDone = true
    cdp?.close()
    killTree(brave)
    await sleep(300)
    try {
      await withLocalDb((db) => {
        cleanupRooms(db)
        return true
      })
    } catch {}
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {}
    killTree(server)
  }
  process.on('SIGINT', () => {
    void cleanup().finally(() => process.exit(130))
  })
  try {
    brave = spawn(
      BRAVE,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${profile}`,
        '--window-size=390,844',
        '--hide-scrollbars',
        '--enable-precise-memory-info',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        'about:blank',
      ],
      { stdio: 'ignore' },
    )
    const targets = await waitForJson(`http://127.0.0.1:${CDP_PORT}/json/list`)
    page = targets.find((t) => t.type === 'page')
    if (!page?.webSocketDebuggerUrl) throw new Error('no Brave page target')
    cdp = await connectCdp(page.webSocketDebuggerUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Performance.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    const evalJs = async (expression) => {
      const out = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (out.exceptionDetails) {
        throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || 'page error')
      }
      return out.result?.value
    }
    const waitReady = async (ms = 12000) => {
      const start = Date.now()
      while (Date.now() - start < ms) {
        const state = await evalJs(
          `({ ready: document.readyState, stage: !!document.querySelector('.stage'), painted: performance.getEntriesByName('orbit:painted').length, title: document.title })`,
        )
        if (state?.ready === 'complete' && state.stage && state.painted) return state
        await sleep(100)
      }
      throw new Error('app did not paint in time')
    }

    // First visit sets the session token on the local origin. No snapshot yet.
    await cdp.send('Page.navigate', { url: BASE + '/' })
    for (let i = 0; i < 80; i++) {
      try {
        if ((await evalJs('document.readyState')) === 'complete') break
      } catch {}
      await sleep(100)
    }
    await evalJs(`localStorage.clear(); localStorage.setItem('orbit.token', ${JSON.stringify(token)});`)
    await cdp.send('Page.navigate', { url: BASE + '/?perf=fresh' })
    await waitReady()
    const cold = await evalJs(`({
      painted: performance.getEntriesByName('orbit:painted')[0]?.startTime || null,
      boot: performance.getEntriesByName('orbit:boot')[0]?.startTime || null,
      rows: document.querySelectorAll('.stream [data-key]').length
    })`)
    await sleep(900)

    const snap = await evalJs(`(() => {
      const raw = localStorage.getItem('orbit.snap.v1') || '';
      let messages = 0;
      try { messages = JSON.parse(raw).messages?.length || 0 } catch {}
      return { chars: raw.length, bytes: new Blob([raw]).size, messages };
    })()`)

    // Reload with the stored snapshot: cached paint before the fresh boot.
    await cdp.send('Page.navigate', { url: BASE + '/?perf=warm' })
    await waitReady()
    const warm = await evalJs(`({
      painted: performance.getEntriesByName('orbit:painted')[0]?.startTime || null,
      rows: document.querySelectorAll('.stream [data-key]').length
    })`)
    await sleep(400)

    // Load the older history pages until the 500-message room is loaded.
    const historyStart = Date.now()
    let historyPages = 0
    for (let i = 0; i < 13; i++) {
      const before = await evalJs(`document.getElementById('stage')?.scrollHeight || 0`)
      const clicked = await evalJs(`(() => {
        const b = document.querySelector('.earlier');
        if (!b || b.hidden || b.disabled) return false;
        b.click();
        return true;
      })()`)
      if (!clicked) break
      historyPages++
      for (let wait = 0; wait < 150; wait++) {
        await sleep(20)
        const state = await evalJs(`(() => {
          const b = document.querySelector('.earlier');
          return { done: !b || b.hidden || !b.disabled, height: document.getElementById('stage')?.scrollHeight || 0 };
        })()`)
        if (state.done && state.height !== before) break
        if (state.done && wait > 10) break
      }
    }
    const historyMs = Date.now() - historyStart

    // Frame timings while scrolling through the loaded 500-message transcript.
    const scroll = await evalJs(`new Promise((resolve) => {
      const stage = document.getElementById('stage');
      if (!stage) return resolve({ error: 'no stage' });
      stage.scrollTop = stage.scrollHeight;
      const total = Math.max(1, stage.scrollHeight - stage.clientHeight);
      let frame = 0;
      let slow = 0;
      let worst = 0;
      let last = performance.now();
      const start = last;
      const targetFrames = 180;
      const tick = (now) => {
        if (frame > 0) {
          const dt = now - last;
          if (dt > worst) worst = dt;
          if (dt > 50) slow++;
        }
        last = now;
        if (frame >= targetFrames) {
          resolve({
            frames: targetFrames,
            slow,
            worst: Math.round(worst * 10) / 10,
            avg: Math.round((now - start) / targetFrames * 10) / 10,
            scrollHeight: stage.scrollHeight,
            mounted: document.querySelectorAll('.stream [data-key]').length
          });
          return;
        }
        stage.scrollTop = Math.max(0, total * (1 - frame / targetFrames));
        frame++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`)

    try {
      await cdp.send('HeapProfiler.collectGarbage')
    } catch {}
    const metrics = await cdp.send('Performance.getMetrics')
    const metric = (name) => metrics.metrics.find((m) => m.name === name)?.value ?? null
    const heapUsed = metric('JSHeapUsedSize')
    const heapTotal = metric('JSHeapTotalSize')
    const nodes = metric('Nodes')
    const peakHeap = await evalJs(`performance.memory ? performance.memory.usedJSHeapSize : null`)

    console.log(
      JSON.stringify(
        {
          rooms: ROOM_COUNT,
          targetMessages: TARGET_MESSAGES,
          coldOpenMs: cold.painted,
          bootMarkMs: cold.boot,
          cachedOpenMs: warm.painted,
          historyPages,
          historyLoadMs: historyMs,
          scroll,
          memory: {
            jsHeapUsedMB: heapUsed ? Math.round((heapUsed / 1048576) * 10) / 10 : null,
            jsHeapTotalMB: heapTotal ? Math.round((heapTotal / 1048576) * 10) / 10 : null,
            performanceMemoryMB: peakHeap ? Math.round((peakHeap / 1048576) * 10) / 10 : null,
            domNodes: nodes,
          },
          snapshot: snap,
        },
        null,
        2,
      ),
    )
  } finally {
    await cleanup()
  }
}

main().catch((e) => {
  console.error(e?.stack || e)
  process.exit(1)
})

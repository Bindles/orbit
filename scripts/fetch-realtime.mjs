// Local-only helper: pulls the platform's published realtime Durable Object
// implementation and flips its LOCAL flag so workerd can serve it on 8788.
// Never deployed — the hosted site gets the binding injected by Sites.
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const URL = 'https://raw.githubusercontent.com/CodebuffAI/freebuff/main/common/src/sites/realtime-worker.ts'

const res = await fetch(URL)
if (!res.ok) throw new Error(`fetch failed: ${res.status}`)
const text = await res.text()

const marker = 'export const REALTIME_WORKER_SOURCE = String.raw`'
const start = text.indexOf(marker)
if (start < 0) throw new Error('marker not found')
const from = start + marker.length
let end = text.indexOf('`;\n', from)
if (end < 0) end = text.indexOf('`\n', from)
if (end < 0) throw new Error('end marker not found')

let src = text.slice(from, end)
if (!src.includes('const LOCAL = false;')) throw new Error('LOCAL flag not found')
src = src.replace('const LOCAL = false;', 'const LOCAL = true;')
// Locally both workers sit behind one port: the app Worker proxies the upgrade.
src = src.replace("'http://127.0.0.1:8788'", "'http://127.0.0.1:8787'")

await mkdir(path.join(root, 'dev'), { recursive: true })
await writeFile(path.join(root, 'dev/realtime-worker.js'), src)
console.log(`  dev/realtime-worker.js  ${(src.length / 1024).toFixed(1)} kB (LOCAL=true)`)

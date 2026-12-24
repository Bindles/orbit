// M5.1 unit checks: 2,000+ message window math and reconnect de-dupe.
import { anchorRange, indexAt, mergeMessages, msgIndex, windowRange } from '../src/client/room.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

// --- message window -------------------------------------------------
const COUNT = 2200
const HEIGHT = 64
const prefix = [0]
for (let i = 0; i < COUNT; i++) prefix.push(prefix[i] + HEIGHT)
const linearIndexAt = (px) => {
  let i = 0
  while (i + 1 < COUNT && prefix[i + 1] <= px) i++
  return i
}
let binaryOk = true
for (const px of [-100, 0, 1, 63, 64, 1000, 70000, prefix[COUNT] + 500]) {
  if (indexAt(prefix, COUNT, px) !== linearIndexAt(px)) binaryOk = false
}
check('binary search matches linear lookup across 2,200 rows', binaryOk)

const ranges = [
  windowRange(prefix, COUNT, 0, 844, 620, 48),
  windowRange(prefix, COUNT, 70000, 844, 620, 48),
  windowRange(prefix, COUNT, prefix[COUNT] - 844, 844, 620, 48),
]
const capped = ranges.every((r) => r.end - r.start < 48 && r.start >= 0 && r.end < COUNT)
check('window renders at most 48 rows for 2,200 messages', capped, JSON.stringify(ranges.map((r) => r.end - r.start + 1)))
const middle = ranges[1]
const coversMiddle = prefix[middle.start] <= 70000 && prefix[middle.end + 1] > 70000 + 844
check('middle window covers the viewport', coversMiddle, `${middle.start}..${middle.end}`)
const end = ranges[2]
check('window reaches the newest row', end.end === COUNT - 1 && end.start > 0, `${end.start}..${end.end}`)

// Loading an older page prepends 40 rows; the anchor keeps its viewport offset.
const OLD = 40
const shifted = [0]
for (let i = 0; i < COUNT + OLD; i++) shifted.push(shifted[i] + HEIGHT)
const anchorIdx = 1500
const anchorOffset = 36
const beforeAnchor = anchorRange(prefix, COUNT, anchorIdx, anchorOffset, 844, 620, 48)
const afterAnchor = anchorRange(shifted, COUNT + OLD, anchorIdx + OLD, anchorOffset, 844, 620, 48)
const oldViewTop = prefix[anchorIdx] - anchorOffset
const newViewTop = shifted[anchorIdx + OLD] - anchorOffset
const steady =
  beforeAnchor.start <= anchorIdx &&
  beforeAnchor.end >= anchorIdx &&
  afterAnchor.start <= anchorIdx + OLD &&
  afterAnchor.end >= anchorIdx + OLD &&
  shifted[afterAnchor.start] - newViewTop === prefix[beforeAnchor.start] - oldViewTop &&
  Math.abs(shifted[anchorIdx + OLD] - newViewTop - anchorOffset) < 1e-9
check('older page keeps the anchor row at the same viewport offset', steady, `${afterAnchor.start}..${afterAnchor.end}`)

// --- reconnect de-dupe ----------------------------------------------
const mk = (id, seq, extra = {}) => ({
  id,
  seq,
  clientId: null,
  memberId: 'm1',
  kind: 'text',
  body: `msg ${id}`,
  pending: false,
  ...extra,
})
const base = [mk('a', 1), mk('b', 2), mk('c', 3)]
const pending = mk('k_local', 1e15, { clientId: 'k_local', pending: true })
const merged = mergeMessages([...base, pending], [
  mk('b', 2), // replay of a message already in state
  mk('srv_local', 4, { clientId: 'k_local', pending: false }), // echo for the pending row
  mk('srv_local', 4, { clientId: 'k_local', pending: false }), // same echo from resync
  mk('d', 5),
])
const ids = merged.map((m) => m.id)
const clients = merged.map((m) => m.clientId).filter(Boolean)
check(
  'fast reconnect duplicate ids/clientIds collapse to one row each',
  merged.length === 5 &&
    new Set(ids).size === ids.length &&
    new Set(clients).size === clients.length &&
    ids.includes('srv_local') &&
    !ids.includes('k_local'),
  ids.join(','),
)
check(
  'merged transcript stays in seq order and pending echo is confirmed',
  merged.every((m, i) => i === 0 || merged[i - 1].seq <= m.seq) &&
    merged.find((m) => m.id === 'srv_local')?.pending === false,
)
const boot = [mk('a', 1), mk('b', 2), mk('srv_local', 4, { clientId: 'k_local', pending: false })]
const carry = [...base, pending, mk('newer', 900)].filter(
  (m) => (m.pending || (m.seq < 1e15 && m.seq > 4)) && msgIndex(boot, m) < 0,
)
const reconciled = mergeMessages(boot, carry)
check(
  'boot reconcile keeps newer rows and drops duplicate pending echo',
  reconciled.length === 4 &&
    reconciled.some((m) => m.id === 'newer') &&
    reconciled.filter((m) => m.clientId === 'k_local').length === 1,
  reconciled.map((m) => m.id).join(','),
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM5.1 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

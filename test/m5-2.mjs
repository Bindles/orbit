// M5.2 unit checks: the transcript height cache stays bounded.
import { trimCache } from '../src/client/room.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

const heights = new Map()
for (let i = 0; i < 700; i++) heights.set(`k${i}`, 60 + (i % 5))
const mounted = new Set(['k695', 'k699'])
trimCache(heights, mounted, 512)
check(
  'height cache is capped while mounted rows stay cached',
  heights.size === 512 && mounted.size === 2 && [...mounted].every((key) => heights.has(key)),
  `${heights.size} entries`,
)

const small = new Map([['a', 1], ['b', 2]])
trimCache(small, new Set(['a']), 512)
check('height cache is unchanged below the cap', small.size === 2 && small.has('b'), `${small.size} entries`)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM5.2 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

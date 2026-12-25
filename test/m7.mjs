// M7 unit checks: toasts use one style and short text, sit above the composer
// and keyboard, and never stack more than two.
import { readFileSync } from 'node:fs'
import { toastDrop, toastLift, toastText } from '../src/client/toast.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })
const appSource = readFileSync('src/client/app.ts', 'utf8')
const squashedApp = appSource.replace(/[ \n\t]+/g, ' ')
const css = readFileSync('src/client/styles.css', 'utf8').replace(/[ \n\t]+/g, ' ')
const hasRule = (start, needle) =>
  css
    .split(start)
    .slice(1)
    .some((part) => {
      const end = part.indexOf('}')
      return end >= 0 && part.slice(0, end).includes(needle)
    })

// Short text: one line, 48 characters at most, ellipsis when cut.
const long = 'x'.repeat(70)
check(
  'toast text is one line of 48 characters or less',
  toastText('  Hi   there ') === 'Hi there' &&
    toastText('a'.repeat(48)) === 'a'.repeat(48) &&
    toastText(long).length === 48 &&
    toastText(long).endsWith('…') &&
    toastText('word '.repeat(20)).length <= 48,
  `clamped to ${toastText(long).length} chars`,
)

// At most two: a third toast drops the oldest first.
const drops = [0, 1, 2, 3, 4].map((n) => toastDrop(n))
check(
  'a third toast drops the oldest so at most two are shown',
  drops.join(',') === '0,0,1,2,3' &&
    squashedApp.includes('toastDrop(host.children.length)') &&
    squashedApp.includes('host.firstElementChild?.remove()') &&
    squashedApp.includes("el('div', { class: 'toast' }, toastText(message))"),
  `drops for 0..4 active: ${drops.join(', ')}`,
)

// Every static toast message and error line is 48 characters or less.
const toastLiterals = [...appSource.matchAll(/toast\((['"])((?:(?!\1).)*)\1/g)]
  .map((m) => m[2])
  .filter((text) => !text.includes('${'))
const errorStart = appSource.indexOf('function errorText')
const errorBlock = appSource.slice(errorStart, appSource.indexOf('return map[code]', errorStart))
const errorLines = [...errorBlock.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
const allShort = [...toastLiterals, ...errorLines]
const longest = allShort.reduce((best, text) => (text.length > best.length ? text : best), '')
check(
  'every toast message and error line is short',
  allShort.length > 20 && longest.length <= 48,
  `longest ${longest.length} chars: ${longest}`,
)

// Placement: above the composer dock when it is on screen, else CSS fallback.
check(
  'toasts sit above the composer dock',
  toastLift(844, 620) === 232 &&
    toastLift(844, 0) === 0 &&
    toastLift(844, 830) === 0 &&
    toastLift(844, 30) === 0 &&
    squashedApp.includes('dockEl.getBoundingClientRect().top') &&
    squashedApp.includes("host.style.bottom = lift ? `${lift}px` : ''") &&
    squashedApp.includes('placeToasts(host)'),
  'lift 232 px above a dock at 620 px; CSS fallback when no dock',
)

// One style for every toast, plus the keyboard lift and the fade class.
check(
  'toasts share one style and rise above the keyboard',
  hasRule('.toast {', 'animation: toastIn') &&
    hasRule('.toast {', 'line-height: 1.35') &&
    hasRule('.toast.out {', 'opacity: 0') &&
    hasRule(":root[data-keyboard='1'] .toasts {", '100dvh - var(--vvh, 100dvh)') &&
    squashedApp.includes("t.classList.add('out')") &&
    !squashedApp.includes("t.style.opacity = '0'"),
  'single .toast style; .toast.out fade; keyboard lift on .toasts',
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM7 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

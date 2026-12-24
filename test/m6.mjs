// M6 unit checks: back sheet order and top-of-list overscroll containment.
import { readFileSync } from 'node:fs'
import { overlayBack } from '../src/client/reliability.ts'

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail })

const appSource = readFileSync('src/client/app.ts', 'utf8')
const squashedApp = appSource.replace(/[ \n\t]+/g, ' ')
const css = readFileSync('src/client/styles.css', 'utf8').replace(/[ \n\t]+/g, ' ')

// Back order for a parent sheet with one child: parent -> close -> room.
const backSteps = [overlayBack(true, 1), overlayBack(true, 0), overlayBack(false, 0)]
check(
  'back closes the top sheet, then the parent sheet, then the room',
  backSteps.join(',') === 'parent,close,room' &&
    squashedApp.includes("overlayBack(true, sheetStack.length) === 'parent'") &&
    squashedApp.includes('popSheet() overlayHistory = false pushOverlayHistory()'),
  backSteps.join(' -> '),
)

// Drag containment: root blocks reload, every scroll list contains overscroll,
// and no touch drag handler reloads the page.
const hasRule = (start, needle) =>
  css
    .split(start)
    .slice(1)
    .some((part) => {
      const end = part.indexOf('}')
      return end >= 0 && part.slice(0, end).includes(needle)
    })
const dragStart = appSource.indexOf('function wireSheetDrag')
const dragEnd = appSource.indexOf('function openSheet', dragStart)
const dragBody = dragStart >= 0 && dragEnd > dragStart ? appSource.slice(dragStart, dragEnd) : ''
const dragReload =
  appSource.includes("addEventListener('touchmove'") ||
  appSource.includes('addEventListener("touchmove"') ||
  dragBody.includes('location.reload')
check(
  'top-of-list drag is contained and cannot trigger a reload',
  hasRule('html, body {', 'overscroll-behavior: none') &&
    hasRule('.stage {', 'overscroll-behavior: contain') &&
    hasRule('.sheet {', 'overscroll-behavior: contain') &&
    hasRule('.palette-list {', 'overscroll-behavior: contain') &&
    hasRule('.share-preview {', 'overscroll-behavior: contain') &&
    !dragReload,
  'html/body none; stage, sheet, palette and share contain; no drag reload handler',
)

let failed = 0
for (const item of checks) {
  if (!item.pass) failed++
  console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log(`\nM6 unit checks: ${checks.length - failed}/${checks.length} passed`)
process.exit(failed ? 1 : 0)

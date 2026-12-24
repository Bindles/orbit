// Orbit board: a dependency-free kanban of the ROADMAP items stored in BOARD.md.
//
//   bun run board                  list cards by column
//   bun run board move T1 done     move a card to another column
//   bun run board check            prove every ROADMAP item has exactly one card
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const boardPath = path.join(root, 'BOARD.md')
const roadmapPath = path.join(root, 'ROADMAP.md')

const COLUMNS = [
  ['backlog', 'Backlog'],
  ['ready', 'Ready'],
  ['doing', 'Doing'],
  ['review', 'Review'],
  ['done', 'Done'],
]
const LABEL = Object.fromEntries(COLUMNS)
const TITLES = COLUMNS.map(([key]) => LABEL[key])

function parse(text) {
  const lines = text.split(/\r?\n/)
  const intro = []
  const columns = Object.fromEntries(COLUMNS.map(([key]) => [key, []]))
  let current = null
  let card = null
  const flush = () => {
    if (current && card) columns[current].push(card.join('\n').trim())
    card = null
  }
  for (const line of lines) {
    const heading = line.match(/^##\s+(.+?)\s*$/)
    if (heading && TITLES.includes(heading[1])) {
      flush()
      current = COLUMNS.find(([, title]) => title === heading[1])[0]
      continue
    }
    if (!current) {
      intro.push(line)
      continue
    }
    if (/^###\s+/.test(line)) {
      flush()
      card = [line]
      continue
    }
    if (card) card.push(line)
  }
  flush()
  return { intro: intro.join('\n').trimEnd(), columns }
}

function render(doc) {
  const parts = [doc.intro]
  for (const [key, title] of COLUMNS) {
    const cards = doc.columns[key]
    parts.push(`## ${title}${cards.length ? '\n\n' + cards.join('\n\n') : ''}`)
  }
  return parts.join('\n\n') + '\n'
}

function cardId(block) {
  const m = block.match(/^###\s+([A-Za-z]+\d+)\b/m)
  return m ? m[1].toUpperCase() : null
}

function cardTitle(block) {
  return block.split('\n')[0].replace(/^###\s+/, '').trim()
}

function cardField(block, name) {
  const m = block.match(new RegExp(`^-\\s*${name}:\\s*(.+)$`, 'm'))
  return m ? m[1].trim() : ''
}

function list(doc) {
  const lines = []
  for (const [key, title] of COLUMNS) {
    const cards = doc.columns[key]
    lines.push(`${title} (${cards.length})`)
    for (const block of cards) {
      const priority = cardField(block, 'priority')
      const milestone = cardField(block, 'milestone')
      const next = cardField(block, 'next')
      const tag = [milestone, priority].filter(Boolean).join(' · ')
      lines.push(`  ${cardTitle(block)}${tag ? `  [${tag}]` : ''}`)
      if (next && key !== 'done') lines.push(`      next: ${next}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

// One row per roadmap item: | ID | Work | Priority | Size | Done when |
function roadmapRows() {
  const rows = new Map()
  for (const line of readFileSync(roadmapPath, 'utf8').split(/\r?\n/)) {
    if (!/^\|\s*[RTUV]\d+\s*\|/.test(line)) continue
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
    if (cells.length < 5) continue
    rows.set(cells[0], { priority: cells[2], size: cells[3], doneWhen: norm(cells[4]) })
  }
  return rows
}

const norm = (text) => String(text || '').replace(/\s+/g, ' ').trim()

function check(doc) {
  const problems = []
  const seen = new Map()
  const rows = roadmapRows()
  for (const [key, title] of COLUMNS) {
    for (const block of doc.columns[key]) {
      const id = cardId(block)
      if (!id) {
        problems.push(`Card without an id in ${title}: ${cardTitle(block)}`)
        continue
      }
      if (seen.has(id)) problems.push(`Duplicate card ${id} in ${title} and ${seen.get(id)}`)
      else seen.set(id, title)
      const row = rows.get(id)
      if (!row) {
        problems.push(`Board card ${id} is not in ROADMAP.md`)
        continue
      }
      // Board copies of priority, size and done-when must match ROADMAP.md so
      // the two views cannot drift apart silently.
      const doneWhen = norm((block.match(/^-\s*done-when:\s*(.+)$/m) || [])[1])
      if (!doneWhen) problems.push(`Card ${id} has no done-when line`)
      else if (doneWhen !== row.doneWhen) problems.push(`Card ${id} done-when differs from ROADMAP.md`)
      if (cardField(block, 'priority') !== row.priority) {
        problems.push(`Card ${id} priority "${cardField(block, 'priority')}" differs from ROADMAP.md (${row.priority})`)
      }
      if (cardField(block, 'size') !== row.size) {
        problems.push(`Card ${id} size "${cardField(block, 'size')}" differs from ROADMAP.md (${row.size})`)
      }
    }
  }
  for (const id of rows.keys()) if (!seen.has(id)) problems.push(`ROADMAP item ${id} has no card`)
  return problems
}

const args = process.argv.slice(2)
const command = (args[0] || 'list').toLowerCase()
const doc = parse(readFileSync(boardPath, 'utf8'))

try {
  if (command === 'list') {
    console.log(list(doc))
  } else if (command === 'move') {
    const id = (args[1] || '').toUpperCase()
    const column = (args[2] || '').toLowerCase()
    if (!id || !LABEL[column]) throw new Error('Usage: bun run board move <ID> <backlog|ready|doing|review|done>')
    let from = null
    let card = null
    for (const [key] of COLUMNS) {
      const index = doc.columns[key].findIndex((block) => cardId(block) === id)
      if (index >= 0) {
        card = doc.columns[key].splice(index, 1)[0]
        from = key
        break
      }
    }
    if (!card) throw new Error(`No card with id ${id}`)
    doc.columns[column].unshift(card)
    writeFileSync(boardPath, render(doc), 'utf8')
    console.log(`${id}: ${LABEL[from]} → ${LABEL[column]}${from === column ? ' (already there)' : ''}`)
  } else if (command === 'check') {
    const problems = check(doc)
    if (problems.length) {
      for (const problem of problems) console.error('  ' + problem)
      console.error(`\nBoard check failed: ${problems.length} problem(s).`)
      process.exit(1)
    }
    const total = COLUMNS.reduce((n, [key]) => n + doc.columns[key].length, 0)
    console.log(`Board ok: ${total} cards match ROADMAP.md (ids, priority, size, done-when).`)
  } else {
    throw new Error(`Unknown command "${command}". Use list, move or check.`)
  }
} catch (e) {
  console.error(String(e.message || e))
  process.exit(1)
}

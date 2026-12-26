import * as esbuild from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, cp, readFile, writeFile, stat, readdir, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import path from 'node:path'
import { appCsp } from '../src/security.ts'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'dist')
const pub = path.join(out, 'public')
const watch = process.argv.includes('--watch')

// The icon set lives once in app.ts as full SVGs for local reading. Release
// builds lift it into a shared inline sprite and leave only a tiny <use> map
// in app.js, removing the repeated SVG attributes from the gzip budget.
const sprite = { html: '', mini: '', names: 0 }
function buildSprite(source) {
  const block = source.match(/(?:export )?const ICON = \{([\s\S]*?)\n\}/)
  if (!block) return null
  const entries = [...block[1].matchAll(/^\s{2}([a-zA-Z0-9_]+):\s*\n?\s*'([^']+)',?/gm)]
  if (!entries.length) throw new Error('icon block has no entries')
  // Stroke defaults sit once on each <svg class="ico"> instance; symbols only
  // carry the attributes that differ (width overrides, filled icons).
  const DEFAULTS = {
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.7',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }
  const symbols = entries
    .map(([, name, svg]) => {
      const open = svg.match(/^<svg ([^>]*)>/)
      if (!open) throw new Error(`icon ${name} has no svg root`)
      const rawAttrs = open[1].replace(/viewBox="[^"]*"/, '').trim()
      const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
      const keep = []
      let filled = false
      for (const pair of rawAttrs.split(/\s+/)) {
        const [k, v] = pair.split('=')
        const val = (v || '').replace(/^"/, '').replace(/"$/, '')
        if (k === 'fill' && val === 'currentColor') {
          filled = true
          continue
        }
        if (DEFAULTS[k] === val) continue
        keep.push(pair)
      }
      if (filled) keep.push('fill="currentColor"', 'stroke="none"')
      const attrs = keep.join(' ')
      return `<symbol id="i-${name}" viewBox="0 0 24 24">${attrs ? `<g ${attrs}>` : ''}${inner}${attrs ? '</g>' : ''}</symbol>`
    })
    .join('')
  const iconSprite = `<svg class="icons" aria-hidden="true">${symbols}</svg>`
  sprite.names = entries.length
  const compact = `export const ICON: Record<string, string> = {}\nfor (const s of document.querySelectorAll<SVGElement>('.icons symbol')) { const n = s.id.slice(2); ICON[n] = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + n + '"></use></svg>' }`
  let next = source.replace(block[0], compact)

  // Static prompt decks ride in the cached HTML shell instead of app.js.
  const deckBlock = next.match(/(?:export )?const SPARKS: Spark\[\] = \[[\s\S]*?\n\]\n\n(?:export )?const DARES = \[[\s\S]*?\n\]/)
  let deckTemplate = ''
  if (deckBlock) {
    const sparks = [...deckBlock[0].matchAll(/\{ c: '([^']*)', e: '([^']*)', p: '([^']*)' \}/g)].map(([, c, e, p]) => ({ c, e, p }))
    const dares = [...deckBlock[0].matchAll(/^\s{2}'([^']*)',?$/gm)].map((m) => m[1])
    if (!sparks.length || !dares.length) throw new Error('prompt decks could not be lifted')
    deckTemplate = `<template id="decks">${JSON.stringify({ sparks, dares }).replace(/</g, '\\u003c')}</template>`
    next = next.replace(
      deckBlock[0],
      `export const DECKS: { sparks: Spark[]; dares: string[] } = JSON.parse(\n  document.getElementById('decks')?.content?.textContent || '{"sparks":[],"dares":[]}',\n)\nexport const SPARKS: Spark[] = DECKS.sparks\nexport const DARES: string[] = DECKS.dares`,
    )
  }
  // The empty-state art rides in the cached HTML shell too.
  const artBlock = next.match(/(?:export )?const EMPTY_ORBIT = `([\s\S]*?)`/)
  let artTemplate = ''
  if (artBlock) {
    artTemplate = `<template id="empty-orbit">${artBlock[1]}</template>`
    next = next.replace(
      artBlock[0],
      "export const EMPTY_ORBIT = document.getElementById('empty-orbit')?.innerHTML || ''",
    )
  }
  // Static look-up tables (quick pulses, accents, atmospheres) ride in the
  // cached HTML shell too instead of app.js.
  const lookBlock = next.match(
    /(?:export )?const PULSES = \[[\s\S]*?\n\]\n\n(?:export )?const ACCENTS = \[[\s\S]*?\n\]\n\n(?:export )?const ATMOS = \[[\s\S]*?\n\]/,
  )
  let lookTemplate = ''
  if (lookBlock) {
    const pulses = [...lookBlock[0].matchAll(/\{ emoji: '([^']*)', label: '([^']*)', icon: '([^']*)' \}/g)].map(
      ([, emoji, label, icon]) => ({ emoji, label, icon }),
    )
    const accents = [...lookBlock[0].matchAll(/\{ key: '([^']*)', name: '([^']*)', a: '([^']*)', g: '([^']*)' \}/g)].map(
      ([, key, name, a, g]) => ({ key, name, a, g }),
    )
    const atmo = [
      ...lookBlock[0].matchAll(
        /\{ key: '([^']*)', name: '([^']*)', note: '([^']*)', colors: \['([^']*)', '([^']*)', '([^']*)'\] \}/g,
      ),
    ].map(([, key, name, note, c0, c1, c2]) => ({ key, name, note, colors: [c0, c1, c2] }))
    if (!pulses.length || !accents.length || !atmo.length) throw new Error('look tables could not be lifted')
    lookTemplate = `<template id="look">${JSON.stringify({ pulses, accents, atmo }).replace(/</g, '\\u003c')}</template>`
    next = next.replace(
      lookBlock[0],
      `export const LOOK = JSON.parse(document.getElementById('look')?.content?.textContent || '{"pulses":[],"accents":[],"atmo":[]}')
export const PULSES: Array<{ emoji: string; label: string; icon: string }> = LOOK.pulses
export const ACCENTS: Array<{ key: string; name: string; a: string; g: string }> = LOOK.accents
export const ATMOS: Array<{ key: string; name: string; note: string; colors: string[] }> = LOOK.atmo`,
    )
  }
  // Error messages ride in the cached HTML shell as one small JSON table.
  const errBlock = next.match(/(?:export )?function errorText\(code: string\): string \{[\s\S]*?\n\}/)
  let errTemplate = ''
  if (errBlock) {
    const map = Object.fromEntries(
      [
        ...errBlock[0].matchAll(
          /^\s*([a-z_]+): (?:'((?:[^'\\]|\\.)+)'|"((?:[^"\\]|\\.)+)"),$/gm,
        ),
      ].map(([, k, a, b]) => [k, a ?? b]),
    )
    if (Object.keys(map).length < 20) throw new Error('error messages could not be lifted')
    errTemplate = `<template id="errs">${JSON.stringify(map).replace(/</g, '\\u003c')}</template>`
    next = next.replace(
      errBlock[0],
      `export const ERRS: Record<string, string> = JSON.parse(document.getElementById('errs')?.content?.textContent || '{}')
export function errorText(code: string): string {
  const map = ERRS
  return map[code] || 'Something went wrong.'
}`,
    )
  }
  // Remaining static look-up tables and consent notices ride in the cached
  // shell too. Source keeps the literals for the unit checks; the shipped app
  // reads them once from this template.
  const tableBlocks = [
    [/(?:export )?const TONE_NOTICE = '([^']*)'/, 'tone', (v) => `export const TONE_NOTICE = TABLES.tone`],
    [/(?:export )?const PREVIEW_NOTICE = '([^']*)'/, 'preview', (v) => `export const PREVIEW_NOTICE = TABLES.preview`],
    [/(?:export )?const CHECKUP_NOTICE = '([^']*)'/, 'checkup', (v) => `export const CHECKUP_NOTICE = TABLES.checkup`],
    [
      /(?:export )?const EMOJIS = \[([^\]]*)\]/,
      'emojis',
      () => `export const EMOJIS: string[] = TABLES.emojis`,
      (v) => [...v.matchAll(/'([^']*)'/g)].map((m) => m[1]),
    ],
    [
      /(?:export )?const TONES = \[([^\]]*)\]/,
      'tones',
      () => `export const TONES: string[] = TABLES.tones`,
      (v) => [...v.matchAll(/'([^']*)'/g)].map((m) => m[1]),
    ],
    [
      /(?:export )?const ARROWS = \[([^\]]*)\]/,
      'arrows',
      () => `export const ARROWS: string[] = TABLES.arrows`,
      (v) => [...v.matchAll(/'([^']*)'/g)].map((m) => m[1]),
    ],
    [
      /(?:export )?const TINTS = \[([^\]]*)\]/,
      'tints',
      () => `export const TINTS: number[] = TABLES.tints`,
      (v) => v.split(',').map((n) => Number(n.trim())),
    ],
    [
      /(?:export )?const STATE_WORD: Record<string, string> = \{([^}]*)\}/,
      'state',
      () => `export const STATE_WORD: Record<string, string> = TABLES.state`,
      (v) => Object.fromEntries([...v.matchAll(/([a-z]+): '([^']*)'/g)].map((m) => [m[1], m[2]])),
    ],
    [
      /(?:export )?const checkupPerm: Record<string, string> = \{([^}]*)\}/,
      'perm',
      () => `export const checkupPerm: Record<string, string> = TABLES.perm`,
      (v) => Object.fromEntries([...v.matchAll(/([a-z]+): '([^']*)'/g)].map((m) => [m[1], m[2]])),
    ],
  ]
  const tables = {}
  for (const [re, key, replace, parse] of tableBlocks) {
    const m = next.match(re)
    if (!m) throw new Error(`static table ${key} could not be lifted`)
    tables[key] = parse ? parse(m[1]) : m[1].replace(/\\'/g, "'")
    next = next.replace(m[0], replace())
  }
  const rawTable = (v) => JSON.stringify(v).replace(/</g, '\\u003c')
  const tableTemplate = `<template id="tables">${rawTable(tables)}</template>`
  next = `export const TABLES: Record<string, any> = JSON.parse(document.getElementById('tables')?.content?.textContent || '{}')\n${next}`
  // Lazy chunks reach the core through window.__orbit, so the shipped entry
  // needs no exports; dropping them lets esbuild mangle every core name.
  next = next.replace(/^export \{[^\n]*\}\n?/gm, '').replace(/^export (const|let|var|function|async function|class|type|interface) /gm, '$1 ')
  sprite.html = iconSprite + deckTemplate + artTemplate + lookTemplate + errTemplate + tableTemplate
  return next
}

// The compact surface (Orbit Now) has its own small icon set and six pulse
// drawings. Lift them into one inline sprite in mini.html and leave tiny <use>
// references in mini.js, the same way the main app icons ride in index.html.
function buildMiniSprite(source) {
  const names = { '💛': 'heart', '🤗': 'hug', '👋': 'wave', '🚗': 'car', '☕': 'coffee', '😴': 'moon' }
  const symbol = (id, svg) => {
    const open = svg.match(/^<svg ([^>]*)>/)
    if (!open) throw new Error(`mini icon ${id} has no svg root`)
    const attrs = open[1].replace(/viewBox="[^"]*"/, '').trim()
    const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
    return `<symbol id="${id}" viewBox="0 0 24 24"><g ${attrs}>${inner}</g></symbol>`
  }
  const block = source.match(/const PULSE_ART: Record<string, string> = \{([\s\S]*?)\n\}/)
  if (!block) return null
  const entries = [...block[1].matchAll(/^\s*'([^']+)': '(<svg[\s\S]*?<\/svg>)',?$/gm)]
  if (entries.length !== 6) throw new Error('mini pulse art could not be lifted')
  let symbols = ''
  const lines = []
  for (const [, emoji, svg] of entries) {
    const name = names[emoji]
    if (!name) throw new Error(`unknown mini pulse emoji ${emoji}`)
    symbols += symbol('mi-' + name, svg)
    lines.push(`  '${emoji}': MINI_ICON('mi-${name}'),`)
  }
  let next = source.replace(
    block[0],
    () =>
      "const MINI_ICON = (n: string) => '<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><use href=\"#' + n + '\"></use></svg>'\nconst PULSE_ART: Record<string, string> = {\n" +
      lines.join('\n') +
      '\n}',
  )
  for (const [name, id] of [
    ['SEND_ICON', 'send'],
    ['INSTALL_ICON', 'install'],
    ['SHARE_ICON', 'share'],
  ]) {
    const m = next.match(new RegExp(`const ${name} =\\s*'(<svg[\\s\\S]*?<\\/svg>)'`))
    if (!m) throw new Error(`mini icon ${name} not found`)
    symbols += symbol('mi-' + id, m[1])
    next = next.replace(m[0], () => `const ${name} = MINI_ICON('mi-${id}')`)
  }
  const pulseBlock = next.match(/(?:export )?const PULSES = \[[\s\S]*?\n\]\n/)
  if (!pulseBlock) throw new Error('mini pulses could not be lifted')
  const pulses = [...pulseBlock[0].matchAll(/\{ emoji: '([^']*)', label: '([^']*)' \}/g)].map(([, emoji, label]) => ({ emoji, label }))
  const themeBlock = next.match(/const THEMES: Record<string, \{ a: string; g: string \}> = \{[\s\S]*?\n\}\n/)
  if (!themeBlock) throw new Error('mini themes could not be lifted')
  const themes = Object.fromEntries(
    [...themeBlock[0].matchAll(/^\s{2}([a-z]+): \{ a: '([^']+)', g: '([^']+)' \},$/gm)].map(([, k, a, g]) => [k, { a, g }]),
  )
  if (pulses.length !== 6 || Object.keys(themes).length !== 6) throw new Error('mini look tables could not be lifted')
  const lookTemplate = `<template id="mini-look">${JSON.stringify({ pulses, themes }).replace(/</g, '\\u003c')}</template>`
  next = next
    .replace(pulseBlock[0], `const MINI_LOOK: { pulses: Array<{ emoji: string; label: string }>; themes: Record<string, { a: string; g: string }> } = JSON.parse(\n  document.getElementById('mini-look')?.content?.textContent || '{"pulses":[],"themes":{}}',\n)\nconst PULSES = MINI_LOOK.pulses\n`)
    .replace(themeBlock[0], 'const THEMES: Record<string, { a: string; g: string }> = MINI_LOOK.themes\n')
  const txtBlock = next.match(/const MT = \{[\s\S]*?\n\}\n/)
  if (!txtBlock) throw new Error('mini copy could not be lifted')
  const txt = Object.fromEntries([...txtBlock[0].matchAll(/^\s{2}([a-z0-9]+): '([^']+)',$/gm)].map(([, k, v]) => [k, v]))
  if (Object.keys(txt).length < 15) throw new Error('mini copy table is too small')
  const txtTemplate = `<template id="mini-txt">${JSON.stringify(txt).replace(/</g, '\\u003c')}</template>`
  next = next.replace(txtBlock[0], "const MT: Record<string, string> = JSON.parse(document.getElementById('mini-txt')?.content?.textContent || '{}')\n")
  sprite.mini = `<svg width="0" height="0" aria-hidden="true">${symbols}</svg>${lookTemplate}${txtTemplate}`
  return next
}

const miniPlugin = {
  name: 'mini-sprite',
  setup(b) {
    b.onLoad({ filter: /src[\\/]client[\\/]mini\.ts$/ }, async (args) => {
      const source = await readFile(args.path, 'utf8')
      return { contents: buildMiniSprite(source) ?? source, loader: 'ts' }
    })
  },
}

const spritePlugin = {
  name: 'icon-sprite',
  setup(b) {
    b.onLoad({ filter: /src[\\/]client[\\/]app\.ts$/ }, async (args) => {
      const source = await readFile(args.path, 'utf8')
      return { contents: buildSprite(source) ?? source, loader: 'ts' }
    })
  },
}

// The privacy note is written once in docs/PRIVACY.md. The build turns it into
// the static /privacy page and hands the same sections to the Settings sheet,
// so the page, the sheet and the docs cannot drift apart.
function parseBlocks(lines) {
  const blocks = []
  let para = []
  const flush = () => {
    if (para.length) {
      blocks.push({ type: 'p', text: para.join(' ') })
      para = []
    }
  }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      flush()
      continue
    }
    if (line.startsWith('- ')) {
      flush()
      blocks.push({ type: 'li', text: line.slice(2).trim() })
      continue
    }
    para.push(line)
  }
  flush()
  return blocks
}

async function readPrivacy() {
  const md = await readFile(path.join(root, 'docs/PRIVACY.md'), 'utf8')
  let title = 'Orbit privacy note'
  let current = null
  const intro = []
  const sections = []
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd()
    if (line.startsWith('# ')) {
      title = line.slice(2).trim()
      continue
    }
    if (line.startsWith('## ')) {
      current = { title: line.slice(3).trim(), lines: [] }
      sections.push(current)
      continue
    }
    if (current) current.lines.push(line)
    else intro.push(line)
  }
  return {
    title,
    intro: parseBlocks(intro),
    sections: sections.map((s) => ({ title: s.title, blocks: parseBlocks(s.lines) })),
  }
}

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inlineMd = (s) =>
  escapeHtml(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')

function renderBlocks(blocks) {
  const out = []
  let items = []
  const flush = () => {
    if (items.length) {
      out.push(`<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`)
      items = []
    }
  }
  for (const block of blocks) {
    if (block.type === 'li') {
      items.push(inlineMd(block.text))
    } else {
      flush()
      out.push(`<p>${inlineMd(block.text)}</p>`)
    }
  }
  flush()
  return out.join('\n')
}

function privacyPage(privacy) {
  const heading = escapeHtml(privacy.title.replace(/^Orbit\s+/i, '').replace(/^./, (c) => c.toUpperCase()))
  const sections = privacy.sections
    .map((s) => `<section>\n<h2>${escapeHtml(s.title)}</h2>\n${renderBlocks(s.blocks)}\n</section>`)
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<title>${heading} — Orbit</title>
<link rel="stylesheet" href="/privacy.css" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
</head>
<body>
<main class="privacy-page">
<h1>${heading}</h1>
${privacy.intro.map((b) => `<p class="lede">${inlineMd(b.text)}</p>`).join('\n')}
${sections}
<p class="fine">Generated from docs/PRIVACY.md. This page needs no JavaScript.</p>
<a class="btn" href="/">Back to Orbit</a>
</main>
</body>
</html>
`
}

const PRIVACY = await readPrivacy()

const CLIENT = {
  // D5 browser baseline: current and previous major Chrome, Edge and Safari,
  // iOS 16.4+ for push. The baseline supports current syntax, and esnext lets
  // esbuild skip older-syntax lowering so app.js stays under its 50 kB budget.
  target: 'esnext',
  format: 'esm',
  bundle: true,
  minify: !watch,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
  define: {
    'process.env.NODE_ENV': '"production"',
    __PRIVACY_JSON__: JSON.stringify(JSON.stringify(PRIVACY.sections)),
  },
}

// The HTML shell has one inline boot style. Its hash lets the strict CSP
// allow that block without unsafe-inline.
async function indexCspHash() {
  const html = await readFile(path.join(root, 'src/client/index.html'), 'utf8')
  const style = html.match(/<style>([\s\S]*?)<\/style>/)
  if (!style) throw new Error('index.html has no inline boot style block for the CSP hash')
  return createHash('sha256').update(style[1]).digest('base64')
}

// Existing files are served by the asset layer before the Worker runs, so
// their headers come from a generated _headers file. The Worker applies the
// same headers (from src/security.ts) to static files on hosts that route
// them through the Worker, and to API and client-route responses.
async function headersFile() {
  const csp = appCsp(await indexCspHash())
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: same-origin',
    '  X-Frame-Options: SAMEORIGIN',
    '  Permissions-Policy: microphone=(self), camera=(self), geolocation=()',
    '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
    `  Content-Security-Policy: ${csp}`,
    '',
  ].join('\n')
}

// Every JS/CSS byte gets a content hash in its URL. That lets the service
// worker serve a launch straight from disk while a deploy still invalidates
// instantly, instead of re-downloading the bundle on every open.
async function listChunks() {
  const dir = path.join(pub, 'chunks')
  const out = []
  let entries = []
  try {
    entries = await readdir(dir, { recursive: true, withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue
    const parent = entry.parentPath || entry.path
    const rel = path.relative(dir, path.join(parent, entry.name)).split(path.sep).join('/')
    out.push('chunks/' + rel)
  }
  return out.sort()
}

async function stampVersion() {
  const hash = createHash('sha256')
  for (const f of ['app.js', 'styles.css', 'features.css', 'mini.js', 'mini.css', 'privacy.css']) {
    hash.update(await readFile(path.join(pub, f)))
  }
  for (const f of await listChunks()) hash.update(await readFile(path.join(pub, f)))
  // The generated privacy page and the Settings sheet both come from this file.
  hash.update(await readFile(path.join(root, 'docs/PRIVACY.md')))
  // The markup and manifests are part of the shell too: a change to index.html
  // alone has to produce a new worker, or installed users never see it.
  for (const f of ['index.html', 'mini.html', 'manifest.webmanifest', 'mini.webmanifest', 'sw.js']) {
    hash.update(await readFile(path.join(root, 'src/client', f)))
  }
  hash.update(await readFile(path.join(root, 'public/favicon.svg')))
  for (const f of ['offline.html', 'offline.css']) {
    hash.update(await readFile(path.join(root, 'src/client', f)))
  }
  if (sprite.html) hash.update(sprite.html)
  if (sprite.mini) hash.update(sprite.mini)
  // Worker code and the version are part of the build identity too: a
  // worker-only or version-only change must produce a new build hash.
  hash.update(await readFile(path.join(root, 'package.json')))
  const serverSources = (await readdir(path.join(root, 'src'))).filter((f) => f.endsWith('.ts')).sort()
  for (const f of serverSources) hash.update(await readFile(path.join(root, 'src', f)))
  return hash.digest('hex').slice(0, 10)
}

async function copyStatic() {
  if (watch) {
    for (const f of ['styles.css', 'mini.css', 'privacy.css', 'offline.css']) {
      await cp(path.join(root, 'src/client', f), path.join(pub, f))
    }
  }
  for (const f of ['manifest.webmanifest', 'mini.webmanifest']) {
    await cp(path.join(root, 'src/client', f), path.join(pub, f))
  }
  const version = await stampVersion()
  for (const f of ['index.html', 'mini.html', 'offline.html', 'sw.js']) {
    let text = await readFile(path.join(root, 'src/client', f), 'utf8')
    if (f === 'index.html') {
      text = text
        .replace('<!--ICONS-->', sprite.html)
        // Comments and indentation between tags cost gzip bytes; the inline
        // style block and the templates carry no HTML comments or `<` runs.
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/>\s+</g, '><')
    }
    if (f === 'mini.html') {
      text = text.replace('<!--ICONS-->', sprite.mini).replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><')
    }
    if (f === 'sw.js') {
      // Lazy chunks carry a content hash in the file name, so the worker can
      // precache them once at install for offline use and never needs a version
      // query on them.
      const chunks = (await listChunks()).map((c) => `  '/${c}',`).join('\n')
      text = text.replace('/*__LAZY_CHUNKS__*/', chunks)
    }
    await writeFile(path.join(pub, f), text.split('__V__').join(version))
  }
  // A static page, readable without JavaScript; the Worker serves it at /privacy.
  await writeFile(path.join(pub, 'privacy.html'), privacyPage(PRIVACY), 'utf8')
  const icons = [
    'icon-192.png',
    'icon-512.png',
    'icon-maskable.png',
    'apple-touch-icon.png',
    'widget-192.png',
    'widget-512.png',
    'widget-maskable.png',
    'widget-apple-touch-icon.png',
    'favicon.png',
    'favicon.svg',
  ]
  for (const f of icons) {
    const from = path.join(root, 'public', f)
    if (existsSync(from)) await cp(from, path.join(pub, f))
  }
  // iOS launch images, when they have been generated.
  for (const f of await readdir(path.join(root, 'public'))) {
    if (f.startsWith('splash-') && f.endsWith('.png')) {
      await cp(path.join(root, 'public', f), path.join(pub, f))
    }
  }
  // iOS standalone splash background: a plain dark page avoids a white flash.
  await writeFile(path.join(pub, '_redirects'), '', { flag: 'wx' }).catch(() => {})
  await writeFile(path.join(pub, '_headers'), await headersFile(), 'utf8')
  // Deploy probe: both hosts serve this file so a release can be verified.
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  await writeFile(
    path.join(pub, 'build.json'),
    JSON.stringify({ app: 'orbit', version: pkg.version, build: version }) + '\n',
  )
  return version
}

// The stylesheet is a meaningful part of the first paint. Minify it in release
// builds; keep the readable source in watch mode so edits stay easy to inspect.
async function buildStyles() {
  if (watch) return
  await Promise.all(
    ['styles.css', 'features.css', 'mini.css', 'privacy.css', 'offline.css'].map((f) =>
      esbuild.build({
        entryPoints: [path.join(root, 'src/client', f)],
        outfile: path.join(pub, f),
        bundle: false,
        minify: true,
        logLevel: 'warning',
      }),
    ),
  )
}

// The worker imports a compiled Photon wasm module. esbuild cannot represent
// that import in one JS file, so Wrangler bundles the worker (the same bundler
// its dev server and deployment use). The wasm gets a content hash; we rename
// it to the fixed name in deploy.json and point the worker's import there.
async function workerBuild(version) {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  const cspStyleHash = await indexCspHash()
  const bin = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'wrangler.exe' : 'wrangler',
  )
  const args = [
    'deploy',
    '--dry-run',
    '--outdir',
    out,
    '--config',
    path.join(root, 'scripts/wrangler.worker.jsonc'),
    '--minify',
    '--define',
    `__APP_VERSION__:${JSON.stringify(pkg.version)}`,
    '--define',
    `__BUILD_HASH__:${JSON.stringify(version)}`,
    '--define',
    `__CSP_STYLE_HASH__:${JSON.stringify(cspStyleHash)}`,
  ]
  try {
    execFileSync(bin, args, { cwd: root, stdio: 'pipe', encoding: 'utf8' })
  } catch (e) {
    const detail = [e.stdout, e.stderr].filter(Boolean).join('\n').trim()
    throw new Error(`wrangler dry-run failed${detail ? `:\n${detail}` : ''}`)
  }

  const files = await readdir(out)
  const wasm = files.find((f) => f.endsWith('-photon_rs_bg.wasm') || f === 'photon_rs_bg.wasm')
  if (!wasm) throw new Error('wrangler did not emit the Photon wasm module')
  if (wasm !== 'photon_rs_bg.wasm') {
    await rename(path.join(out, wasm), path.join(out, 'photon_rs_bg.wasm'))
    const code = await readFile(path.join(out, 'worker.js'), 'utf8')
    await writeFile(path.join(out, 'worker.js'), code.split(wasm).join('photon_rs_bg.wasm'))
  }
  await rm(path.join(out, 'worker.js.map'), { force: true })
  await rm(path.join(out, 'README.md'), { force: true })
}

async function appBuild() {
  await rm(out, { recursive: true, force: true })
  await mkdir(pub, { recursive: true })

  const t0 = Date.now()
  const results = await Promise.all([
    esbuild.build({
      ...CLIENT,
      entryPoints: [path.join(root, 'src/client/app.ts')],
      outdir: pub,
      splitting: true,
      entryNames: '[name]',
      chunkNames: 'chunks/[name]-[hash]',
      plugins: [spritePlugin],
    }),
    esbuild.build({
      ...CLIENT,
      entryPoints: [path.join(root, 'src/client/mini.ts')],
      outfile: path.join(pub, 'mini.js'),
      plugins: [miniPlugin],
    }),
  ])

  await buildStyles()
  const version = await copyStatic()
  await workerBuild(version)

  const sizes = []
  for (const f of ['app.js', 'mini.js', 'styles.css', 'features.css', 'mini.css', 'offline.css', 'offline.html', 'index.html']) {
    const buf = await readFile(path.join(pub, f))
    sizes.push([f, buf.length, gzipSync(buf, { level: 9 }).length])
  }
  for (const f of await listChunks()) {
    const buf = await readFile(path.join(pub, f))
    sizes.push([f, buf.length, gzipSync(buf, { level: 9 }).length])
  }
  const worker = await readFile(path.join(out, 'worker.js'))
  sizes.push(['worker.js', worker.length, gzipSync(worker, { level: 9 }).length])
  const wasm = await readFile(path.join(out, 'photon_rs_bg.wasm'))
  sizes.push(['photon_rs_bg.wasm', wasm.length, gzipSync(wasm, { level: 9 }).length])

  const total = sizes
    .filter(([f]) => f !== 'worker.js' && f !== 'photon_rs_bg.wasm')
    .reduce((a, [, , gz]) => a + gz, 0)
  const lazyGz = sizes
    .filter(([f]) => f.startsWith('chunks/') || f === 'features.css')
    .reduce((a, [, , gz]) => a + gz, 0)
  const startupGz = total - lazyGz
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  console.log(`\n  Orbit ${pkg.version} · build ${version}`)
  console.log(`  Orbit build in ${Date.now() - t0}ms`)
  for (const [f, raw, gz] of sizes) {
    console.log(`  ${f.padEnd(22)} ${(raw / 1024).toFixed(1).padStart(7)} kB  →  ${(gz / 1024).toFixed(1).padStart(5)} kB gzip`)
  }
  console.log(`  ${'startup client'.padEnd(22)} ${''.padStart(7)}     →  ${(startupGz / 1024).toFixed(1).padStart(5)} kB gzip`)
  console.log(`  ${'lazy chunks+css'.padEnd(22)} ${''.padStart(7)}     →  ${(lazyGz / 1024).toFixed(1).padStart(5)} kB gzip`)
  console.log(`  ${'client total'.padEnd(22)} ${''.padStart(7)}     →  ${(total / 1024).toFixed(1).padStart(5)} kB gzip\n`)
  // Release budget: the build fails when the shell or Worker outgrows it.
  const gz = Object.fromEntries(sizes.map(([f, , g]) => [f, g]))
  const budgets = [
    ['app.js', gz['app.js'], 50 * 1024],
    ['startup client', startupGz, 75 * 1024],
    ['lazy chunks+css', lazyGz, 40 * 1024],
    ['worker.js', gz['worker.js'], 30 * 1024],
  ]
  const over = budgets.filter(([, size, max]) => size > max)
  if (over.length) {
    throw new Error(
      'Gzip budget exceeded: ' +
        over.map(([name, size, max]) => `${name} ${(size / 1024).toFixed(1)} kB > ${max / 1024} kB`).join(', '),
    )
  }
  return results
}

if (watch) {
  await appBuild()
  const ctx = await esbuild.context({
    ...CLIENT,
    entryPoints: [path.join(root, 'src/client/app.ts')],
    outfile: path.join(pub, 'app.js'),
    plugins: [
      {
        name: 'copy',
        setup(b) {
          b.onEnd(async (r) => {
            if (r.errors.length === 0) await copyStatic()
          })
        },
      },
    ],
  })
  await ctx.watch()
  console.log('watching src/client/app.ts')
} else {
  await appBuild()
  // Fail loudly if an output is missing.
  for (const f of [path.join(pub, 'app.js'), path.join(out, 'worker.js'), path.join(out, 'photon_rs_bg.wasm')]) {
    await stat(f)
  }
}

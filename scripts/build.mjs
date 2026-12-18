import * as esbuild from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, cp, readFile, writeFile, stat, readdir, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'dist')
const pub = path.join(out, 'public')
const watch = process.argv.includes('--watch')

const CLIENT = {
  // Deliberately old: the point is a phone that never got a browser update.
  // es2018 = Chrome 63+, Safari 11.1+, Firefox 58+.
  target: 'es2018',
  format: 'esm',
  bundle: true,
  minify: !watch,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' },
}

// Every JS/CSS byte gets a content hash in its URL. That lets the service
// worker serve a launch straight from disk while a deploy still invalidates
// instantly, instead of re-downloading the bundle on every open.
async function stampVersion() {
  const hash = createHash('sha256')
  for (const f of ['app.js', 'styles.css', 'mini.js', 'mini.css']) {
    hash.update(await readFile(path.join(pub, f)))
  }
  // The markup and manifests are part of the shell too: a change to index.html
  // alone has to produce a new worker, or installed users never see it.
  for (const f of ['index.html', 'mini.html', 'manifest.webmanifest', 'mini.webmanifest', 'sw.js']) {
    hash.update(await readFile(path.join(root, 'src/client', f)))
  }
  hash.update(await readFile(path.join(root, 'public/favicon.svg')))
  // Worker code and the version are part of the build identity too: a
  // worker-only or version-only change must produce a new build hash.
  hash.update(await readFile(path.join(root, 'package.json')))
  const serverSources = (await readdir(path.join(root, 'src'))).filter((f) => f.endsWith('.ts')).sort()
  for (const f of serverSources) hash.update(await readFile(path.join(root, 'src', f)))
  return hash.digest('hex').slice(0, 10)
}

async function copyStatic() {
  if (watch) {
    for (const f of ['styles.css', 'mini.css']) {
      await cp(path.join(root, 'src/client', f), path.join(pub, f))
    }
  }
  for (const f of ['manifest.webmanifest', 'mini.webmanifest']) {
    await cp(path.join(root, 'src/client', f), path.join(pub, f))
  }
  const version = await stampVersion()
  for (const f of ['index.html', 'mini.html', 'sw.js']) {
    const text = await readFile(path.join(root, 'src/client', f), 'utf8')
    await writeFile(path.join(pub, f), text.split('__V__').join(version))
  }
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
  return version
}

// The stylesheet is a meaningful part of the first paint. Minify it in release
// builds; keep the readable source in watch mode so edits stay easy to inspect.
async function buildStyles() {
  if (watch) return
  await Promise.all(
    ['styles.css', 'mini.css'].map((f) =>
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
      outfile: path.join(pub, 'app.js'),
    }),
    esbuild.build({
      ...CLIENT,
      entryPoints: [path.join(root, 'src/client/mini.ts')],
      outfile: path.join(pub, 'mini.js'),
    }),
  ])

  await buildStyles()
  const version = await copyStatic()
  await workerBuild(version)

  const sizes = []
  for (const f of ['app.js', 'mini.js', 'styles.css', 'mini.css', 'index.html']) {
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
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  console.log(`\n  Orbit ${pkg.version} · build ${version}`)
  console.log(`  Orbit build in ${Date.now() - t0}ms`)
  for (const [f, raw, gz] of sizes) {
    console.log(`  ${f.padEnd(22)} ${(raw / 1024).toFixed(1).padStart(7)} kB  →  ${(gz / 1024).toFixed(1).padStart(5)} kB gzip`)
  }
  console.log(`  ${'client total'.padEnd(22)} ${''.padStart(7)}     →  ${(total / 1024).toFixed(1).padStart(5)} kB gzip\n`)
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

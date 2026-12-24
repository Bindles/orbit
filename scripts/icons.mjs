// Generates Orbit's icon set procedurally: a warm ring of light on deep space.
// No image dependencies — PNG is written directly with zlib deflate + CRC32.
import { deflateSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'public')

/* ---------- PNG encoder ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

// Per-row adaptive filtering usually cuts a smooth gradient icon by 4-6x.
function filterRGBA(rgba, width, height, bpp = 4) {
  const stride = width * bpp
  const out = Buffer.alloc((stride + 1) * height)
  const prev = Buffer.alloc(stride)
  for (let y = 0; y < height; y++) {
    const row = rgba.subarray(y * stride, y * stride + stride)
    let best = null
    let bestScore = Infinity
    let bestType = 0
    for (const type of [0, 1, 2, 4]) {
      const outRow = Buffer.alloc(stride)
      let score = 0
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? row[i - bpp] : 0
        const b = prev[i]
        const c = i >= bpp ? prev[i - bpp] : 0
        let v = row[i]
        if (type === 1) v -= a
        else if (type === 2) v -= b
        else if (type === 4) {
          const p = a + b - c
          const pa = Math.abs(p - a)
          const pb = Math.abs(p - b)
          const pc = Math.abs(p - c)
          v -= pa <= pb && pa <= pc ? a : pb <= pc ? b : c
        }
        v = ((v % 256) + 256) % 256
        outRow[i] = v
        score += v < 128 ? v : 256 - v
      }
      if (score < bestScore) {
        bestScore = score
        best = outRow
        bestType = type
      }
    }
    out[y * (stride + 1)] = bestType
    best.copy(out, y * (stride + 1) + 1)
    row.copy(prev)
  }
  return out
}

// Icons have smooth dark gradients that make truecolor PNGs large. A 256-entry
// RGBA palette keeps the same drawing in a fraction of the bytes.
function encodeIndexedPNG(width, height, rgba) {
  const cnt = new Uint32Array(65536)
  const sums = [new Float64Array(65536), new Float64Array(65536), new Float64Array(65536), new Float64Array(65536)]
  const keyOf = (r, g, b, a) => ((r >> 4) << 12) | ((g >> 4) << 8) | ((b >> 4) << 4) | (a >> 4)
  for (let i = 0; i < rgba.length; i += 4) {
    const key = keyOf(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3])
    cnt[key]++
    sums[0][key] += rgba[i]
    sums[1][key] += rgba[i + 1]
    sums[2][key] += rgba[i + 2]
    sums[3][key] += rgba[i + 3]
  }
  const entries = []
  for (let k = 0; k < 65536; k++) {
    if (!cnt[k]) continue
    entries.push({ k, w: cnt[k], r: sums[0][k] / cnt[k], g: sums[1][k] / cnt[k], b: sums[2][k] / cnt[k], a: sums[3][k] / cnt[k] })
  }
  const boxes = [entries]
  const channels = ['r', 'g', 'b', 'a']
  while (boxes.length < 256) {
    let pick = -1
    let pickCh = 'r'
    let best = 0
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i]
      if (box.length < 2) continue
      let weight = 0
      for (const e of box) weight += e.w
      for (const ch of channels) {
        let lo = 255
        let hi = 0
        for (const e of box) {
          if (e[ch] < lo) lo = e[ch]
          if (e[ch] > hi) hi = e[ch]
        }
        const score = (hi - lo) * weight
        if (score > best) {
          best = score
          pick = i
          pickCh = ch
        }
      }
    }
    if (pick < 0) break
    const box = boxes[pick].slice().sort((x, y) => x[pickCh] - y[pickCh])
    let total = 0
    for (const e of box) total += e.w
    let acc = 0
    let cut = 1
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i].w
      if (acc >= total / 2) {
        cut = i + 1
        break
      }
    }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut))
  }
  const palette = boxes.map((box) => {
    let w = 0, r = 0, g = 0, b = 0, a = 0
    for (const e of box) {
      w += e.w
      r += e.r * e.w
      g += e.g * e.w
      b += e.b * e.w
      a += e.a * e.w
    }
    return { r: Math.round(r / w), g: Math.round(g / w), b: Math.round(b / w), a: Math.round(a / w) }
  })
  const lut = new Uint8Array(65536)
  for (const e of entries) {
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i]
      const dr = e.r - p.r
      const dg = e.g - p.g
      const db = e.b - p.b
      const da = (e.a - p.a) * 2
      const dist = dr * dr + dg * dg + db * db + da * da
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    }
    lut[e.k] = best
  }
  const pixels = Buffer.alloc(width * height)
  for (let i = 0, o = 0; i < rgba.length; i += 4, o++) {
    pixels[o] = lut[keyOf(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3])]
  }
  const raw = filterRGBA(pixels, width, height, 1)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 3 // indexed colour
  const plte = Buffer.alloc(palette.length * 3)
  for (let i = 0; i < palette.length; i++) {
    plte[i * 3] = palette[i].r
    plte[i * 3 + 1] = palette[i].g
    plte[i * 3 + 2] = palette[i].b
  }
  let lastAlpha = -1
  for (let i = 0; i < palette.length; i++) if (palette[i].a < 255) lastAlpha = i
  const trns = lastAlpha >= 0 ? Buffer.from(palette.slice(0, lastAlpha + 1).map((p) => p.a)) : null
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    ...(trns ? [chunk('tRNS', trns)] : []),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Launch images are fully opaque, so they are written as truecolor (type 2)
// rather than RGBA: a quarter less raw data and a smaller PNG for every device.
function encodePNG(width, height, rgba, { opaque = false, indexed = false } = {}) {
  if (indexed) return encodeIndexedPNG(width, height, rgba)
  const bpp = opaque ? 3 : 4
  let data = rgba
  if (opaque) {
    data = Buffer.alloc((rgba.length >> 2) * 3)
    for (let i = 0, o = 0; i < rgba.length; i += 4, o += 3) {
      data[o] = rgba[i]
      data[o + 1] = rgba[i + 1]
      data[o + 2] = rgba[i + 2]
    }
  }
  const raw = filterRGBA(data, width, height, bpp)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = opaque ? 2 : 6 // truecolor or RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/* ---------- drawing ---------- */
const mix = (a, b, t) => a + (b - a) * t
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

// Warm accent stops, matching the app's palette.
const STOPS = [
  [0.0, [255, 184, 107]],
  [0.45, [255, 122, 156]],
  [0.78, [167, 139, 250]],
  [1.0, [94, 234, 212]],
]

function gradient(t) {
  t = clamp(t)
  for (let i = 1; i < STOPS.length; i++) {
    if (t <= STOPS[i][0]) {
      const [p0, c0] = STOPS[i - 1]
      const [p1, c1] = STOPS[i]
      const k = (t - p0) / (p1 - p0)
      return [mix(c0[0], c1[0], k), mix(c0[1], c1[1], k), mix(c0[2], c1[2], k)]
    }
  }
  return STOPS[STOPS.length - 1][1]
}

/**
 * The ring is a loop, so its colour wheel has to close on itself: the last
 * stretch eases back to the first stop instead of butting against it.
 */
function ringColor(t) {
  const first = STOPS[0][1]
  if (t > 0.86) {
    const k = (t - 0.86) / 0.14
    const c = gradient(t)
    return [mix(c[0], first[0], k), mix(c[1], first[1], k), mix(c[2], first[2], k)]
  }
  return gradient(t)
}

/**
 * Draws one icon into an RGBA buffer.
 * The mark: a luminous ellipse orbit, a bright planet, a smaller satellite,
 * and a subtle starfield — readable down to 32 px.
 */
function draw(size, { rounded = true, padding = 0.16, badge = false } = {}) {
  const S = 3 // supersample
  const W = size * S
  const buf = Buffer.alloc(W * W * 4)
  const cx = W / 2
  const cy = W / 2
  const bgRadius = W * 0.5

  const ringR = W * (0.5 - padding)
  const ringW = W * 0.041
  const tilt = -0.38

  const planetAngle = -1.05
  const planetR = W * 0.093
  const px = cx + Math.cos(planetAngle) * Math.cos(tilt) * ringR
  const py = cy + Math.sin(planetAngle) * Math.sin(tilt) * ringR * 1.0 +
    Math.cos(planetAngle) * Math.sin(tilt) * ringR * 0.94

  const satAngle = 2.35
  const satR = W * 0.036
  const sx = cx + Math.cos(satAngle) * Math.cos(tilt) * ringR
  const sy = cy + Math.sin(satAngle) * Math.sin(tilt) * ringR * 1.0 +
    Math.cos(satAngle) * Math.sin(tilt) * ringR * 0.94

  // Deterministic starfield.
  let seed = 1337
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const stars = Array.from({ length: 26 }, () => ({
    x: rnd() * W,
    y: rnd() * W,
    r: (0.6 + rnd() * 1.5) * S * (size / 512) * 1.6,
    a: 0.18 + rnd() * 0.5,
  }))

  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.hypot(dx, dy)

      // Rounded-rect (superellipse) mask for the app icon.
      let mask = 1
      if (rounded) {
        const n = 4.2
        const half = bgRadius
        const u = Math.abs(dx) / half
        const v = Math.abs(dy) / half
        const q = Math.pow(Math.pow(u, n) + Math.pow(v, n), 1 / n)
        mask = 1 - smooth(0.985, 1.005, q)
      } else {
        mask = 1 - smooth(bgRadius - 0.5 * S, bgRadius + 0.5 * S, dist)
      }
      if (mask <= 0) {
        buf.set([0, 0, 0, 0], (y * W + x) * 4)
        continue
      }

      // Deep-space backdrop with a warm core glow.
      const norm = dist / bgRadius
      const base = [
        7 + 9 * Math.exp(-norm * norm * 2.4),
        6 + 6 * Math.exp(-norm * norm * 2.6),
        12 + 16 * Math.exp(-norm * norm * 2.1),
      ]

      // Ecliptic ring: ellipse, stroked with a soft falloff.
      const ex = dx / Math.cos(tilt)
      const ey = dy
      const er = Math.hypot(ex, ey)
      const ringGlow = Math.exp(-Math.pow((er - ringR) / (ringW * 2.6), 2))
      const ringCore = Math.exp(-Math.pow((er - ringR) / (ringW * 0.85), 2))
      const angle = Math.atan2(ey, ex)
      const g = ringColor((angle / (Math.PI * 2) + 1.07) % 1)
      const glowAmt = ringGlow * 0.55
      const coreAmt = ringCore * 0.95

      // Planet with halo.
      const pd = Math.hypot(x - px, y - py)
      const planet = 1 - smooth(planetR - S, planetR + S, pd)
      const halo = Math.exp(-Math.pow(pd / (planetR * 2.9), 2)) * 0.85

      // Satellite.
      const sd = Math.hypot(x - sx, y - sy)
      const sat = 1 - smooth(satR - S * 0.7, satR + S * 0.7, sd)
      const satHalo = Math.exp(-Math.pow(sd / (satR * 3.4), 2)) * 0.6

      let r = base[0]
      let gg = base[1]
      let b = base[2]

      r += g[0] * glowAmt
      gg += g[1] * glowAmt
      b += g[2] * glowAmt

      r = mix(r, g[0], coreAmt * 0.9)
      gg = mix(gg, g[1], coreAmt * 0.9)
      b = mix(b, g[2], coreAmt * 0.9)

      r += 255 * halo * 0.95
      gg += 200 * halo * 0.62
      b += 150 * halo * 0.5
      r = mix(r, 255, planet)
      gg = mix(gg, 224, planet)
      b = mix(b, 168, planet)

      r += 220 * satHalo * 0.6
      gg += 245 * satHalo * 0.7
      b += 240 * satHalo * 0.75
      r = mix(r, 236, sat)
      gg = mix(gg, 253, sat)
      b = mix(b, 250, sat)

      for (const st of stars) {
        const d = Math.hypot(x - st.x, y - st.y)
        if (d < st.r + S) {
          const a = (1 - smooth(st.r - S, st.r + S, d)) * st.a
          r = mix(r, 255, a)
          gg = mix(gg, 248, a)
          b = mix(b, 255, a)
        }
      }

      const idx = (y * W + x) * 4
      if (idx >= buf.length) continue
      buf[idx] = clamp(r, 0, 255) | 0
      buf[idx + 1] = clamp(gg, 0, 255) | 0
      buf[idx + 2] = clamp(b, 0, 255) | 0
      buf[idx + 3] = Math.round(mask * 255)
    }
  }

  // Box-downsample the supersampled buffer.
  const outBuf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < S; sy++) {
        for (let sx2 = 0; sx2 < S; sx2++) {
          const i = ((y * S + sy) * W + (x * S + sx2)) * 4
          const al = buf[i + 3] / 255
          r += buf[i] * al
          g += buf[i + 1] * al
          b += buf[i + 2] * al
          a += al
        }
      }
      const n = S * S
      const o = (y * size + x) * 4
      outBuf[o] = a > 0 ? Math.min(255, Math.round(r / a)) : 0
      outBuf[o + 1] = a > 0 ? Math.min(255, Math.round(g / a)) : 0
      outBuf[o + 2] = a > 0 ? Math.min(255, Math.round(b / a)) : 0
      outBuf[o + 3] = Math.round((a / n) * 255)
    }
  }
  if (badge) drawWidgetBadge(outBuf, size, badge === 'safe')
  return outBuf
}

// A small six-dot tile sits on the lower-right of Orbit Now's icon. Both
// surfaces share the mark; the badge keeps two home-screen icons from looking
// like the same app at a glance.
function drawWidgetBadge(buf, size, safe = false) {
  // Maskable icons must keep every mark inside Android's safe circle.
  const w = size * (safe ? 0.24 : 0.37)
  const x0 = size * (safe ? 0.58 : 0.565)
  const y0 = size * (safe ? 0.38 : 0.575)
  const r = w * 0.24
  const border = Math.max(1, size * 0.007)
  const dots = [
    [0.25, 0.32, [255, 184, 107]],
    [0.5, 0.32, [255, 122, 156]],
    [0.75, 0.32, [167, 139, 250]],
    [0.25, 0.68, [94, 234, 212]],
    [0.5, 0.68, [124, 199, 255]],
    [0.75, 0.68, [255, 217, 142]],
  ]
  const insideRound = (x, y, x1, y1, x2, y2, rad) => {
    if (x >= x1 + rad && x <= x2 - rad) return y >= y1 && y <= y2
    if (y >= y1 + rad && y <= y2 - rad) return x >= x1 && x <= x2
    const cx = x < x1 + rad ? x1 + rad : x2 - rad
    const cy = y < y1 + rad ? y1 + rad : y2 - rad
    return Math.hypot(x - cx, y - cy) <= rad
  }
  for (let y = Math.floor(y0 - border); y < Math.ceil(y0 + w + border); y++) {
    for (let x = Math.floor(x0 - border); x < Math.ceil(x0 + w + border); x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue
      const outer = insideRound(x, y, x0 - border, y0 - border, x0 + w + border, y0 + w + border, r + border)
      if (!outer) continue
      const tile = insideRound(x, y, x0, y0, x0 + w, y0 + w, r)
      const i = (y * size + x) * 4
      if (!tile) {
        // A thin warm rim lifts the badge off the dark icon.
        buf[i] = Math.round(mix(buf[i], 255, 0.55))
        buf[i + 1] = Math.round(mix(buf[i + 1], 217, 0.45))
        buf[i + 2] = Math.round(mix(buf[i + 2], 142, 0.35))
        buf[i + 3] = 255
        continue
      }
      buf[i] = 13
      buf[i + 1] = 10
      buf[i + 2] = 19
      buf[i + 3] = 255
      for (const [dx, dy, color] of dots) {
        const d = Math.hypot(x - (x0 + w * dx), y - (y0 + w * dy))
        if (d > w * 0.075) continue
        const a = 1 - smooth(w * 0.055, w * 0.075, d)
        buf[i] = Math.round(mix(buf[i], color[0], a))
        buf[i + 1] = Math.round(mix(buf[i + 1], color[1], a))
        buf[i + 2] = Math.round(mix(buf[i + 2], color[2], a))
      }
    }
  }
}

/**
 * iOS launch image: the same mark, centred on the app's deep-space backdrop.
 * Installed PWAs otherwise flash a white screen on every cold launch.
 */
function drawSplash(w, h) {
  const buf = Buffer.alloc(w * h * 4)
  const cx = w / 2
  const cy = h / 2
  const unit = Math.min(w, h)
  const R = unit * 0.3
  const ringW = R * 0.05
  const tilt = -0.38
  const cosT = Math.cos(tilt)
  const planetR = R * 0.155
  const satR = R * 0.062
  const pa = -1.05
  const px = cx + Math.cos(pa) * R * cosT
  const py = cy + Math.sin(pa) * R
  const sa = 2.35
  const sx = cx + Math.cos(sa) * R * cosT
  const sy = cy + Math.sin(sa) * R

  // The backdrop is radial, so its colour depends only on the distance from
  // the centre: compute the three falloffs once per whole pixel instead of
  // once per pixel of a multi-megapixel launch image.
  const far = Math.ceil(Math.hypot(w, h) / 2) + 2
  const bg = new Float32Array(far * 3)
  for (let d = 0; d < far; d++) {
    const norm = d / (unit * 0.5)
    bg[d * 3] = 7 + 9 * Math.exp(-norm * norm * 2.4)
    bg[d * 3 + 1] = 6 + 6 * Math.exp(-norm * norm * 2.6)
    bg[d * 3 + 2] = 12 + 16 * Math.exp(-norm * norm * 2.1)
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy)
      const d = (dist + 0.5) | 0

      let r = bg[d * 3]
      let gg = bg[d * 3 + 1]
      let b = bg[d * 3 + 2]

      // Each part is bounded by its own falloff, so nothing is cut off at an
      // artificial circle and the expensive trig stays near the mark.
      if (dist > R * 0.72 && dist < R * 1.3) {
        const ex = dx / cosT
        const er = Math.sqrt(ex * ex + dy * dy)
        const ringGlow = Math.exp(-Math.pow((er - R) / (ringW * 2.6), 2))
        const ringCore = Math.exp(-Math.pow((er - R) / (ringW * 0.85), 2))
        const g = ringColor((Math.atan2(dy, dx) / (Math.PI * 2) + 1.07) % 1)

        r += g[0] * ringGlow * 0.55
        gg += g[1] * ringGlow * 0.55
        b += g[2] * ringGlow * 0.55
        r = mix(r, g[0], ringCore * 0.9)
        gg = mix(gg, g[1], ringCore * 0.9)
        b = mix(b, g[2], ringCore * 0.9)
      }

      const pdx = x - px
      const pdy = y - py
      const pd = Math.sqrt(pdx * pdx + pdy * pdy)
      if (pd < planetR * 8) {
        const halo =
          Math.exp(-Math.pow(pd / (planetR * 2.9), 2)) * 0.85 * (1 - smooth(planetR * 5, planetR * 8, pd))
        r += 255 * halo * 0.9
        gg += 200 * halo * 0.6
        b += 150 * halo * 0.5
        const planet = 1 - smooth(planetR - 1, planetR + 1, pd)
        r = mix(r, 255, planet)
        gg = mix(gg, 224, planet)
        b = mix(b, 168, planet)
      }

      const sdx = x - sx
      const sdy = y - sy
      const sd = Math.sqrt(sdx * sdx + sdy * sdy)
      if (sd < satR * 10) {
        const sh = Math.exp(-Math.pow(sd / (satR * 3.4), 2)) * 0.5 * (1 - smooth(satR * 6, satR * 10, sd))
        r += 220 * sh * 0.6
        gg += 245 * sh * 0.7
        b += 240 * sh * 0.75
        const sat = 1 - smooth(satR - 1, satR + 1, sd)
        r = mix(r, 236, sat)
        gg = mix(gg, 253, sat)
        b = mix(b, 250, sat)
      }

      const i = (y * w + x) * 4
      buf[i] = clamp(r, 0, 255) | 0
      buf[i + 1] = clamp(gg, 0, 255) | 0
      buf[i + 2] = clamp(b, 0, 255) | 0
      buf[i + 3] = 255
    }
  }

  // A sparse deterministic starfield, stamped as discs rather than tested per pixel.
  let seed = 4242
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const stars = Math.round((w * h) / 26000)
  for (let s = 0; s < stars; s++) {
    const x0 = rnd() * w
    const y0 = rnd() * h
    const rad = (0.9 + rnd() * 1.7) * (unit / 750)
    const a = 0.15 + rnd() * 0.45
    const pad = Math.ceil(rad + 1)
    for (let yy = Math.max(0, y0 - pad) | 0; yy < Math.min(h, y0 + pad); yy++) {
      for (let xx = Math.max(0, x0 - pad) | 0; xx < Math.min(w, x0 + pad); xx++) {
        const k = (1 - smooth(rad - 1, rad + 1, Math.hypot(xx - x0, yy - y0))) * a
        if (k <= 0) continue
        const i = (yy * w + xx) * 4
        buf[i] = clamp(buf[i] + (255 - buf[i]) * k, 0, 255) | 0
        buf[i + 1] = clamp(buf[i + 1] + (248 - buf[i + 1]) * k, 0, 255) | 0
        buf[i + 2] = clamp(buf[i + 2] + (255 - buf[i + 2]) * k, 0, 255) | 0
      }
    }
  }
  return buf
}

await mkdir(outDir, { recursive: true })

const jobs = [
  ['icon-192.png', 192, { rounded: true }],
  ['icon-512.png', 512, { rounded: true }],
  // Maskable icons need their content inside the safe circle.
  ['icon-maskable.png', 512, { rounded: false, padding: 0.235 }],
  ['apple-touch-icon.png', 180, { rounded: false, padding: 0.17 }],
  ['favicon.png', 64, { rounded: true, padding: 0.12 }],
  // Orbit Now gets a six-dot badge so the two home-screen icons are distinct.
  ['widget-192.png', 192, { rounded: true, badge: true }],
  ['widget-512.png', 512, { rounded: true, badge: true }],
  ['widget-maskable.png', 512, { rounded: false, padding: 0.235, badge: 'safe' }],
  ['widget-apple-touch-icon.png', 180, { rounded: false, padding: 0.17, badge: true }],
]

for (const [name, size, opts] of jobs) {
  const png = encodePNG(size, size, draw(size, opts), { indexed: true })
  await writeFile(path.join(outDir, name), png)
  console.log(`  ${name.padEnd(24)} ${size}×${size}  ${(png.length / 1024).toFixed(1)} kB`)
}

// iOS launch images, in the order of their <link> media queries in index.html.
// iOS fetches exactly one, once, when the app is added to the home screen, so
// covering every screen size costs the device nothing on launch.
const splashes = [
  // iPhone
  [640, 1136], // SE 1st gen, 5/5s/5c — 320×568 @2
  [750, 1334], // 6/6s/7/8, SE 2/3 — 375×667 @2
  [828, 1792], // XR, 11 — 414×896 @2
  [1125, 2436], // X/XS/11 Pro, 12/13 mini — 375×812 @3
  [1170, 2532], // 12/13/14 — 390×844 @3
  [1179, 2556], // 14 Pro, 15/15 Pro, 16/16e — 393×852 @3
  [1206, 2622], // 15 Pro, 16 Pro, 17/17 Pro — 402×874 @3
  [1242, 2208], // 6/6s/7/8 Plus — 414×736 @3
  [1242, 2688], // XS Max, 11 Pro Max — 414×896 @3
  [1260, 2736], // Air — 420×912 @3
  [1284, 2778], // 12/13 Pro Max, 14 Plus — 428×926 @3
  [1290, 2796], // 14 Pro Max, 15 Plus/Pro Max — 430×932 @3
  [1320, 2868], // 16/17 Pro Max — 440×956 @3
  // iPad
  [1488, 2266], // mini 6/7 — 744×1133 @2
  [1536, 2048], // Air 2, mini 4, iPad 5/6, 9.7" Pro — 768×1024 @2
  [1620, 2160], // iPad 7/8/9 — 810×1080 @2
  [1640, 2360], // Air 4/5, iPad 10 — 820×1180 @2
  [1668, 2224], // Air 3, 10.5" Pro — 834×1112 @2
  [1668, 2388], // 11" Pro — 834×1194 @2
  [1668, 2420], // 11" Pro M4/M5 — 834×1210 @2
  [2048, 2732], // 12.9" Pro — 1024×1366 @2
  [2064, 2752], // 13" Pro M4/M5 — 1032×1376 @2
]

let splashBytes = 0
for (const [w, h] of splashes) {
  const png = encodePNG(w, h, drawSplash(w, h), { opaque: true })
  splashBytes += png.length
  await writeFile(path.join(outDir, `splash-${w}x${h}.png`), png)
  console.log(`  splash-${w}x${h}.png`.padEnd(26) + `${(png.length / 1024).toFixed(1)} kB`)
}
console.log(`  splash total              ${(splashBytes / 1024).toFixed(1)} kB`)

// Windows .ico (PNG-in-ICO, supported since Vista) for the desktop shell.
const icoSizes = [16, 24, 32, 48, 64, 128, 256]
const images = icoSizes.map((s) => [s, encodePNG(s, s, draw(s, { rounded: true, padding: 0.1 }), { indexed: true })])
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = 6 + 16 * images.length
const entries = []
for (const [s, png] of images) {
  const e = Buffer.alloc(16)
  e[0] = s >= 256 ? 0 : s
  e[1] = s >= 256 ? 0 : s
  e[2] = 0
  e[3] = 0
  e.writeUInt16LE(1, 4)
  e.writeUInt16LE(32, 6)
  e.writeUInt32LE(png.length, 8)
  e.writeUInt32LE(offset, 12)
  offset += png.length
  entries.push(e)
}
const ico = Buffer.concat([header, ...entries, ...images.map(([, p]) => p)])
await mkdir(path.join(root, 'desktop'), { recursive: true })
await writeFile(path.join(root, 'desktop/icon.ico'), ico)
console.log(`  desktop/icon.ico          ${images.length} sizes  ${(ico.length / 1024).toFixed(1)} kB`)

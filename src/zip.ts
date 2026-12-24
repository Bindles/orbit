// Store-only zip writer for data exports. No dependency and no buffering of
// whole files: local headers and data descriptors (flags 0x0808) let the CRC
// and sizes follow each stream, so original photos and voice notes are read
// once and passed straight through to the response.

const enc = new TextEncoder()

export type ZipSource = Uint8Array | ReadableStream<Uint8Array>

export type ZipEntry = {
  name: string
  /** Open the entry; `null` skips it (for example a media object that vanished). */
  open: () => Promise<ZipSource | null>
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crcUpdate(state: number, bytes: Uint8Array): number {
  let c = state
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return c
}

function dosDateTime(date = new Date()): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

async function* dataChunks(source: ZipSource): AsyncGenerator<Uint8Array> {
  if (source instanceof Uint8Array) {
    if (source.byteLength) yield source
    return
  }
  const reader = source.getReader()
  let done = false
  try {
    for (;;) {
      const next = await reader.read()
      if (next.done) {
        done = true
        return
      }
      if (next.value && next.value.byteLength) yield next.value
    }
  } finally {
    // A cancelled download must release the R2 body instead of leaking it.
    if (!done) await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export async function* zipChunks(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const { time, date } = dosDateTime()
  const central: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const source = await entry.open()
    if (!source) continue
    const name = enc.encode(entry.name)
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0808, true) // data descriptor + UTF-8 names
    lv.setUint16(8, 0, true) // stored, not deflated
    lv.setUint16(10, time, true)
    lv.setUint16(12, date, true)
    // CRC and sizes stay zero here; the descriptor after the data has them.
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    yield local

    let crc = 0xffffffff
    let size = 0
    for await (const chunk of dataChunks(source)) {
      crc = crcUpdate(crc, chunk)
      size += chunk.byteLength
      yield chunk
    }
    crc = (crc ^ 0xffffffff) >>> 0

    const desc = new Uint8Array(16)
    const dv = new DataView(desc.buffer)
    dv.setUint32(0, 0x08074b50, true)
    dv.setUint32(4, crc, true)
    dv.setUint32(8, size, true)
    dv.setUint32(12, size, true)
    yield desc

    const cen = new Uint8Array(46 + name.length)
    const cv = new DataView(cen.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0808, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, date, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    cen.set(name, 46)
    central.push(cen)
    offset += local.length + size + desc.length
  }
  let size = 0
  for (const record of central) {
    yield record
    size += record.length
  }
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, central.length, true)
  ev.setUint16(10, central.length, true)
  ev.setUint32(12, size, true)
  ev.setUint32(16, offset, true)
  yield end
}

export function zipResponse(filename: string, entries: ZipEntry[]): Response {
  const iterator = zipChunks(entries)
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next()
      if (next.done) controller.close()
      else controller.enqueue(next.value)
    },
    async cancel() {
      await iterator.return(undefined)
    },
  })
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    },
  })
}

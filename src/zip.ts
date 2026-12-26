// Store-only zip writer for data exports: no dependency, no whole-file buffer.
// Data descriptors (flags 0x0808) let CRC and sizes follow each stream.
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

const put = (v: DataView, at: number, value: number, long = false): void => {
  if (long) v.setUint32(at, value, true)
  else v.setUint16(at, value, true)
}

function dosTime(d = new Date()): [number, number] {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  return [time, ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]
}

async function* chunks(source: ZipSource): AsyncGenerator<Uint8Array> {
  if (source instanceof Uint8Array) {
    if (source.byteLength) yield source
    return
  }
  // Closing the generator cancels the R2 body reader, so a cancelled
  // download releases the stream instead of leaking it.
  for await (const chunk of source) if (chunk?.byteLength) yield chunk
}

export async function* zipChunks(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const [time, date] = dosTime()
  const central: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const source = await entry.open()
    if (!source) continue
    const name = enc.encode(entry.name)
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    put(lv, 0, 0x04034b50, true)
    put(lv, 4, 20)
    put(lv, 6, 0x0808)
    put(lv, 10, time)
    put(lv, 12, date)
    put(lv, 26, name.length)
    local.set(name, 30)
    yield local

    let crc = 0xffffffff
    let size = 0
    for await (const chunk of chunks(source)) {
      for (let i = 0; i < chunk.length; i++) crc = CRC_TABLE[(crc ^ chunk[i]) & 0xff] ^ (crc >>> 8)
      size += chunk.byteLength
      yield chunk
    }
    crc = (crc ^ 0xffffffff) >>> 0

    const desc = new Uint8Array(16)
    const dv = new DataView(desc.buffer)
    put(dv, 0, 0x08074b50, true)
    put(dv, 4, crc, true)
    put(dv, 8, size, true)
    put(dv, 12, size, true)
    yield desc

    const cen = new Uint8Array(46 + name.length)
    const cv = new DataView(cen.buffer)
    put(cv, 0, 0x02014b50, true)
    put(cv, 4, 20)
    put(cv, 6, 20)
    put(cv, 8, 0x0808)
    put(cv, 12, time)
    put(cv, 14, date)
    put(cv, 16, crc, true)
    put(cv, 20, size, true)
    put(cv, 24, size, true)
    put(cv, 28, name.length)
    put(cv, 42, offset, true)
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
  put(ev, 0, 0x06054b50, true)
  put(ev, 8, central.length)
  put(ev, 10, central.length)
  put(ev, 12, size, true)
  put(ev, 16, offset, true)
  yield end
}

export type ZipPart = { at: number; size: number }

/** Read a store-only zip's central directory. Returns null for bad or compressed files. */
export function unzipEntries(buf: Uint8Array): Map<string, ZipPart> | null {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const end = buf.length
  if (end < 22) return null
  const dec = new TextDecoder()
  let eocd = -1
  for (let i = end - 22; i >= Math.max(0, end - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return null
  const count = dv.getUint16(eocd + 10, true)
  let at = dv.getUint32(eocd + 16, true)
  const out = new Map<string, ZipPart>()
  for (let n = 0; n < count; n++) {
    if (at + 46 > end || dv.getUint32(at, true) !== 0x02014b50) return null
    const method = dv.getUint16(at + 10, true)
    const size = dv.getUint32(at + 24, true)
    const nameLen = dv.getUint16(at + 28, true)
    const extraLen = dv.getUint16(at + 30, true)
    const commentLen = dv.getUint16(at + 32, true)
    const offset = dv.getUint32(at + 42, true)
    if (method !== 0 || at + 46 + nameLen > end) return null
    const name = dec.decode(buf.subarray(at + 46, at + 46 + nameLen))
    at += 46 + nameLen + extraLen + commentLen
    if (offset + 30 > end || dv.getUint32(offset, true) !== 0x04034b50) return null
    if (dv.getUint16(offset + 6, true) & 1) return null
    const start = offset + 30 + dv.getUint16(offset + 26, true) + dv.getUint16(offset + 28, true)
    if (start + size > end || out.has(name)) return null
    out.set(name, { at: start, size })
  }
  return out
}

export function zipResponse(filename: string, entries: ZipEntry[]): Response {
  return new Response((ReadableStream as any).from(zipChunks(entries)), {
    headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store' },
  })
}

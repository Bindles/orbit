// Server-side thumbnails. Workers cannot load sharp, so Photon (WASM) decodes
// the upload, we apply its JPEG EXIF orientation ourselves, and it re-encodes
// small JPEGs. JPEG rather than WebP keeps the stream working on old Safari,
// which is also why photos may arrive as JPEG instead of WebP.
import { PhotonImage, resize, SamplingFilter } from '@cf-wasm/photon/workerd'
import { THUMB_WIDTHS, type ThumbWidth } from './thumb-sizes'
export { THUMB_WIDTHS } from './thumb-sizes'

const THUMB_QUALITY = 74
// A 20 MP decode is ~80 MB of RGBA before the oriented and resized copies,
// which can exhaust a 128 MB isolate. The client uploads at most 1280px
// (~1.7 MP); 4 MP leaves headroom for older photos while keeping direct API
// uploads safe. Anything larger falls back to the original.
const MAX_DECODE_PIXELS = 4_000_000

type ImageHeader = { width: number; height: number; orientation: number; opaque?: boolean }

const ascii = (bytes: Uint8Array, at: number, length: number): string => {
  let s = ''
  for (let i = 0; i < length && at + i < bytes.length; i++) s += String.fromCharCode(bytes[at + i])
  return s
}

/** Width, height and JPEG EXIF orientation from the header, before decoding. */
function readImageHeader(bytes: Uint8Array): ImageHeader | null {
  if (bytes.length < 16) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    // PNG: signature, then the IHDR chunk.
    if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG' && ascii(bytes, 12, 4) === 'IHDR') {
      const width = view.getUint32(16)
      const height = view.getUint32(20)
      return width > 0 && height > 0 ? { width, height, orientation: 1 } : null
    }
    if (ascii(bytes, 0, 4) === 'GIF8') {
      const width = view.getUint16(6, true)
      const height = view.getUint16(8, true)
      return width > 0 && height > 0 ? { width, height, orientation: 1 } : null
    }
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
      return readWebp(view, ascii(bytes, 12, 4))
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpeg(bytes, view)
  } catch {
    // A header cut short reads past the end.
  }
  return null
}

function readWebp(view: DataView, chunk: string): ImageHeader | null {
  // WebP EXIF is not parsed; the client's canvas upload strips it anyway.
  // JPEG EXIF (the camera path) is applied above.
  if (chunk === 'VP8 ') {
    const width = view.getUint16(26, true) & 0x3fff
    const height = view.getUint16(28, true) & 0x3fff
    return width > 0 && height > 0 ? { width, height, orientation: 1 } : null
  }
  if (chunk === 'VP8L') {
    const bits = view.getUint32(21, true)
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
      orientation: 1,
    }
  }
  if (chunk === 'VP8X') {
    const u24 = (at: number) => view.getUint16(at, true) | (view.getUint8(at + 2) << 16)
    const width = u24(24) + 1
    const height = u24(27) + 1
    return width > 0 && height > 0 ? { width, height, orientation: 1 } : null
  }
  return null
}

/**
 * Walks the JPEG markers to the frame header and reads EXIF orientation on the
 * way. A camera photo is stored sideways; Photon ignores the tag, so the
 * thumbnail has to be turned after decoding or it comes out rotated.
 */
function readJpeg(bytes: Uint8Array, view: DataView): ImageHeader | null {
  let orientation = 1
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    let marker = bytes[at + 1]
    if (marker === 0xff) {
      at += 1
      continue
    }
    // Markers without a length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      at += 2
      continue
    }
    const length = view.getUint16(at + 2)
    if (length < 2) return null
    if (marker === 0xe1 && ascii(bytes, at + 4, 4) === 'Exif' && at + 10 < bytes.length) {
      const found = exifOrientation(view, at + 10)
      if (found) orientation = found
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = view.getUint16(at + 5)
      const width = view.getUint16(at + 7)
      // JPEG never carries alpha; skip the full-image composite below.
      return width > 0 && height > 0 ? { width, height, orientation, opaque: true } : null
    }
    if (marker === 0xda) return null
    at += 2 + length
  }
  return null
}

/** Tag 0x0112 in IFD0 of the TIFF block at `tiff`. */
function exifOrientation(view: DataView, tiff: number): number {
  if (tiff + 8 > view.byteLength) return 1
  const little = view.getUint16(tiff) === 0x4949
  if (!little && view.getUint16(tiff) !== 0x4d4d) return 1
  const ifd = tiff + view.getUint32(tiff + 4, little)
  if (ifd + 2 > view.byteLength) return 1
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > view.byteLength) break
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

type Raster = { data: Uint8Array; width: number; height: number }

/** Apply EXIF orientation 1–8 to decoded RGBA pixels. */
function orient(image: Raster, orientation: number): Raster {
  if (orientation < 2 || orientation > 8) return image
  const { data, width: w, height: h } = image
  const swap = orientation >= 5
  const outWidth = swap ? h : w
  const outHeight = swap ? w : h
  const aligned = data.byteOffset % 4 === 0 ? data : data.slice()
  const source = new Uint32Array(aligned.buffer, aligned.byteOffset, w * h)
  const out = new Uint32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ox = x
      let oy = y
      switch (orientation) {
        case 2: ox = w - 1 - x; break
        case 3: ox = w - 1 - x; oy = h - 1 - y; break
        case 4: oy = h - 1 - y; break
        case 5: ox = y; oy = x; break
        case 6: ox = h - 1 - y; oy = x; break
        case 7: ox = h - 1 - y; oy = w - 1 - x; break
        case 8: ox = y; oy = w - 1 - x; break
      }
      out[oy * outWidth + ox] = source[y * w + x]
    }
  }
  return { data: new Uint8Array(out.buffer), width: outWidth, height: outHeight }
}

/**
 * Decode an upload and return width → JPEG bytes for the thumbnails. Returns
 * null for an image smaller than the smallest thumb or one Photon cannot read
 * (AVIF/HEIC); the caller then serves the original.
 */
export function makeThumbnails(bytes: Uint8Array): Map<ThumbWidth, Uint8Array> | null {
  const header = readImageHeader(bytes)
  if (!header || header.width * header.height > MAX_DECODE_PIXELS) return null
  let source: PhotonImage | null = null
  try {
    source = PhotonImage.new_from_byteslice(bytes)
    const width = source.get_width()
    const height = source.get_height()
    if (!width || !height) return null
    const pixels = source.get_raw_pixels()
    source.free()
    source = null
    const image = orient({ data: pixels, width, height }, header.orientation)
    if (image.width <= THUMB_WIDTHS[0]) return null
    // Transparent PNG/WebP turns black without this; composite onto white so a
    // sticker or screenshot keeps light edges. JPEG skips the whole pass.
    if (!header.opaque) {
      for (let i = 0; i < image.data.length; i += 4) {
        const alpha = image.data[i + 3]
        if (alpha === 255) continue
        const a = alpha / 255
        image.data[i] = Math.round(image.data[i] * a + 255 * (1 - a))
        image.data[i + 1] = Math.round(image.data[i + 1] * a + 255 * (1 - a))
        image.data[i + 2] = Math.round(image.data[i + 2] * a + 255 * (1 - a))
        image.data[i + 3] = 255
      }
    }
    const thumbs = new Map<ThumbWidth, Uint8Array>()
    // Resize the largest width from the full image, then feed each result into
    // the next smaller width. Four Lanczos3 passes over the 1280px source were
    // the upload's biggest cost; this shrinks the source as it goes.
    const targets = [...THUMB_WIDTHS].filter((w) => w <= image.width).sort((a, b) => b - a)
    let srcData = image.data
    let srcWidth = image.width
    let srcHeight = image.height
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i]
      const targetHeight = Math.max(1, Math.round((srcHeight * target) / srcWidth))
      const input = new PhotonImage(srcData, srcWidth, srcHeight)
      // CatmullRom (bicubic) is close to Lanczos3 at thumbnail size and
      // about twice as fast once the source chain is progressive.
      const resized = resize(input, target, targetHeight, SamplingFilter.CatmullRom)
      input.free()
      try {
        thumbs.set(target, resized.get_bytes_jpeg(THUMB_QUALITY))
        if (i + 1 < targets.length) {
          srcData = resized.get_raw_pixels()
          srcWidth = resized.get_width()
          srcHeight = resized.get_height()
        }
      } finally {
        resized.free()
      }
    }
    return thumbs.size ? thumbs : null
  } catch {
    return null
  } finally {
    source?.free()
  }
}

// Bump when the encoder, alpha handling or width ladder changes: a deploy must
// not keep serving bytes made by the previous encoder.
const THUMB_VERSION = 2

/** R2 key for a thumbnail of the media object at `key` (which starts with "m/"). */
export const thumbKey = (key: string, width: ThumbWidth): string =>
  `t/v${THUMB_VERSION}/${key.slice(2)}-${width}.jpg`

/** R2 prefix holding every thumbnail for one circle's media. */
export const thumbCirclePrefix = (circleId: string): string => `t/v${THUMB_VERSION}/${circleId}/`

/** Store every generated size under the media object's thumbnail keys. */
export async function storeThumbs(
  files: R2Bucket,
  key: string,
  thumbs: Map<ThumbWidth, Uint8Array>,
): Promise<void> {
  await Promise.all(
    [...thumbs].map(([width, data]) =>
      files.put(thumbKey(key, width), new Uint8Array(data).buffer, {
        httpMetadata: {
          contentType: 'image/jpeg',
          cacheControl: 'private, max-age=31536000, immutable',
        },
      }),
    ),
  )
}

// Shared by the worker's encoder/validator and the client's srcset. Kept out of
// `thumbs.ts` so the browser bundle never pulls in Photon's WASM.
export const THUMB_WIDTHS = [320, 480, 520, 640] as const
export type ThumbWidth = (typeof THUMB_WIDTHS)[number]

/** The signed thumbnail URL for a full media URL at one width. */
export function thumbUrl(mediaUrl: string, width: number): string {
  return `${mediaUrl.replace('/api/m/', '/api/t/')}${mediaUrl.includes('?') ? '&' : '?'}w=${width}`
}

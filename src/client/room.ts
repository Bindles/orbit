// Pure transcript helpers: message identity/de-dupe and window math.
// Kept apart from the DOM so the 2,000+ message window and fast-reconnect
// de-dupe can be tested without a browser.

export type RoomMessage = {
  id: string
  clientId?: string | null
  seq: number
}

export function msgIndex<T extends RoomMessage>(list: T[], m: { id?: string; clientId?: string | null }): number {
  return list.findIndex((x) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId))
}

/** Merge incoming messages into a list with no duplicate ids or client ids. */
export function mergeMessages<T extends RoomMessage>(base: T[], incoming: T[]): T[] {
  const out = base.slice()
  for (const m of incoming) {
    const i = msgIndex(out, m)
    if (i >= 0) out[i] = { ...out[i], ...m }
    else out.push(m)
  }
  return out.sort((a, b) => a.seq - b.seq)
}

/** Last item whose prefix offset is <= px. */
export function indexAt(prefix: number[], count: number, px: number): number {
  let lo = 0
  let hi = Math.max(0, count - 1)
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (prefix[mid] <= px) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Bound a measurement cache while keeping rows that are currently mounted. */
export function trimCache<T>(map: Map<string, T>, keep: Set<string>, max: number): void {
  if (map.size <= max) return
  for (const key of map.keys()) {
    if (map.size <= max) break
    if (!keep.has(key)) map.delete(key)
  }
}

/** Items near the viewport, capped at maxItems so 2,000+ messages stay light. */
export function windowRange(
  prefix: number[],
  count: number,
  viewTop: number,
  height: number,
  overscan: number,
  maxItems: number,
): { start: number; end: number } {
  if (count <= 0) return { start: 0, end: -1 }
  const start = Math.max(0, indexAt(prefix, count, viewTop - overscan))
  let end = indexAt(prefix, count, viewTop + height + overscan)
  if (end - start > maxItems - 1) end = start + maxItems - 1
  return { start, end: Math.min(end, count - 1) }
}

/** Window that keeps an anchor row at its captured viewport offset. */
export function anchorRange(
  prefix: number[],
  count: number,
  idx: number,
  offset: number,
  height: number,
  overscan: number,
  maxItems: number,
): { start: number; end: number } {
  if (count <= 0) return { start: 0, end: -1 }
  const viewTop = (prefix[idx] || 0) - offset
  let start = Math.max(0, indexAt(prefix, count, viewTop - overscan))
  let end = Math.max(idx, indexAt(prefix, count, viewTop + height + overscan))
  if (end - start > maxItems - 1) start = Math.max(0, end - (maxItems - 1))
  return { start, end: Math.min(end, count - 1) }
}

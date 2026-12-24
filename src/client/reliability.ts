// M5.3 pure helpers: error boundary copy, self-check lines, storage caps and
// the clear-local-data plan. Kept DOM-free so the unit tests are cheap.

export const SNAP_LIMIT = 96 * 1024
export const FAULT_TEXT = 'Something went wrong. Draft kept.'

export type FaultView = { text: string; action: string }
export function faultView(): FaultView {
  return { text: FAULT_TEXT, action: 'Reload' }
}

export function snapshotFits(raw: string): boolean {
  return raw.length <= SNAP_LIMIT
}

export type BackStep = 'parent' | 'close' | 'room'
// Back closes the current sheet, restores a hidden parent sheet, then returns
// to the room. Shared by the app and the M6 unit check.
export function overlayBack(open: boolean, hidden: number): BackStep {
  if (!open) return 'room'
  return hidden > 0 ? 'parent' : 'close'
}

export type CheckLine = { label: string; pass: boolean; detail: string }
export type SelfCheckInput = {
  version: string
  build: string
  workerOk: boolean
  swActive: boolean
  pushKey: boolean
  pushSupported: boolean
  pushPermission: 'granted' | 'denied' | 'default' | 'unsupported'
  pushSubscribed: boolean
  sessionAt: number | null
  now: number
}

export function ageLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return 'Under a minute'
  if (s < 3600) return `${Math.floor(s / 60)} min`
  if (s < 86400) return `${Math.floor(s / 3600)} h`
  return `${Math.floor(s / 86400)} d`
}

export function selfCheckLines(i: SelfCheckInput): CheckLine[] {
  let pushPass = true
  let pushDetail = 'Off'
  if (!i.pushSupported) {
    pushPass = false
    pushDetail = 'Not supported'
  } else if (!i.pushKey) {
    pushPass = false
    pushDetail = 'Not set up on this server'
  } else if (i.pushPermission === 'denied') {
    pushPass = false
    pushDetail = 'Blocked'
  } else if (i.pushPermission === 'granted' && i.pushSubscribed) {
    pushDetail = 'On'
  }
  const sessionOk = typeof i.sessionAt === 'number' && Number.isFinite(i.sessionAt) && i.now >= i.sessionAt
  return [
    {
      label: 'App version',
      pass: !!i.version && !!i.build,
      detail: i.version && i.build ? `Orbit ${i.version} · build ${i.build}` : 'Not reported',
    },
    { label: 'Worker reachable', pass: i.workerOk, detail: i.workerOk ? 'Reachable' : 'No answer' },
    { label: 'Service worker active', pass: i.swActive, detail: i.swActive ? 'Active' : 'Not active' },
    { label: 'Push state', pass: pushPass, detail: pushDetail },
    {
      label: 'Session age',
      pass: sessionOk,
      detail: sessionOk ? ageLabel(i.now - (i.sessionAt as number)) : 'Unavailable',
    },
  ]
}

export type ClearPlan = { keys: string[]; caches: string[] }
export function clearPlan(keys: string[], cacheNames: string[]): ClearPlan {
  return {
    keys: keys.filter((k) => k === 'orbit.snap.v1' || k.startsWith('orbit.draft.')),
    caches: cacheNames.filter((k) => k.startsWith('orbit-')),
  }
}

// Share target fields stay in their own field; title is the source label.
export function shareFields(meta: { title?: string; text?: string; url?: string }): { body: string; source: string } {
  const title = (meta.title || '').trim()
  const text = (meta.text || '').trim()
  const url = (meta.url || '').trim()
  const body = (!text ? url || title : !url || text.includes(url) ? text : `${text}\n${url}`).slice(0, 4000)
  return { body, source: title && title !== body ? title : '' }
}

// One place for the title and app badge rule; the app does the DOM call.
export function badgePlan(unread: number): { count: number; title: string } {
  const count = Number.isFinite(unread) && unread > 0 ? Math.floor(unread) : 0
  return { count, title: count ? `(${count}) Orbit` : 'Orbit' }
}

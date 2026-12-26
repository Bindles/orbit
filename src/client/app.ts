// Orbit client. No framework: a few hundred lines of focused DOM code.
// Everything renders from one small state object; realtime patches it in place.
import { THUMB_WIDTHS, thumbUrl } from '../thumb-sizes'
import { TOKEN_KEY, isWidgetInstalled, platformKind, widgetUrl } from './widget'
import { keyNudgeDue } from './key-nudge'
import { anchorRange, mergeMessages, msgIndex, trimCache, windowRange } from './room'
import { badgePlan, clearPlan, faultView, overlayBack, selfCheckLines, shareFields, snapshotFits } from './reliability'
import { toastDrop, toastLift, toastText } from './toast'
import { safeStorage } from './storage'
import { lazyLoader } from './lazy'

export { isWidgetInstalled, platformKind, selfCheckLines, shareFields, widgetUrl }

export type MemberState = 'here' | 'busy' | 'away' | 'sleep'
export type Place = { lat: number; lng: number; acc: number; at: number; label: string | null }
export type SparkMark = { id: string; createdAt: number }
export type PlayCounts = { messages: number; photos: number }
export type Me = {
  id: string
  name: string
  hue: number
  joinedAt: number
  lastReadSeq: number
  phone?: string | null
  note?: string | null
  state?: MemberState | null
  stateAt?: number
  place?: Place | null
  hasPlace?: boolean
  hasKey?: boolean
}
export type Reserved = { id: string; name: string; hue: number; removedAt: number; expiresAt: number }
export type Circle = { id: string; name: string; code: string; createdAt: number; atmo?: string }
export type Checkup = { bat: number | null; chg: boolean | null; free: number | null; net: string | null; ver: string | null; perm: string | null; at: number }
export type CheckupCard = Checkup & { id: string; name: string }
export type MsgKind = 'text' | 'pulse' | 'voice' | 'photo' | 'system' | 'ask' | 'spark'
export type Msg = {
  id: string
  seq: number
  memberId: string
  kind: MsgKind
  body: string | null
  mediaUrl: string | null
  meta: Record<string, any>
  clientId: string | null
  createdAt: number
  editedAt: number | null
  deleted: boolean
  pinned: boolean
  pending?: boolean
  failed?: boolean
  retry?: () => Promise<boolean>
}
export type Moment = { id: string; title: string; at: number | null; kind: string; createdBy: string; createdAt: number }
export type SharedFileMeta = { key: string; name: string }
export type SharedSkip = { tooBig: number; unsupported: number; extra: number }
export type SharedMeta = {
  title: string
  text: string
  url: string
  at: number
  files: SharedFileMeta[]
  skipped?: SharedSkip
}

export const SHARE_CACHE = 'orbit-share-v1'
export const TONES = ['sweeter', 'funnier', 'shorter', 'calmer', 'more excited']

export type Presence = { state: 'here' | 'idle' | 'away'; at: number }

/* A spark is a small, finite invitation to say something. The deck is local
   and deterministic per circle/day, so nobody has to fetch a prompt and the
   same circle wakes up to the same one. */
export type Spark = { c: string; e: string; p: string }

export const SPARKS: Spark[] = [
  { c: 'Check-in', e: '🌤', p: 'One small win from today?' },
  { c: 'Check-in', e: '🫧', p: 'What fills your head right now?' },
  { c: 'Check-in', e: '🕯', p: 'What would make tonight easier?' },
  { c: 'Gratitude', e: '💛', p: 'Who made your week lighter?' },
  { c: 'Gratitude', e: '🌱', p: 'What small thing here do you appreciate?' },
  { c: 'Gratitude', e: '☕', p: 'What ordinary thing are you glad exists?' },
  { c: 'Throwback', e: '📼', p: 'What tiny memory of us stays with you?' },
  { c: 'Throwback', e: '🗺', p: 'Which night out would you live again?' },
  { c: 'Throwback', e: '📷', p: 'What is our oldest photo you can find?' },
  { c: 'Silly', e: '🎬', p: 'Describe today’s mood as a movie title.' },
  { c: 'Silly', e: '🧦', p: 'What is your most useless possession?' },
  { c: 'Silly', e: '🎵', p: 'What is our circle’s theme song?' },
  { c: 'Silly', e: '🥪', p: 'What weird food combo do you love?' },
  { c: 'Curious', e: '🌀', p: 'What did you change your mind about lately?' },
  { c: 'Curious', e: '🔭', p: 'What small opinion do you hold with passion?' },
  { c: 'Curious', e: '🧭', p: 'What would you do with a free Tuesday?' },
  { c: 'Dream', e: '🌙', p: 'What should we do together before the year ends?' },
  { c: 'Dream', e: '🏝', p: 'Where would we go with a free weekend?' },
  { c: 'Dream', e: '🏡', p: 'What is your ideal Sunday, hour by hour?' },
  { c: 'Dare', e: '📸', p: 'Photo the nearest object that says “you”.' },
  { c: 'Dare', e: '🎤', p: 'Voice-note one line of the last song you played.' },
  { c: 'Dare', e: '😅', p: 'Tell us a joke so bad it is good.' },
  { c: 'Dare', e: '🖼', p: 'Share the last photo that made you smile.' },
  { c: 'Dare', e: '✍️', p: 'Review your day as a restaurant, in two lines.' },
  { c: 'Dare', e: '🎨', p: 'Describe someone here as a colour and weather report.' },
  { c: 'Icebreaker', e: '🚪', p: 'What small thing makes you feel at home?' },
  { c: 'Icebreaker', e: '🍜', p: 'What is your comfort meal, and who makes it best?' },
  { c: 'Icebreaker', e: '🎧', p: 'What song is on repeat lately?' },
]

export const DARES = [
  'Sing one line of the song in your head in a voice note.',
  'Share the last photo that made you laugh.',
  'Give your mood as a two-word weather report.',
  'Tell us a useless fact with total confidence.',
  'Describe your day as a sandwich. Be specific.',
  'Photo the closest thing on your left.',
  'Give someone here a small, true compliment.',
  'Voice-note an impression of someone here.',
  'Share a song for this week’s soundtrack.',
  'Write a text you would never send, then delete it and tell us why.',
]

export const ICON = {
  people:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M2.8 19.2c.6-3.2 3-5 6.2-5s5.6 1.8 6.2 5"/><path d="M16.4 5.4a3.2 3.2 0 0 1 0 6.2"/><path d="M17.6 14.4c2.1.5 3.4 2.2 3.8 4.8"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 13.4a7.9 7.9 0 0 0 0-2.8l1.8-1.4-1.9-3.3-2.2.9a7.8 7.8 0 0 0-2.4-1.4L14.4 3h-3.8l-.3 2.4a7.8 7.8 0 0 0-2.4 1.4l-2.2-.9L3.8 9.2l1.8 1.4a7.9 7.9 0 0 0 0 2.8l-1.8 1.4 1.9 3.3 2.2-.9a7.8 7.8 0 0 0 2.4 1.4l.3 2.4h3.8l.3-2.4a7.8 7.8 0 0 0 2.4-1.4l2.2.9 1.9-3.3-1.8-1.4Z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.6 20.4 21 12 3.6 3.6l.1 6.6 11 1.8-11 1.8z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 3h6l-.7 6.2 3.2 3.1-4.4.9L12 21l-1.1-7.8-4.4-.9 3.2-3.1z"/></svg>',
  spot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.8 9 8.4 6.9 10.2a14.7 14.7 0 0 0 6.9 6.9l1.8-2.1 4.6 2.4-.5 2.7a1.6 1.6 0 0 1-1.7 1.3A17.6 17.6 0 0 1 2.6 5.9a1.6 1.6 0 0 1 1.3-1.7l2.7-.4Z"/></svg>',
  message:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5h16v11H8l-4 3v-14Z"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3.2 1.9"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17"/><path d="M7 13h2M11 13h2M15 13h2M7 16.5h2M11 16.5h2"/></svg>',
  compass:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.7"/><path d="m15.6 8.4-2 5.2-5.2 2 2-5.2z"/><circle cx="12" cy="12" r=".65" fill="currentColor" stroke="none"/></svg>',
  install:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v10.4m0 0 3.7-3.7M12 13.4 8.3 9.7"/><path d="M5 16.5V19a1.6 1.6 0 0 0 1.6 1.6h10.8A1.6 1.6 0 0 0 19 19v-2.5"/></svg>',
  orbit:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><ellipse cx="12" cy="12" rx="9.2" ry="4.2" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="2.3" fill="currentColor" stroke="none"/><circle cx="19.1" cy="7.5" r="1.35" fill="currentColor" stroke="none"/></svg>',
  share:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0 3.8 3.8M12 3 8.2 6.8"/><path d="M5 12v6.8A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2V12"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.5 5 5 10-11"/></svg>',
  spark:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2c.7 4.4 2.4 6.1 6.8 6.8-4.4.7-6.1 2.4-6.8 6.8-.7-4.4-2.4-6.1-6.8-6.8 4.4-.7 6.1-2.4 6.8-6.8Z"/><path d="M18.7 16.2c.2 1.3.8 1.9 2.1 2.1-1.3.2-1.9.8-2.1 2.1-.2-1.3-.8-1.9-2.1-2.1 1.3-.2 1.9-.8 2.1-2.1Z"/></svg>',
  volume:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.3h3.2L12 5.4v13.2l-4.8-3.9H4z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.1 6.8a7.5 7.5 0 0 1 0 10.4"/></svg>',
  mute:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.3h3.2L12 5.4v13.2l-4.8-3.9H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
  heart:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.1S3.8 15.2 3.8 9.5a4.6 4.6 0 0 1 8.2-2.9 4.6 4.6 0 0 1 8.2 2.9c0 5.7-8.2 10.6-8.2 10.6Z"/></svg>',
  hug:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="8" r="2.6"/><path d="M3.5 20c0-3.1 2-5.2 4.5-5.2 1.2 0 2.2.5 2.9 1.4M20.5 20c0-3.1-2-5.2-4.5-5.2-1.2 0-2.2.5-2.9 1.4"/><path d="M9.7 18.5c.6-1.1 1.4-1.7 2.3-1.7s1.7.6 2.3 1.7"/></svg>',
  wave:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.7 11.4V6.2a1.5 1.5 0 0 1 3 0v4.5m0-4.9V4.6a1.5 1.5 0 0 1 3 0v6.1m0-4.2a1.5 1.5 0 0 1 3 0v7m0-3.4a1.5 1.5 0 0 1 3 0v4.8c0 3.4-2.3 5.6-5.7 5.6h-1.1c-1.7 0-2.9-.8-3.8-2.1L4.7 15c-.5-.8-.3-1.7.4-2.2.7-.5 1.6-.4 2.1.4l1.3 2"/></svg>',
  car:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m5.2 16.5 1.2-5.1a2.2 2.2 0 0 1 2.1-1.7h7a2.2 2.2 0 0 1 2.1 1.7l1.2 5.1"/><path d="M4 16.5h16v3.1a1 1 0 0 1-1 1h-1.4a1 1 0 0 1-1-1v-1H7.4v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M7 13.5h10M7 9.7 8.2 5h7.6L17 9.7"/><circle cx="7.5" cy="18" r=".6" fill="currentColor"/><circle cx="16.5" cy="18" r=".6" fill="currentColor"/></svg>',
  coffee:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 9.2h12.4v5.4a5 5 0 0 1-5 5H9.2a5 5 0 0 1-5-5z"/><path d="M16.6 10.7h1.5a2.5 2.5 0 0 1 0 5h-1.5M7 5.5c0-1 .8-1.3.8-2.3M11 5.5c0-1 .8-1.3.8-2.3M15 5.5c0-1 .8-1.3.8-2.3"/><path d="M4.5 21.5h12"/></svg>',
  moon:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.4 14.2A8.7 8.7 0 0 1 9.8 3.6 8.8 8.8 0 1 0 20.4 14.2Z"/><path d="M17.4 3.5v2.2M16.3 4.6h2.2"/></svg>',
  search:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.7" cy="10.7" r="6.4"/><path d="m15.5 15.5 4.2 4.2"/></svg>',
  smile:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M8.6 14.3c.8 1.2 1.9 1.8 3.4 1.8s2.6-.6 3.4-1.8"/><path d="M9 9.6h.01M15 9.6h.01" stroke-width="2.4"/></svg>',
  down:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5.5 9 6.5 6.5L18.5 9"/></svg>',
  refresh:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.7-3.6L4 9m0-5v5h5"/><path d="M4 13a8 8 0 0 0 14.7 3.6L20 15m0 5v-5h-5"/></svg>',
}

// A little piece of Orbit for empty screens: an open ring, a warm planet and
// a couple of far-off stars. Inline so it follows the active accent.
export let EMPTY_ORBIT = `<svg class="empty-orbit" viewBox="0 0 190 118" fill="none" aria-hidden="true">
  <ellipse cx="95" cy="60" rx="69" ry="25" transform="rotate(-11 95 60)" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 6" stroke-width="1.2"/>
  <ellipse cx="95" cy="60" rx="43" ry="15" transform="rotate(-11 95 60)" stroke="currentColor" stroke-opacity=".18" stroke-width="1"/>
  <circle cx="159" cy="48" r="3.5" fill="currentColor" fill-opacity=".9"/>
  <circle cx="34" cy="75" r="2" fill="currentColor" fill-opacity=".55"/>
  <circle cx="57" cy="42" r="1.5" fill="currentColor" fill-opacity=".5"/>
  <circle cx="95" cy="60" r="15" fill="var(--amber)" fill-opacity=".16"/>
  <circle cx="95" cy="60" r="7.5" fill="var(--gold)"/>
  <circle cx="95" cy="60" r="2.5" fill="#170a12" fill-opacity=".7"/>
  <path d="M151 22.5v7M147.5 26h7" stroke="currentColor" stroke-opacity=".55" stroke-linecap="round"/>
  <path d="M43 27.5v5M40.5 30h5" stroke="currentColor" stroke-opacity=".3" stroke-linecap="round"/>
</svg>`

export const localStorage = safeStorage(window)
export const LS = {
  token: TOKEN_KEY,
  fs: 'orbit.fs',
  theme: 'orbit.theme',
  atmos: 'orbit.atmos',
  draft: 'orbit.draft.',
  sound: 'orbit.sound',
  tone: 'orbit.tone',
  preview: 'orbit.push.preview',
  checkup: 'orbit.checkup',
  mute: 'orbit.push.mute',
  quiet: 'orbit.push.quiet',
  installSeen: 'orbit.install.seen',
  desktopShell: 'orbit.desktop-shell',
  keyNudge: 'orbit.key.nudge',
}
export const KEY_NEED = 'Make a sign-in key first.'
export const toneOn = () => localStorage.getItem(LS.tone) === 'on'
export const previewOn = () => localStorage.getItem(LS.preview) === 'on'
export const checkupOn = () => localStorage.getItem(LS.checkup) === 'on'
export const pushBody = (sub: PushSubscriptionJSON) => ({
  ...sub,
  preview: previewOn(),
  muted: localStorage.getItem(LS.mute) === 'on',
  quiet: localStorage.getItem(LS.quiet) === 'on',
  tz: -new Date().getTimezoneOffset(),
})
export const switchInput = (label: string) =>
  el('input', { class: 'push-switch', type: 'checkbox', role: 'switch', 'aria-label': label }) as HTMLInputElement
export const TONE_NOTICE = 'Text goes to Freebuff, an outside provider.'
export const PREVIEW_NOTICE = 'Push (Apple, Google or Mozilla): sender and text. Off: no message text.'
export const CHECKUP_NOTICE = 'Share device details. Stop any time.'

export const S = {
  token: localStorage.getItem(LS.token) || '',
  me: null as Me | null,
  circle: null as Circle | null,
  members: [] as Me[],
  reserved: [] as Reserved[],
  messages: [] as Msg[],
  pinned: null as Msg | null,
  moments: [] as Moment[],
  sparks: [] as SparkMark[],
  memories: [] as Msg[],
  counts: null as PlayCounts | null,
  counted: new Set<string>(),
  presence: new Map<string, Presence>(),
  typing: new Map<string, number>(),
  online: false,
  config: { pushKey: null as string | null, ai: false, capacity: 6, version: '', build: '' },
  read: new Map<string, number>(),
  hasMore: true,
  loadingOlder: false,
  editing: null as Msg | null,
  unread: 0,
  lastReadSent: 0,
  canInstall: null as any,
  sharing: false,
  myPlace: null as Place | null,
  awayNew: 0,
}

// Whether the shell has been painted: hydrate() paints once, then folds.
export let hydrated = false
export let keyNudgeScheduled = false
export let offlineNow = navigator.onLine === false
export let offlineEl: HTMLElement | null = null
export let updateEl: HTMLElement | null = null
export let updatePending = false

/* ------------------------------------------------------------------ */
/* tiny DOM helpers                                                   */
/* ------------------------------------------------------------------ */

export type Attrs = Record<string, any>

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...kids: any[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key]
      if (value === null || value === undefined || value === false) continue
      if (key === 'class') node.className = value
      else if (key === 'html') node.innerHTML = value
      else if (key === 'text') node.textContent = value
      else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value)
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value)
      } else if (key in node) {
        ;(node as any)[key] = value
      } else node.setAttribute(key, value)
    }
  }
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue
    if (Array.isArray(kid)) {
      for (const k of kid) if (k !== null && k !== undefined && k !== false) node.append(k instanceof Node ? k : String(k))
    } else {
      node.append(kid instanceof Node ? kid : String(kid))
    }
  }
  return node
}

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T | null =>
  root.querySelector(sel) as T | null

export function linkify(text: string): DocumentFragment {
  const frag = document.createDocumentFragment()
  const re = /(https?:\/\/[^\s<>"']+)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index))
    const a = el('a', { href: m[1], target: '_blank', rel: 'noopener noreferrer nofollow' }, m[1])
    frag.append(a)
    last = m.index + m[1].length
  }
  if (last < text.length) frag.append(text.slice(last))
  return frag
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** rAF is paused in a hidden tab; keep one-off UI follow-ups working there. */
export function nextFrame(run: () => void): void {
  // Background tabs throttle timers, so a microtask is the reliable fallback
  // when there is no paint to wait for.
  if (document.hidden) void Promise.resolve().then(run)
  else requestAnimationFrame(run)
}

export function clock(ts: number): string {
  const d = new Date(ts)
  const h = d.getHours()
  const m = d.getMinutes()
  const ap = h < 12 ? 'AM' : 'PM'
  const hh = h % 12 === 0 ? 12 : h % 12
  return `${hh}:${String(m).padStart(2, '0')} ${ap}`
}

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function dayLabel(ts: number): string {
  const now = new Date()
  const d = new Date(ts)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const that = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((today - that) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}

export function untilLabel(at: number): string {
  const ms = at - Date.now()
  const abs = Math.abs(ms)
  const mins = Math.round(abs / 60000)
  const hours = Math.round(abs / 3600000)
  const days = Math.round(abs / 86400000)
  let text: string
  if (mins < 1) text = 'now'
  else if (mins < 60) text = `${mins}m`
  else if (hours < 36) text = `${hours}h`
  else text = `${days}d`
  return ms >= 0 ? `in ${text}` : `${text} ago`
}

export function whenLabel(at: number): string {
  const d = new Date(at)
  const today = dayLabel(at)
  if (today === 'Today' || today === 'Yesterday') return `${today} · ${clock(at)}`
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ` · ${clock(at)}`
}

// Short last-seen wording for Settings → Signed-in devices. The time comes
// from the server session row, never from the device clock of another client.
export function seenText(at: number): string {
  const mins = Math.floor((Date.now() - at) / 60000)
  if (mins < 1) return 'Active now'
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

// A short label built once when a session starts. It holds only fixed OS and
// browser words: never a token, key, full user agent or link preview URL.
export function deviceLabel(): string {
  if (isInstalledApp()) return 'Orbit Now'
  const ua = navigator.userAgent || ''
  const os = /Android/.test(ua)
    ? 'Android'
    : /Windows/.test(ua)
      ? 'Windows'
      : /iPhone|iPad|iPod/.test(ua)
        ? 'iPhone'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return [os, br].filter(Boolean).join(' · ') || 'This device'
}

export function tickMomentLabels() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-at]')) {
    const at = Number(el.dataset.at)
    if (at) el.textContent = untilLabel(at)
  }
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function avatar(name: string, hue: number, cls = '', pip = false): HTMLElement {
  const node = el('div', { class: `avatar ${cls}`, style: { '--h': String(hue) } }, initials(name))
  if (pip) node.append(el('span', { class: 'pip' }))
  return node
}

/* ------------------------------------------------------------------ */
/* contacts and small conveniences                                    */
/* ------------------------------------------------------------------ */

export const PHONE_RE = /^\+?[0-9][0-9\s().-]*[0-9]$/

export function phoneValid(value: string): boolean {
  const phone = value.replace(/\s+/g, ' ').trim()
  if (!phone) return true
  const digits = phone.replace(/\D/g, '')
  return phone.length <= 24 && PHONE_RE.test(phone) && digits.length >= 3 && digits.length <= 15
}

export function dialable(value: string): string {
  return value.replace(/[^\d+]/g, '')
}

export const telHref = (value: string): string => `tel:${dialable(value)}`
export const smsHref = (value: string): string => `sms:${dialable(value)}`
export const canShare = (): boolean => typeof (navigator as any).share === 'function'
export const inviteTokenLink = (token: string): string => `${location.origin}/?invite=${encodeURIComponent(token)}`
export const inviteAsk = (name: string): string => `Join "${name}" on Orbit`
export const inviteSubject = (name: string): string => `Join ${name} on Orbit`
export const inviteSmsHref = (message: string): string | null => {
  const kind = platformKind()
  if (kind === 'desktop') return null
  // iOS reads &body=, Android reads ?body=. Both open with no recipient.
  const sms = kind === 'ios' ? 'sms:&body=' : 'sms:?body='
  return `${sms}${encodeURIComponent(message)}`
}
export const inviteMailtoHref = (name: string, message: string): string =>
  `mailto:?subject=${encodeURIComponent(inviteSubject(name))}&body=${encodeURIComponent(message)}`
export const newInviteLink = async (mode: 'once' | 'day'): Promise<string> => {
  const res = await api<{ token: string }>('/api/invites', { method: 'POST', body: { mode } })
  return inviteTokenLink(res.token)
}

// vCard 3.0 and iCalendar share the same text escaping rules.
export function escapeText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

export function vcardFor(m: Me): string {
  const name = escapeText(m.name)
  const parts = m.name.trim().split(/\s+/)
  const family = parts.length > 1 ? parts.pop()! : ''
  const given = parts.join(' ')
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${name}`,
    `N:${escapeText(family)};${escapeText(given)};;;`,
  ]
  if (m.phone) lines.push(`TEL;TYPE=CELL:${escapeText(m.phone)}`)
  if (S.circle) lines.push(`NOTE:${escapeText(`${S.circle.name} on Orbit`)}`)
  lines.push('END:VCARD')
  return lines.join('\r\n')
}

export function safeFilename(value: string): string {
  return value.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'orbit'
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = el('a', { href: url, download: filename })
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

// iOS Safari often ignores a Blob anchor's download attribute. Give a real file
// to the share sheet (Save to Files / Contacts / Calendar / the data export)
// when the browser can take one, and keep the anchor as the desktop and
// older-browser fallback.
export async function saveFile(filename: string, blob: Blob): Promise<boolean> {
  try {
    const nav = navigator as any
    if (typeof File === 'function' && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' })
      if (nav.canShare({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: filename })
          return true
        } catch (e) {
          // A dismissed share sheet is a choice; any real failure still needs
          // the download fallback below.
          if ((e as any)?.name === 'AbortError') return false
        }
      }
    }
  } catch {
    /* fall through to the download anchor */
  }
  downloadBlob(filename, blob)
  return true
}

export async function saveTextFile(filename: string, data: string, type: string): Promise<boolean> {
  return saveFile(filename, new Blob([data], { type: `${type};charset=utf-8` }))
}

export async function saveContact(m: Me): Promise<void> {
  if (await saveTextFile(`${safeFilename(m.name)}.vcf`, vcardFor(m), 'text/vcard')) {
    toast('Contact ready')
  }
}

export async function saveCircleContacts(): Promise<void> {
  const withPhone = S.members.filter((m) => m.phone)
  if (!withPhone.length) {
    toast('Add a number first')
    return
  }
  const saved = await saveTextFile('orbit-contacts.vcf', withPhone.map(vcardFor).join('\r\n'), 'text/vcard')
  if (saved) toast(`${withPhone.length} contact${withPhone.length === 1 ? '' : 's'} ready`)
}

export async function copyPhone(phone: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(phone)
    toast('Number copied')
  } catch {
    toast(phone)
  }
}

export async function shareContact(m: Me): Promise<void> {
  const text = m.phone ? `${m.name}: ${m.phone}` : m.name
  const share = (navigator as any).share as ((data: ShareData) => Promise<void>) | undefined
  if (share) {
    try {
      await share({ title: m.name, text })
    } catch {
      /* the share sheet was dismissed */
    }
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    toast('Contact copied')
  } catch {
    toast(text)
  }
}

export const mapsHref = (p: Place): string => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`

export function icsDate(ts: number): string {
  return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export async function saveMomentToCalendar(m: Moment): Promise<void> {
  if (!m.at) return
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Orbit//Circle//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${m.id}@orbit`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(m.at)}`,
    `DTEND:${icsDate(m.at + 3600000)}`,
    `SUMMARY:${escapeText(m.title)}`,
    `DESCRIPTION:${escapeText(`${S.circle?.name || 'Orbit'} on Orbit`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  if (await saveTextFile(`${safeFilename(m.title)}.ics`, lines.join('\r\n'), 'text/calendar')) {
    toast('Event ready')
  }
}

/* ------------------------------------------------------------------ */
/* API                                                                */
/* ------------------------------------------------------------------ */

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code)
  }
}

export function setOffline(on: boolean) {
  if (offlineNow === on) return
  offlineNow = on
  paintOffline()
}

export function paintOffline(measure = true) {
  if (offlineEl) offlineEl.hidden = !offlineNow
  document.querySelectorAll<HTMLButtonElement>('.sig-tile, .cbtn[title="Photo"], .cbtn[title="Voice note"]').forEach((b) => {
    b.disabled = offlineNow
  })
  if (measure && textareaEl) autoGrow()
  if (measure && hydrated && orbitEl) refreshOrbit()
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any; softAuth?: boolean } = {}): Promise<T> {
  const headers = new Headers()
  // Bind the reply to the session that sent it: a slow 401 from a signed-out
  // session must never sign out the circle the person joined since.
  const auth = S.token
  if (auth) headers.set('authorization', `Bearer ${auth}`)
  let payload: BodyInit | undefined
  if (opts.body !== undefined) {
    headers.set('content-type', 'application/json')
    payload = JSON.stringify(opts.body)
  }
  // A dead zone should surface as a sentence, not a spinner that never ends.
  const controller = new AbortController()
  // Tone assist waits on a model, which is allowed to be slower than a query.
  const budget = path.indexOf('/api/tone') === 0 ? 60000 : 15000
  const timer = window.setTimeout(() => controller.abort(), budget)
  let res: Response
  try {
    res = await fetch(path, {
      method: opts.method || (payload ? 'POST' : 'GET'),
      headers,
      body: payload,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
  } catch (e) {
    const timedOut = (e as any)?.name === 'AbortError'
    if (!timedOut) setOffline(true)
    throw new ApiError(timedOut ? 'timeout' : 'network', 0)
  } finally {
    clearTimeout(timer)
  }
  setOffline(false)
  let data: any = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (res.status === 401 && auth && auth === S.token) {
    // A failed send keeps the session and draft on screen so the person can
    // retry; other requests still sign out immediately.
    if (!opts.softAuth) signOut()
    throw new ApiError('unauthorized', 401)
  }
  if (!res.ok) throw new ApiError(data?.error || `http_${res.status}`, res.status)
  return data as T
}

export function signOut() {
  const token = S.token
  if (token) {
    // Clear the HttpOnly companion cookie too; otherwise the installed mini
    // would stay signed in after this device signs out of the full app.
    void fetch('/api/session/cookie', {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => undefined)
  }
  S.token = ''
  localStorage.removeItem(LS.token)
  clearSnapshot()
  dropPush()
  clearAllDrafts()
  closePalette(false)
  closeEmoji(false)
  if (S.circle) closeLive()
  // A signed-out device must stop watching: every fix would otherwise keep
  // posting coordinates, and the resulting 401 would re-render the gate under
  // whatever the person is typing next.
  S.sharing = false
  S.myPlace = null
  lastPos = null
  lastPost = 0
  if (watchId) {
    navigator.geolocation.clearWatch(watchId)
    watchId = 0
  }
  // Everything else belongs to the circle we are leaving: a receipt marker,
  // an edit target or an unread count must never leak into the next one.
  // Replace the overlay history entry instead of calling history.back() while
  // the gate replaces the room: WebKit turns that pending back into a reload.
  closeSheet(false, false, true)
  if (overlayHistory) {
    overlayHistory = false
  }
  try {
    history.replaceState(null, '', location.pathname + location.search + location.hash)
  } catch {
    /* history is optional */
  }
  closeMenu()
  Object.assign(S, {
    me: null, circle: null, messages: [], members: [], reserved: [], pinned: null,
    moments: [], sparks: [], memories: [], counts: null, online: false, hasMore: true,
    loadingOlder: false, editing: null, unread: 0, awayNew: 0, lastReadSent: 0,
  })
  for (const m of [S.counted, S.read, S.presence, S.typing]) m.clear()
  updateBadge()
  hydrated = false
  // A fresh rejoin or invite link is still waiting in the address bar: keep it in view.
  const pending = new URLSearchParams(location.search)
  const pendingRejoin = pending.get('rejoin')
  const pendingInvite = pending.get('invite')
  if (pendingRejoin) renderRejoinGate(pendingRejoin)
  else if (pendingInvite) renderGate('join', '', pendingInvite)
  else renderGate('create')
}

/* ------------------------------------------------------------------ */
/* toasts                                                             */
/* ------------------------------------------------------------------ */

export function placeToasts(host: HTMLElement) {
  const dockTop = dockEl && !sheetParts && dockEl.isConnected ? dockEl.getBoundingClientRect().top : 0
  const lift = toastLift(innerHeight, dockTop)
  host.style.bottom = lift ? `${lift}px` : ''
}

export function toast(message: string, ms = 2400) {
  let host = $('#toasts')
  if (!host) {
    host = el('div', { id: 'toasts', class: 'toasts', role: 'status', 'aria-live': 'polite' })
    document.body.append(host)
  }
  placeToasts(host)
  for (let drop = toastDrop(host.children.length); drop > 0; drop--) host.firstElementChild?.remove()
  const t = el('div', { class: 'toast' }, toastText(message))
  host.append(t)
  setTimeout(() => {
    t.classList.add('out')
    setTimeout(() => t.remove(), 260)
  }, ms)
}

export function errorText(code: string): string {
  const map: Record<string, string> = {
    invalid_code: 'Code not found.',
    invalid_key: 'Wrong sign-in key.',
    key_exists: 'Key saved. Replace in Settings.',
    circle_full: 'Circle is full (6).',
    name_taken: 'That name is taken.',
    invalid_name: 'Name: 1–24 chars.',
    invalid_circle_name: 'Name your circle.',
    rate_limited: 'Too many tries. Wait 1 min.',
    unauthorized: 'Signed out. Sign in.',
    network: "Can't reach the server.",
    timeout: 'Timed out. Check signal.',
    media_required: 'Upload failed.',
    too_large: 'File over 12 MB.',
    unsupported_media: 'Unsupported file.',
    ai_not_configured: 'Tone assist not set up.',
    ai_unavailable: 'Tone assist is busy.',
    edit_window_closed: 'Edit window: 15 min.',
    forbidden: 'Not your message.',
    not_admin: 'Owner only.',
    invalid_atmo: 'Pick a colour.',
    push_not_configured: 'Push not set up.',
    origin_denied: 'Blocked. Try reload.',
    invalid_state: 'Pick a state.',
    invalid_place: 'Invalid location.',
    invalid_phone: '3–15 digits; + for country.',
    invalid_note: 'Max 80 chars, no angle brackets.',
    invalid_label: '1–40 chars, no angle brackets.',
    invalid_target: 'That person left.',
    invalid_emoji: 'Reaction failed.',
    invalid_rejoin: 'Rejoin invalid/used.',
    invalid_invite: 'Invite invalid/expired.',
    cannot_remove_self: 'Use Leave instead.',
    not_found: 'No longer available.',
    not_last_member: 'Last member only.',
  }
  return map[code] || 'Something went wrong.'
}

export function errCode(e: unknown, fallback = 'network'): string {
  return e instanceof ApiError ? e.code : fallback
}

export function toastError(e: unknown, fallback = 'network', ms?: number): void {
  toast(errorText(errCode(e, fallback)), ms)
}
export function alertFail(e: unknown): void {
  toast(e instanceof ApiError ? errorText(e.code) : 'Alerts not updated.')
}

/* ------------------------------------------------------------------ */
/* boot                                                               */
/* ------------------------------------------------------------------ */

export function applyFs() {
  const fs = localStorage.getItem(LS.fs) || 'm'
  document.documentElement.dataset.fs = fs
  // Every row reflows at the new size; the measured window has to follow.
  reflowStream()
}

/* ------------------------------------------------------------------ */
/* look, sound, place                                                 */
/* ------------------------------------------------------------------ */

export const PULSES = [
  { emoji: '💛', label: 'Love', icon: 'heart' },
  { emoji: '🤗', label: 'Hug', icon: 'hug' },
  { emoji: '👋', label: 'Hey', icon: 'wave' },
  { emoji: '🚗', label: 'On my way', icon: 'car' },
  { emoji: '☕', label: 'Coffee', icon: 'coffee' },
  { emoji: '😴', label: 'Goodnight', icon: 'moon' },
]

export const ACCENTS = [
  { key: 'amber', name: 'Amber', a: '#ffb86b', g: '#ffd98e' },
  { key: 'citrus', name: 'Citrus', a: '#d9ff70', g: '#f2ffc4' },
  { key: 'rose', name: 'Rose', a: '#ff7a9c', g: '#ffc2d1' },
  { key: 'violet', name: 'Violet', a: '#a78bfa', g: '#d5c7ff' },
  { key: 'mint', name: 'Mint', a: '#5eead4', g: '#b8fff4' },
  { key: 'sky', name: 'Sky', a: '#7cc7ff', g: '#c7e8ff' },
]

export const ATMOS = [
  { key: 'midnight', name: 'Midnight', note: 'Deep space', colors: ['#171329', '#0b0913', '#ffb86b'] },
  { key: 'dawn', name: 'Dawn', note: 'Warm horizon', colors: ['#2b171c', '#0c090b', '#ff9f7a'] },
  { key: 'grove', name: 'Grove', note: 'Green dusk', colors: ['#10211d', '#070c0a', '#8fe3b0'] },
  { key: 'tide', name: 'Tide', note: 'Blue hour', colors: ['#101c2b', '#070a12', '#8bc9ff'] },
]

export const STATE_WORD: Record<string, string> = { here: 'here', busy: 'busy', away: 'away', sleep: 'sleeping' }
export const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']

export const TINTS = [10, 12, 14, 16, 22, 25, 32, 40, 42, 45, 55, 60, 75]

export function hexChannels(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)]
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexChannels(a)
  const cb = hexChannels(b)
  const mix = (i: number) => Math.round(ca[i] + (cb[i] - ca[i]) * t)
  return `#${[mix(0), mix(1), mix(2)].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`
}

export function inkFor(hex: string): string {
  const [r, g, b] = hexChannels(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.42 ? '#170a12' : '#fff9f2'
}

export function applyTheme() {
  const key = localStorage.getItem(LS.theme) || 'amber'
  const preset = ACCENTS.filter((x) => x.key === key)[0]
  // A hex in the theme key is a custom accent picked in Settings. The soft
  // stop is mixed toward white so two-tone buttons and bubbles stay legible.
  const custom = /^#[0-9a-f]{6}$/i.test(key) ? key : ''
  const accent = preset || { key: 'custom', name: 'Custom', a: custom || ACCENTS[0].a, g: mixHex(custom || ACCENTS[0].a, '#ffffff', 0.55) }
  const root = document.documentElement.style
  root.setProperty('--amber', accent.a)
  root.setProperty('--gold', accent.g)
  root.setProperty('--accent-deep', mixHex(accent.a, '#12060f', 0.22))
  const ink = inkFor(accent.a)
  root.setProperty('--accent-ink', ink)
  root.setProperty('--own-ink', ink)
  // On a dark custom accent the light end of the primary gradient has to be
  // darker too, otherwise the white button text would lose contrast.
  root.setProperty('--accent-grad-start', ink === '#fff9f2' ? mixHex(accent.a, '#ffffff', 0.3) : accent.g)
  // Tints have to follow the accent too, or half the interface stays amber.
  const [r, g, b] = hexChannels(accent.a)
  for (const t of TINTS) root.setProperty(`--amber-${t}`, `rgba(${r}, ${g}, ${b}, ${t / 100})`)
}

export function applyAtmo() {
  const saved = localStorage.getItem(LS.atmos) || S.circle?.atmo || 'midnight'
  const key = ATMOS.some((a) => a.key === saved) ? saved : 'midnight'
  document.documentElement.dataset.atmos = key
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const tone = ATMOS.find((a) => a.key === key)
  if (meta && tone) meta.content = tone.colors[1]
}

export function atmoDots(pick: (key: string) => void): HTMLElement {
  const row = el('div', { class: 'atmo-row' })
  for (const atmo of ATMOS) {
    const dot = el(
      'button',
      {
        class: 'atmo',
        type: 'button',
        'data-k': atmo.key,
        'aria-label': `${atmo.name} atmosphere`,
        title: `${atmo.name} — ${atmo.note}`,
      },
      el('i', { style: { background: `linear-gradient(135deg, ${atmo.colors[0]}, ${atmo.colors[1]})` } }),
      el('span', { style: { background: atmo.colors[2] } }),
      el('b', {}, atmo.name),
    )
    dot.addEventListener('click', () => pick(atmo.key))
    row.append(dot)
  }
  return row
}

export function markAtmo(row: HTMLElement, key: string) {
  for (const dot of Array.from(row.children)) dot.classList.toggle('on', (dot as HTMLElement).dataset.k === key)
}

export const atmoName = (key?: string) => ATMOS.find((a) => a.key === key)?.name || 'Midnight'

export function dayNumber(): number {
  // Sparks are shared by the whole circle, so their day is UTC rather than
  // each device's local midnight. Two members in different timezones should
  // still see the same prompt and agree on whether it has been answered.
  const now = new Date()
  return Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000)
}

export function sparkDay(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10)
}

export function sparkIndexForToday(): number {
  const seed = `${S.circle?.id || 'orbit'}:${dayNumber()}`
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % (SPARKS.length || 1)
}

export function todaysSpark(): Spark {
  return SPARKS[sparkIndexForToday()] || { c: 'Check-in', e: '🌤', p: 'One small win from today?' }
}

export function hasSparkToday(): boolean {
  const today = sparkDay(Date.now())
  // The boot payload carries recent spark times so a busy circle still knows
  // today's prompt was answered even when it sits outside the loaded page.
  if (S.sparks.some((s) => typeof s.createdAt === 'number' && sparkDay(s.createdAt) === today)) return true
  // Pending sparks are not an answer yet. Keep the daily card until the server
  // (or the realtime echo) confirms one, so a failed send never hides it.
  return S.messages.some((m) => m.kind === 'spark' && !m.deleted && !m.pending && sparkDay(m.createdAt) === today)
}

export function noteSpark(m: Msg): void {
  if (m.kind !== 'spark' || m.pending || m.deleted) return
  S.sparks = [...S.sparks.filter((s) => s.id !== m.id), { id: m.id, createdAt: m.createdAt }]
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-20)
}

export function forgetSpark(id: string): void {
  S.sparks = S.sparks.filter((s) => s.id !== id)
}

// Play's snapshot counts come from the server; keep them honest for messages
// that arrive or disappear while this launch is open.
export function countConfirmed(m: Msg): void {
  if (!S.counts || m.pending || m.deleted || m.kind === 'system' || m.seq >= 1e15) return
  if (S.counted.has(m.id)) return
  S.counted.add(m.id)
  S.counts.messages++
  if (m.kind === 'photo') S.counts.photos++
}

export function countDeleted(m: Msg): void {
  if (!S.counts || m.pending || m.kind === 'system') return
  S.counts.messages = Math.max(0, S.counts.messages - 1)
  if (m.kind === 'photo') S.counts.photos = Math.max(0, S.counts.photos - 1)
  S.counted.delete(m.id)
}

export let orbitAliveTimer = 0
export function pulseOrbit() {
  if (!orbitEl) return
  orbitEl.classList.remove('alive')
  // Restart the one-shot ring glow without leaving a class behind.
  void orbitEl.offsetWidth
  orbitEl.classList.add('alive')
  clearTimeout(orbitAliveTimer)
  orbitAliveTimer = window.setTimeout(() => orbitEl?.classList.remove('alive'), 900)
}

/* A draft belongs to one circle and one device. It never leaves the browser,
   and it is removed the moment the message is actually sent. */
export let draftTimer = 0

export function draftKey(): string {
  return S.circle ? `${LS.draft}${S.circle.id}` : ''
}

export function readDraft(): string {
  if (!S.circle) return ''
  try {
    return (localStorage.getItem(draftKey()) || '').slice(0, 4000)
  } catch {
    return ''
  }
}

export function scheduleDraft() {
  if (!S.circle || S.editing) return
  clearTimeout(draftTimer)
  draftTimer = window.setTimeout(writeDraftNow, 220)
}

/** Also called on pagehide/visibilitychange: the debounce must not eat a
 *  sentence when someone closes the tab right after typing it. */
export function writeDraftNow() {
  clearTimeout(draftTimer)
  draftTimer = 0
  if (!S.circle || !textareaEl || S.editing) return
  try {
    const text = textareaEl.value
    if (text.trim()) localStorage.setItem(draftKey(), text.slice(0, 4000))
    else localStorage.removeItem(draftKey())
  } catch {
    /* a full disk must not stop a message */
  }
}

export function clearDraft() {
  clearTimeout(draftTimer)
  if (!S.circle) return
  try {
    localStorage.removeItem(draftKey())
  } catch {
    /* ignore */
  }
}

/** A caption typed in the composer rides with the next photo or voice note. */
export function takeCaption(): string | null {
  const text = textareaEl?.value.trim()
  if (!text) return null
  textareaEl.value = ''
  autoGrow()
  clearDraft()
  return text
}

export function clearAllDrafts() {
  for (const key of localStorage.keys()) {
    if (key.startsWith(LS.draft)) localStorage.removeItem(key)
  }
}

// Six tiny synthesised sounds instead of audio files: nothing to download, which
// matters on a slow phone and on a metered connection.
export const Sound = {
  ctx: null as AudioContext | null,
  enabled(): boolean {
    return localStorage.getItem(LS.sound) !== 'off'
  },
  ensure(): AudioContext | null {
    if (!this.enabled()) return null
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext
      if (!AC) return null
      try {
        this.ctx = new AC()
      } catch {
        return null
      }
    }
    if (this.ctx.state === 'suspended') {
      try {
        this.ctx.resume()
      } catch {
        /* a gesture will resume it */
      }
    }
    return this.ctx
  },
  tone(freq: number, dur: number, type: OscillatorType, gain: number, delay: number) {
    const ctx = this.ensure()
    if (!ctx) return
    try {
      const t0 = ctx.currentTime + delay
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, t0)
      amp.gain.setValueAtTime(0.0001, t0)
      amp.gain.linearRampToValueAtTime(gain, t0 + 0.012)
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(amp)
      amp.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + dur + 0.03)
    } catch {
      /* never let a sound break a message */
    }
  },
  play(name: string) {
    if (!this.enabled()) return
    if (name === 'send') {
      this.tone(660, 0.07, 'sine', 0.05, 0)
      this.tone(990, 0.09, 'sine', 0.035, 0.055)
    } else if (name === 'recv') {
      this.tone(523, 0.08, 'sine', 0.05, 0)
      this.tone(392, 0.13, 'sine', 0.04, 0.075)
    } else if (name === 'pulse') {
      this.tone(784, 0.1, 'triangle', 0.05, 0)
      this.tone(1046, 0.16, 'triangle', 0.035, 0.085)
    } else if (name === 'ask') {
      this.tone(880, 0.08, 'square', 0.028, 0)
      this.tone(660, 0.08, 'square', 0.028, 0.09)
      this.tone(880, 0.12, 'square', 0.028, 0.18)
    } else if (name === 'join') {
      this.tone(392, 0.1, 'sine', 0.04, 0)
      this.tone(587, 0.14, 'sine', 0.035, 0.09)
    } else if (name === 'error') {
      this.tone(196, 0.18, 'sawtooth', 0.025, 0)
    }
  },
}

// Old iOS only starts audio inside a gesture, and socket sounds arrive without
// one. The first touch anywhere quietly primes the context so later sounds play.
export let soundPrimed = false
export function primeSound() {
  if (soundPrimed) return
  const ctx = Sound.ensure()
  if (!ctx) return
  soundPrimed = true
  if (ctx.state === 'suspended') {
    try {
      ctx.resume()
    } catch {
      /* the next gesture will try again */
    }
  }
}
document.addEventListener('pointerdown', primeSound, { passive: true })
document.addEventListener('touchstart', primeSound, { passive: true })

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearingTo(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad)
  const x =
    Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
    Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad)
  return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360
}

export function distanceLabel(m: number): string {
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`
  return `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`
}

export function arrowFor(deg: number): string {
  return ARROWS[Math.round(deg / 45) % 8]
}

export let whereEl: HTMLElement | null = null
export let watchId = 0
export let lastPost = 0
export let lastPos: { lat: number; lng: number } | null = null

export function paintWhere() {
  if (!whereEl) return
  whereEl.innerHTML = ''
  const on = S.sharing
  const row = el('div', { class: 'where-row' })
  row.append(
    el(
      'button',
      {
        class: `where-btn ${on ? 'on' : ''}`,
        type: 'button',
        'aria-pressed': on ? 'true' : 'false',
        onclick: () => void setSharing(!on),
      },
      el('span', { class: 'wpin', html: ICON.compass }),
      on ? 'Sharing my spot' : 'Where are you?',
    ),
  )
  row.append(
    el(
      'button',
      { class: 'where-btn', type: 'button', onclick: () => openLocate() },
      el('span', { class: 'wpin', html: ICON.spot }),
      'Locate',
    ),
  )

  const chips = el('div', { class: 'where-chips' })
  // A flag, not coordinates: a hidden member can still tell that others share.
  const sharers = S.members.filter((m) => m.id !== S.me?.id && (m.place || m.hasPlace))
  if (!on) {
    chips.append(
      el('span', { class: 'wchip muted' }, sharers.length ? `${sharers.length} sharing` : 'tap to share'),
    )
  } else if (S.myPlace) {
    let shown = 0
    for (const m of sharers) {
      // hasPlace survives redaction; the coordinates may still be hidden by
      // the reciprocal-sharing rule, so never treat the flag as a Place.
      if (!m.place) continue
      shown++
      const p = m.place
      chips.append(
        el(
          'button',
          {
            class: 'wchip',
            type: 'button',
            onclick: () => {
              const who = memberOf(m.id)
              if (who) openPerson(who)
            },
          },
          el('b', {}, m.name),
          el('span', {}, `${distanceLabel(metres(S.myPlace, p))} ${arrowFor(bearingTo(S.myPlace, p))}`),
        ),
      )
    }
    if (!shown) chips.append(el('span', { class: 'wchip muted' }, 'no one else is sharing'))
  } else {
    chips.append(el('span', { class: 'wchip muted' }, 'finding you…'))
  }
  row.append(chips)
  whereEl.append(row)
}

export const SPOT_MS = 1800000
export const freshPlace = (p?: Place | null): p is Place => !!p && Date.now() - p.at < SPOT_MS
export const GEO_OPTS: PositionOptions = { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 }

export function onFix(pos: GeolocationPosition) {
  const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }
  const label = S.myPlace?.label ?? S.me?.place?.label ?? null
  S.myPlace = { lat: p.lat, lng: p.lng, acc: pos.coords.accuracy || 0, at: Date.now(), label }
  paintWhere()
  if (!S.sharing) return
  const moved = !lastPos || metres(lastPos, p) > 150
  if (!moved && Date.now() - lastPost < 60000) return
  lastPos = p
  lastPost = Date.now()
  api('/api/place', { method: 'POST', body: { lat: p.lat, lng: p.lng, acc: S.myPlace.acc, label } }).catch(() => {})
}

export function onFixError(err: GeolocationPositionError) {
  if (!S.sharing) return
  if (err && err.code === 1) {
    S.sharing = false
    if (watchId) {
      navigator.geolocation.clearWatch(watchId)
      watchId = 0
    }
    paintWhere()
    toast('Location blocked.', 3600)
  }
}

export async function setSharing(on: boolean) {
  if (on) {
    if (!navigator.geolocation) {
      toast('Location failed.')
      return
    }
    S.sharing = true
    Sound.play('join')
    paintWhere()
    if (watchId) navigator.geolocation.clearWatch(watchId)
    watchId = navigator.geolocation.watchPosition(onFix, onFixError, GEO_OPTS)
    toast('Until you stop; 30 min.', 4200)
  } else {
    S.sharing = false
    S.myPlace = null
    lastPos = null
    lastPost = 0
    // Turning sharing off must also clear the copy on disk: a relaunch may not
    // use a stale spot to turn the broadcast back on.
    if (S.me) S.me.place = null
    writeSnapshot()
    if (watchId) {
      navigator.geolocation.clearWatch(watchId)
      watchId = 0
    }
    paintWhere()
    try {
      await api('/api/place', { method: 'DELETE' })
    } catch {
      /* the spot still expires on its own */
    }
  }
}

// A reload must not lie: if the server still has a fresh spot from us, keep
// sharing instead of showing "Where are you?" while we stay visible.
export function resumeSharing() {
  if (!navigator.geolocation || watchId) return
  S.sharing = true
  watchId = navigator.geolocation.watchPosition(onFix, onFixError, {
    enableHighAccuracy: false,
    maximumAge: 60000,
    timeout: 20000,
  })
  paintWhere()
}

export async function setState(state: MemberState) {
  const token = S.token
  try {
    const res = await api<{ me: Me }>('/api/state', { method: 'POST', body: { state } })
    if (token !== S.token) return
    if (S.me) S.me.state = res.me.state
    const i = S.members.findIndex((m) => m.id === S.me?.id)
    if (i >= 0) S.members[i] = { ...S.members[i], state: res.me.state }
    refreshOrbit()
    Sound.play('join')
    toast(`You're ${STATE_WORD[state]}`)
    closeSheet()
  } catch (e) {
    if (token !== S.token) return
    toastError(e)
  }
}

export function sendAsk(target?: Me) {
  if (offlineNow || !S.circle) return
  const meta: Record<string, any> = target ? { to: target.id, toName: target.name } : {}
  const m = optimistic('ask', null, meta)
  Sound.play('ask')
  toast(target ? `Asked ${target.name}` : 'Asked everyone')
  void flush(m)
}

export function reactionRow(m: Msg): HTMLElement | null {
  const map = (m.meta && m.meta.reactions) || null
  if (!map) return null
  const keys = Object.keys(map)
  if (!keys.length) return null
  const counts: Record<string, number> = {}
  for (const id of keys) {
    const emoji = map[id]
    counts[emoji] = (counts[emoji] || 0) + 1
  }
  const row = el('div', { class: 'reacts' })
  const mine = S.me ? map[S.me.id] : null
  for (const emoji of Object.keys(counts)) {
    row.append(
      el(
        'button',
        {
          class: `react ${mine === emoji ? 'mine' : ''}`,
          type: 'button',
          onclick: () => void react(m, emoji),
        },
        `${emoji} ${counts[emoji]}`,
      ),
    )
  }
  return row
}

export async function answerAsk(m: Msg, value: 'yes' | 'no') {
  const token = S.token
  try {
    await api(`/api/messages/${m.id}/answer`, { method: 'POST', body: { value } })
    // Saying yes after leaving must not start sharing in the next circle.
    if (token !== S.token) return
    if (value === 'yes') {
      Sound.play('join')
      void setSharing(true)
    } else {
      Sound.play('recv')
      toast('Only if you want.')
    }
  } catch (e) {
    if (token !== S.token) return
    toastError(e)
  }
}

export async function cancelAsk(m: Msg) {
  if (m.pending) return
  try {
    await api(`/api/messages/${m.id}/delete`, { method: 'POST' })
    m.deleted = true
    m.meta = {}
    rebuildStream()
    refreshCards()
    toast('Ask canceled')
  } catch (e) {
    toastError(e)
  }
}

export async function react(m: Msg, emoji: string) {
  if (m.pending) return
  try {
    const res = await api<{ meta: Record<string, any> }>(`/api/messages/${m.id}/react`, {
      method: 'POST',
      body: { emoji },
    })
    m.meta = res.meta
    replaceMessageNode(m)
    Sound.play('pulse')
  } catch (e) {
    toastError(e)
  }
}

export type Boot = {
  me: Me
  circle: Circle
  members: Me[]
  reserved: Reserved[]
  messages: Msg[]
  pinned: Msg | null
  moments: Moment[]
  counts: PlayCounts
  sparks: SparkMark[]
  memories: Msg[]
  config: { pushKey: string | null; ai: boolean; capacity: number; version: string; build: string }
}

/** The one shape of config, whether it came from /api/boot or /api/config. */
export function normalizeConfig(cfg: Partial<Boot['config']> | null | undefined): Boot['config'] {
  return {
    pushKey: cfg?.pushKey ?? null,
    ai: !!cfg?.ai,
    capacity: cfg?.capacity ?? 6,
    version: cfg?.version ?? '',
    build: cfg?.build ?? '',
  }
}

// The last screen, kept on this device so a launch paints before the network
// answers. It is the same private data the app already holds; signing out or
// leaving the circle deletes it.
export const SNAP_KEY = 'orbit.snap.v1'
// /api/boot's default page size, and how much of it a snapshot keeps so
// localStorage stays small. Media links are signed for six days, so an older
// snapshot is never painted: it would show photos that no longer load.
export const BOOT_PAGE = 60
export const SNAP_MESSAGES = 40
export const SNAP_MAX_AGE = 6 * 86400000

export type Snapshot = Boot & { v: 1; at: number }

export function readSnapshot(): Snapshot | null {
  try {
    const raw = localStorage.getItem(SNAP_KEY)
    if (!raw) return null
    if (!snapshotFits(raw)) {
      localStorage.removeItem(SNAP_KEY)
      return null
    }
    const snap = JSON.parse(raw) as Snapshot
    if (
      !snap ||
      snap.v !== 1 ||
      !snap.me ||
      !snap.circle ||
      !Array.isArray(snap.members) ||
      !Array.isArray(snap.messages) ||
      !Array.isArray(snap.moments)
    )
      return null
    // Media links are signed for seven days; the six-day cap leaves a day of
    // slack so a painted snapshot never shows photos that no longer load.
    if (Date.now() - snap.at > SNAP_MAX_AGE) return null
    return snap
  } catch {
    return null
  }
}

export let snapTimer = 0
export function writeSnapshot(now = false) {
  if (!S.me || !S.circle) return
  clearTimeout(snapTimer)
  const put = () => {
    // The account can sign out during the debounce: do not write a husk.
    if (!S.me || !S.circle) return
    try {
      const snap: Snapshot = {
        v: 1,
        at: Date.now(),
        me: S.me!,
        circle: S.circle!,
        members: S.members,
        reserved: S.reserved,
        // Pending texts survive reload; pending uploads keep blob rows out.
        messages: S.messages.filter((m) => (m.kind === 'text' || !m.pending) && !m.failed).slice(-SNAP_MESSAGES),
        pinned: S.pinned,
        moments: S.moments,
        counts: S.counts || { messages: 0, photos: 0 },
        sparks: S.sparks,
        memories: S.memories,
        config: S.config,
      }
      const text = JSON.stringify(snap)
      if (snapshotFits(text)) localStorage.setItem(SNAP_KEY, text)
      else localStorage.removeItem(SNAP_KEY)
    } catch {
      /* a full disk is not worth breaking a message over */
    }
  }
  if (now) put()
  else snapTimer = window.setTimeout(put, 400)
}

export function clearSnapshot() {
  clearTimeout(snapTimer)
  try {
    localStorage.removeItem(SNAP_KEY)
  } catch {
    /* ignore */
  }
}

export async function clearLocalData(): Promise<void> {
  let names: string[] = []
  try {
    if ('caches' in window) names = await caches.keys()
  } catch {
    /* cache storage is optional */
  }
  const plan = clearPlan(localStorage.keys(), names)
  clearTimeout(snapTimer)
  clearTimeout(draftTimer)
  for (const key of plan.keys) localStorage.removeItem(key)
  await Promise.all(plan.caches.map((name) => caches.delete(name).catch(() => false)))
  if (textareaEl) {
    textareaEl.value = ''
    autoGrow()
  }
}

export function installErrorBoundary() {
  const fail = () => {
    try {
      writeDraftNow()
    } catch {
      /* keep the guard itself safe */
    }
    if (document.getElementById('fault')) return
    const view = faultView()
    document.body.append(
      el(
        'div',
        { id: 'fault', class: 'fault', role: 'alert' },
        el('span', {}, view.text),
        el(
          'button',
          {
            class: 'btn small primary',
            type: 'button',
            onclick: () => {
              writeDraftNow()
              location.reload()
            },
          },
          view.action,
        ),
      ),
    )
  }
  window.addEventListener('error', fail)
  window.addEventListener('unhandledrejection', fail)
}

/** Only a spot the server confirmed is resumed, never one left on disk. */
export function resumeConfirmedSpot() {
  if (!S.sharing && S.me?.place && Date.now() - S.me.place.at < SPOT_MS) resumeSharing()
}

/**
 * The one way into the app. A disk snapshot, a returning session and a fresh
 * create/join all hand their Boot payload here; the first call paints the
 * shell, and any later call folds fresher data into the screen already up.
 */
export function hydrate(data: Boot, source: 'snapshot' | 'server') {
  const fresh = source === 'server'
  const before = S.messages
  S.me = data.me
  S.circle = data.circle
  applyAtmo()
  S.members = data.members
  S.reserved = Array.isArray(data.reserved) ? data.reserved : []
  // A background reconcile can land while a message is still uploading or
  // while a fast reconnect has already ingested a newer row. Keep pending and
  // post-boot rows, and drop any id/clientId copy the boot page also carries.
  const maxSeq = data.messages.reduce((n, m) => Math.max(n, m.seq), 0)
  const carry = before.filter(
    (m) => (m.pending || m.failed || (m.seq < 1e15 && m.seq > maxSeq)) && msgIndex(data.messages, m) < 0,
  )
  const nextMessages = mergeMessages(data.messages, carry)
  const changed =
    before.length !== nextMessages.length ||
    before[0]?.id !== nextMessages[0]?.id ||
    before[before.length - 1]?.id !== nextMessages[nextMessages.length - 1]?.id
  if (hydrated && stageEl && !nearBottom()) {
    const known = new Set(before.map((m) => m.id))
    const freshOthers = nextMessages.filter(
      (m) => !m.pending && m.seq < 1e15 && m.kind !== 'system' && m.memberId !== data.me.id && !known.has(m.id),
    ).length
    if (freshOthers) S.awayNew += freshOthers
  }
  S.messages = nextMessages
  S.pinned = data.pinned
  S.moments = data.moments
  S.sparks = Array.isArray(data.sparks) ? data.sparks : []
  S.memories = Array.isArray(data.memories) ? data.memories : []
  S.counts =
    data.counts && Number.isFinite(data.counts.messages) && Number.isFinite(data.counts.photos)
      ? data.counts
      : null
  S.counted = new Set(
    S.messages.filter((m) => !m.pending && !m.deleted && m.seq < 1e15 && m.kind !== 'system').map((m) => m.id),
  )
  S.config = normalizeConfig(data.config)
  S.hasMore = data.messages.length >= BOOT_PAGE
  updateOlderButton()
  learnReads()
  // A disk snapshot must not be rewritten on read: that would extend the life
  // of its signed media links past what the server confirmed.
  if (fresh) writeSnapshot()
  if (!hydrated) {
    renderHome()
    hydrated = true
    if (fresh) scheduleLaunch()
    performance.mark?.('orbit:painted')
    startLive()
  } else {
    if (fresh) scheduleLaunch()
    if (changed) rebuildStream()
    refreshOrbit()
    refreshCards()
    paintWhere()
  }
  if (fresh) resumeConfirmedSpot()
  if (fresh) void reportCheckup()
  setTimeout(flushOutbox, 0)
  // Older members joined before keys existed. Offer one once per device; the
  // Settings row stays the permanent way to make or replace it.
  if (fresh && S.me && !S.me.hasKey && !keyNudgeScheduled) {
    keyNudgeScheduled = true
    const meId = S.me.id
    setTimeout(async () => {
      if (!S.me || S.me.id !== meId || S.me.hasKey || recorder) return
      if (document.querySelector('.sheet')) return
      // The offer returns once a week until a key exists; old '1' flags count
      // as due now.
      let shownAt = 0
      try {
        shownAt = Number(localStorage.getItem(`${LS.keyNudge}.${meId}`) || 0)
      } catch {
        /* private mode: offer again */
      }
      if (!keyNudgeDue(shownAt, Date.now())) return
      try {
        const res = await api<{ me: Me }>('/api/me')
        if (!S.me || S.me.id !== meId || S.me.hasKey) return
        S.me.hasKey = !!res.me.hasKey
        if (S.me.hasKey || recorder || document.querySelector('.sheet')) return
        const active = document.activeElement as HTMLElement | null
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return
      } catch {
        return
      }
      try {
        localStorage.setItem(`${LS.keyNudge}.${meId}`, String(Date.now()))
      } catch {
        /* private mode: offer again next time */
      }
      openSignInKeyNudge()
    }, 1400)
  }
}

/** One boot request, bound to the session it started under. */
export async function fetchBoot(): Promise<Boot | null> {
  const token = S.token
  if (!token) return null
  try {
    const data = await api<Boot>('/api/boot')
    // A sign-out or a re-join while this was in flight wins over the reply.
    return token === S.token ? data : null
  } catch {
    // api() already signed out on a 401.
    return null
  }
}

/** Apply a fetched boot payload, or explain why the screen stays on the snapshot. */
export function settleReconcile(next: Boot | null): boolean {
  if (next) {
    hydrate(next, 'server')
    setOffline(false)
    return true
  }
  return false
}

/** Fetch the newest payload and hand it to hydrate. Slow-link wake/push
 *  triggers share one boot request instead of racing copies. */
export let reconciling: Promise<boolean> | null = null
export function reconcile(): Promise<boolean> {
  return (
    reconciling ||
    (reconciling = fetchBoot()
      .then(settleReconcile)
      .finally(() => {
        reconciling = null
      }))
  )
}

export async function boot() {
  performance.mark?.('orbit:boot')
  applyFs()
  applyTheme()
  applyAtmo()

  // /privacy is normally the static page served by the Worker; if a cached
  // shell ever boots on that path, send it to the static file instead.
  if (location.pathname === '/privacy') {
    location.replace('/privacy.html')
    return
  }

  const search = new URLSearchParams(location.search)
  const rejoin = search.get('rejoin')
  // A one-time invite back needs no session. A dead old session signs out into
  // this same gate from signOut(), so the link is never hidden by a stale tab.
  if (!S.token && rejoin) {
    renderRejoinGate(rejoin)
    return
  }

  const deep = search.get('code') || location.hash.match(/join\/([A-Za-z0-9]+)/)?.[1]
  const inviteToken = search.get('invite') || ''

  // Start the fresh boot request before reading the snapshot, so the network
  // wait overlaps both the snapshot read and the first render.
  const pending = S.token ? fetchBoot() : null
  const snap = S.token ? readSnapshot() : null
  if (snap && pending) {
    hydrate(snap, 'snapshot')
    hideBoot(true)
    void pending.then(settleReconcile)
    return
  }

  if (pending) {
    if (await settleReconcile(await pending)) return
    // settleReconcile / fetchBoot signed out and painted the gate if the session was dead.
    if (!S.token) return
    toast('Offline — join.', 3200)
  }

  // The gate uses no server settings: draw it now and do not wait on the
  // network. Config arrives with the first boot after create or join.
  renderGate(inviteToken || deep ? 'join' : 'create', deep || '', inviteToken)
}

export function hideBoot(instant = false) {
  const bootEl = $('#boot')
  if (!bootEl) return
  if (instant) {
    bootEl.remove()
    return
  }
  bootEl.classList.add('gone')
  setTimeout(() => bootEl.remove(), 500)
}

export function learnReads() {
  S.read.clear()
  for (const m of S.members) if (m.id !== S.me?.id) S.read.set(m.id, m.lastReadSeq || 0)
}

/* ------------------------------------------------------------------ */
/* gate                                                               */
/* ------------------------------------------------------------------ */

export let stageEl: HTMLElement
export let streamEl: HTMLElement
export let orbitEl: HTMLElement
export let capsuleEl: HTMLElement
export let cardsEl: HTMLElement
export let typingEl: HTMLElement
export let dockEl: HTMLElement
export let navEl: HTMLElement | null = null
export type AppView = 'chat' | 'people' | 'moments' | 'play' | 'settings'
export let activeView: AppView = 'chat'
export let composerEl: HTMLFormElement
export let textareaEl: HTMLTextAreaElement
export let sendErrorEl: HTMLElement | null = null
export let sendErrorTextEl: HTMLElement | null = null
export let sendRetryBtn: HTMLButtonElement | null = null
export let sendRetry: (() => Promise<boolean>) | null = null
export let sendErrorCleanup: (() => void) | null = null
export let sendBtn: HTMLButtonElement
export let micBtn: HTMLButtonElement
export let toneBtn: HTMLButtonElement
export let scrollRailEl: HTMLElement | null = null
export let scrollThumbEl: HTMLElement | null = null
export let jumpBtnEl: HTMLButtonElement | null = null
export let railResizeHandler: (() => void) | null = null
export let railObserver: ResizeObserver | null = null
export let ringObserver: ResizeObserver | null = null

export function disposeHomeObservers() {
  if (railResizeHandler) {
    window.removeEventListener('resize', railResizeHandler)
    railResizeHandler = null
  }
  railObserver?.disconnect()
  railObserver = null
  ringObserver?.disconnect()
  ringObserver = null
}

export async function makeSignInKey(replacing = false): Promise<'ok' | 'exists' | 'error'> {
  try {
    const res = await api<{ signInKey: string }>('/api/me/key', {
      method: 'POST',
      body: { replace: replacing },
    })
    if (S.me) S.me.hasKey = true
    openSignInKeySheet(res.signInKey, replacing ? 'rotated' : 'created')
    return 'ok'
  } catch (e) {
    if (e instanceof ApiError && e.code === 'key_exists') {
      if (S.me) S.me.hasKey = true
      toast('Key saved.')
      return 'exists'
    }
    toastError(e)
    return 'error'
  }
}

/** One-time, low-pressure offer for members who predate keys. */
export function openSignInKeyNudge() {
  openSheet((panel) => {
    panel.append(
      el('h2', {}, 'One key to come back'),
      el(
        'p',
        { class: 'hint' },
        'No key? Make one.',
      ),
    )
    const make = el('button', { class: 'btn primary', type: 'button' }, 'Create a key')
    make.addEventListener('click', async () => {
      if (make.disabled) return
      make.disabled = true
      const result = await makeSignInKey(false)
      if (result === 'exists') closeSheet()
      else if (result === 'error') make.disabled = false
    })
    panel.append(make)
    panel.append(
      el(
        'button',
        { class: 'btn mt8', type: 'button', onclick: () => closeSheet() },
        'Not now',
      ),
    )
  })
}

export function renderHome() {
  const app = $('#app')!
  // Read the viewport before replacing the DOM; reading it after the new nodes
  // exist forces a layout before the stream rows can join that same pass.
  const firstStageHeight = Math.max(220, Math.min(520, Math.round(window.innerHeight * 0.36)))
  // Signing in again or switching circles rebuilds the shell; keep the old
  // resize/observer callbacks from holding on to a detached stage.
  disposeHomeObservers()
  navEl?.remove()
  navEl = null
  offlineEl = null
  updateEl = null
  sendErrorCleanup?.()
  sendErrorEl = null
  sendErrorTextEl = null
  sendRetryBtn = null
  sendRetry = null
  sendErrorCleanup = null
  activeView = 'chat'
  // A cold launch is the read receipt for a notification: drop the old app
  // badge and title count before painting the room.
  S.unread = 0
  S.awayNew = 0
  updateBadge()
  app.hidden = false
  app.innerHTML = ''

  const liveDot = el('span', { class: 'live-dot' })
  const subText = el('span', {}, '')
  const title = el('h1', {}, S.circle?.name || 'Orbit')

  const top = el(
    'div',
    { class: 'top' },
    el('span', { class: 'brand-orb', 'aria-hidden': 'true', html: ICON.orbit }),
    el('div', { class: 'name' }, title, el('div', { class: 'sub' }, liveDot, subText)),
    !isInstalledApp()
      ? el('button', {
          class: 'icon-btn install-btn',
          'aria-label': 'Install Orbit',
          title: 'Install Orbit',
          html: ICON.install,
          onclick: () => openInstall(),
        })
      : null,
    el(
      'button',
      {
        class: 'icon-btn refresh-btn',
        type: 'button',
        'aria-label': 'Refresh room',
        title: 'Refresh room',
        html: ICON.refresh,
        onclick: async (ev: Event) => {
          const btn = ev.currentTarget as HTMLButtonElement
          if (btn.classList.contains('busy')) return
          btn.classList.add('busy')
          try {
            if (await reconcile()) {
              toast('Room refreshed')
              if (nearBottom()) scrollToBottom(true)
            }
          } finally {
            btn.classList.remove('busy')
          }
        },
      },
    ),
    el('button', {
      class: 'icon-btn cmd-btn',
      type: 'button',
      'aria-label': 'Search',
      'aria-keyshortcuts': 'Control+K Meta+K',
      title: 'Search (Ctrl K)',
      html: ICON.search,
      onclick: () => openPalette(),
    }),
  )
  top.dataset.role = 'top'
  updateEl = el(
    'div',
    { class: 'update-line', role: 'status', hidden: !updatePending },
    el('span', {}, 'Update available.'),
    el('button', { class: 'update-btn', type: 'button', onclick: () => location.reload() }, 'Reload'),
  )

  orbitEl = el('div', { class: 'ring', id: 'ring' })
  capsuleEl = el('div', { class: 'capsule' })
  whereEl = el('div', { class: 'where' })
  const hero = el('div', { class: 'hero' }, el('div', { class: 'ring-aura' }), orbitEl, capsuleEl, whereEl)
  cardsEl = el('div', { class: 'cards' })
  // role=log is the screen-reader contract for a live conversation: new
  // messages are announced without re-reading the whole transcript.
  streamEl = el('div', { class: 'stream', role: 'log', 'aria-label': 'Conversation' })
  attachStreamActions(streamEl)
  resetStreamWindow()
  // Windowed rows are not reachable by a virtual cursor until they are mounted;
  // this real button gives keyboard and screen-reader users a way to ask for
  // more history without relying on a scroll event.
  olderBtnEl = el(
    'button',
    { class: 'earlier', type: 'button', onclick: () => void loadOlderPage() },
    'Load earlier messages',
  ) as HTMLButtonElement
  stageEl = el(
    'div',
    {
      class: 'stage',
      id: 'stage',
      tabindex: '0',
      role: 'region',
      'aria-label': 'Conversation feed',
      onkeydown: (ev: KeyboardEvent) => {
        if (document.activeElement !== stageEl) return
        const page = Math.max(40, Math.round(stageEl.clientHeight * 0.85))
        let next: number | null = null
        if (ev.key === 'ArrowDown') next = stageEl.scrollTop + 48
        else if (ev.key === 'ArrowUp') next = stageEl.scrollTop - 48
        else if (ev.key === 'PageDown') next = stageEl.scrollTop + page
        else if (ev.key === 'PageUp') next = stageEl.scrollTop - page
        else if (ev.key === 'Home') next = 0
        else if (ev.key === 'End') next = stageEl.scrollHeight
        if (next === null) return
        ev.preventDefault()
        stageEl.scrollTop = next
        updateScrollRail()
      },
    },
    cardsEl,
    olderBtnEl,
    streamEl,
  )

  typingEl = el('div', { class: 'typing' })

  const tileRow = el('div', { class: 'counter-row' })
  for (const p of PULSES) {
    tileRow.append(
      el(
        'button',
        {
          class: 'sig-tile',
          type: 'button',
          onclick: (ev: Event) => sendPulse(p, ev.currentTarget as HTMLElement),
          title: `Send ${p.label}`,
        },
        el('span', { class: 'sig-ic', html: ICON[p.icon as keyof typeof ICON] }),
        p.label,
      ),
    )
  }

  textareaEl = el('textarea', {
    rows: 1,
    placeholder: 'Say something…',
    enterkeyhint: 'send',
    'aria-label': 'Message',
    // iOS reports the keyboard inset a beat after focus.
    onfocus: () => setTimeout(syncVisualViewport, 80),
    oninput: onType,
    onkeydown: (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault()
        sendText()
      }
    },
    onpaste: () => setTimeout(autoGrow, 0),
  })

  toneBtn = el('button', { class: 'cbtn tone', type: 'button', hidden: true, title: 'Adjust tone', 'aria-label': 'Adjust tone', html: ICON.spark, onclick: openTone })
  const plusBtn = el('button', { class: 'cbtn', type: 'button', title: 'Photo', 'aria-label': 'Add photo', html: ICON.plus, onclick: pickPhoto })
  const emojiBtn = el('button', {
    class: 'cbtn emoji-btn',
    type: 'button',
    title: 'Emoji',
    'aria-label': 'Insert emoji',
    'aria-haspopup': 'true',
    html: ICON.smile,
    onclick: (ev: Event) => openEmojiTray(ev.currentTarget as HTMLElement),
  })
  micBtn = el('button', { class: 'cbtn', type: 'button', title: 'Voice note', 'aria-label': 'Voice note', html: ICON.mic, onclick: toggleRecord })
  sendBtn = el('button', { class: 'cbtn send', type: 'submit', title: 'Send', 'aria-label': 'Send', html: ICON.send, hidden: true })

  composerEl = el(
    'form',
    {
      class: 'composer',
      onsubmit: (ev: Event) => {
        ev.preventDefault()
        sendText()
      },
    },
    plusBtn,
    emojiBtn,
    textareaEl,
    toneBtn,
    micBtn,
    sendBtn,
  )

  offlineEl = el(
    'div',
    { class: 'offline-line', role: 'status', hidden: !offlineNow },
    'You are offline. Messages send when you are back online.',
  )
  sendErrorTextEl = el('span', { class: 'send-error-text' })
  sendRetryBtn = el('button', { class: 'send-retry', type: 'button', onclick: () => void retrySend() }, 'Retry') as HTMLButtonElement
  sendErrorEl = el('div', { class: 'send-error', role: 'alert', hidden: true }, sendErrorTextEl, sendRetryBtn)
  dockEl = el('div', { class: 'dock' }, tileRow, offlineEl, sendErrorEl, composerEl)
  dockEl.dataset.role = 'dock'

  jumpBtnEl = el('button', {
    class: 'jump-latest',
    type: 'button',
    hidden: true,
    'aria-label': 'Jump to latest',
    onclick: () => scrollToBottom(false),
  },
  el('span', { class: 'jl-ic', html: ICON.down }),
  el('span', { class: 'jl-text', 'aria-live': 'polite' }, 'Jump to latest'),
  ) as HTMLButtonElement
  navEl = el('nav', { class: 'nav', 'aria-label': 'Main views' })
  ;(
    [
      ['chat', 'Chat', 'message'],
      ['people', 'People', 'people'],
      ['moments', 'Moments', 'calendar'],
      ['play', 'Play', 'spark'],
      ['settings', 'Settings', 'settings'],
    ] as const
  ).forEach(([view, label, icon]) => {
    navEl!.append(
      el(
        'button',
        { class: 'nav-btn', type: 'button', 'data-view': view, 'aria-label': label, onclick: () => goView(view) },
        el('span', { class: 'nav-ic', 'aria-hidden': 'true', html: ICON[icon] }),
        el('span', { class: 'nav-label' }, label),
      ),
    )
  })
  app.append(top, updateEl, hero, stageEl, typingEl, el('div', { class: 'jump-wrap' }, jumpBtnEl), dockEl)
  nextFrame(() =>
    window.setTimeout(() => {
      if (!navEl || navEl.isConnected) return
      document.body.append(navEl)
      paintNav()
    }, 0),
  )
  scrollThumbEl = el('div', { class: 'scroll-rail-thumb' })
  scrollRailEl = el('div', { class: 'scroll-rail', 'aria-hidden': 'true' }, scrollThumbEl)
  railCache = { top: '', height: '', thumb: '', transform: '', on: false }
  app.append(scrollRailEl)
  let railDragging = false
  const scrollRailTo = (clientY: number) => {
    if (!stageEl || !scrollRailEl || !scrollThumbEl) return
    const track = scrollRailEl.getBoundingClientRect()
    const thumb = scrollThumbEl.getBoundingClientRect()
    const travel = Math.max(1, track.height - thumb.height)
    const y = Math.min(travel, Math.max(0, clientY - track.top - thumb.height / 2))
    const max = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
    stageEl.scrollTop = (y / travel) * max
    updateScrollRail()
  }
  scrollRailEl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return
    railDragging = true
    ev.preventDefault()
    try {
      scrollRailEl?.setPointerCapture(ev.pointerId)
    } catch {
      /* pointer capture is unavailable on some synthetic/old engines; drag
         still works while the pointer stays over the rail. */
    }
    scrollRailTo(ev.clientY)
  })
  scrollRailEl.addEventListener('pointermove', (ev) => {
    if (railDragging) scrollRailTo(ev.clientY)
  })
  const endRailDrag = () => {
    railDragging = false
  }
  scrollRailEl.addEventListener('pointerup', endRailDrag)
  scrollRailEl.addEventListener('pointercancel', endRailDrag)

  stageEl.addEventListener('scroll', onScroll, { passive: true })
  // Resize fires before the new layout exists; measure on the next frame.
  railResizeHandler = () => requestAnimationFrame(updateScrollRail)
  window.addEventListener('resize', railResizeHandler)
  ringObserver = new ResizeObserver(() => layoutRing())
  ringObserver.observe(orbitEl)
  railObserver = new ResizeObserver(() => updateScrollRail())
  railObserver.observe(stageEl)
  railObserver.observe(cardsEl)
  railObserver.observe(streamEl)

  rebuildStream(true, firstStageHeight)
  refreshOrbit()
  paintWhere()
  paintOffline(false)
  const draft = readDraft()
  if (draft && !textareaEl.value) {
    textareaEl.value = draft
    autoGrow()
  }
  // The fresh room is already scrolled to its newest row and the jump button
  // starts hidden. Measuring the scroll box here would force another layout
  // right after the stream measured itself; the 30 ms timer below does it
  // after paint instead.

  // Cards sit at the top of the scrolling list, not in the first usable
  // screen. Paint them after the first frame and keep the newest row in place.
  const paintCards = () => {
    if (!cardsEl?.isConnected || !stageEl) return
    const stick = nearBottom()
    const before = stageEl.scrollHeight
    refreshCards()
    if (stick) stageEl.scrollTop += Math.max(0, stageEl.scrollHeight - before)
  }
  nextFrame(() => window.setTimeout(paintCards, 0))

  // Wait for the first frame before running the follow-up measure, so this
  // work cannot slip in front of paint when the main thread is busy.
  nextFrame(() =>
    window.setTimeout(() => {
      // Fonts and the first layout can change the row heights measured at paint.
      measureStreamNodes(true)
      scrollToBottom(false)
      updateScrollRail()
      const fill = () => {
        if (streamEl?.isConnected && streamItems.length && nearBottom()) paintStreamEnd(true, true)
      }
      if (typeof requestIdleCallback === 'function') requestIdleCallback(fill, { timeout: 400 })
      else window.setTimeout(fill, 120)
    }, 30),
  )
}

// Home-screen shortcuts wait for a fresh server boot, so a stale snapshot can
// never open a screen before the session is ready. One-shot; URL is cleaned.
export let launchDone = false
export function scheduleLaunch() {
  if (launchDone) return
  const launch = new URLSearchParams(location.search)
  const launchView = launch.get('view')
  const launchShare = launch.get('share')
  const shareError = launch.get('share_error') === '1'
  const reply = launch.get('reply') === '1'
  const where = launch.get('where') === '1'
  const signal = launch.get('a') === 'signal'
  const view = launchView === 'people' || launchView === 'moments' || launchView === 'play'
  if (!launchShare && !view && !reply && !where && !signal && !shareError) return
  launchDone = true
  if (shareError) {
    setTimeout(() => {
      toast('Could not read share.', 3400)
      const url = new URL(location.href)
      url.searchParams.delete('share_error')
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }, 500)
  }
  // Wait for the first layout so a sheet does not fight the boot transition.
  if (launchShare) setTimeout(() => { if (!sheetParts) void openShared(launchShare) }, 320)
  else if (launchView === 'people') setTimeout(() => { if (!sheetParts) openPeople(launch.get('invite') === '1') }, 320)
  else if (launchView === 'moments') setTimeout(() => { if (!sheetParts) openMoments() }, 320)
  else if (launchView === 'play') setTimeout(() => { if (!sheetParts) openPlay() }, 320)
  else if (reply) {
    setTimeout(() => {
      if (sheetParts) return
      scrollToBottom(false)
      textareaEl.focus({ preventScroll: true })
    }, 380)
  }
  if (where && whereEl) {
    whereEl.classList.add('glow')
    setTimeout(() => {
      if (whereEl) whereEl.classList.remove('glow')
    }, 2600)
  }
  if (signal) {
    const tileRow = document.querySelector('.counter-row')
    tileRow?.classList.add('flash')
    setTimeout(() => tileRow?.classList.remove('flash'), 1600)
  }
  // Don't leave a shortcut command in the address bar: a reload after closing
  // the sheet should open the ordinary room, not replay the launch.
  consumeLaunchParams(['view', 'invite', 'reply', 'where', 'a'])
}

export let ringSignature = ''

export function layoutRing() {
  if (!orbitEl || !S.me) return
  const box = orbitEl.getBoundingClientRect()
  if (!box.width) return
  // Membership changes rebuild the ring; presence changes only repaint it, so
  // nobody's avatar restarts its entry animation when someone walks in.
  // Size is part of the signature: a rotation or a resize must re-place nodes.
  const signature = `${S.me.id}|${Math.round(box.width)}x${Math.round(box.height)}|${S.members.map((m) => m.id).join(',')}`
  if (signature === ringSignature && orbitEl.childElementCount > 0) {
    paintRing()
    return
  }
  ringSignature = signature
  const others = S.members.filter((m) => m.id !== S.me!.id).slice(0, 5)
  orbitEl.innerHTML = ''
  orbitEl.dataset.many = others.length >= 4 ? '1' : '0'

  // An elliptical orbit uses the column's width, so five satellites still
  // read clearly instead of piling up on a short circle.
  const rx = Math.min(box.width / 2 - 40, 155)
  const ry = Math.max(46, box.height / 2 - 26)
  orbitEl.append(
    el('div', { class: 'ring-line', style: { width: `${rx * 2}px`, height: `${ry * 2}px` } }),
  )

  const step = others.length ? (Math.PI * 2) / others.length : 0
  const start = -Math.PI / 2

  others.forEach((m, i) => {
    const angle = start + step * i
    const x = Math.cos(angle) * rx
    const y = Math.sin(angle) * ry
    const node = el(
      'div',
      {
        class: 'orbit-node',
        'data-mid': m.id,
        role: 'button',
        tabindex: '0',
        'aria-label': `${m.name}${m.note ? `, ${m.note}` : ''}, ${presenceWord(m.id)}. Open your people.`,
        style: { left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)`, animationDelay: `${i * 40}ms` },
        onclick: () => openPeople(),
        onkeydown: (ev: KeyboardEvent) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            openPeople()
          }
        },
      },
      avatar(m.name, m.hue, presenceClass(m.id), true),
      el('div', { class: 'orbit-name' }, m.name),
    )
    orbitEl.append(node)
  })

  const mine = el(
    'div',
    {
      class: 'orbit-node you',
      'data-mid': S.me.id,
      role: 'button',
      tabindex: '0',
      'aria-label': `You${S.me.note ? `, ${S.me.note}` : ''}. Open settings.`,
      onclick: () => openSettings(),
      onkeydown: (ev: KeyboardEvent) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault()
          openSettings()
        }
      },
    },
    el('div', { class: 'avatar', style: { '--h': String(S.me.hue) } }, el('span', { class: 'pulse-halo' }), el('span', { class: 'pulse-halo d2' }), el('span', { class: 'pip' }), initials(S.me.name)),
    el('div', { class: 'orbit-name' }, 'You'),
  )
  orbitEl.append(mine)
  paintRing()
}

/** Updates presence classes in place — no DOM rebuild, no animation restart. */
export function paintRing() {
  if (!orbitEl) return
  const nodes = Array.from(orbitEl.querySelectorAll<HTMLElement>('.orbit-node'))
  for (const node of nodes) {
    const id = node.dataset.mid
    if (!id) continue
    const face = node.querySelector<HTMLElement>('.avatar')
    if (face) face.className = `avatar ${presenceClass(id)}`
    const member = memberOf(id)
    const state = member && member.state ? member.state : ''
    node.dataset.state = state
    // The state rides on the avatar pip, not the label: an emoji prefix made the
    // centre node wider and pushed six-people rings into overlapping.
    const label = `${member?.name || 'You'}${member?.note ? ` · ${member.note}` : ''} · ${state && state !== 'here' ? STATE_WORD[state] : presenceWord(id)}`
    node.title = label
    node.setAttribute('aria-label', `${label}. ${id === S.me?.id ? 'Open settings' : 'Open your people'}`)
  }
}

export function presenceState(id: string): 'here' | 'idle' | 'away' | 'off' {
  if (id === S.me?.id) return 'here'
  const p = S.presence.get(id)
  if (!p) return 'off'
  return p.state
}

export function presenceClass(id: string): string {
  const s = presenceState(id)
  return s === 'off' ? 'away' : s
}

export function presenceWord(id: string): string {
  const s = presenceState(id)
  if (s === 'here') return 'here now'
  if (s === 'idle') return 'around'
  if (s === 'away') return 'away'
  return 'offline'
}

export function refreshOrbit() {
  if (!S.me) return
  layoutRing()
  const signature = S.members
    .map((m) => `${m.id}:${m.name}:${m.id === S.me!.id ? '' : presenceState(m.id)}`)
    .join('|')
  if (capsuleEl.dataset.sig !== signature) {
    capsuleEl.dataset.sig = signature
    capsuleEl.innerHTML = ''
    const hereNow = S.members.filter((m) => m.id !== S.me!.id && presenceState(m.id) !== 'off')
    const summary = el(
      'span',
      { class: 'who here' },
      el('span', { class: 'dot' }),
      el('b', {}, hereNow.length === 0 ? 'Just you' : `${hereNow.length + 1} here`),
    )
    capsuleEl.append(summary)
    for (const m of S.members) {
      if (m.id === S.me.id) continue
      const s = presenceState(m.id)
      capsuleEl.append(
        el('span', { class: `who ${s === 'here' ? 'here' : s === 'idle' ? 'idle' : ''}` }, el('span', { class: 'dot' }), m.name),
      )
    }
  }

  const sub = $('.top .sub span:last-child') as HTMLElement | null
  if (sub) {
    const parts: string[] = [`${S.members.length}/${S.config.capacity}`]
    if (!S.online && !offlineNow) parts.push('reconnecting')
    sub.textContent = parts.join(' · ')
  }
  const dot = $('.top .live-dot')
  if (dot) {
    dot.className = `live-dot ${S.online ? 'on' : 'warn'}`
  }
  paintPeopleRows()
}

/** Keep an open People sheet live without rebuilding (and losing) its scroll. */
export function paintPeopleRows() {
  for (const row of document.querySelectorAll<HTMLElement>('.person[data-id]')) {
    const id = row.dataset.id
    if (!id) continue
    const member = memberOf(id)
    if (!member) continue
    const state = id === S.me?.id ? 'here' : presenceState(id)
    const explicitState = member.state && member.state !== 'here' ? member.state : ''
    const mark = explicitState ? STATE_WORD[explicitState] : id === S.me?.id ? 'here' : presenceWord(id)
    const face = row.querySelector<HTMLElement>('.avatar')
    if (face) face.className = `avatar ${id === S.me?.id ? 'here' : presenceClass(id)}`
    const st = row.querySelector<HTMLElement>('.st')
    if (st) {
      st.className = `st ${explicitState || (state === 'here' ? 'here' : state === 'idle' ? 'idle' : '')}`
      st.dataset.state = explicitState || state
      st.textContent = mark
    }
  }
}

/* ------------------------------------------------------------------ */
/* cards: pinned + next moment                                        */
/* ------------------------------------------------------------------ */

export function refreshCards() {
  if (!cardsEl) return
  cardsEl.innerHTML = ''
  // One gentle, self-clearing nudge: it disappears the moment they look at how
  // to install, and never appears in the installed app.
  if (!isInstalledApp() && !localStorage.getItem(LS.installSeen)) {
    const native = !!S.canInstall
    const ios = platformKind() === 'ios'
    cardsEl.append(
      el(
        'button',
        { class: 'card-row card-install', type: 'button', onclick: () => openInstall() },
        el('span', { class: 'ic', html: ICON.install }),
        el(
          'div',
          { class: 'txt' },
          el('div', { class: 'k' }, native ? 'One tap away' : 'Get the app'),
          el('div', { class: 'v' }, native ? 'Add Orbit to home screen' : ios ? 'From Safari’s share sheet' : 'Install from browser'),
        ),
        el('span', { class: 'when' }, native ? 'Install' : 'Open'),
      ),
    )
  }
  // A brand-new circle always has its system "started the orbit" row, so the
  // stream's empty state would never show. A small welcome card gives the first
  // screen its art without hiding that history.
  if (!S.messages.some((m) => m.kind !== 'system')) {
    cardsEl.append(
      el(
        'div',
        { class: 'welcome-card' },
        emptyState('Your orbit is open', 'Send a signal.'),
      ),
    )
  }
  // One prompt a day, and it gets out of the way the moment the circle answers
  // it. The card is also the most discoverable way into the Play sheet.
  if (SPARKS.length && !hasSparkToday()) {
    const spark = todaysSpark()
    cardsEl.append(
      el(
        'button',
        {
          class: 'card-row card-spark',
          type: 'button',
          onclick: () => openPlay(),
        },
        el('span', { class: 'ic', html: ICON.spark }),
        el(
          'div',
          { class: 'txt' },
          el('div', { class: 'k' }, `Today’s spark · ${spark.c}`),
          el('div', { class: 'v' }, spark.p),
        ),
        el('span', { class: 'when' }, 'Play'),
      ),
    )
  }
  const next = S.moments.find((m) => m.at && m.at > Date.now() - 3600_000)
  if (next && next.at) {
    cardsEl.append(
      el(
        'button',
        { class: 'card-row', type: 'button', onclick: () => openMoments() },
        el('span', { class: 'ic', html: ICON.clock }),
        el('div', { class: 'txt' }, el('div', { class: 'k' }, 'Next up'), el('div', { class: 'v' }, next.title)),
        el('span', { class: 'when', 'data-at': String(next.at) }, untilLabel(next.at)),
      ),
    )
  }
  if (S.pinned && !S.pinned.deleted) {
    cardsEl.append(
      el(
        'button',
        {
          class: 'card-row',
          type: 'button',
          onclick: () => void revealStreamMessage(S.pinned!),
        },
        el('span', { class: 'ic', html: ICON.pin }),
        el('div', { class: 'txt' }, el('div', { class: 'k' }, 'Pinned'), el('div', { class: 'v' }, excerpt(S.pinned))),
        el('span', { class: 'when', onclick: (ev: Event) => { ev.stopPropagation(); unpin() } }, 'unpin'),
      ),
    )
  }
  requestAnimationFrame(updateScrollRail)
}

export function excerpt(m: Msg): string {
  if (m.kind === 'photo') return 'Photo'
  if (m.kind === 'voice') return 'Voice note'
  if (m.kind === 'pulse') return m.meta?.label || 'Signal'
  if (m.kind === 'spark') return `Spark · ${m.body || ''}`
  if (m.kind === 'ask') return m.body ? `Ask · ${m.body}` : 'A place ask'
  return m.body || ''
}

export const hint = (text: string) => el('p', {class: 'hint'}, text)
export const fine = (text: string) => el('p', {class: 'fine'}, text)
export const pn = (text = '') => el('span', {class: 'phone-note'}, text)

export function emptyState(title: string, text: string): HTMLElement {
  return el(
    'div',
    { class: 'empty' },
    el('div', { class: 'empty-art', html: EMPTY_ORBIT }),
    el('b', {}, title),
    el('span', {}, text),
  )
}

/* ------------------------------------------------------------------ */
/* stream                                                             */
/* ------------------------------------------------------------------ */

export function memberOf(id: string): Me | undefined {
  const active = S.members.find((m) => m.id === id)
  if (active) return active
  // A removed member keeps their name on old messages while the seat is
  // reserved. After that, callers show "Former member".
  const held = S.reserved.find((r) => r.id === id)
  return held ? ({ id: held.id, name: held.name, hue: held.hue } as Me) : undefined
}

export function bubbleFor(m: Msg): HTMLElement {
  if (m.deleted) return el('div', { class: 'bubble deleted' }, m.kind === 'ask' ? 'Ask canceled' : 'message deleted')

  if (m.kind === 'spark') {
    const meta = m.meta || {}
    const category = typeof meta.category === 'string' && meta.category ? meta.category : 'Spark'
    const emoji = typeof meta.emoji === 'string' && meta.emoji ? meta.emoji : ''
    const target = typeof meta.to === 'string' ? memberOf(meta.to)?.name || (typeof meta.toName === 'string' ? meta.toName : '') : ''
    const box = el('div', { class: 'bubble spark' })
    box.append(
      el(
        'div',
        { class: 'spark-head' },
        el('span', { class: 'spark-mark', html: ICON.spark }),
        el('b', {}, emoji ? `${emoji} ${category}` : category),
        target ? el('span', { class: 'spark-for' }, `for ${target}`) : null,
      ),
      el('div', { class: 'spark-body' }, m.body || ''),
    )
    return box
  }

  if (m.kind === 'ask') {
    const to = typeof m.meta?.to === 'string' ? m.meta.to : ''
    const mineAsk = m.memberId === S.me?.id
    const target = to ? memberOf(to) : undefined
    // The stored label is only for live members: once the seat is purged, an
    // old ask must not keep showing a removed member's name forever.
    const targetName = target ? target.name : to ? 'Former member' : 'everyone'
    const answer = m.meta?.answer as { by: string; value: string } | undefined
    const authorName = memberOf(m.memberId)?.name || 'Someone'
    const box = el('div', { class: 'bubble ask' })

    if (mineAsk) {
      let line = 'Waiting for answer…'
      if (answer) {
        line = answer.value === 'yes' ? `${targetName} is sharing a spot` : `${targetName} said not right now`
      } else if (target && target.place && S.myPlace) {
        line = `${distanceLabel(metres(S.myPlace, target.place))} away ${arrowFor(bearingTo(S.myPlace, target.place))}`
      } else if (target && (target.place || target.hasPlace)) {
        line = `${targetName} shared a spot — share yours to see it`
      }
      box.append(el('div', { class: 'ask-t' }, `You asked ${targetName}`), el('div', { class: 'ask-s' }, line))
      if (!answer) {
        const row = el('div', { class: 'ask-row' })
        if (!S.sharing && target && (target.place || target.hasPlace)) {
          row.append(el('button', { class: 'btn small', type: 'button', onclick: () => void setSharing(true) }, 'Share mine'))
        }
        row.append(el('button', { class: 'btn small ghost', type: 'button', onclick: () => void cancelAsk(m) }, 'Cancel ask'))
        box.append(row)
      }
    } else if (!to || to === S.me?.id) {
      box.append(
        el(
          'div',
          { class: 'ask-t' },
          el('span', { class: 'ask-ic', html: ICON.compass }),
          ` ${authorName} asks where you are`,
        ),
      )
      if (answer) {
        box.append(
          el('div', { class: 'ask-s' }, answer.value === 'yes' ? 'You shared your spot' : 'You said not right now'),
        )
      } else {
        box.append(
          el(
            'div',
            { class: 'ask-row' },
            el('button', { class: 'btn small', type: 'button', onclick: () => void answerAsk(m, 'yes') }, 'Share my spot'),
            el('button', { class: 'btn small ghost', type: 'button', onclick: () => void answerAsk(m, 'no') }, 'Not now'),
          ),
        )
      }
    } else {
      let line = `${authorName} asked ${targetName}`
      if (answer) line += answer.value === 'yes' ? ' · answered' : ' · not right now'
      box.append(el('div', { class: 'ask-t' }, line))
    }
    return box
  }

  if (m.kind === 'pulse') {
    const pulse = PULSES.find((p) => p.emoji === m.body)
    return el(
      'div',
      { class: 'bubble pulse' },
      pulse
        ? el('span', { class: 'pulse-mark', html: ICON[pulse.icon as keyof typeof ICON] })
        : el('em', {}, m.body || '💛'),
      el('span', {}, m.meta?.label || ''),
    )
  }

  if (m.kind === 'voice') {
    const bars = waveform(m.id)
    const wave = el('div', { class: 'wave' })
    for (const h of bars) wave.append(el('i', { style: { height: `${h}px` } }))
    const dur = Number(m.meta?.duration || 0)
    const play = el('button', { class: 'vplay', type: 'button', 'aria-label': 'Play voice note', html: ICON.play })
    const time = el('span', { class: 'vtime' }, duration(dur))
    const bubble = el('div', { class: 'bubble voice' }, play, wave, time)
    let audio: HTMLAudioElement | null = null
    let raf = 0
    let dead = false
    const cleanup = () => {
      dead = true
      if (audio) {
        audio.pause()
        audio.src = ''
      }
      cancelAnimationFrame(raf)
    }
    voiceCleanups.set(bubble, cleanup)
    const paint = () => {
      if (dead || !audio) return
      const total = audio.duration || dur || 1
      const ratio = clamp((audio.currentTime || 0) / total, 0, 1)
      const on = Math.round(ratio * bars.length)
      wave.childNodes.forEach((n, i) => (n as HTMLElement).classList.toggle('on', i < on))
      time.textContent = duration(dur || total)
      if (!audio.paused) raf = requestAnimationFrame(paint)
    }
    const ensureAudio = () => {
      if (audio) return audio
      audio = new Audio()
      audio.preload = 'metadata'
      audio.src = m.mediaUrl || ''
      audio.addEventListener('ended', () => {
        if (dead) return
        play.innerHTML = ICON.play
        cancelAnimationFrame(raf)
        paint()
      })
      return audio
    }
    play.addEventListener('click', () => {
      if (dead) return
      const track = ensureAudio()
      if (track.paused) {
        document.querySelectorAll('audio').forEach((a) => a.pause())
        track.play().then(paint).catch(() => toast('Cannot play that note.'))
        play.innerHTML = ICON.pause
      } else {
        track.pause()
        play.innerHTML = ICON.play
      }
    })
    if (m.body) bubble.append(el('div', { class: 'cap' }, linkify(m.body)))
    return bubble
  }

  if (m.kind === 'photo') {
    const full = m.mediaUrl || ''
    const thumbable = full.startsWith('/api/m/')
    const thumb = (w: number) => thumbUrl(full, w)
    const img = el('img', {
      src: thumbable ? thumb(THUMB_WIDTHS[THUMB_WIDTHS.length - 1]) : full,
      alt: 'Photo',
      loading: 'lazy',
      decoding: 'async',
    })
    // Reserve the final box from the dimensions taken at upload. Without this
    // a re-created photo row collapses until the image decodes, and every pass
    // through the window shifts the conversation under the reader.
    const ow = Number(m.meta?.w || 0)
    const oh = Number(m.meta?.h || 0)
    let displayWidth = 260
    if (ow > 0 && oh > 0) {
      const scale = Math.min(1, 260 / ow, 320 / oh)
      displayWidth = Math.max(1, Math.round(ow * scale))
      img.style.width = `${displayWidth}px`
      img.style.height = `${Math.round(oh * scale)}px`
      img.style.aspectRatio = `${ow} / ${oh}`
    }
    // The stream asks for a server thumbnail, never the full upload; the
    // lightbox below still opens the original. At the 260px bubble width the
    // ladder is exact at 1x (320), 2x (520) and 3x (640).
    if (thumbable) {
      img.srcset = THUMB_WIDTHS.map((w) => `${thumb(w)} ${w}w`).join(', ')
      img.sizes = `${displayWidth}px`
    }
    img.addEventListener('error', () => {
      // A source too small to thumbnail is served as the original; retry that
      // once if the thumbnail URL itself fails, instead of showing a gap.
      if (!thumbable || img.dataset.full === '1') return
      img.dataset.full = '1'
      img.removeAttribute('srcset')
      img.removeAttribute('sizes')
      img.src = full
    })
    // A real button gives keyboard and screen-reader users the same way in as
    // a tap, and gives the lightbox a trigger to restore focus to.
    const open = el('button', { class: 'photo-open', type: 'button', 'aria-label': 'Open photo' }, img)
    open.addEventListener('click', () => openLightbox(full))
    const bubble = el('div', { class: 'bubble photo' }, open)
    if (m.body) bubble.append(el('div', { class: 'cap' }, linkify(m.body)))
    img.addEventListener('load', () => {
      img.classList.add('loaded')
      measureStreamSoon()
    })
    return bubble
  }

  const bubble = el('div', { class: 'bubble' })
  bubble.append(linkify(m.body || ''))
  if (m.editedAt) bubble.append(el('span', { class: 'edited' }, 'edited'))
  return bubble
}

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function waveform(seed: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const out: number[] = []
  for (let i = 0; i < 22; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    out.push(4 + (Math.abs(h) % 14))
  }
  return out
}

export let jumpHit: { key: string; until: number } | null = null
export let jumpHitTimer = 0

/** The transcript window replaces rows as it scrolls; re-mark the target row
 *  on every repaint so the jump highlight lasts its full beat. */
export function applyJumpHit(node: HTMLElement, key: string): void {
  if (jumpHit && jumpHit.key === key && Date.now() < jumpHit.until) node.classList.add('jump-hit')
}

export function messageNode(m: Msg, prev: Msg | undefined): HTMLElement {
  const mine = m.memberId === S.me?.id
  if (m.kind === 'system') {
    const sys = el('div', { class: 'sys', 'data-key': m.clientId || m.id }, m.body || '')
    applyJumpHit(sys, sys.dataset.key || '')
    return sys
  }
  const author = memberOf(m.memberId)
  const run = !!prev && prev.memberId === m.memberId && prev.kind !== 'system' && m.createdAt - prev.createdAt < 180000
  const node = el('div', { class: `msg ${mine ? 'own' : ''} ${run ? '' : 'run'}`, 'data-key': m.clientId || m.id })
  if (!m.deleted) node.tabIndex = 0
  applyJumpHit(node, node.dataset.key || '')

  if (!mine) {
    if (run) node.append(el('div', { class: 'av spacer' }))
    else node.append(el('div', { class: 'av', style: { '--h': String(author?.hue ?? 20) } }, initials(author?.name || '?')))
  }

  const stack = el('div', { class: 'stack' })
  if (!mine && !run) {
    stack.append(el('div', { class: 'meta-line' }, el('b', { style: { fontWeight: '600', color: 'var(--ink-soft)' } }, author?.name || 'Former member'), clock(m.createdAt)))
  }
  const bubble = bubbleFor(m)
  if (m.failed) bubble.append(el('button', { class: 'send-retry', type: 'button', onclick: () => void retryUpload(m) }, 'Retry'))
  stack.append(bubble)
  const reacts = reactionRow(m)
  if (reacts) stack.append(reacts)
  if (mine) {
    stack.append(
      el('div', { class: 'meta-line' }, m.pending ? 'sending…' : m.failed ? 'Upload failed' : clock(m.createdAt), m.failed ? null : receiptFor(m)),
    )
  }
  node.append(stack)

  return node
}

export function receiptFor(m: Msg): HTMLElement {
  const span = el('span', { class: 'receipt', 'data-receipt': m.seq })
  paintReceipt(span, m)
  return span
}

export function paintReceipt(span: HTMLElement, m: Msg) {
  if (m.pending) {
    span.textContent = ''
    return
  }
  const others = S.members.filter((x) => x.id !== S.me!.id)
  const seen = others.filter((x) => (S.read.get(x.id) || 0) >= m.seq).length
  if (others.length === 0) {
    span.textContent = ''
    span.className = 'receipt'
    return
  }
  if (seen === 0) {
    span.textContent = 'Sent'
    span.className = 'receipt'
  } else if (seen >= others.length) {
    span.textContent = others.length === 1 ? 'Seen' : 'Seen by everyone'
    span.className = 'receipt seen'
  } else {
    span.textContent = `Seen by ${seen}`
    span.className = 'receipt seen'
  }
}

export function updateReceipts() {
  if (!streamEl) return
  const bySeq = new Map<number, Msg>()
  for (const m of S.messages) if (m.seq < 1e15) bySeq.set(m.seq, m)
  streamEl.querySelectorAll('.receipt').forEach((node) => {
    const seq = Number((node as HTMLElement).dataset.receipt || 0)
    const msg = bySeq.get(seq)
    if (msg) paintReceipt(node as HTMLElement, msg)
  })
}

/* ------------------------------------------------------------------ */
/* windowed transcript                                                */
/* ------------------------------------------------------------------ */

export type StreamItem =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; m: Msg; prev: Msg | undefined }

export type StreamAnchor = { key: string; offset: number }

// Only the items around the viewport exist in the DOM; two spacers hold the
// space of everything else, so the scrollbar still describes the whole
// conversation. Heights come from what has been measured, and the anchor is
// restored after every repaint, so an estimate never moves the line being read.
export const STREAM_OVERSCAN = 620
// First paint mounts only the rows near the screen; the rest of the overscan
// fills after that frame so launch does not build off-screen rows.
export const STREAM_FIRST_OVERSCAN = 160
export const STREAM_MAX_ITEMS = 48
export const STREAM_DAY_HEIGHT = 34

export let streamItems: StreamItem[] = []
export let streamHeights = new Map<string, number>()
export let streamPrefix: number[] = [0]
export let streamStart = 0
export let streamEnd = -1
export let streamNodes: HTMLElement[] = []
export let streamTopPad: HTMLElement | null = null
export let streamBotPad: HTMLElement | null = null
export let streamHost: HTMLElement | null = null
export let streamQueued = false
export let measureQueued = false
export let reflowTimer = 0
export let quietTimer = 0
export let olderBtnEl: HTMLButtonElement | null = null

export const streamKey = (m: Msg) => m.clientId || m.id
export const voiceCleanups = new WeakMap<HTMLElement, () => void>()
export const streamNodeMeta = new WeakMap<HTMLElement, StreamItem>()

export function cleanupStreamNode(node: Element) {
  const voice = node.querySelector('.bubble.voice') as HTMLElement | null
  if (voice) voiceCleanups.get(voice)?.()
}

export function disposeStreamNode(node: Element) {
  cleanupStreamNode(node)
  node.remove()
}

export function quietStream() {
  if (!streamEl) return
  if (streamEl.getAttribute('aria-busy') !== 'true') streamEl.setAttribute('aria-busy', 'true')
  clearTimeout(quietTimer)
  quietTimer = window.setTimeout(settleStream, 240)
}

export function updateOlderButton() {
  if (!olderBtnEl) return
  olderBtnEl.hidden = !S.hasMore && !S.loadingOlder
  olderBtnEl.disabled = S.loadingOlder
  olderBtnEl.textContent = S.loadingOlder ? 'Loading earlier…' : 'Load earlier messages'
}

export function prependHistory(page: Msg[]) {
  // The API returns an ascending page that ends just before the current oldest.
  if (page.length) S.messages = page.concat(S.messages)
}

// Unvisited rows are only estimated, so the scrollbar is approximate until
// those rows are rendered and measured.
export function estimateStreamItem(item: StreamItem): number {
  if (item.kind === 'day') return STREAM_DAY_HEIGHT
  const m = item.m
  if (m.kind === 'system') return 36
  if (m.kind === 'photo') return 236
  if (m.kind === 'voice') return 64
  if (m.kind === 'pulse') return 48
  if (m.kind === 'ask') return 68
  const lines = Math.min(6, Math.max(1, Math.ceil((m.body || '').length / 48)))
  return 40 + lines * 21
}

export function syncStreamItems() {
  const next: StreamItem[] = []
  let lastDay = ''
  let prev: Msg | undefined
  for (const m of S.messages) {
    const key = dayKey(m.createdAt)
    if (key !== lastDay) {
      next.push({ kind: 'day', key: `d:${key}`, label: dayLabel(m.createdAt) })
      lastDay = key
      prev = undefined
    }
    next.push({ kind: 'msg', key: streamKey(m), m, prev })
    prev = m
  }
  streamItems = next
  syncStreamPrefix()
}

export function syncStreamPrefix() {
  const prefix = new Array<number>(streamItems.length + 1)
  prefix[0] = 0
  for (let i = 0; i < streamItems.length; i++) {
    prefix[i + 1] =
      prefix[i] + (streamHeights.get(streamItems[i].key) ?? estimateStreamItem(streamItems[i]))
  }
  streamPrefix = prefix
}

export function resetStreamWindow() {
  for (const node of streamNodes) disposeStreamNode(node)
  clearTimeout(quietTimer)
  streamItems = []
  streamHeights.clear()
  streamPrefix = [0]
  streamStart = 0
  streamEnd = -1
  streamNodes = []
  streamTopPad = null
  streamBotPad = null
  streamHost = null
}

export function ensureStreamPad(): boolean {
  if (!streamEl) return false
  if (streamHost === streamEl && streamTopPad && streamBotPad) return true
  for (const node of streamNodes) disposeStreamNode(node)
  streamEl.innerHTML = ''
  streamTopPad = el('div', { class: 'vpad', 'aria-hidden': 'true' })
  streamBotPad = el('div', { class: 'vpad', 'aria-hidden': 'true' })
  streamEl.append(streamTopPad, streamBotPad)
  streamHost = streamEl
  streamStart = 0
  streamEnd = -1
  streamNodes = []
  return true
}

export function layoutStreamPads() {
  if (!streamTopPad || !streamBotPad) return
  const total = streamPrefix[streamItems.length] || 0
  streamTopPad.style.height = `${streamPrefix[streamStart] || 0}px`
  streamBotPad.style.height = `${Math.max(0, total - (streamPrefix[streamEnd + 1] || 0))}px`
}

/** Append the newest item without walking the whole loaded transcript. */
export function appendStreamItem(m: Msg): boolean {
  const lastItem = streamItems[streamItems.length - 1]
  const lastMsg = lastItem?.kind === 'msg' ? lastItem.m : undefined
  if (lastItem && lastItem.kind === 'msg' && streamKey(lastItem.m) === streamKey(m)) return false
  const dayChanged = !lastMsg || dayKey(lastMsg.createdAt) !== dayKey(m.createdAt)
  if (dayChanged) {
    streamItems.push({ kind: 'day', key: `d:${dayKey(m.createdAt)}`, label: dayLabel(m.createdAt) })
    streamPrefix.push((streamPrefix[streamPrefix.length - 1] || 0) + STREAM_DAY_HEIGHT)
  }
  streamItems.push({ kind: 'msg', key: streamKey(m), m, prev: dayChanged ? undefined : lastMsg })
  streamPrefix.push((streamPrefix[streamPrefix.length - 1] || 0) + estimateStreamItem({ kind: 'msg', key: streamKey(m), m, prev: undefined }))
  return true
}

export function measureStreamNodes(force = false) {
  if (!streamEl?.isConnected || streamNodes.length === 0) return
  // Read only the rows that need a height (plus the next row for their
  // pitch). Reading all 60 rects on every window shift made scrolling cost
  // grow with the window size, even though reused rows keep their height.
  const rects: Array<DOMRect | null> = new Array(streamNodes.length).fill(null)
  const rectAt = (i: number): DOMRect => {
    let rect = rects[i]
    if (!rect) {
      rect = streamNodes[i].getBoundingClientRect()
      rects[i] = rect
    }
    return rect
  }
  for (let i = 0; i < streamNodes.length; i++) {
    const node = streamNodes[i]
    const key = node.dataset.key
    if (!key) continue
    // Rows already measured keep their height while they scroll; only a width
    // change or a content change needs a re-read.
    if (!force && streamHeights.has(key)) continue
    // The top-to-top pitch already includes the collapsed margins between
    // neighbours; adding this row's marginTop would inflate every spacer.
    const h =
      i + 1 < streamNodes.length
        ? rectAt(i + 1).top - rectAt(i).top
        : rectAt(i).height + (parseFloat(getComputedStyle(node).marginBottom) || 0)
    if (h > 2) streamHeights.set(key, h)
  }
  trimCache(streamHeights, new Set(streamNodes.map((node) => node.dataset.key || '')), 512)
  syncStreamPrefix()
  layoutStreamPads()
}

export function measureStreamSoon() {
  if (measureQueued) return
  measureQueued = true
  const stick = nearBottom()
  const anchor = stick ? null : captureStreamAnchor()
  const run = () => {
    measureQueued = false
    measureStreamNodes(true)
    if (stick) {
      if (stageEl) stageEl.scrollTop = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
    } else {
      restoreStreamAnchor(anchor)
    }
  }
  if (document.hidden) setTimeout(run, 16)
  else requestAnimationFrame(run)
}

export function streamTopOffset(): number {
  if (!streamEl || !stageEl) return 0
  return streamEl.getBoundingClientRect().top - stageEl.getBoundingClientRect().top + stageEl.scrollTop
}

export function visibleStreamRange(): { start: number; end: number } {
  return windowRange(
    streamPrefix,
    streamItems.length,
    (stageEl?.scrollTop || 0) - streamTopOffset(),
    stageEl?.clientHeight || 520,
    STREAM_OVERSCAN,
    STREAM_MAX_ITEMS,
  )
}

export function rangeAroundAnchor(anchor: StreamAnchor, idx: number): { start: number; end: number } {
  // The anchor was captured relative to the viewport; putting it back at that
  // offset means the top of the viewport is this far into the new transcript.
  return anchorRange(
    streamPrefix,
    streamItems.length,
    idx,
    anchor.offset,
    stageEl?.clientHeight || 520,
    STREAM_OVERSCAN,
    STREAM_MAX_ITEMS,
  )
}

export function captureStreamAnchor(): StreamAnchor | null {
  if (!stageEl || streamNodes.length === 0) return null
  const stageTop = stageEl.getBoundingClientRect().top
  const stageBottom = stageTop + stageEl.clientHeight
  let last: DOMRect | null = null
  for (let i = 0; i < streamNodes.length; i++) {
    const rect = streamNodes[i].getBoundingClientRect()
    last = rect
    // Above the conversation nothing is on screen to hold. Anchoring to a row
    // below the fold would yank the page down when a page of history lands.
    if (i === 0 && rect.top > stageBottom) return null
    if (rect.bottom > stageTop + 1) {
      return { key: streamNodes[i].dataset.key || '', offset: rect.top - stageTop }
    }
  }
  const node = streamNodes[streamNodes.length - 1]
  return last ? { key: node.dataset.key || '', offset: last.top - stageTop } : null
}

export function restoreStreamAnchor(anchor: StreamAnchor | null) {
  if (!anchor || !anchor.key || !streamEl || !stageEl) return
  const node = streamEl.querySelector(`[data-key="${anchor.key}"]`) as HTMLElement | null
  if (!node) return
  const delta = node.getBoundingClientRect().top - stageEl.getBoundingClientRect().top - anchor.offset
  if (Math.abs(delta) >= 1) stageEl.scrollTop += delta
}

export function streamItemNode(item: StreamItem): HTMLElement {
  const node =
    item.kind === 'day'
      ? el('div', { class: 'day', 'data-key': item.key }, item.label)
      : messageNode(item.m, item.prev)
  streamNodeMeta.set(node, item)
  return node
}

export function canReuseStreamNode(node: HTMLElement, item: StreamItem): boolean {
  const meta = streamNodeMeta.get(node)
  if (!meta || meta.kind !== item.kind) return false
  if (item.kind === 'day') return meta.kind === 'day' && meta.label === item.label
  return meta.kind === 'msg' && meta.m === item.m && meta.prev === item.prev
}

export function paintStreamWindow(
  start: number,
  end: number,
  opts: { stick?: boolean; anchor?: StreamAnchor | null; reuse?: boolean } = {},
) {
  if (!ensureStreamPad() || !streamEl) return
  // `anchor: null` explicitly means "do not touch the scroll position", which
  // is what a page landing while the reader is above the stream needs.
  const anchor = opts.stick
    ? null
    : opts.anchor === undefined
      ? captureStreamAnchor()
      : opts.anchor
  // A scroll-driven swap is not new conversation. Keep the live region quiet
  // while rows move so a screen reader does not announce the whole window.
  quietStream()
  const n = streamItems.length
  streamStart = Math.max(0, Math.min(start, n - 1))
  streamEnd = Math.max(streamStart, Math.min(end, n - 1))
  // Keep the rows that stay in view. A scroll shift then adds and removes
  // only the rows crossing the edge instead of rebuilding up to 60 nodes,
  // their listeners and their decoded avatars every window step.
  const oldByKey = opts.reuse ? new Map<string, HTMLElement>() : null
  if (oldByKey) {
    for (const node of streamNodes) {
      const key = node.dataset.key
      if (key) oldByKey.set(key, node)
    }
  }
  const nodes: HTMLElement[] = []
  const fresh = new Set<HTMLElement>()
  for (let i = streamStart; i <= streamEnd; i++) {
    const item = streamItems[i]
    const existing = oldByKey?.get(item.key)
    let node: HTMLElement
    // Only scroll-driven shifts reuse rows; data changes (pin, delete,
    // reactions, removals) rebuild fresh so an in-place message edit cannot
    // leave a stale row behind.
    if (existing && canReuseStreamNode(existing, item)) {
      node = existing
      oldByKey?.delete(item.key)
    } else {
      node = streamItemNode(item)
      // Rows were already on screen a moment ago; replaying the entry animation
      // on every window shift would make scrolling feel like a fresh render.
      node.style.animation = 'none'
      fresh.add(node)
    }
    nodes.push(node)
  }
  const keep = new Set(nodes)
  for (const node of streamNodes) {
    if (!keep.has(node)) disposeStreamNode(node)
  }
  // Insert new rows right-to-left from the next known row, so they land in
  // order between the reused nodes without moving any reused node.
  let next: Node = streamBotPad!
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    if (fresh.has(node)) streamEl.insertBefore(node, next)
    next = node
  }
  streamNodes = nodes
  measureStreamNodes()
  if (opts.stick) {
    if (stageEl) stageEl.scrollTop = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
  } else {
    restoreStreamAnchor(anchor)
  }
}

export function paintStreamEnd(
  stick: boolean,
  reuse = false,
  overscan = STREAM_OVERSCAN,
  knownStageHeight = 0,
) {
  if (streamItems.length === 0) return
  let start = streamItems.length - 1
  let height = 0
  // On the first paint, avoid reading layout: use the estimate captured before
  // the new DOM existed so the static shell and rows lay out in one pass.
  const stageHeight = knownStageHeight || stageEl?.clientHeight || 520
  const target = stageHeight + overscan
  while (start > 0 && height < target && streamItems.length - start < STREAM_MAX_ITEMS) {
    start--
    height = (streamPrefix[streamItems.length] || 0) - (streamPrefix[start] || 0)
  }
  paintStreamWindow(start, streamItems.length - 1, { stick, reuse })
}

export function rebuildStream(firstPaint = false, firstStageHeight = 0) {
  if (!streamEl) return
  updateOlderButton()
  // A full rebuild is not new conversation: keep the screen reader quiet until
  // it has finished, or every pin/delete re-reads the whole transcript.
  quietStream()
  syncStreamItems()
  if (streamItems.length === 0) {
    resetStreamWindow()
    streamHost = streamEl
    streamEl.innerHTML = ''
    streamEl.append(emptyState('Nothing here yet', 'Send a signal.'))
    settleStream()
    return
  }
  if (streamEnd < 0 || nearBottom()) {
    paintStreamEnd(
      true,
      false,
      firstPaint ? STREAM_FIRST_OVERSCAN : STREAM_OVERSCAN,
      firstPaint ? firstStageHeight : 0,
    )
  } else {
    const anchor = captureStreamAnchor()
    const idx = anchor ? streamItems.findIndex((item) => item.key === anchor.key) : -1
    if (idx >= 0) {
      const range = rangeAroundAnchor(anchor!, idx)
      paintStreamWindow(range.start, range.end, { anchor })
    } else {
      const range = visibleStreamRange()
      paintStreamWindow(range.start, range.end, {})
    }
  }
}

export function settleStream() {
  if (streamEl) streamEl.removeAttribute('aria-busy')
}

export function updateStreamWindow() {
  if (!streamEl?.isConnected || streamItems.length === 0) return
  if (nearBottom()) {
    if (streamEnd !== streamItems.length - 1) paintStreamEnd(true, true)
    return
  }
  const range = visibleStreamRange()
  if (range.start === streamStart && range.end === streamEnd) return
  paintStreamWindow(range.start, range.end, { reuse: true })
}

export function queueStreamWindow() {
  if (streamQueued) return
  streamQueued = true
  const run = () => {
    streamQueued = false
    updateStreamWindow()
  }
  // rAF is paused in a hidden tab; a timer keeps a background tab's window sane
  // without costing a frame on the screen someone is actually looking at.
  if (document.hidden) setTimeout(run, 16)
  else requestAnimationFrame(run)
}

export function reflowStream() {
  if (!streamEl?.isConnected) return
  const stick = nearBottom()
  const anchor = stick ? null : captureStreamAnchor()
  streamHeights.clear()
  syncStreamPrefix()
  measureStreamNodes(true)
  if (stick) {
    if (stageEl) stageEl.scrollTop = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
  } else {
    restoreStreamAnchor(anchor)
  }
  queueStreamWindow()
}

export function appendMessage(m: Msg, atBottom: boolean) {
  if (!streamEl) return
  const oldLength = streamItems.length
  const oldEnd = streamEnd
  const incremental = S.messages[S.messages.length - 1] === m && appendStreamItem(m)
  if (!incremental) syncStreamItems()
  if (streamItems.length === 0) return
  const last = streamItems[streamItems.length - 1]
  const appended =
    oldLength > 0 &&
    last.kind === 'msg' &&
    last.key === streamKey(m) &&
    oldEnd === oldLength - 1 &&
    streamEl.isConnected
  if (!appended) {
    if (atBottom) paintStreamEnd(true)
    else layoutStreamPads()
    return
  }
  if (!atBottom) {
    // The new message is below the fold; only the spacer needs to grow.
    layoutStreamPads()
    return
  }
  // Only the new day label/message enter the DOM, keeping selection, playing
  // audio and screen-reader output in the rest of the conversation intact.
  const frag = document.createDocumentFragment()
  const added: HTMLElement[] = []
  for (let i = oldLength; i < streamItems.length; i++) {
    const node = streamItemNode(streamItems[i])
    added.push(node)
    frag.append(node)
  }
  streamEl.insertBefore(frag, streamBotPad!)
  streamNodes.push(...added)
  streamEnd = streamItems.length - 1
  while (streamNodes.length > STREAM_MAX_ITEMS) {
    const gone = streamNodes.shift()
    if (gone) disposeStreamNode(gone)
    streamStart++
  }
  measureStreamNodes()
  layoutStreamPads()
  if (stageEl) stageEl.scrollTop = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
}

export function replaceMessageNode(m: Msg) {
  if (!streamEl) return
  const key = streamKey(m)
  // Edits, deletes and reactions change a row's height even when that row is
  // outside the window; drop the stale measurement before rebuilding the index.
  streamHeights.delete(key)
  syncStreamItems()
  const idx = streamItems.findIndex((item) => item.kind === 'msg' && item.key === key)
  const existing = streamEl.querySelector(`[data-key="${key}"]`) as HTMLElement | null
  if (!existing || idx < 0) {
    layoutStreamPads()
    return
  }
  const stick = nearBottom()
  const anchor = stick ? null : captureStreamAnchor()
  const item = streamItems[idx]
  if (item.kind !== 'msg') return
  const fresh = streamItemNode(item)
  fresh.style.animation = 'none'
  cleanupStreamNode(existing)
  existing.replaceWith(fresh)
  const at = streamNodes.indexOf(existing)
  if (at >= 0) streamNodes[at] = fresh
  measureStreamNodes()
  layoutStreamPads()
  if (stick) {
    if (stageEl) stageEl.scrollTop = Math.max(0, stageEl.scrollHeight - stageEl.clientHeight)
  } else {
    restoreStreamAnchor(anchor)
  }
}

export async function revealStreamMessage(m: Msg) {
  if (!streamEl || !stageEl || S.loadingOlder) return
  syncStreamItems()
  const key = streamKey(m)
  let idx = streamItems.findIndex((item) => item.kind === 'msg' && item.key === key)
  // The pinned message can be older than the last boot page. Fill the gap back
  // to it in wide contiguous pages, committing to the window only once at the
  // end so a scroll during the awaits never sees a half-updated index.
  if (idx < 0 && S.hasMore) {
    const token = S.token
    S.loadingOlder = true
    updateOlderButton()
    let found = S.messages.some((x) => x.id === m.id)
    let pages = 0
    try {
      while (!found && S.hasMore && pages < 50) {
        const first = S.messages.find((x) => x.seq < 1e15)
        if (!first || m.seq >= first.seq) break
        const res = await api<{ messages: Msg[] }>(`/api/messages?before=${first.seq}&limit=200`)
        if (token !== S.token) return
        if (res.messages.length < 200) S.hasMore = false
        if (!res.messages.length) break
        prependHistory(res.messages)
        found = S.messages.some((x) => x.id === m.id)
        pages++
      }
      if (token !== S.token) return
    } catch {
      /* ignore */
    } finally {
      if (token === S.token) S.loadingOlder = false
      updateOlderButton()
    }
    if (!found) {
      if (pages >= 50) toast('Pin too old.')
      return
    }
    syncStreamItems()
    idx = streamItems.findIndex((item) => item.kind === 'msg' && item.key === key)
  }
  if (idx < 0) return
  const start = Math.max(0, idx - 8)
  paintStreamWindow(start, Math.min(streamItems.length - 1, idx + 20), {
    anchor: { key, offset: Math.max(48, Math.round(stageEl.clientHeight * 0.3)) },
  })
}

export function ingest(m: Msg) {
  // Measure before the transcript grows: appending changes scrollHeight.
  const atBottom = nearBottom()
  const i = msgIndex(S.messages, m)
  if (i >= 0) {
    const merged = { ...S.messages[i], ...m, pending: false, failed: false }
    S.messages[i] = merged
    replaceMessageNode(merged)
  } else {
    const last = S.messages[S.messages.length - 1]
    if (!last || last.seq <= m.seq) {
      S.messages.push(m)
    } else {
      S.messages.push(m)
      S.messages.sort((x, y) => x.seq - y.seq)
    }
    appendMessage(m, atBottom)
    const away = document.hidden || !document.hasFocus()
    // A window can be visible behind another app and still be unseen. Count
    // only messages from other people, never a system line or our own echo.
    if (m.kind !== 'system' && m.memberId !== S.me?.id) {
      if (!atBottom) S.awayNew++
      if (away) {
        S.unread++
        updateBadge()
      }
    }
  }
  updateJumpLatest()
  countConfirmed(m)
  if (m.kind === 'spark') refreshCards()
  if (S.pinned && m.id === S.pinned.id) {
    S.pinned = m
    refreshCards()
  }
  if (atBottom) {
    scrollToBottom(true)
    queueRead()
  }
  writeSnapshot()
}

/* ------------------------------------------------------------------ */
/* message actions                                                    */
/* ------------------------------------------------------------------ */

export let menuEl: HTMLElement | null = null
export let menuDismiss: ((ev: Event) => void) | null = null
export let menuFocusReturn: HTMLElement | null = null

export function closeMenu(fromHistory = false) {
  const wasOpen = !!menuEl
  const back = menuFocusReturn
  menuFocusReturn = null
  menuEl?.remove()
  menuEl = null
  if (menuDismiss) {
    document.removeEventListener('pointerdown', menuDismiss, true)
    menuDismiss = null
  }
  if (wasOpen && !fromHistory) dropOverlayHistory()
  if (back?.isConnected) back.focus({ preventScroll: true })
}

/** Closes on the next pointerdown outside the menu — never one inside it, or the
 *  click that selects an item would be cancelled by its own pointerdown. */
export function armMenuDismiss() {
  if (menuDismiss) document.removeEventListener('pointerdown', menuDismiss, true)
  menuDismiss = (ev: Event) => {
    if (menuEl && !menuEl.contains(ev.target as Node)) closeMenu()
  }
  setTimeout(() => {
    if (menuDismiss) document.addEventListener('pointerdown', menuDismiss, true)
  }, 0)
}

/** One set of listeners on the stream handles every message row, so window
 *  shifts and new rows do not attach six listeners each. */
export function attachStreamActions(stream: HTMLElement) {
  let press: { node: HTMLElement; m: Msg; timer: number } | null = null
  let longNode: HTMLElement | null = null
  const rowFor = (ev: Event): { node: HTMLElement; m: Msg } | null => {
    const target = ev.target instanceof Element ? ev.target : null
    const node = target?.closest('.msg') as HTMLElement | null
    if (!node || !stream.contains(node)) return null
    const meta = streamNodeMeta.get(node)
    if (!meta || meta.kind !== 'msg' || meta.m.deleted) return null
    return { node, m: meta.m }
  }
  const cancel = () => {
    if (!press) return
    clearTimeout(press.timer)
    press = null
  }
  stream.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return
    cancel()
    const hit = rowFor(ev)
    if (!hit) return
    longNode = null
    const timer = window.setTimeout(() => {
      press = null
      longNode = hit.node
      openMessageMenu(hit.m, hit.node)
    }, 480)
    press = { ...hit, timer }
  })
  stream.addEventListener('pointerup', cancel)
  stream.addEventListener('pointermove', cancel)
  stream.addEventListener('pointercancel', cancel)
  stream.addEventListener('contextmenu', (ev) => {
    const hit = rowFor(ev)
    if (!hit) return
    ev.preventDefault()
    cancel()
    longNode = null
    openMessageMenu(hit.m, hit.node)
  })
  stream.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement
    if (!target.classList?.contains('msg')) return
    if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'ContextMenu' && !(ev.shiftKey && ev.key === 'F10')) return
    const hit = rowFor(ev)
    if (!hit) return
    ev.preventDefault()
    openMessageMenu(hit.m, hit.node)
  })
  stream.addEventListener('click', (ev) => {
    if (!longNode) return
    const hit = rowFor(ev)
    if (hit && hit.node === longNode) {
      ev.stopPropagation()
      longNode = null
    }
  })
}

export function openMessageMenu(m: Msg, node: HTMLElement) {
  if (navigator.vibrate) navigator.vibrate(8)
  closeMenu()
  const box = node.getBoundingClientRect()
  const mine = m.memberId === S.me?.id
  const menu = el('div', { class: 'menu', role: 'menu' })
  if ((m.kind === 'text' || m.kind === 'spark') && navigator.clipboard) {
    menu.append(el('button', { type: 'button', onclick: () => { navigator.clipboard.writeText(m.body || ''); toast('Copied'); closeMenu() } }, m.kind === 'spark' ? 'Copy prompt' : 'Copy text'))
  }
  if (mine && (m.kind === 'text' || m.kind === 'spark')) {
    menu.append(el('button', { type: 'button', onclick: () => { closeMenu(); beginEdit(m) } }, 'Edit'))
  }
  const from = memberOf(m.memberId)
  if (from && from.id !== S.me?.id && from.phone) {
    menu.append(
      el(
        'a',
        { class: 'menu-link', href: telHref(from.phone), onclick: closeMenu },
        el('span', { html: ICON.phone }),
        `Call ${from.name}`,
      ),
      el(
        'a',
        { class: 'menu-link', href: smsHref(from.phone), onclick: closeMenu },
        el('span', { html: ICON.message }),
        `Text ${from.name}`,
      ),
      el('button', { type: 'button', onclick: () => { void copyPhone(from.phone!); closeMenu() } }, 'Copy number'),
    )
  }
  menu.append(
    el('button', { type: 'button', onclick: () => { void react(m, '❤️'); closeMenu() } }, '❤️ Love this'),
    el('button', { type: 'button', onclick: () => { pinMessage(m); closeMenu() } }, m.pinned ? 'Unpin' : 'Pin to circle'),
  )
  if (mine) {
    menu.append(el('button', { class: 'danger', type: 'button', onclick: () => { deleteMessage(m); closeMenu() } }, 'Delete'))
  }
  menu.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab' && ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
    const items = Array.from(menu.querySelectorAll<HTMLElement>('button,a[href]'))
    const at = items.indexOf(document.activeElement as HTMLElement)
    const d = ev.key === 'ArrowUp' || (ev.key === 'Tab' && ev.shiftKey) ? -1 : 1
    ev.preventDefault()
    items[(at + d + items.length) % items.length]?.focus()
  })
  document.body.append(menu)
  const w = menu.offsetWidth
  const h = menu.offsetHeight
  menu.style.left = `${clamp(box.left + box.width / 2 - w / 2, 10, innerWidth - w - 10)}px`
  const top = box.top - h - 6
  menu.style.top = `${top > 10 ? top : Math.min(box.bottom + 6, innerHeight - h - 10)}px`
  menuEl = menu
  menuFocusReturn = node
  pushOverlayHistory()
  armMenuDismiss()
  menu.querySelector<HTMLElement>('button,a[href]')?.focus()
}

export async function pinMessage(m: Msg) {
  try {
    const pinned = !m.pinned
    await api(`/api/messages/${m.id}/pin`, { body: { pinned } })
    S.messages.forEach((x) => (x.pinned = pinned && x.id === m.id))
    S.pinned = pinned ? m : null
    rebuildStream()
    refreshCards()
    toast(pinned ? 'Pinned for everyone' : 'Unpinned')
  } catch (e) {
    toastError(e)
  }
}

export async function unpin() {
  if (!S.pinned) return
  await pinMessage(S.pinned)
}

export async function deleteMessage(m: Msg) {
  if (!confirm('Delete for everyone?')) return
  try {
    await api(`/api/messages/${m.id}/delete`, { method: 'POST' })
    if (!m.deleted) countDeleted(m)
    m.deleted = true
    m.body = null
    m.mediaUrl = null
    forgetSpark(m.id)
    streamHeights.delete(streamKey(m))
    const next = S.messages[S.messages.indexOf(m) + 1]
    if (next) streamHeights.delete(streamKey(next))
    rebuildStream()
    if (S.pinned?.id === m.id) {
      S.pinned = null
      refreshCards()
    }
    if (m.kind === 'spark') refreshCards()
  } catch (e) {
    toastError(e)
  }
}

export function beginEdit(m: Msg) {
  // Keep whatever was half-written before the edit took over the composer.
  if (!S.editing && textareaEl.value.trim()) {
    try {
      localStorage.setItem(draftKey(), textareaEl.value.slice(0, 4000))
    } catch {
      /* ignore */
    }
  }
  S.editing = m
  textareaEl.value = m.body || ''
  textareaEl.focus()
  autoGrow()
  paintEditStrip()
  sendBtn.hidden = false
  micBtn.hidden = true
}

export function paintEditStrip() {
  const existing = $('.edit-strip')
  existing?.remove()
  if (!S.editing) return
  const strip = el(
    'div',
    { class: 'edit-strip' },
    el('span', {}, 'Editing a message'),
    el(
      'button',
      {
        class: 'x',
        type: 'button',
        onclick: () => {
          S.editing = null
          textareaEl.value = readDraft()
          paintEditStrip()
          autoGrow()
        },
      },
      'Cancel',
    ),
  )
  dockEl.insertBefore(strip, composerEl)
}

/* ------------------------------------------------------------------ */
/* sending                                                            */
/* ------------------------------------------------------------------ */

export let tempSeq = 1e15

export function optimistic(kind: MsgKind, body: string | null, meta: Record<string, any>, mediaUrl: string | null = null): Msg {
  const clientId = `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  const m: Msg = {
    id: clientId,
    seq: tempSeq++,
    memberId: S.me!.id,
    kind,
    body,
    mediaUrl,
    meta,
    clientId,
    createdAt: Date.now(),
    editedAt: null,
    deleted: false,
    pinned: false,
    pending: true,
  }
  ingest(m)
  return m
}

export function clearSendError() {
  if (sendErrorEl) sendErrorEl.hidden = true
  if (sendErrorTextEl) sendErrorTextEl.textContent = ''
  const cleanup = sendErrorCleanup
  sendErrorCleanup = null
  cleanup?.()
  sendRetry = null
  if (sendRetryBtn) sendRetryBtn.disabled = false
}

export function showSendError(message: string, retry: () => Promise<boolean>, cleanup?: () => void) {
  if (!sendErrorEl || !sendErrorTextEl) return
  const old = sendErrorCleanup
  if (old && old !== cleanup) old()
  sendErrorCleanup = cleanup || null
  sendErrorTextEl.textContent = message
  sendErrorEl.hidden = false
  sendRetry = retry
  if (sendRetryBtn) sendRetryBtn.disabled = false
}

export async function retrySend() {
  if (!sendRetry || !sendRetryBtn) return
  sendRetryBtn.disabled = true
  const retry = sendRetry
  const ok = await retry()
  if (ok) clearSendError()
  else if (sendRetryBtn && sendRetry === retry) sendRetryBtn.disabled = false
}

export async function flush(m: Msg, restoreDraft = true, quiet = false): Promise<boolean> {
  const token = S.token
  try {
    const res = await api<{ message: Msg }>('/api/messages', {
      softAuth: true,
      body: { kind: m.kind, body: m.body, clientId: m.clientId, mediaKey: m.meta?.mediaKey, meta: { ...m.meta, mediaKey: undefined }, },
    })
    // A send belongs to the circle it was written in. If the session changed
    // while it was in flight, its reply must not land in the new transcript.
    if (token !== S.token) return false
    const i = msgIndex(S.messages, m)
    if (i >= 0) {
      S.messages[i] = res.message
      replaceMessageNode(res.message)
      noteSpark(res.message)
      countConfirmed(res.message)
    }
    if (m.kind === 'text') writeSnapshot(true)
    clearSendError()
    queueRead()
    scrollToBottom(true)
    if (m.kind === 'spark') refreshCards()
    return true
  } catch (e) {
    if (token !== S.token) return false
    const code = errCode(e)
    const i = msgIndex(S.messages, m)
    // A lost response after the server stored the message is not a failed
    // send. If the realtime echo already confirmed it, leave it in place.
    if (i >= 0 && !S.messages[i].pending) {
      noteSpark(S.messages[i])
      countConfirmed(S.messages[i])
      if (m.kind === 'spark') refreshCards()
      if (m.kind === 'text') writeSnapshot(true)
      clearSendError()
      return true
    }
    if (m.kind === 'text' && code === 'network') {
      m.pending = true
      retryOutboxSoon()
      return false
    }
    Sound.play('error')
    if (i >= 0) {
      S.messages.splice(i, 1)
      rebuildStream()
    }
    if (m.kind === 'spark') {
      noteSpark(m)
      refreshCards()
    }
    // A dropped connection must never eat what someone typed: put the text back
    // in the box unless they have already started something new.
    if (restoreDraft && m.kind === 'text' && m.body && textareaEl && !S.editing && !textareaEl.value.trim()) {
      textareaEl.value = m.body
      autoGrow()
      scheduleDraft()
      textareaEl.focus({ preventScroll: true })
    }
    if (m.kind === 'text') writeSnapshot(true)
    if (quiet) {
      toast(errorText(code))
      return false
    }
    showSendError(errorText(code), async () => {
      if (offlineNow || !S.me) return false
      if (msgIndex(S.messages, m) < 0) {
        m.pending = true
        ingest(m)
      }
      const ok = await flush(m, false)
      if (ok && m.kind === 'text' && m.body && textareaEl && textareaEl.value === m.body) {
        textareaEl.value = ''
        autoGrow()
        clearDraft()
      }
      return ok
    })
    return false
  }
}

export function autoGrow() {
  if (!textareaEl) return
  textareaEl.style.height = 'auto'
  textareaEl.style.height = `${Math.min(textareaEl.scrollHeight, 132)}px`
  const has = textareaEl.value.trim().length > 0 || S.editing !== null
  sendBtn.hidden = !has
  sendBtn.disabled = offlineNow && S.editing !== null
  micBtn.hidden = has
  micBtn.disabled = offlineNow
  if (toneBtn) toneBtn.hidden = !(toneOn() && S.config.ai && !offlineNow && textareaEl.value.trim().length > 2 && !S.editing)
}

export let lastTyping = 0

export function onType() {
  autoGrow()
  scheduleDraft()
  const now = Date.now()
  if (now - lastTyping > 2500 && textareaEl.value.trim()) {
    lastTyping = now
    live.broadcast('typing', { name: S.me?.name })
  }
}

export async function sendText() {
  const text = textareaEl.value.trim()
  if (!text || !S.me) return
  if (S.editing) {
    if (offlineNow) return
    const editing = S.editing
    const heldDraft = readDraft()
    S.editing = null
    textareaEl.value = ''
    paintEditStrip()
    autoGrow()
    try {
      const res = await api<{ body: string; editedAt: number }>(`/api/messages/${editing.id}`, {
        method: 'PATCH',
        body: { body: text },
      })
      editing.body = res.body
      editing.editedAt = res.editedAt
      replaceMessageNode(editing)
    } catch (e) {
      // Keep the edit open with the words intact; a failed request should not
      // throw away a sentence someone just rewrote.
      S.editing = editing
      textareaEl.value = text
      paintEditStrip()
      autoGrow()
      toastError(e)
      return
    }
    if (!textareaEl.value) {
      textareaEl.value = heldDraft
      autoGrow()
    }
    return
  }
  textareaEl.value = ''
  autoGrow()
  clearDraft()
  Sound.play('send')
  pulseOrbit()
  const m = optimistic('text', text, {})
  writeSnapshot(true)
  if (!offlineNow) await flush(m)
  else retryOutboxSoon()
  textareaEl.focus({ preventScroll: true })
}

export let outboxBusy = false
export let outboxTimer = 0
export const online = () => navigator.onLine !== false
export function retryOutboxSoon() {
  outboxTimer = window.setTimeout(() => void flushOutbox(), 2500)
}
export async function flushOutbox(): Promise<void> {
  clearTimeout(outboxTimer)
  const pending = S.messages.filter((x) => x.pending && x.kind === 'text')
  if (outboxBusy || !pending.length || !S.token || !S.me) return
  if (!online()) {
    retryOutboxSoon()
    return
  }
  const token = S.token
  outboxBusy = true
  for (const m of pending) {
    if (S.token !== token || !S.me || !online()) break
    if (!(await flush(m))) break
  }
  outboxBusy = false
  if (S.messages.some((x) => x.pending && x.kind === 'text')) retryOutboxSoon()
}

export async function sendSpark(spark: Spark, target?: Me, successText = 'Spark sent'): Promise<void> {
  if (offlineNow || !S.me) return
  const meta: Record<string, any> = { category: spark.c, emoji: spark.e }
  if (target) {
    meta.to = target.id
    meta.toName = target.name
  }
  const m = optimistic('spark', spark.p, meta)
  pulseOrbit()
  if (navigator.vibrate) navigator.vibrate(10)
  Sound.play('pulse')
  // The sheet closes back onto the card that opened it. If that card is about
  // to be replaced once the send is confirmed, hand focus to the composer
  // instead of letting it fall to <body>.
  nextFrame(() => {
    const active = document.activeElement as HTMLElement | null
    if (!active || active === document.body || active.classList.contains('card-spark')) {
      textareaEl?.focus({ preventScroll: true })
    }
  })
  if (await flush(m)) toast(successText)
}

export function sendPulse(p: { emoji: string; label: string }, tile?: HTMLElement) {
  if (offlineNow || !S.me) return
  if (navigator.vibrate) navigator.vibrate(12)
  celebrate(tile)
  pulseOrbit()
  if (tile) {
    tile.classList.add('flash')
    setTimeout(() => tile.classList.remove('flash'), 400)
  }
  Sound.play('pulse')
  const m = optimistic('pulse', p.emoji, { label: p.label })
  flush(m)
}

/* ------------------------------------------------------------------ */
/* media                                                              */
/* ------------------------------------------------------------------ */

export function failMedia(m: Msg) {
  m.pending = false
  m.failed = true
  replaceMessageNode(m)
}

export async function retryUpload(m: Msg) {
  if (offlineNow) return toast('Offline. Try later.')
  if (!m.retry) return
  m.failed = false
  m.pending = true
  replaceMessageNode(m)
  if (await m.retry()) {
    URL.revokeObjectURL(m.mediaUrl || '')
    m.retry = undefined
  }
}

export async function sendMedia(kind: 'photo' | 'voice', blob: Blob, meta: Record<string, any>, url: string, caption: string | null = null): Promise<void> {
  if (offlineNow || !S.me) return URL.revokeObjectURL(url)
  const m = optimistic(kind, caption, meta, url)
  let key = ''
  m.retry = async () => {
    if (offlineNow || !S.me) return false
    m.failed = false
    try {
      if (!key) key = await upload(blob)
    } catch {
      failMedia(m)
      return false
    }
    m.meta.mediaKey = key
    return flushUpload(m, false)
  }
  if (await m.retry()) {
    URL.revokeObjectURL(url)
    m.retry = undefined
  }
}

export function pickPhoto() {
  if (offlineNow) return
  const input = el('input', { type: 'file', accept: 'image/*' })
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    toast('Preparing…', 1400)
    try {
      const { blob, w, h } = await shrink(file)
      void sendMedia('photo', blob, { w, h }, URL.createObjectURL(blob), takeCaption())
    } catch (e) {
      toastError(e, 'media_required')
    }
  })
  input.style.display = 'none'
  document.body.append(input)
  input.addEventListener('change', () => setTimeout(() => input.remove(), 1500))
  input.click()
}

export let webpOk: boolean | null = null
export function canWebp(): boolean {
  if (webpOk === null) {
    try {
      const c = document.createElement('canvas')
      c.width = 1
      c.height = 1
      webpOk = c.toDataURL('image/webp').indexOf('data:image/webp') === 0
    } catch {
      webpOk = false
    }
  }
  return webpOk
}

export async function shrink(file: Blob): Promise<{ blob: Blob; w: number; h: number }> {
  const bitmap =
    typeof createImageBitmap === 'function' ? await createImageBitmap(file).catch(() => null) : null
  if (!bitmap) return { blob: file, w: 0, h: 0 }
  const max = 1280
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  // WebP is ~30% smaller than JPEG at the same quality; older iOS cannot
  // encode it, so they keep JPEG and nobody is left without an upload.
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, canWebp() ? 'image/webp' : 'image/jpeg', 0.8),
  )
  return { blob: blob || file, w, h }
}

export async function upload(blob: Blob): Promise<string> {
  const res = await fetch('/api/media', {
    method: 'POST',
    headers: {
      'content-type': blob.type || 'application/octet-stream',
      authorization: `Bearer ${S.token}`,
    },
    body: blob,
    credentials: 'same-origin',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error || 'media_required', res.status)
  return data.key
}

export async function flushUpload(m: Msg, quiet = false): Promise<boolean> {
  const token = S.token
  try {
    const res = await api<{ message: Msg }>('/api/messages', {
      softAuth: true,
      body: { kind: m.kind, body: m.body, clientId: m.clientId, mediaKey: m.meta.mediaKey, meta: m.meta },
    })
    if (token !== S.token) return false
    const i = msgIndex(S.messages, m)
    if (i >= 0) {
      S.messages[i] = res.message
      replaceMessageNode(res.message)
      countConfirmed(res.message)
    }
    clearSendError()
    scrollToBottom(true)
    queueRead()
    return true
  } catch (e) {
    if (token !== S.token) return false
    const code = errCode(e)
    const i = msgIndex(S.messages, m)
    // An echo can confirm the post even when its response was lost; that is a
    // success. A still-pending bubble is a real failure and must not be left
    // spinning in the transcript forever.
    if (i >= 0 && !S.messages[i].pending) {
      countConfirmed(S.messages[i])
      clearSendError()
      return true
    }
    if (quiet) {
      if (i >= 0 && S.messages[i].pending) {
        S.messages.splice(i, 1)
        rebuildStream()
      }
      toast(errorText(code))
      return false
    }
    // Media keeps its bubble, file and caption; Retry lives on the bubble.
    failMedia(i >= 0 ? S.messages[i] : m)
    return false
  }
}

/* ------------------------------------------------------------------ */
/* shares from the operating system                                   */
/* ------------------------------------------------------------------ */

export function consumeLaunchParams(names: string[]) {
  const url = new URL(location.href)
  let changed = false
  for (const name of names) {
    if (!url.searchParams.has(name)) continue
    url.searchParams.delete(name)
    changed = true
  }
  if (changed) history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
}

export function closeOverlays() {
  if (lightboxEl) closeLightbox()
  if (sheetParts) closeSheet()
  closePalette()
  closeEmoji()
  closeMenu()
}

export function focusReply() {
  if (!S.me || !textareaEl?.isConnected) return
  closeOverlays()
  scrollToBottom(false)
  textareaEl.focus({ preventScroll: true })
}

export function focusRoom(url = '') {
  if (!S.me) return
  closeOverlays()
  S.unread = 0
  S.awayNew = 0
  updateBadge()
  scrollToBottom(true)
  queueRead()
  if (url) {
    try {
      const params = new URL(url, location.origin).searchParams
      if (params.get('view') === 'play') openPlay()
      else if (params.get('where') === '1' && whereEl) {
        whereEl.classList.add('glow')
        setTimeout(() => whereEl?.classList.remove('glow'), 2600)
      }
    } catch {
      /* a bad deep link still opens the room */
    }
  }
}

export type SharedLoadedFile = { blob: Blob; meta: SharedFileMeta }
export type SharedSendResult = { bodyLeft: string; filesLeft: Blob[]; sent: number; failed: number }

export let recorder: MediaRecorder | null = null
export let wakeLock: { release: () => Promise<void> } | null = null
export let recChunks: Blob[] = []
export let recStart = 0
export let recTimer = 0
export let recCancelled = false
export let recStrip: HTMLElement | null = null

export let lightboxEl: HTMLElement | null = null
export let lightboxPreviousFocus: HTMLElement | null = null
export let lightboxEscape: ((ev: KeyboardEvent) => void) | null = null
export let lightboxAppWasInert = false

export function celebrate(origin?: HTMLElement | null) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = origin?.getBoundingClientRect()
  const x = box ? box.left + box.width / 2 : innerWidth / 2
  const y = box ? box.top + box.height / 2 : innerHeight * 0.6
  const burst = el('div', { class: 'burst', 'aria-hidden': 'true', style: { left: `${x}px`, top: `${y}px` } })
  const colors = ['var(--gold)', 'var(--mint)', 'var(--rose)', 'var(--violet)', 'var(--amber)']
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + Math.random() * 0.25
    const distance = 22 + Math.random() * 34
    const dot = el('i', { style: { background: colors[i % colors.length] } })
    dot.style.setProperty('--dx', `${Math.cos(angle) * distance}px`)
    dot.style.setProperty('--dy', `${Math.sin(angle) * distance}px`)
    dot.style.setProperty('--delay', `${Math.random() * 35}ms`)
    burst.append(dot)
  }
  document.body.append(burst)
  setTimeout(() => burst.remove(), 850)
}

/* ------------------------------------------------------------------ */
/* emoji quick tray                                                   */
/* ------------------------------------------------------------------ */

export const EMOJIS = ['❤️', '😂', '😍', '👍', '🙏', '🔥', '🎉', '☕', '😴', '🚀', '✨', '🤗']
export let emojiTrayEl: HTMLElement | null = null
export let emojiAnchor: HTMLElement | null = null
export let emojiDismiss: ((ev: Event) => void) | null = null

export type PaletteItem = {
  label: string
  hint?: string
  icon?: string
  /** Keeping the overlay history entry lets a command open a sheet without
      the pending history.back() from the palette closing it again. */
  modal?: boolean
  run: () => void | Promise<void>
}

export let paletteEl: HTMLElement | null = null
export let paletteScrim: HTMLElement | null = null
export let paletteInputEl: HTMLInputElement | null = null
export let paletteListEl: HTMLElement | null = null
export let paletteItems: PaletteItem[] = []
export let paletteIndex = 0
export let palettePreviousFocus: HTMLElement | null = null

export function askPrivacy(title: string, body: string, agree: () => void) {
  openSheet((panel) => {
    panel.append(
      el('h2', {}, title),
      el('p', { class: 'hint', style: { margin: '8px 0 14px' } }, body),
      el('button', { class: 'btn wide mb8', type: 'button', onclick: () => { popSheet(); agree() } }, 'Agree and turn on'),
      el('button', { class: 'btn small', type: 'button', onclick: () => popSheet() }, 'Not now'),
    )
  })
}

export let sheetParts: { scrim: HTMLElement; panel: HTMLElement } | null = null
export let sheetPreviousFocus: HTMLElement | null = null
export let openPersonId: string | null = null
export let openPeopleSheet = false
export let settingsName: HTMLInputElement | null = null
export let settingsPhone: HTMLInputElement | null = null
export let settingsNote: HTMLInputElement | null = null
export let sheetCleanup: (() => void) | null = null
export type SheetLayer = {
  scrim: HTMLElement
  panel: HTMLElement
  cleanup: (() => void) | null
  previousFocus: HTMLElement | null
  view: AppView
  person: string | null
  people: boolean
  name: HTMLInputElement | null
  phone: HTMLInputElement | null
  note: HTMLInputElement | null
}
export let sheetStack: SheetLayer[] = []

// One history sentinel covers the current sheet or palette. Closing from the
// UI walks back over it; the hardware back button pops it and closes the
// overlay without navigating away from Orbit.
export let overlayHistory = false
// A UI close walks back over the sentinel asynchronously. If another overlay
// opens in that gap, its own push would be the entry that back() removes; this
// counter lets the pop restore a sentinel for the new overlay instead.
export let pendingDrops = 0

export function pushOverlayHistory() {
  if (overlayHistory) return
  try {
    history.pushState({ ...(history.state || {}), orbitOverlay: true }, '')
    overlayHistory = true
  } catch {
    /* history is optional; the overlay still works */
  }
}

export function dropOverlayHistory() {
  if (!overlayHistory) return
  overlayHistory = false
  pendingDrops++
  try {
    history.back()
  } catch {
    pendingDrops = Math.max(0, pendingDrops - 1)
  }
}

// Lazy feature chunks. The first screen never loads these files; each is
// fetched on first use, kept by the service worker and cached in memory. A
// failed load shows a short message and clears the slot, so the next tap retries.
export function setView(v: AppView) {
  activeView = v
}
export function setPersonId(id: string | null) {
  openPersonId = id
}
export function setPeopleSheet(on: boolean) {
  openPeopleSheet = on
}
export function setSettingsField(which: 'name' | 'phone' | 'note', input: HTMLInputElement | null) {
  if (which === 'name') settingsName = input
  else if (which === 'phone') settingsPhone = input
  else settingsNote = input
}
export function setSheetCleanup(fn: (() => void) | null) {
  sheetCleanup = fn
}
export function resetCheckupSent() {
  checkupSent = 0
}
const lazyError = () => toast('Could not load. Try again.', 2600)
const cssSlots: Record<string, Promise<void>> = {}
function loadCss(file: string): Promise<void> {
  const existing = cssSlots[file] as Promise<void> | undefined
  if (existing) return existing
  const p = new Promise<void>((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    const ver = document.querySelector('link[href*="styles.css"]')?.getAttribute('href')?.replace(/^.*styles\.css/, '') || ''
    link.href = '/' + file + ver
    link.onload = link.onerror = () => resolve()
    document.head.append(link)
  })
  cssSlots[file] = p
  return p
}
const loadFeatureCss = () => loadCss('features.css')
const loadChatCss = () => loadCss('chat.css')

// Shell assets (icon sprite, prompt decks, empty-state art) are a lazy chunk.
const loadShell = lazyLoader(() => import('./shell'), lazyError)
let shellReady: Promise<void> | null = null
let shellApplied = false
function applyShell(data: { icons?: string; decks?: { sparks?: Spark[]; dares?: string[] }; art?: string }) {
  if (shellApplied) return
  shellApplied = true
  if (data.icons) {
    const host = document.createElement('div')
    host.innerHTML = data.icons
    for (const node of Array.from(host.childNodes)) document.body.append(node)
  }
  const decks = data.decks || {}
  SPARKS.splice(0, SPARKS.length, ...(decks.sparks || []))
  DARES.splice(0, DARES.length, ...(decks.dares || []))
  EMPTY_ORBIT = data.art || ''
  refreshCards()
}
function ensureShell(): Promise<void> {
  if (!shellReady) {
    shellReady = loadShell()
      .then((m) => applyShell(m.SHELL))
      .catch((e) => {
        shellReady = null
        throw e
      })
  }
  return shellReady
}
const chunkLoad = <T>(load: () => Promise<T>) => () => loadFeatureCss().then(load)
const loadPeople = lazyLoader(() => import('./features/people'), lazyError)
const loadMoments = lazyLoader(chunkLoad(() => import('./features/moments')), lazyError)
const loadPlay = lazyLoader(
  () => Promise.all([loadFeatureCss(), ensureShell()]).then(() => import('./features/play')),
  lazyError,
)
const loadSettings = lazyLoader(chunkLoad(() => import('./features/settings')), lazyError)
const loadAdmin = lazyLoader(chunkLoad(() => import('./features/admin')), lazyError)

const loadGate = lazyLoader(chunkLoad(() => import('./features/gate')), lazyError)
const loadShare = lazyLoader(chunkLoad(() => import('./features/share')), lazyError)
const loadLocate = lazyLoader(chunkLoad(() => import('./features/locate')), lazyError)
const loadPalette = lazyLoader(chunkLoad(() => import('./features/palette')), lazyError)
const loadMedia = lazyLoader(chunkLoad(() => import('./features/media')), lazyError)

// After the first usable screen, load the lazy CSS, shell data and common
// chunks during idle time so the first switch is fast. A launch measured
// before this work does not pay for it.
let idleStarted = false
let idleKicked = false
function kickIdle() {
  if (idleKicked) return
  idleKicked = true
  // Warm People first (small CSS + chunk), then the rest a moment later so
  // the first switch is fast without competing with the current interaction.
  void import('./features/people').catch(() => undefined)
  setTimeout(() => {
    void loadChatCss()
    void loadFeatureCss()
    void ensureShell()
      .then(() => import('./features/play'))
      .catch(() => undefined)
  }, 150)
}
function scheduleIdle() {
  if (idleStarted) return
  idleStarted = true
  // Warm common chunks after first input or after a short idle, never before
  // the first usable screen has been measured.
  const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'input', 'focusin', 'click', 'change']
  for (const name of events) window.addEventListener(name, kickIdle, { once: true, passive: true })
  setTimeout(kickIdle, 700)
}

export function openSignInKeySheet(...args: any[]): any {
  return loadGate().then((m: any) => m.openSignInKeySheet(...args)).catch(() => undefined)
}
export function renderGate(...args: any[]): any {
  return loadGate().then((m: any) => m.renderGate(...args)).catch(() => undefined)
}
export function renderRejoinGate(...args: any[]): any {
  return loadGate().then((m: any) => m.renderRejoinGate(...args)).catch(() => undefined)
}
export function openShared(...args: any[]): any {
  return loadShare().then((m: any) => m.openShared(...args)).catch(() => undefined)
}
export function openLocate(...args: any[]): any {
  return loadLocate().then((m: any) => m.openLocate(...args)).catch(() => undefined)
}
export function closeEmoji(...args: any[]): any {
  return loadPalette().then((m: any) => m.closeEmoji(...args)).catch(() => undefined)
}
export function closePalette(...args: any[]): any {
  return loadPalette().then((m: any) => m.closePalette(...args)).catch(() => undefined)
}
export function jumpToPaletteMessage(...args: any[]): any {
  return loadPalette().then((m: any) => m.jumpToPaletteMessage(...args)).catch(() => undefined)
}
export function openEmojiTray(...args: any[]): any {
  return loadPalette().then((m: any) => m.openEmojiTray(...args)).catch(() => undefined)
}
export function openPalette(...args: any[]): any {
  return loadPalette().then((m: any) => m.openPalette(...args)).catch(() => undefined)
}
export function openTone(...args: any[]): any {
  return loadPalette().then((m: any) => m.openTone(...args)).catch(() => undefined)
}
export function closeLightbox(...args: any[]): any {
  return loadMedia().then((m: any) => m.closeLightbox(...args)).catch(() => undefined)
}
export function openLightbox(...args: any[]): any {
  return loadMedia().then((m: any) => m.openLightbox(...args)).catch(() => undefined)
}
export function toggleRecord(...args: any[]): any {
  return loadMedia().then((m: any) => m.toggleRecord(...args)).catch(() => undefined)
}
export function setCore_activeView(v: any) {
  activeView = v
}
export function setCore_emojiAnchor(v: any) {
  emojiAnchor = v
}
export function setCore_emojiDismiss(v: any) {
  emojiDismiss = v
}
export function setCore_emojiTrayEl(v: any) {
  emojiTrayEl = v
}
export function setCore_jumpHit(v: any) {
  jumpHit = v
}
export function setCore_jumpHitTimer(v: any) {
  jumpHitTimer = v
}
export function setCore_lightboxAppWasInert(v: any) {
  lightboxAppWasInert = v
}
export function setCore_lightboxEl(v: any) {
  lightboxEl = v
}
export function setCore_lightboxEscape(v: any) {
  lightboxEscape = v
}
export function setCore_lightboxPreviousFocus(v: any) {
  lightboxPreviousFocus = v
}
export function setCore_menuEl(v: any) {
  menuEl = v
}
export function setCore_navEl(v: any) {
  navEl = v
}
export function setCore_offlineEl(v: any) {
  offlineEl = v
}
export function setCore_paletteEl(v: any) {
  paletteEl = v
}
export function setCore_paletteIndex(v: any) {
  paletteIndex = v
}
export function setCore_paletteInputEl(v: any) {
  paletteInputEl = v
}
export function setCore_paletteItems(v: any) {
  paletteItems = v
}
export function setCore_paletteListEl(v: any) {
  paletteListEl = v
}
export function setCore_palettePreviousFocus(v: any) {
  palettePreviousFocus = v
}
export function setCore_paletteScrim(v: any) {
  paletteScrim = v
}
export function setCore_recCancelled(v: any) {
  recCancelled = v
}
export function setCore_recChunks(v: any) {
  recChunks = v
}
export function setCore_recStart(v: any) {
  recStart = v
}
export function setCore_recStrip(v: any) {
  recStrip = v
}
export function setCore_recTimer(v: any) {
  recTimer = v
}
export function setCore_recorder(v: any) {
  recorder = v
}
export function setCore_sendErrorCleanup(v: any) {
  sendErrorCleanup = v
}
export function setCore_sendErrorEl(v: any) {
  sendErrorEl = v
}
export function setCore_sendErrorTextEl(v: any) {
  sendErrorTextEl = v
}
export function setCore_sendRetry(v: any) {
  sendRetry = v
}
export function setCore_sendRetryBtn(v: any) {
  sendRetryBtn = v
}
export function setCore_sheetCleanup(v: any) {
  sheetCleanup = v
}
export function setCore_updateEl(v: any) {
  updateEl = v
}
export function setCore_wakeLock(v: any) {
  wakeLock = v
}

function runPart<T>(load: () => Promise<T>, run: (mod: T) => void): void {
  void load().then(run).catch(() => {})
}
export function openPerson(m: Me, replace = false): void {
  runPart(loadPeople, (x) => x.openPerson(m, replace))
}
export function openRemoveMember(m: Me): void {
  runPart(loadPeople, (x) => x.openRemoveMember(m))
}
export function releaseReserved(r: Reserved): void {
  runPart(loadPeople, (x) => x.releaseReserved(r))
}
export function openRejoinLink(r: Reserved): void {
  runPart(loadPeople, (x) => x.openRejoinLink(r))
}
export function openPeople(invite = false, replace = false): void {
  runPart(loadPeople, (x) => x.openPeople(invite, replace))
}
export function openMoments(): void {
  runPart(loadMoments, (x) => x.openMoments())
}
export function openPlay(): void {
  runPart(loadPlay, (x) => x.openPlay())
}
export function openInstall(): void {
  runPart(loadSettings, (x) => x.openInstall())
}
export function openPrivacyNote(): void {
  runPart(loadSettings, (x) => x.openPrivacyNote())
}
export function openSettings(): void {
  runPart(loadSettings, (x) => x.openSettings())
}
export function openWidget(): void {
  runPart(loadSettings, (x) => x.openWidget())
}
export function openCheckup(): void {
  runPart(loadAdmin, (x) => x.openCheckup())
}
export function openSelfCheck(): void {
  runPart(loadAdmin, (x) => x.openSelfCheck())
}
export function openDevices(): void {
  runPart(loadAdmin, (x) => x.openDevices())
}
export function openAdmin(): void {
  runPart(loadAdmin, (x) => x.openAdmin())
}


export function paintNav() {
  if (!navEl) return
  navEl.querySelectorAll<HTMLElement>('.nav-btn').forEach((btn) => {
    const on = btn.dataset.view === activeView
    btn.classList.toggle('on', on)
    if (on) btn.setAttribute('aria-current', 'page')
    else btn.removeAttribute('aria-current')
  })
}

export function goView(view: AppView) {
  closePalette()
  closeEmoji()
  closeMenu()
  if (lightboxEl) closeLightbox()
  if (view === 'chat') {
    if (sheetParts) closeSheet()
    activeView = 'chat'
    paintNav()
    scrollToBottom(false)
    return
  }
  if (activeView === view && sheetParts && !sheetStack.length) return
  if (sheetParts) closeSheet(false, false, true)
  if (view === 'people') openPeople()
  else if (view === 'moments') openMoments()
  else if (view === 'play') openPlay()
  else openSettings()
}

export function closeOverlayFromBack() {
  if (!overlayHistory) return
  if (sheetParts && overlayBack(true, sheetStack.length) === 'parent') {
    popSheet()
    overlayHistory = false
    pushOverlayHistory()
    return
  }
  overlayHistory = false
  if (lightboxEl) {
    closeLightbox(true)
    if (sheetParts || paletteEl) pushOverlayHistory()
    return
  }
  if (menuEl) return closeMenu(true)
  if (emojiTrayEl) return closeEmoji(false, true)
  if (paletteEl) return closePalette(true, true)
  if (sheetParts) closeSheet(true, true)
}

export function onOverlayPop() {
  if (pendingDrops > 0) {
    pendingDrops--
    if (overlayHistory) {
      // The new overlay is in front now; give it a fresh sentinel so the next
      // hardware back closes it rather than leaving Orbit.
      try {
        history.pushState({ ...(history.state || {}), orbitOverlay: true }, '')
      } catch {
        overlayHistory = false
      }
    }
    return
  }
  closeOverlayFromBack()
}

export function setInert(on: boolean) {
  document.getElementById('app')?.toggleAttribute('inert', on)
  navEl?.toggleAttribute('inert', on)
}

export function sheetFocusables(panel: HTMLElement): HTMLElement[] {
  const selector =
    'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
  return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter((node) => node.getClientRects().length > 0)
}

export function resetSheet() {
  sheetCleanup = null
  openPersonId = null
  openPeopleSheet = false
  settingsName = null
  settingsPhone = null
  settingsNote = null
}

export function dropSheetLayer(layer: { scrim: HTMLElement; panel: HTMLElement; cleanup: (() => void) | null }) {
  layer.cleanup?.()
  layer.scrim.remove()
  layer.panel.remove()
}

export function removeCurrentSheet() {
  if (!sheetParts) return
  dropSheetLayer({ ...sheetParts, cleanup: sheetCleanup })
  sheetParts = null
  resetSheet()
}

export function hideCurrentSheet() {
  if (!sheetParts) return
  sheetStack.push({
    ...sheetParts,
    cleanup: sheetCleanup,
    previousFocus: sheetPreviousFocus,
    view: activeView,
    person: openPersonId,
    people: openPeopleSheet,
    name: settingsName,
    phone: settingsPhone,
    note: settingsNote,
  })
  sheetParts.scrim.hidden = true
  sheetParts.panel.hidden = true
  sheetParts = null
  resetSheet()
}

export function popSheet() {
  removeCurrentSheet()
  const layer = sheetStack.pop()
  if (!layer) {
    activeView = 'chat'
    paintNav()
    return
  }
  layer.scrim.hidden = false
  layer.panel.hidden = false
  sheetParts = { scrim: layer.scrim, panel: layer.panel }
  sheetCleanup = layer.cleanup
  sheetPreviousFocus = layer.previousFocus
  activeView = layer.view
  openPersonId = layer.person
  openPeopleSheet = layer.people
  settingsName = layer.name
  settingsPhone = layer.phone
  settingsNote = layer.note
  paintNav()
  layer.panel.querySelector<HTMLElement>('.close')?.focus({ preventScroll: true })
}

export function closeSheet(restoreFocus = true, fromHistory = false, keepHistory = false) {
  const previous = sheetPreviousFocus
  sheetPreviousFocus = null
  removeCurrentSheet()
  while (sheetStack.length) dropSheetLayer(sheetStack.pop()!)
  setInert(false)
  activeView = 'chat'
  paintNav()
  if (restoreFocus && previous?.isConnected) previous.focus({ preventScroll: true })
  if (!fromHistory && !keepHistory) dropOverlayHistory()
}

export function wireSheetDrag(handle: HTMLElement, panel: HTMLElement, scrim: HTMLElement) {
  let startY = 0
  let startT = 0
  let dy = 0
  let active = false

  handle.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return
    active = true
    startY = ev.clientY
    startT = performance.now()
    dy = 0
    panel.classList.remove('settling')
    panel.classList.add('dragging')
    try {
      handle.setPointerCapture(ev.pointerId)
    } catch {
      /* synthetic pointers may not be capturable */
    }
    ev.preventDefault()
  })

  handle.addEventListener('pointermove', (ev: PointerEvent) => {
    if (!active) return
    dy = Math.max(0, ev.clientY - startY)
    panel.style.transform = `translate(-50%, ${dy}px)`
    scrim.style.opacity = String(Math.max(0.3, 1 - dy / 360))
  })

  const finish = () => {
    if (!active) return
    active = false
    const speed = dy / Math.max(1, performance.now() - startT)
    panel.classList.remove('dragging')
    panel.classList.add('settling')
    if (dy > 96 || (dy > 28 && speed > 0.55)) {
      panel.style.transform = 'translate(-50%, 110%)'
      panel.style.opacity = '0'
      scrim.style.opacity = '0'
      window.setTimeout(() => closeSheet(), 190)
      return
    }
    panel.style.transform = 'translate(-50%, 0)'
    panel.style.opacity = '1'
    scrim.style.opacity = ''
    window.setTimeout(() => {
      panel.style.transform = ''
      panel.style.opacity = ''
      panel.classList.remove('settling')
    }, 220)
  }

  handle.addEventListener('pointerup', finish)
  handle.addEventListener('pointercancel', finish)
}

export function openSheet(render: (panel: HTMLElement) => void, { replace = false }: { replace?: boolean } = {}) {
  const hadSheet = !!sheetParts
  const prior = hadSheet
    ? sheetPreviousFocus
    : document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null
  if (hadSheet) {
    if (replace) removeCurrentSheet()
    else hideCurrentSheet()
  }
  sheetPreviousFocus = prior?.isConnected ? prior : null

  const scrim = el('div', { class: 'scrim', onclick: () => closeSheet() })
  const panel = el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' })
  const handle = el('div', { class: 'sheet-handle', title: 'Drag down to close' })
  panel.append(handle)
  panel.append(
    el('button', { class: 'close', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => closeSheet() }, '✕'),
  )
  render(panel)
  document.body.append(scrim, panel)
  sheetParts = { scrim, panel }
  pushOverlayHistory()
  paintNav()
  wireSheetDrag(handle, panel, scrim)

  const title = panel.querySelector('h2')
  if (title) {
    title.id = 'sheet-title'
    panel.setAttribute('aria-labelledby', 'sheet-title')
  } else {
    panel.setAttribute('aria-label', 'Orbit dialog')
  }

  panel.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab') return
    const items = sheetFocusables(panel)
    if (!items.length) {
      ev.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (ev.shiftKey && (active === first || !panel.contains(active))) {
      ev.preventDefault()
      last.focus()
    } else if (!ev.shiftKey && (active === last || !panel.contains(active))) {
      ev.preventDefault()
      first.focus()
    }
  })

  // The page and bottom bar behind the sheet are inert and the dialog owns the
  // tab loop, so aria-modal is backed by real behaviour, and closing returns to
  // the trigger.
  setInert(true)
  panel.querySelector<HTMLElement>('.close')?.focus({ preventScroll: true })
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true
  )
}

export function isDesktopShell(): boolean {
  // The Windows shell marks its WebView URL; it has no address bar and no
  // browser install prompt, so it must behave like an installed app. Keep the
  // marker in sessionStorage: internal links such as Orbit Now drop the query.
  if (new URLSearchParams(location.search).get('app') === 'desktop') {
    try {
      sessionStorage.setItem(LS.desktopShell, '1')
    } catch {
      /* the query still marks this page */
    }
    return true
  }
  try {
    return sessionStorage.getItem(LS.desktopShell) === '1'
  } catch {
    return false
  }
}

export function isInstalledApp(): boolean {
  return isStandalone() || isDesktopShell()
}

export function copyText(text: string, kind: 'link' | 'code' | 'invite' | 'key' = 'link') {
  const words = { link: ['Link', 'link'], code: ['Invite code', 'code'], invite: ['Invite', 'invite'], key: ['Sign-in key', 'key'] }[kind]
  const done = `${words[0]} copied`
  const fail = `Copy the ${words[1]} above.`
  const fallback = () => {
    const active = document.activeElement as HTMLElement | null
    const ta = el('textarea', { value: text })
    ta.readOnly = true
    ta.style.cssText = 'position:fixed;left:-9999px'
    document.body.append(ta)
    ta.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    ta.remove()
    if (active && active.isConnected) active.focus({ preventScroll: true })
    toast(copied ? done : fail)
  }
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback)
  else fallback()
}

export function installFallback(kind: 'ios' | 'android' | 'desktop'): HTMLElement {
  const box = el('div', { class: 'install-fallback' })
  let title = 'On this browser'
  let subtitle = 'Use the address bar.'
  let first = 'Address bar'
  let second = 'Install Orbit'
  let note = 'Safari: File → Dock.'
  if (kind === 'ios') {
    title = 'On iPhone/iPad'
    subtitle = 'Safari share sheet.'
    first = 'Tap Share'
    second = 'Add to Home Screen'
    note = 'Use Safari first.'
  } else if (kind === 'android') {
    title = 'On Android'
    subtitle = 'Chrome: menu, Install.'
    first = 'Open menu'
    second = 'Install app'
    note = 'Chrome: Add to Home.'
  }
  box.append(
    el(
      'div',
      { class: 'install-device' },
      el('span', { class: 'install-device-ic', html: ICON.install }),
      el('div', {}, el('b', {}, title), el('span', {}, subtitle)),
    ),
    el(
      'div',
      { class: 'install-chips' },
      el('span', { class: 'install-chip' }, el('span', { class: 'chip-ic', html: kind === 'ios' ? ICON.share : ICON.install }), first),
      el('span', { class: 'install-chip' }, el('span', { class: 'chip-ic', html: ICON.plus }), second),
    ),
    el('p', { class: 'hint install-note' }, note),
  )
  return box
}

export type DeviceSession = {
  id: string
  label: string
  client: string
  createdAt: number
  lastSeenAt: number
  current: boolean
}

/* ------------------------------------------------------------------ */
/* device checkup cards                                               */
/* ------------------------------------------------------------------ */

export const checkupPerm: Record<string, string> = { granted: 'Allowed', denied: 'Blocked', default: 'Ask', unsupported: 'Not supported' }
export const NOREAD = 'Not readable'

// Read only what a web app can read on this browser. Missing fields stay null
// and the card shows "Not readable" instead of guessing.
export async function readDevice(): Promise<Checkup> {
  const nav = navigator as any
  let bat: number | null = null
  let chg: boolean | null = null
  let free: number | null = null
  try {
    const b = await nav.getBattery?.()
    bat = Math.round(b.level * 100)
    chg = !!b.charging
  } catch { /* not readable */ }
  try {
    const e = await navigator.storage?.estimate?.()
    if (e?.quota && e?.usage != null) free = Math.max(0, Math.round(e.quota - e.usage))
  } catch { /* not readable */ }
  const c = nav.connection || {}
  return {
    bat, chg, free,
    net: String(c.effectiveType || c.type || '').slice(0, 12) || null,
    ver: S.config.version || null,
    perm: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
    at: Date.now(),
  }
}

export let checkupSent = 0

// Sharing is opt-in per device. The server copy refreshes at launch and at most
// once an hour, and DELETE clears it the moment sharing is turned off.
export async function reportCheckup(): Promise<void> {
  if (!checkupOn() || !S.token || Date.now() - checkupSent < 3600000) return
  checkupSent = Date.now()
  try { await api('/api/checkup', { method: 'POST', body: await readDevice() }) } catch { /* retry next launch */ }
}

export function checkupCard(name: string, d: Checkup | null): HTMLElement {
  const main = el('div', { class: 'device-main' }, el('b', {}, name))
  if (!d) main.append(el('span', {}, 'Not shared.'))
  else {
    const free = d.free == null ? NOREAD : (d.free / 1073741824).toFixed(1) + ' GB free'
    const net = d.net ? (d.net === 'slow-2g' ? 'Slow' : d.net.toUpperCase()) : NOREAD
    const lines = [
      `Battery: ${d.bat == null ? NOREAD : d.bat + '%' + (d.chg ? ' · charging' : '')}`,
      `Storage free: ${free}`,
      `Connection: ${net}`,
      `App version: ${d.ver || NOREAD}`,
      `Alerts: ${(d.perm && checkupPerm[d.perm]) || NOREAD}`,
      `Last seen: ${d.at ? seenText(d.at) : 'Not reported'}`,
    ]
    main.append(...lines.map((t) => el('span', {}, t)))
  }
  return el('div', { class: 'device-row' }, main)
}

/* ------------------------------------------------------------------ */
/* realtime                                                           */
/* ------------------------------------------------------------------ */

export const rank = (s: string) => (s === 'here' ? 3 : s === 'idle' ? 2 : 1)
let liveMod: any = null
let liveStarted = false
let liveKicked = false
const loadLive = lazyLoader(chunkLoad(() => import('./features/live')), lazyError)
function kickLive() {
  if (liveKicked || !liveStarted) return
  liveKicked = true
  void runLive('start')
}
function runLive(method: string, ...args: any[]): any {
  if (liveMod) return (liveMod.live as any)[method](...args)
  if (method === 'broadcast' || method === 'stop') return
  return loadLive()
    .then((m: any) => {
      liveMod = m
      return (m.live as any)[method](...args)
    })
    .catch(() => undefined)
}
export const live = {
  start() {
    if (liveStarted) return
    liveStarted = true
    // Connect realtime after the first usable screen, or sooner on first touch.
    setTimeout(kickLive, 1200)
    window.addEventListener('pointerdown', kickLive, { once: true, passive: true })
    window.addEventListener('keydown', kickLive, { once: true })
  },
  stop() {
    liveStarted = false
    void runLive('stop')
  },
  wake(slept: boolean) {
    void runLive('wake', slept)
  },
  broadcast(kind: string, data?: any) {
    void runLive('broadcast', kind, data)
  },
}

export function startLive() {
  live.start()
}

export function closeLive() {
  live.stop()
}

export let lastInteraction = Date.now()
for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
  document.addEventListener(
    ev,
    () => {
      lastInteraction = Date.now()
    },
    { passive: true },
  )
}

export async function refreshMembers() {
  const token = S.token
  try {
    const res = await api<{ me: Me; circle: Circle; members: Me[]; reserved?: Reserved[] }>('/api/me')
    if (token !== S.token) return
    S.me = res.me
    S.circle = res.circle
    applyAtmo()
    S.members = res.members
    if (Array.isArray(res.reserved)) S.reserved = res.reserved
    learnReads()
    refreshOrbit()
    paintWhere()
    updateReceipts()
  } catch {
    /* ignore */
  }
}

export async function refreshMoments() {
  const token = S.token
  try {
    const res = await api<{ moments: Moment[] }>('/api/moments')
    if (token !== S.token) return
    S.moments = res.moments
    refreshCards()
    writeSnapshot()
  } catch {
    /* ignore */
  }
}

export let typingTimer = 0

export function renderTyping() {
  if (!typingEl) return
  const now = Date.now()
  const who: string[] = []
  for (const [id, at] of S.typing) {
    if (now - at > 4200) S.typing.delete(id)
    else {
      const m = memberOf(id)
      if (m) who.push(m.name.split(' ')[0])
    }
  }
  typingEl.innerHTML = ''
  if (who.length === 0) return
  typingEl.append(
    el('span', { class: 'dots' }, el('i', {}), el('i', {}), el('i', {})),
    el('span', {}, who.length === 1 ? `${who[0]} is typing` : `${who.slice(0, 2).join(' and ')} are typing`),
  )
  clearTimeout(typingTimer)
  typingTimer = window.setTimeout(renderTyping, 2200)
}

/* ------------------------------------------------------------------ */
/* scroll + read                                                      */
/* ------------------------------------------------------------------ */

export function nearBottom(): boolean {
  if (!stageEl) return true
  return stageEl.scrollHeight - stageEl.scrollTop - stageEl.clientHeight < 140
}

export function scrollToBottom(smooth: boolean) {
  if (!stageEl) return
  S.awayNew = 0
  if (streamItems.length && streamEnd !== streamItems.length - 1) paintStreamEnd(false)
  stageEl.scrollTo({ top: stageEl.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  if (jumpBtnEl) jumpBtnEl.hidden = true
  updateJumpLatest()
  nextFrame(() => {
    updateScrollRail()
    updateJumpLatest()
  })
}

/** A slim, draggable scroll cue replaces the native rail so showing position
 * never steals width from the centered conversation. */
export function updateScrollRail() {
  if (!scrollRailEl || !scrollThumbEl || !stageEl) return
  const trackSpace = stageEl.clientHeight - 8
  const overflow = stageEl.scrollHeight - stageEl.clientHeight
  if (trackSpace < 24 || overflow < 4) {
    if (railCache.on) scrollRailEl.classList.remove('on')
    railCache.on = false
    return
  }
  const thumbHeight = Math.max(22, Math.round((trackSpace * stageEl.clientHeight) / stageEl.scrollHeight))
  const travel = Math.max(0, trackSpace - thumbHeight)
  const progress = Math.min(1, Math.max(0, stageEl.scrollTop / overflow))
  const top = `${stageEl.offsetTop + 4}px`
  const height = `${trackSpace}px`
  const thumb = `${thumbHeight}px`
  const transform = `translateY(${Math.round(progress * travel)}px)`
  // These values only change on resize, not on every scrolled frame. Avoid
  // making the browser recalculate style for three identical writes per pixel.
  if (railCache.top !== top) {
    scrollRailEl.style.top = top
    railCache.top = top
  }
  if (railCache.height !== height) {
    scrollRailEl.style.height = height
    railCache.height = height
  }
  if (railCache.thumb !== thumb) {
    scrollThumbEl.style.height = thumb
    railCache.thumb = thumb
  }
  if (railCache.transform !== transform) {
    scrollThumbEl.style.transform = transform
    railCache.transform = transform
  }
  if (!railCache.on) {
    scrollRailEl.classList.add('on')
    railCache.on = true
  }
}

export let railCache = { top: '', height: '', thumb: '', transform: '', on: false }

export async function loadOlderPage() {
  if (!stageEl || !S.circle || S.loadingOlder || !S.hasMore || S.messages.length === 0) return
  const first = S.messages.find((m) => m.seq < 1e15)
  if (!first) return
  const token = S.token
  S.loadingOlder = true
  updateOlderButton()
  try {
    const res = await api<{ messages: Msg[] }>(`/api/messages?before=${first.seq}&limit=40`)
    // A sign-out or circle switch while the page was in flight must not put
    // the old circle's messages into the new transcript.
    if (token !== S.token) return
    // The reader may have scrolled away while this page was in flight, so the
    // anchor has to be whatever is on screen now, not what was on screen when
    // the request started. Capture it before hiding the earlier button, since
    // that button sits above the stream and its removal must not move the row.
    const aboveStream = stageEl.scrollTop < streamTopOffset() - 1
    const stick = nearBottom()
    const anchor = stick || aboveStream ? null : captureStreamAnchor()
    if (res.messages.length < 40) S.hasMore = false
    S.loadingOlder = false
    updateOlderButton()
    if (res.messages.length) {
      prependHistory(res.messages)
      syncStreamItems()
      const idx = anchor ? streamItems.findIndex((item) => item.key === anchor.key) : -1
      if (stick) {
        paintStreamEnd(true)
      } else if (aboveStream) {
        // The stream is below the fold: show the new oldest page at its top
        // without moving the reader's cards.
        const visible = visibleStreamRange()
        paintStreamWindow(visible.start, visible.end, { anchor: null })
      } else if (idx >= 0) {
        const range = rangeAroundAnchor(anchor!, idx)
        paintStreamWindow(range.start, range.end, { anchor })
      } else {
        layoutStreamPads()
        restoreStreamAnchor(anchor)
      }
    } else if (anchor) {
      restoreStreamAnchor(anchor)
    }
  } catch {
    /* ignore */
  } finally {
    if (token === S.token) S.loadingOlder = false
    updateOlderButton()
  }
  queueStreamWindow()
}

export let scrollFrame = 0

export function scrollTick() {
  if (!stageEl) return
  const near = nearBottom()
  updateScrollRail()
  if (near) {
    S.awayNew = 0
    if (S.unread) {
      S.unread = 0
      updateBadge()
    }
  }
  updateJumpLatest()
  // This is already inside a frame, so update the window directly instead of
  // scheduling a second rAF. Scrolling now performs one small batch of work
  // per frame even when the browser fires several scroll events.
  updateStreamWindow()
  const range = visibleStreamRange()
  if (range.start <= 0 && stageEl.scrollTop >= streamTopOffset() - 8) void loadOlderPage()
  if (near) queueRead()
}

export function onScroll() {
  if (scrollFrame) return
  const run = () => {
    scrollFrame = 0
    scrollTick()
  }
  // rAF pauses in a hidden tab; a timer keeps a scroll position that changed
  // in the background (or after a programmatic jump) in sync.
  scrollFrame = document.hidden ? window.setTimeout(run, 16) : requestAnimationFrame(run)
}

export function queueRead() {
  const real = S.messages.filter((m) => m.seq < 1e15)
  const top = (real.length && real[real.length - 1].seq) || 0
  if (top <= (S.me?.lastReadSeq || 0) || top <= S.lastReadSent) return
  const target = top
  const token = S.token
  S.lastReadSent = target
  setTimeout(async () => {
    if (token !== S.token) return
    try {
      await api('/api/read', { body: { seq: target } })
      if (token !== S.token) return
      if (S.me) S.me.lastReadSeq = Math.max(S.me.lastReadSeq, target)
    } catch {
      // Release the marker so a later message can retry the receipt instead of
      // leaving it stale for good.
      if (token === S.token && S.lastReadSent === target) S.lastReadSent = 0
    }
  }, 900)
}

export function updateJumpLatest() {
  if (!jumpBtnEl || !stageEl) return
  const max = stageEl.scrollHeight - stageEl.clientHeight
  const away = max > 60 && stageEl.scrollTop < max - 90
  if (jumpBtnEl.hidden !== !away) jumpBtnEl.hidden = !away
  if (!away) return
  const label = jumpBtnEl.querySelector('.jl-text')
  const text = S.awayNew > 0 ? `${S.awayNew} new message${S.awayNew === 1 ? '' : 's'}` : 'Jump to latest'
  if (label && label.textContent !== text) label.textContent = text
  if (jumpBtnEl.getAttribute('aria-label') !== text) jumpBtnEl.setAttribute('aria-label', text)
  jumpBtnEl.classList.toggle('has-new', S.awayNew > 0)
}

export function updateBadge() {
  const { count: n, title } = badgePlan(S.unread)
  document.title = title
  const nav = navigator as any
  try {
    Promise.resolve(n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.()).catch(() => undefined)
  } catch {
    /* the Badging API is optional */
  }
}

/* ------------------------------------------------------------------ */
/* iPhone keyboard                                                    */
/* ------------------------------------------------------------------ */

/* iOS Safari leaves the layout viewport at full height under the keyboard, so a
   bottom-pinned composer ends up behind it. Track the visual viewport, but only
   while a keyboard genuinely covers the page: desktop and Android resize their
   layout viewport, so the inset stays near zero and nothing moves there. */
export let keyboardOpen = false

export function syncVisualViewport() {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement
  // Pinch-zoom also shrinks the visual viewport; that is not a keyboard.
  const zoomed = Math.abs(vv.scale - 1) > 0.01
  // A toolbar or home-indicator inset is ~44-60px; a keyboard is 260px or more.
  const open = !zoomed && window.innerHeight - vv.height > 80
  // Read the reading position before the shell shrinks under it.
  const wasAtBottom = stageEl ? nearBottom() : true
  if (open) {
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`)
    root.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`)
    root.dataset.keyboard = '1'
  } else {
    root.removeAttribute('data-keyboard')
    root.style.removeProperty('--vvh')
    root.style.removeProperty('--vvt')
  }
  if (open !== keyboardOpen) {
    keyboardOpen = open
    // Only follow to the newest message if that is where they already were.
    if (open && stageEl && wasAtBottom) scrollToBottom(false)
  }
  const toastHost = $('#toasts')
  if (toastHost) placeToasts(toastHost)
}

// Momentum scrolling fires these faster than the screen can use: one per frame.
export let viewportFrame = 0
export function queueViewport() {
  if (viewportFrame) return
  viewportFrame = requestAnimationFrame(() => {
    viewportFrame = 0
    syncVisualViewport()
    queueStreamWindow()
  })
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', queueViewport)
  window.visualViewport.addEventListener('scroll', queueViewport)
  // Cheap insurance against a shell left short if a viewport event is missed.
  window.addEventListener('resize', queueViewport)
  document.addEventListener('focusout', () => setTimeout(syncVisualViewport, 80))
  window.addEventListener('orientationchange', () => {
    setTimeout(syncVisualViewport, 250)
    setTimeout(reflowStream, 280)
  })
}

// A width change rewraps every row, so the cached heights no longer describe
// the transcript. Height-only changes (a keyboard) keep the cache.
export let streamWidth = window.innerWidth
window.addEventListener('resize', () => {
  if (Math.abs(window.innerWidth - streamWidth) < 2) return
  streamWidth = window.innerWidth
  clearTimeout(reflowTimer)
  reflowTimer = window.setTimeout(reflowStream, 220)
})

// A tab that was at the newest line should follow it when it returns. A reader
// who was scrolled into history keeps that place and the unread badge until
// they choose to come back to the latest line.
export let resumeAtLatest = true
export let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now()
    writeDraftNow()
    resumeAtLatest = !stageEl || nearBottom()
    return
  }
  const slept = hiddenAt > 0 && Date.now() - hiddenAt > 5000
  hiddenAt = 0
  syncVisualViewport()
  if (S.token && S.circle) live.wake(slept)
  if (!stageEl || resumeAtLatest) {
    S.unread = 0
    updateBadge()
    scrollToBottom(false)
    queueRead()
  } else {
    updateJumpLatest()
  }
})

// On desktop Orbit can stay visible behind another window. Regaining focus is
// the moment the room becomes seen, so clear the badge without moving a reader
// who was scrolled into history.
window.addEventListener('focus', () => {
  // Focus is not the same as reading: only clear the badge when the reader is
  // actually at the newest line. A reader scrolled into history keeps it.
  if (!stageEl || !nearBottom()) return
  if (S.unread) {
    S.unread = 0
    updateBadge()
  }
  if (S.me) queueRead()
})

/* ------------------------------------------------------------------ */
/* push                                                               */
/* ------------------------------------------------------------------ */

export function b64ToBytes(value: string): Uint8Array {
  const s = value.replace(/-/g, '+').replace(/_/g, '/')
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  const raw = atob(s + pad)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export async function enablePush(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    toast('Alerts need app.', 3200)
    return false
  }
  try {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      toast('Alerts blocked.', 3200)
      return false
    }
    const reg = await navigator.serviceWorker.ready
    const existing = await reg.pushManager.getSubscription()
    const sub =
      existing ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64ToBytes(S.config.pushKey!) as BufferSource,
      }))
    await api('/api/push/subscribe', { body: pushBody(sub.toJSON()) })
    toast('Alerts on.')
    return true
  } catch (e) {
    alertFail(e)
    return false
  }
}

export async function savePushPrefs(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || window.Notification?.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) await api('/api/push/subscribe', { body: pushBody(sub.toJSON()) })
  } catch {
          toast('Alerts not saved.', 3200)
  }
}

export async function disablePush(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return true
    await api('/api/push/unsubscribe', { body: { endpoint: sub.endpoint } })
    await sub.unsubscribe()
    toast('Alerts off here.')
    return true
  } catch (e) {
    alertFail(e)
    return false
  }
}

export function dropPush(): void {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return
  // No granted permission means there cannot be a push subscription to drop;
  // reading PushManager in Playwright WebKit can freeze the page. Without a
  // controller the worker is not active for this page yet either.
  if (Notification.permission !== 'granted' || !navigator.serviceWorker.controller) return
  void navigator.serviceWorker.ready
    .then((reg) => reg.pushManager?.getSubscription())
    .then((sub) => sub?.unsubscribe())
    .catch(() => undefined)
}

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return
  try {
    // updateViaCache: never let an HTTP-cached worker keep the app a deploy behind.
    // Whether to take over is the worker's call: it only skips waiting once the
    // whole shell cached, so this must never force it.
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    if (reg.waiting && navigator.serviceWorker.controller) {
      updatePending = true
      if (updateEl) updateEl.hidden = false
    }
  } catch {
    /* service workers are an enhancement */
  }
}

window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault()
  S.canInstall = ev
  // The card may already be on screen with the manual "Get the app" copy.
  refreshCards()
})

window.addEventListener('appinstalled', () => {
  S.canInstall = null
  localStorage.setItem(LS.installSeen, '1')
  document.querySelector('.install-btn')?.remove()
  if (sheetParts) closeSheet()
  refreshCards()
  Sound.play('join')
  toast('Orbit is installed.', 3600)
})

window.addEventListener('offline', () => setOffline(true))
window.addEventListener('online', () => {
  setOffline(false)
  if (S.circle) {
    live.wake(true)
    void flushOutbox()
    const follow = !stageEl || nearBottom()
    void reconcile().then((ok) => {
      if (ok && follow) scrollToBottom(true)
    })
  }
})

/* ------------------------------------------------------------------ */
/* go                                                                 */
/* ------------------------------------------------------------------ */

export let pushSyncTimer = 0
export function queuePushSync() {
  clearTimeout(pushSyncTimer)
  // A focused page normally gets the socket frame. If the socket was between
  // reconnects, the service worker's push is the only copy: pull the newest
  // boot rather than discarding it.
  pushSyncTimer = window.setTimeout(() => {
    if (!S.token) return
    const follow = !stageEl || nearBottom()
    void reconcile().then((ok) => {
      if (ok && follow) scrollToBottom(true)
    })
  }, 250)
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', registerSW)
  let controlled = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first claim only turns a fresh tab into a controlled one. A later
    // change means a newer shell took over an open page, so reload is needed.
    if (!controlled) {
      controlled = true
      return
    }
    updatePending = true
    if (updateEl) updateEl.hidden = false
  })
  navigator.serviceWorker.addEventListener('message', (ev) => {
    if (!ev.data) return
    if (ev.data.type === 'orbit:reply') focusReply()
    else if (ev.data.type === 'orbit:open') focusRoom(typeof ev.data.url === 'string' ? ev.data.url : '')
    else if (ev.data.type === 'push') queuePushSync()
  })
}

// Android's back gesture and the browser back button close the current sheet
// instead of leaving the installed app. The sentinel is pushed only while an
// overlay is open, so a second back still behaves like the platform.
window.addEventListener('popstate', onOverlayPop)

document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'k') {
    ev.preventDefault()
    openPalette()
    return
  }
  if (ev.key === 'Escape') {
    closePalette()
    closeEmoji(true)
    closeSheet()
    closeMenu()
  }
})

window.addEventListener('pagehide', writeDraftNow)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') writeDraftNow()
})

window.setInterval(() => tickMomentLabels(), 30_000)

;(window as any).__orbit = {
  $,
  ACCENTS,
  ApiError,
  CHECKUP_NOTICE,
  DARES,
  EMOJIS,
  ICON,
  KEY_NEED,
  LS,
  PREVIEW_NOTICE,
  S,
  SHARE_CACHE,
  SPARKS,
  STATE_WORD,
  Sound,
  TONES,
  TONE_NOTICE,
  get activeView() {
    return activeView
  },
  api,
  applyAtmo,
  applyFs,
  applyTheme,
  armMenuDismiss,
  askPrivacy,
  atmoDots,
  atmoName,
  autoGrow,
  avatar,
  canShare,
  celebrate,
  checkupCard,
  checkupOn,
  clamp,
  clearLocalData,
  closeMenu,
  closeSheet,
  get composerEl() {
    return composerEl
  },
  copyPhone,
  copyText,
  countDeleted,
  dayLabel,
  deviceLabel,
  disablePush,
  get dockEl() {
    return dockEl
  },
  dropOverlayHistory,
  duration,
  el,
  get emojiAnchor() {
    return emojiAnchor
  },
  get emojiDismiss() {
    return emojiDismiss
  },
  get emojiTrayEl() {
    return emojiTrayEl
  },
  emptyState,
  enablePush,
  errCode,
  errorText,
  excerpt,
  fetchBoot,
  fine,
  flush,
  flushUpload,
  forgetSpark,
  freshPlace,
  hint,
  hydrate,
  ingest,
  installFallback,
  inviteAsk,
  inviteMailtoHref,
  inviteSmsHref,
  isDesktopShell,
  isInstalledApp,
  isWidgetInstalled,
  get jumpHit() {
    return jumpHit
  },
  get jumpHitTimer() {
    return jumpHitTimer
  },
  jumpToPaletteMessage,
  get lastInteraction() {
    return lastInteraction
  },
  get lightboxAppWasInert() {
    return lightboxAppWasInert
  },
  get lightboxEl() {
    return lightboxEl
  },
  get lightboxEscape() {
    return lightboxEscape
  },
  get lightboxPreviousFocus() {
    return lightboxPreviousFocus
  },
  linkify,
  localStorage,
  makeSignInKey,
  mapsHref,
  markAtmo,
  memberOf,
  get menuEl() {
    return menuEl
  },
  get micBtn() {
    return micBtn
  },
  get navEl() {
    return navEl
  },
  newInviteLink,
  nextFrame,
  get offlineEl() {
    return offlineEl
  },
  get offlineNow() {
    return offlineNow
  },
  openAdmin,
  openCheckup,
  openDevices,
  openInstall,
  openLocate,
  openMoments,
  openPalette,
  openPeople,
  get openPeopleSheet() {
    return openPeopleSheet
  },
  openPerson,
  get openPersonId() {
    return openPersonId
  },
  openPlay,
  openSelfCheck,
  openSettings,
  openSheet,
  openWidget,
  optimistic,
  paintWhere,
  get paletteEl() {
    return paletteEl
  },
  get paletteIndex() {
    return paletteIndex
  },
  get paletteInputEl() {
    return paletteInputEl
  },
  get paletteItems() {
    return paletteItems
  },
  get paletteListEl() {
    return paletteListEl
  },
  get palettePreviousFocus() {
    return palettePreviousFocus
  },
  get paletteScrim() {
    return paletteScrim
  },
  phoneValid,
  platformKind,
  pn,
  popSheet,
  presenceClass,
  presenceState,
  presenceWord,
  previewOn,
  pushOverlayHistory,
  rank,
  readDevice,
  rebuildStream,
  get recCancelled() {
    return recCancelled
  },
  get recChunks() {
    return recChunks
  },
  get recStart() {
    return recStart
  },
  get recStrip() {
    return recStrip
  },
  get recTimer() {
    return recTimer
  },
  reconcile,
  get recorder() {
    return recorder
  },
  refreshCards,
  refreshMembers,
  refreshMoments,
  refreshOrbit,
  renderTyping,
  replaceMessageNode,
  reportCheckup,
  resetCheckupSent,
  revealStreamMessage,
  safeFilename,
  saveCircleContacts,
  saveContact,
  saveFile,
  saveMomentToCalendar,
  savePushPrefs,
  scheduleDraft,
  scrollToBottom,
  seenText,
  selfCheckLines,
  sendAsk,
  get sendErrorCleanup() {
    return sendErrorCleanup
  },
  get sendErrorEl() {
    return sendErrorEl
  },
  get sendErrorTextEl() {
    return sendErrorTextEl
  },
  sendMedia,
  get sendRetry() {
    return sendRetry
  },
  get sendRetryBtn() {
    return sendRetryBtn
  },
  sendSpark,
  setCore_activeView,
  setCore_emojiAnchor,
  setCore_emojiDismiss,
  setCore_emojiTrayEl,
  setCore_jumpHit,
  setCore_jumpHitTimer,
  setCore_lightboxAppWasInert,
  setCore_lightboxEl,
  setCore_lightboxEscape,
  setCore_lightboxPreviousFocus,
  setCore_menuEl,
  setCore_navEl,
  setCore_offlineEl,
  setCore_paletteEl,
  setCore_paletteIndex,
  setCore_paletteInputEl,
  setCore_paletteItems,
  setCore_paletteListEl,
  setCore_palettePreviousFocus,
  setCore_paletteScrim,
  setCore_recCancelled,
  setCore_recChunks,
  setCore_recStart,
  setCore_recStrip,
  setCore_recTimer,
  setCore_recorder,
  setCore_sendErrorCleanup,
  setCore_sendErrorEl,
  setCore_sendErrorTextEl,
  setCore_sendRetry,
  setCore_sendRetryBtn,
  setCore_sheetCleanup,
  setCore_updateEl,
  setCore_wakeLock,
  setInert,
  setPeopleSheet,
  setPersonId,
  setSettingsField,
  setSharing,
  setSheetCleanup,
  setState,
  setView,
  get settingsName() {
    return settingsName
  },
  get settingsNote() {
    return settingsNote
  },
  get settingsPhone() {
    return settingsPhone
  },
  shareContact,
  shareFields,
  get sheetCleanup() {
    return sheetCleanup
  },
  get sheetParts() {
    return sheetParts
  },
  shrink,
  signOut,
  smsHref,
  sparkIndexForToday,
  get streamEl() {
    return streamEl
  },
  get streamHeights() {
    return streamHeights
  },
  streamKey,
  switchInput,
  takeCaption,
  telHref,
  get textareaEl() {
    return textareaEl
  },
  toast,
  toastError,
  toggleRecord,
  toneOn,
  untilLabel,
  get updateEl() {
    return updateEl
  },
  updateReceipts,
  upload,
  get wakeLock() {
    return wakeLock
  },
  whenLabel,
  widgetUrl,
  writeSnapshot,
}

installErrorBoundary()
boot().then(
  () => hideBoot(),
  (e) => {
    hideBoot()
    throw e
  },
).then(scheduleIdle, () => undefined)

export {}

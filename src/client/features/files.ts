// Lazy shared helpers for files: contacts, export, calendar.
import type { Me, Moment, Place } from '../app'
const { S, api, el, platformKind, toast } = (window as any).__orbit as typeof import('../app')

export const inviteTokenLink = (token: string): string => `${location.origin}/?invite=${encodeURIComponent(token)}`
export const inviteAsk = (name: string): string => `Join "${name}" on Orbit`
export const inviteSubject = (name: string): string => `Join ${name} on Orbit`
export const inviteSmsHref = (message: string): string | null => {
  const kind = platformKind()
  if (kind === 'desktop') return null
  const sms = kind === 'ios' ? 'sms:&body=' : 'sms:?body='
  return `${sms}${encodeURIComponent(message)}`
}
export const inviteMailtoHref = (name: string, message: string): string =>
  `mailto:?subject=${encodeURIComponent(inviteSubject(name))}&body=${encodeURIComponent(message)}`
export const newInviteLink = async (mode: 'once' | 'day'): Promise<string> => {
  const res = await api<{ token: string }>('/api/invites', { method: 'POST', body: { mode } })
  return inviteTokenLink(res.token)
}
export const mapsHref = (p: Place): string => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`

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

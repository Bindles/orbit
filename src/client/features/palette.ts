// Lazy feature chunk: palette.
import type { Msg, PaletteItem } from '../app'
import { newInviteLink } from './files'
const __orbit = (window as any).__orbit as typeof import('../app')
const EMOJIS = ['❤️', '😂', '😍', '👍', '🙏', '🔥', '🎉', '☕', '😴', '🚀', '✨', '🤗']
const TONES = ['sweeter', 'funnier', 'shorter', 'calmer', 'more excited']
const {
  ICON,
  LS,
  S,
  Sound,
  api,
  armMenuDismiss,
  autoGrow,
  clamp,
  closeMenu,
  closeSheet,
  copyText,
  dropOverlayHistory,
  el,
  excerpt,
  isInstalledApp,
  localStorage,
  memberOf,
  nextFrame,
  openInstall,
  openLocate,
  openMoments,
  openPeople,
  openPlay,
  openSettings,
  openWidget,
  pushOverlayHistory,
  revealStreamMessage,
  scheduleDraft,
  scrollToBottom,
  setCore_emojiAnchor,
  setCore_emojiDismiss,
  setCore_emojiTrayEl,
  setCore_jumpHit,
  setCore_jumpHitTimer,
  setCore_menuEl,
  setCore_paletteEl,
  setCore_paletteIndex,
  setCore_paletteInputEl,
  setCore_paletteItems,
  setCore_paletteListEl,
  setCore_palettePreviousFocus,
  setCore_paletteScrim,
  setInert,
  setSharing,
  toast,
  toastError,
  toggleRecord,
  toneOn,
  whenLabel,
} = __orbit
let emojiAnchor = __orbit.emojiAnchor
let emojiDismiss = __orbit.emojiDismiss
let emojiTrayEl = __orbit.emojiTrayEl
let jumpHitTimer = __orbit.jumpHitTimer
let paletteEl = __orbit.paletteEl
let paletteIndex = __orbit.paletteIndex
let paletteInputEl = __orbit.paletteInputEl
let paletteItems = __orbit.paletteItems
let paletteListEl = __orbit.paletteListEl
let palettePreviousFocus = __orbit.palettePreviousFocus
let paletteScrim = __orbit.paletteScrim
let sheetParts = __orbit.sheetParts
let streamEl = __orbit.streamEl
let textareaEl = __orbit.textareaEl

let jumpHit = __orbit.jumpHit
void jumpHit
let menuEl = __orbit.menuEl
void menuEl

function closeEmoji(restoreFocus = false, fromHistory = false) {
  const anchor = emojiAnchor
  const wasOpen = !!emojiTrayEl
  setCore_emojiAnchor(emojiAnchor = null)
  emojiTrayEl?.remove()
  setCore_emojiTrayEl(emojiTrayEl = null)
  if (emojiDismiss) {
    document.removeEventListener('pointerdown', emojiDismiss, true)
    setCore_emojiDismiss(emojiDismiss = null)
  }
  if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true })
  if (wasOpen && !fromHistory) dropOverlayHistory()
}

function insertEmoji(emoji: string) {
  if (!textareaEl) return
  const start = textareaEl.selectionStart ?? textareaEl.value.length
  const end = textareaEl.selectionEnd ?? start
  textareaEl.value = textareaEl.value.slice(0, start) + emoji + textareaEl.value.slice(end)
  const caret = start + emoji.length
  textareaEl.focus({ preventScroll: true })
  try {
    textareaEl.setSelectionRange(caret, caret)
  } catch {
    /* some old engines cannot select a programmatic caret */
  }
  autoGrow()
  scheduleDraft()
  closeEmoji()
}

function openEmojiTray(anchor: HTMLElement) {
  if (emojiTrayEl) {
    closeEmoji(true)
    return
  }
  setCore_emojiAnchor(emojiAnchor = anchor)
  const tray = el('div', { class: 'emoji-tray', role: 'group', 'aria-label': 'Insert emoji' })
  for (const emoji of EMOJIS) {
    tray.append(
      el('button', { class: 'emoji-choice', type: 'button', 'aria-label': `Insert ${emoji}`, onclick: () => insertEmoji(emoji) }, emoji),
    )
  }
  document.body.append(tray)
  setCore_emojiTrayEl(emojiTrayEl = tray)
  const place = () => {
    if (!emojiTrayEl || !emojiAnchor) return
    const r = emojiAnchor.getBoundingClientRect()
    const box = emojiTrayEl.getBoundingClientRect()
    const left = Math.max(10, Math.min(innerWidth - box.width - 10, r.left - 8))
    const bottom = Math.max(10, innerHeight - r.top + 8)
    emojiTrayEl.style.left = `${left}px`
    emojiTrayEl.style.bottom = `${bottom}px`
  }
  requestAnimationFrame(place)
  place()
  setCore_emojiDismiss(emojiDismiss = (ev: Event) => {
    if (emojiTrayEl?.contains(ev.target as Node) || anchor.contains(ev.target as Node)) return
    closeEmoji()
  })
  document.addEventListener('pointerdown', emojiDismiss, true)
  pushOverlayHistory()
  tray.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
}

/* ------------------------------------------------------------------ */
/* command palette + message search                                   */
/* ------------------------------------------------------------------ */

function closePalette(restoreFocus = true, fromHistory = false, keepHistory = false) {
  const wasOpen = !!paletteEl
  const previous = palettePreviousFocus
  setCore_palettePreviousFocus(palettePreviousFocus = null)
  paletteEl?.remove()
  paletteScrim?.remove()
  setCore_paletteEl(paletteEl = null)
  setCore_paletteScrim(paletteScrim = null)
  setCore_paletteInputEl(paletteInputEl = null)
  setCore_paletteListEl(paletteListEl = null)
  setCore_paletteItems(paletteItems = [])
  setInert(false)
  if (restoreFocus && previous?.isConnected) previous.focus({ preventScroll: true })
  if (wasOpen && !fromHistory && !keepHistory) dropOverlayHistory()
}

function paletteActions(): PaletteItem[] {
  return [
    { label: 'Jump to latest', hint: 'Newest message', icon: 'down', run: () => scrollToBottom(true) },
    { label: 'Open your people', hint: 'People, calls', icon: 'people', modal: true, run: () => openPeople() },
    { label: 'Shared moments', hint: 'Plans', icon: 'calendar', modal: true, run: () => openMoments() },
    { label: 'Spark something', hint: 'Spark or dare', icon: 'spark', modal: true, run: () => openPlay() },
    ...(S.circle && S.members.length + S.reserved.length >= S.config.capacity
      ? []
      : [
          { label: 'Invite someone', hint: 'Invite link', icon: 'share', modal: true, run: () => openPeople(true) },
          {
            label: 'Copy invite link',
            hint: '24-hour invite link',
            icon: 'copy',
            run: async () => {
              try {
                await copyText(await newInviteLink('once'), 'invite')
              } catch (e) {
                toastError(e)
              }
            },
          },
        ]),
    { label: S.sharing ? 'Stop sharing' : 'Share my spot', hint: 'Nearby spots', icon: 'compass', run: () => void setSharing(!S.sharing) },
    { label: 'Locate', hint: 'Last spots', icon: 'spot', modal: true, run: () => openLocate() },
    { label: 'Start a voice note', hint: 'Hold to talk', icon: 'mic', run: () => void toggleRecord() },
    { label: 'Settings', hint: 'Name, look, alerts', icon: 'settings', modal: true, run: () => openSettings() },
    { label: localStorage.getItem(LS.sound) === 'off' ? 'Sound on' : 'Sound off', hint: 'This device', icon: localStorage.getItem(LS.sound) === 'off' ? 'volume' : 'mute', run: () => { const on = localStorage.getItem(LS.sound) === 'off'; localStorage.setItem(LS.sound, on ? 'on' : 'off'); if (on) Sound.play('pulse'); toast(on ? 'Sounds on' : 'Sounds off') } },
    { label: isInstalledApp() ? 'Open Orbit Now' : 'Install Orbit', hint: isInstalledApp() ? 'One-screen tile' : 'One tap away', icon: 'install', modal: !isInstalledApp(), run: () => (isInstalledApp() ? openWidget() : openInstall()) },
  ]
}

function paletteMessageItems(query: string): PaletteItem[] {
  if (!query.trim()) return []
  const q = query.toLowerCase()
  return S.messages
    .filter((m) => m.kind !== 'system' && !m.deleted)
    .slice()
    .reverse()
    .filter((m) => {
      const author = memberOf(m.memberId)?.name || 'Someone'
      const text = m.body || m.meta?.label || excerpt(m)
      return `${author} ${text}`.toLowerCase().includes(q)
    })
    .slice(0, 8)
    .map((m) => {
      const author = memberOf(m.memberId)?.name || 'Someone'
      const raw = (m.body || m.meta?.label || excerpt(m) || '').replace(/\s+/g, ' ').trim()
      return {
        label: raw.length > 78 ? `${raw.slice(0, 77)}…` : raw,
        hint: `${author} · ${whenLabel(m.createdAt)}`,
        icon: m.kind === 'photo' ? 'plus' : m.kind === 'voice' ? 'mic' : m.kind === 'pulse' || m.kind === 'spark' ? 'spark' : 'message',
        run: () => jumpToPaletteMessage(m),
      }
    })
}

function paintPalette(query: string) {
  if (!paletteListEl) return
  const list = paletteListEl
  list.innerHTML = ''
  const q = query.trim().toLowerCase()
  const actions = paletteActions().filter((item) => !q || `${item.label} ${item.hint || ''}`.toLowerCase().includes(q))
  const messages = paletteMessageItems(query)
  setCore_paletteItems(paletteItems = [...actions, ...messages])
  setCore_paletteIndex(paletteIndex = 0)

  const section = (title: string) => el('div', { class: 'palette-sec' }, title)
  const add = (items: PaletteItem[], title: string) => {
    if (!items.length) return
    list.append(section(title))
    for (const item of items) {
      const index = paletteItems.indexOf(item)
      const row = el(
        'button',
        {
          class: 'palette-item',
          type: 'button',
          role: 'option',
          id: `palette-opt-${index}`,
          'aria-selected': 'false',
          'data-index': String(index),
          onmouseenter: () => setPaletteActive(index),
          onclick: () => runPaletteItem(item),
        },
        el('span', { class: 'palette-item-ic', html: ICON[item.icon as keyof typeof ICON] || ICON.search }),
        el('span', { class: 'palette-item-text' }, el('b', {}, item.label), item.hint ? el('small', {}, item.hint) : null),
      )
      list.append(row)
    }
  }
  add(actions, q ? 'Actions' : 'Quick actions')
  add(messages, 'Loaded messages')
  if (!paletteItems.length) {
    paletteInputEl?.removeAttribute('aria-activedescendant')
    list.append(
      el('div', { class: 'palette-empty' }, el('b', {}, q ? 'Nothing matches yet' : 'Start typing'), el('span', {}, q ? 'No match.' : 'Search.')),
    )
  }
  paletteInputEl?.setAttribute('aria-expanded', paletteItems.length ? 'true' : 'false')
  setPaletteActive(0)
}

function setPaletteActive(index: number) {
  if (!paletteItems.length) return
  setCore_paletteIndex(paletteIndex = (index + paletteItems.length) % paletteItems.length)
  paletteListEl?.querySelectorAll<HTMLElement>('.palette-item').forEach((row) => {
    const on = Number(row.dataset.index) === paletteIndex
    row.classList.toggle('on', on)
    row.setAttribute('aria-selected', on ? 'true' : 'false')
  })
  paletteInputEl?.setAttribute('aria-activedescendant', `palette-opt-${paletteIndex}`)
  paletteListEl?.querySelector<HTMLElement>(`.palette-item[data-index="${paletteIndex}"]`)?.scrollIntoView({ block: 'nearest' })
}

function runPaletteItem(item: PaletteItem) {
  // A sheet-opening command reuses the palette's history entry. Without this,
  // its queued back() would immediately close the sheet it just opened.
  closePalette(true, false, item.modal === true)
  try {
    Promise.resolve(item.run()).catch(() => {
      toast('Action failed.')
      if (item.modal && !sheetParts) dropOverlayHistory()
    })
  } catch {
    toast('Action failed.')
    if (item.modal && !sheetParts) dropOverlayHistory()
  }
}

async function jumpToPaletteMessage(m: Msg) {
  if (S.loadingOlder) {
    toast('Loading.')
    return
  }
  const key = m.clientId || m.id
  setCore_jumpHit(jumpHit = { key, until: Date.now() + 2600 })
  clearTimeout(jumpHitTimer)
  await revealStreamMessage(m)
  nextFrame(() => {
    setCore_jumpHit(jumpHit = { key, until: Date.now() + 2000 })
    const node = Array.from(streamEl?.querySelectorAll<HTMLElement>('.msg') || []).find((n) => n.dataset.key === key)
    if (node) {
      node.classList.add('jump-hit')
      node.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    setCore_jumpHitTimer(jumpHitTimer = window.setTimeout(() => {
      setCore_jumpHit(jumpHit = null)
      streamEl?.querySelectorAll('.jump-hit').forEach((n) => n.classList.remove('jump-hit'))
    }, 2000))
  })
}

function openPalette(opener?: HTMLElement | null) {
  if (paletteEl) {
    closePalette()
    return
  }
  const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const hadSheet = !!sheetParts
  if (sheetParts) closeSheet(false, false, true)
  closeEmoji()
  setCore_palettePreviousFocus(
    (palettePreviousFocus =
      opener?.isConnected === true
        ? opener
        : prior?.isConnected
          ? prior
          : hadSheet
            ? document.querySelector<HTMLElement>('.nav-btn[data-view="settings"]')
            : null),
  )
  const scrim = el('div', { class: 'palette-scrim', onclick: () => closePalette() })
  const input = el('input', {
    class: 'palette-input',
    type: 'search',
    placeholder: 'Search or command…',
    'aria-label': 'Search or command…',
    role: 'combobox',
    'aria-controls': 'palette-results',
    'aria-autocomplete': 'list',
    'aria-expanded': 'true',
    autocomplete: 'off',
    spellcheck: 'false',
  }) as HTMLInputElement
  const list = el('div', { id: 'palette-results', class: 'palette-list', role: 'listbox', 'aria-label': 'Results' })
  const close = el(
    'button',
    { class: 'palette-close', type: 'button', 'aria-label': 'Close search', title: 'Close search', onclick: () => closePalette() },
    '✕',
  )
  const panel = el(
    'div',
    { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'palette-title' },
    el('div', { class: 'palette-head' }, el('span', { class: 'palette-mark', html: ICON.orbit }), el('h2', { id: 'palette-title' }, 'Search & jump'), el('kbd', {}, 'Ctrl K'), close),
    el('div', { class: 'palette-search' }, el('span', { html: ICON.search }), input),
    list,
    el('div', { class: 'palette-foot' }, el('span', {}, '↑↓ move'), el('span', {}, '↵ open'), el('span', {}, 'esc close')),
  )
  document.body.append(scrim, panel)
  setCore_paletteEl(paletteEl = panel)
  setCore_paletteScrim(paletteScrim = scrim)
  setCore_paletteInputEl(paletteInputEl = input)
  setCore_paletteListEl(paletteListEl = list)
  pushOverlayHistory()
  setInert(true)
  paintPalette('')
  input.focus({ preventScroll: true })

  input.addEventListener('input', () => paintPalette(input.value))
  panel.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault()
      closePalette()
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      setPaletteActive(paletteIndex + 1)
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      setPaletteActive(paletteIndex - 1)
    } else if (ev.key === 'Enter') {
      ev.preventDefault()
      const item = paletteItems[paletteIndex]
      if (item) runPaletteItem(item)
    } else if (ev.key === 'Tab') {
      const items = [input, ...Array.from(panel.querySelectorAll<HTMLElement>('.palette-item')), close]
      const current = items.indexOf(document.activeElement as HTMLElement)
      const next = current < 0 ? 0 : (current + (ev.shiftKey ? -1 : 1) + items.length) % items.length
      ev.preventDefault()
      items[next].focus({ preventScroll: true })
    }
  })
}

/* ------------------------------------------------------------------ */
/* tone assist                                                        */
/* ------------------------------------------------------------------ */


function openTone() {
  closeMenu()
  const text = textareaEl.value.trim()
  if (!toneOn() || !text) return
  const menu = el('div', { class: 'menu', role: 'menu' })
  menu.append(el('div', { class: 'card-row', style: { pointerEvents: 'none', padding: '6px 10px' } }, el('span', { class: 'k' }, 'Say it differently')))
  for (const tone of TONES) {
    menu.append(
      el(
        'button',
        {
          type: 'button',
          onclick: async () => {
            closeMenu()
            try {
              const res = await api<{ text: string }>('/api/tone', { body: { text, tone } })
              textareaEl.value = res.text
              autoGrow()
              textareaEl.focus()
            } catch (e) {
              toastError(e, 'network', 3200)
            }
          },
        },
        tone === 'sweeter' ? '💗' : tone === 'funnier' ? '😄' : tone === 'shorter' ? '✂️' : tone === 'calmer' ? '🌊' : '✨',
        tone,
      ),
    )
  }
  document.body.append(menu)
  const box = textareaEl.getBoundingClientRect()
  menu.style.left = `${clamp(box.left, 10, innerWidth - menu.offsetWidth - 10)}px`
  menu.style.top = `${Math.max(10, box.top - menu.offsetHeight - 10)}px`
  setCore_menuEl(menuEl = menu)
  pushOverlayHistory()
  armMenuDismiss()
}

/* ------------------------------------------------------------------ */
/* sheets                                                             */
/* ------------------------------------------------------------------ */

export { closeEmoji, insertEmoji, openEmojiTray, closePalette, paletteActions, paletteMessageItems, paintPalette, setPaletteActive, runPaletteItem, jumpToPaletteMessage, openPalette, openTone }

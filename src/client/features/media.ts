// Lazy feature chunk: media.
const __orbit = (window as any).__orbit as typeof import('../app')
const {
  $,
  ICON,
  dropOverlayHistory,
  duration,
  el,
  pushOverlayHistory,
  sendMedia,
  setCore_lightboxAppWasInert,
  setCore_lightboxEl,
  setCore_lightboxEscape,
  setCore_lightboxPreviousFocus,
  setCore_recCancelled,
  setCore_recChunks,
  setCore_recStart,
  setCore_recStrip,
  setCore_recTimer,
  setCore_recorder,
  setCore_wakeLock,
  setInert,
  takeCaption,
  toast,
} = __orbit
let composerEl = __orbit.composerEl
let dockEl = __orbit.dockEl
let lightboxAppWasInert = __orbit.lightboxAppWasInert
let lightboxEl = __orbit.lightboxEl
let lightboxEscape = __orbit.lightboxEscape
let lightboxPreviousFocus = __orbit.lightboxPreviousFocus
let micBtn = __orbit.micBtn
let offlineNow = __orbit.offlineNow
let recCancelled = __orbit.recCancelled
let recChunks = __orbit.recChunks
let recStart = __orbit.recStart
let recStrip = __orbit.recStrip
let recTimer = __orbit.recTimer
let recorder = __orbit.recorder
let wakeLock = __orbit.wakeLock

async function toggleRecord() {
  if (recorder) {
    stopRecord(false)
    return
  }
  if (offlineNow) return
  if (!navigator.mediaDevices?.getUserMedia) {
    toast('No mic here.')
    return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(
      (t) => (window as any).MediaRecorder?.isTypeSupported?.(t),
    )
    setCore_recorder(recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined))
    setCore_recChunks(recChunks = [])
    setCore_recCancelled(recCancelled = false)
    recorder.ondataavailable = (ev) => {
      if (ev.data.size) recChunks.push(ev.data)
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      void releaseWakeLock()
      const blob = new Blob(recChunks, { type: recorder?.mimeType || 'audio/webm' })
      const secs = (Date.now() - recStart) / 1000
      setCore_recorder(recorder = null)
      clearInterval(recTimer)
      micBtn.classList.remove('rec')
      recStrip?.remove()
      setCore_recStrip(recStrip = null)
      if (recCancelled || secs < 0.6 || blob.size < 800) {
        toast('Recording stopped')
        return
      }
      void sendVoice(blob, secs)
    }
    recorder.start(250)
    setCore_recStart(recStart = Date.now())
    micBtn.classList.add('rec')
    showRecStrip()
    void holdWakeLock()
  } catch {
            toast('Allow mic.')
  }
}

function showRecStrip() {
  const bar = el('div', { class: 'bar' }, el('i'))
  setCore_recStrip(recStrip = el(
    'div',
    { class: 'rec-strip' },
    el('span', {}, '● rec'),
    bar,
    el('span', { class: 't' }, '0:00'),
    el('button', { class: 'btn small', type: 'button', onclick: () => stopRecord(true) }, 'Cancel'),
    el('button', { class: 'btn small primary', type: 'button', onclick: () => stopRecord(false) }, 'Send'),
  ))
  dockEl.insertBefore(recStrip, composerEl)
  const fill = $('i', bar)!
  setCore_recTimer(recTimer = window.setInterval(() => {
    const secs = (Date.now() - recStart) / 1000
    ;(recStrip?.querySelector('.t') as HTMLElement).textContent = duration(secs)
    fill.style.width = `${Math.min(100, (secs / 180) * 100)}%`
    if (secs > 180) stopRecord(false)
  }, 200))
}

async function holdWakeLock() {
  const api = (navigator as any).wakeLock
  if (!api || typeof api.request !== 'function') return
  try {
    setCore_wakeLock(wakeLock = await api.request('screen'))
  } catch {
    // Permission, battery saver or a background tab can all refuse this.
    setCore_wakeLock(wakeLock = null)
  }
}

async function releaseWakeLock() {
  const lock = wakeLock
  setCore_wakeLock(wakeLock = null)
  if (!lock) return
  try {
    await lock.release()
  } catch {
    /* already released by the system */
  }
}

function stopRecord(cancel: boolean) {
  setCore_recCancelled(recCancelled = cancel)
  try {
    recorder?.stop()
  } catch {
    /* already stopped */
  }
}

function sendVoice(blob: Blob, seconds: number) {
  void sendMedia('voice', blob, { duration: Math.round(seconds * 10) / 10 }, URL.createObjectURL(blob), takeCaption())
}

/* ------------------------------------------------------------------ */
/* lightbox                                                           */
/* ------------------------------------------------------------------ */

async function photoFile(src: string): Promise<File | null> {
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const blob = await res.blob()
    const type = blob.type && blob.type.indexOf('image/') === 0 ? blob.type : 'image/jpeg'
    const ext = type.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'jpg'
    return new File([blob], `orbit-photo-${new Date().toISOString().slice(0, 10)}.${ext}`, { type })
  } catch {
    return null
  }
}

function saveBlob(file: File): void {
  const url = URL.createObjectURL(file)
  const link = el('a', { href: url, download: file.name })
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

async function savePhoto(src: string): Promise<void> {
  const file = await photoFile(src)
  if (!file) {
    toast('Save failed.')
    return
  }
  saveBlob(file)
  toast('Photo saved')
}

async function sharePhoto(src: string): Promise<void> {
  const nav = navigator as any
  if (typeof nav.share !== 'function') {
    await savePhoto(src)
    return
  }
  const file = await photoFile(src)
  const canFiles = !!file && (typeof nav.canShare !== 'function' || nav.canShare({ files: [file] }))
  try {
    if (canFiles) {
      await nav.share({ files: [file], title: 'Orbit photo' })
      return
    }
    await nav.share({ title: 'Orbit photo', url: src })
    return
  } catch (e) {
    if ((e as any)?.name === 'AbortError') return
  }
      toast('Share failed.')
}

function closeLightbox(fromHistory = false) {
  if (!lightboxEl) return
  const previous = lightboxPreviousFocus
  setCore_lightboxPreviousFocus(lightboxPreviousFocus = null)
  lightboxEl.remove()
  setCore_lightboxEl(lightboxEl = null)
  if (lightboxEscape) {
    document.removeEventListener('keydown', lightboxEscape)
    setCore_lightboxEscape(lightboxEscape = null)
  }
  if (!lightboxAppWasInert) setInert(false)
  if (previous?.isConnected) previous.focus({ preventScroll: true })
  if (!fromHistory) dropOverlayHistory()
}

function openLightbox(src: string) {
  if (lightboxEl) closeLightbox(true)
  const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const box = el('div', {
    class: 'lightbox',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Photo',
  })
  const close = el(
    'button',
    { class: 'x', type: 'button', 'aria-label': 'Close photo', title: 'Close photo' },
    '✕',
  )
  close.addEventListener('click', (ev) => {
    ev.stopPropagation()
    closeLightbox()
  })

  const actions = el('div', { class: 'lightbox-actions' })
  const share = el(
    'button',
    { class: 'btn small', type: 'button' },
    el('span', { class: 'btn-ic', html: ICON.share }),
    'Share',
  ) as HTMLButtonElement
  share.addEventListener('click', (ev) => {
    ev.stopPropagation()
    void sharePhoto(src)
  })
  const save = el(
    'button',
    { class: 'btn small', type: 'button' },
    el('span', { class: 'btn-ic', html: ICON.install }),
    'Save',
  ) as HTMLButtonElement
  save.addEventListener('click', (ev) => {
    ev.stopPropagation()
    void savePhoto(src)
  })
  if (typeof (navigator as any).share === 'function') actions.append(share)
  actions.append(save)
  actions.addEventListener('click', (ev) => ev.stopPropagation())

  box.append(el('img', { src, alt: 'Photo' }), close, actions)
  box.addEventListener('click', () => closeLightbox())
  const focusables = [close, ...(actions.contains(share) ? [share] : []), save]
  box.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab') return
    ev.preventDefault()
    const at = focusables.indexOf(document.activeElement as HTMLButtonElement)
    const next = ev.shiftKey ? (at <= 0 ? focusables.length - 1 : at - 1) : (at + 1) % focusables.length
    focusables[next].focus({ preventScroll: true })
  })
  document.body.append(box)
  setCore_lightboxEl(lightboxEl = box)
  setCore_lightboxPreviousFocus(lightboxPreviousFocus = prior)
  setCore_lightboxAppWasInert(lightboxAppWasInert = !!document.getElementById('app')?.hasAttribute('inert'))
  setInert(true)
  pushOverlayHistory()
  close.focus({ preventScroll: true })
  setCore_lightboxEscape(lightboxEscape = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') closeLightbox()
  })
  document.addEventListener('keydown', lightboxEscape)
}

/** A tiny, finite orbit burst: feedback without a confetti cannon. */
export { toggleRecord, showRecStrip, holdWakeLock, releaseWakeLock, stopRecord, sendVoice, photoFile, saveBlob, savePhoto, sharePhoto, closeLightbox, openLightbox }

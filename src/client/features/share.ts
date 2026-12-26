// Lazy feature chunk: share.
import type { SharedFileMeta, SharedLoadedFile, SharedMeta, SharedSendResult } from '../app'
const __orbit = (window as any).__orbit as typeof import('../app')
const {
  ICON,
  SHARE_CACHE,
  closeSheet,
  el,
  flush,
  flushUpload,
  hint,
  linkify,
  openSheet,
  optimistic,
  setCore_sheetCleanup,
  shareFields,
  shrink,
  toast,
  upload,
} = __orbit

async function readShared(id: string): Promise<{ meta: SharedMeta; files: SharedLoadedFile[] } | null> {
  if (!('caches' in window) || !/^[a-z0-9-]{6,80}$/i.test(id)) return null
  try {
    const cache = await caches.open(SHARE_CACHE)
    const res = await cache.match(`/__share/${id}/meta`)
    if (!res) return null
    const raw = (await res.json()) as Partial<SharedMeta>
    const meta: SharedMeta = {
      title: typeof raw.title === 'string' ? raw.title : '',
      text: typeof raw.text === 'string' ? raw.text : '',
      url: typeof raw.url === 'string' ? raw.url : '',
      at: typeof raw.at === 'number' ? raw.at : Date.now(),
      files: Array.isArray(raw.files)
        ? raw.files
            .filter((f): f is SharedFileMeta => !!f && typeof f.key === 'string' && typeof f.name === 'string')
            .slice(0, 4)
        : [],
      skipped: raw.skipped
        ? {
            tooBig: Math.max(0, Number(raw.skipped.tooBig) || 0),
            unsupported: Math.max(0, Number(raw.skipped.unsupported) || 0),
            extra: Math.max(0, Number(raw.skipped.extra) || 0),
          }
        : undefined,
    }
    const files: SharedLoadedFile[] = []
    for (const file of meta.files) {
      const hit = await cache.match(file.key)
      if (hit) files.push({ blob: await hit.blob(), meta: file })
    }
    return { meta, files }
  } catch {
    return null
  }
}

async function clearShared(id: string, meta?: SharedMeta) {
  if (!('caches' in window)) return
  try {
    const cache = await caches.open(SHARE_CACHE)
    let files = meta?.files
    if (!files) {
      const res = await cache.match(`/__share/${id}/meta`)
      if (res) files = ((await res.json()) as SharedMeta).files
    }
    await cache.delete(`/__share/${id}/meta`)
    if (files) await Promise.all(files.map((file) => cache.delete(file.key)))
  } catch {
    /* an unread share is harmless; it gets replaced on the next share */
  }
}

let sheetCleanup = __orbit.sheetCleanup
void sheetCleanup

function stripShareQuery() {
  const url = new URL(location.href)
  if (!url.searchParams.has('share')) return
  url.searchParams.delete('share')
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
}

/** A shortcut launch is a one-shot command, not a new permanent URL. */
async function sendShared(body: string, files: Blob[]): Promise<SharedSendResult> {
  let sent = 0
  let failed = 0
  let bodyLeft = body
  if (bodyLeft) {
    if (await flush(optimistic('text', bodyLeft, {}), false, true)) {
      sent++
      bodyLeft = ''
    } else {
      failed++
    }
  }
  const filesLeft: Blob[] = []
  for (const file of files) {
    try {
      const { blob, w, h } = await shrink(file)
      const key = await upload(blob)
      const shown = URL.createObjectURL(blob)
      const m = optimistic('photo', null, { mediaKey: key, w, h }, shown)
      try {
        if (await flushUpload(m, true)) sent++
        else {
          failed++
          filesLeft.push(file)
        }
      } finally {
        URL.revokeObjectURL(shown)
      }
    } catch {
      failed++
      filesLeft.push(file)
    }
  }
  return { bodyLeft, filesLeft, sent, failed }
}

async function openShared(id: string) {
  const shared = await readShared(id)
  stripShareQuery()
  if (!shared) {
    toast('Share failed.', 3400)
    return
  }
  const { meta, files } = shared
  const { body, source } = shareFields(meta)
  const urls = files.map((file) => URL.createObjectURL(file.blob))
  let pendingBody = body
  let pendingFiles = files.map((file) => file.blob)
  let sending = false
  let live = true
  openSheet((panel) => {
    panel.append(
      el(
        'div',
        { class: 'share-kicker' },
        el('span', { class: 'share-kicker-ic', html: ICON.share }),
        'FROM ANOTHER APP',
      ),
      el('h2', {}, 'Send to your orbit'),
      hint('Circle only.'),
    )

    const skipped = meta.skipped
    const warnings: string[] = []
    if (skipped?.tooBig) {
              warnings.push(`${skipped.tooBig} photo${skipped.tooBig === 1 ? '' : 's'} over 12 MB left out.`)
    }
    if (skipped?.unsupported) {
              warnings.push(`${skipped.unsupported} non-image file${skipped.unsupported === 1 ? '' : 's'} left out.`)
    }
          if (skipped?.extra) warnings.push(`${skipped.extra} more photo${skipped.extra === 1 ? '' : 's'} left out (limit 4).`)
    if (warnings.length) panel.append(el('p', { class: 'share-warning' }, warnings.join(' ')))

    if (body) {
      const preview = el('div', { class: 'share-preview' })
      if (source) preview.append(el('div', { class: 'share-source' }, source))
      const copy = el('div', { class: 'share-copy' })
      copy.append(linkify(body))
      preview.append(copy)
      panel.append(preview)
    }

    if (urls.length) {
      const grid = el('div', { class: 'share-photos', 'data-count': String(urls.length) })
      urls.forEach((url, index) => {
        grid.append(
          el('img', {
            src: url,
            alt: files[index]?.meta.name || `Shared photo ${index + 1}`,
            decoding: 'async',
          }),
        )
      })
      panel.append(grid)
    }

    if (!body && !urls.length) {
      panel.append(el('p', { class: 'share-empty' }, 'No shareable content.'))
    }

    const initialLabel =
      body && urls.length
        ? 'Share to circle'
        : urls.length > 1
          ? `Share ${urls.length} photos`
          : urls.length === 1
            ? 'Share photo'
            : 'Share to circle'
    const sendLabel = el('span', { class: 'share-send-label' }, initialLabel)
    const send = el(
      'button',
      { class: 'btn primary share-send', type: 'button' },
      el('span', { class: 'btn-ic', html: ICON.send }),
      sendLabel,
    ) as HTMLButtonElement
    const status = el('p', { class: 'share-status', role: 'status', 'aria-live': 'polite', hidden: true })
    const discard = el('button', { class: 'btn ghost share-discard', type: 'button' }, 'Not now')
    discard.addEventListener('click', () => closeSheet())
    send.disabled = !body && !urls.length
    const attempt = async () => {
      if (sending || send.disabled) return
      const total = pendingFiles.length + (pendingBody ? 1 : 0)
      if (!total) return
      sending = true
      send.disabled = true
      send.setAttribute('aria-busy', 'true')
      sendLabel.textContent = total > 1 ? `Sharing ${total}…` : 'Sharing…'
      status.hidden = false
      status.className = 'share-status'
      status.textContent = 'Sending…'
      const result = await sendShared(pendingBody, pendingFiles)
      sending = false
      send.removeAttribute('aria-busy')
      if (!live) return
      pendingBody = result.bodyLeft
      pendingFiles = result.filesLeft
      if (!pendingBody && !pendingFiles.length) {
        closeSheet()
        toast('Shared to your orbit')
        return
      }
      const left = pendingFiles.length + (pendingBody ? 1 : 0)
      send.disabled = false
      sendLabel.textContent = left === 1 ? 'Retry 1 item' : `Retry ${left} items`
      status.className = 'share-status bad'
      status.textContent = result.sent
        ?         'Some failed.'
        : 'Nothing sent.'
    }
    send.addEventListener('click', () => void attempt())
    panel.append(el('div', { class: 'share-footer' }, status, el('div', { class: 'share-actions' }, discard, send)))

    setCore_sheetCleanup(sheetCleanup = () => {
      live = false
      urls.forEach((url) => URL.revokeObjectURL(url))
      void clearShared(id, meta)
    })
  })
}

export { readShared, clearShared, stripShareQuery, sendShared, openShared }

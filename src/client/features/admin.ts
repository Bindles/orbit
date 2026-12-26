// Lazy feature chunk: admin.
import type { Checkup, CheckupCard, DeviceSession } from '../app'
import { safeFilename, saveFile } from './files'
const {
  KEY_NEED,
  LS,
  S,
  api,
  applyAtmo,
  atmoDots,
  atmoName,
  checkupCard,
  checkupOn,
  dayLabel,
  el,
  errCode,
  errorText,
  fine,
  hint,
  markAtmo,
  openSheet,
  pn,
  readDevice,
  seenText,
  selfCheckLines,
  toast,
  toastError,
  whenLabel,
  writeSnapshot,
} = (window as any).__orbit as typeof import('../app')

export function openCheckup() {
  openSheet((panel) => {
    const card = el('div', {})
    const note = pn('')
    panel.append(
      el('h2', {}, 'Device checkup'),
      hint('What this browser reads.'),
      el('div', { class: 'field' }, el('label', {}, 'This device'), card, note),
      fine('Blank: Not readable.'),
    )
    const paint = (d: Checkup | null) => {
      card.replaceChildren(checkupCard(S.me?.name || 'This device', d))
      note.textContent = checkupOn() ? 'Shared with the circle.' : 'Off. Only you can see this card.'
    }
    paint(null)
    void readDevice().then((d) => { if (note.isConnected) paint(d) })
  })
}

export function openSelfCheck() {
  openSheet((panel) => {
    panel.append(
      el('h2', {}, 'Self-check'),
      hint('No tokens or data.'),
    )
    const summary = hint('Running checks…')
    const list = el('ul', { class: 'check-list' })
    panel.append(summary, list)
    void (async () => {
      const workerOk = await fetch('/api/health', { cache: 'no-store' })
        .then(async (res) => res.ok && !!(await res.json().catch(() => null))?.ok)
        .catch(() => false)
      const sessionAt = await api<{ sessions: DeviceSession[] }>('/api/sessions')
        .then((res) => res.sessions?.find((s) => s.current)?.createdAt ?? null)
        .catch(() => null)
      const pushSupported =
        'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
      const pushPermission: 'granted' | 'denied' | 'default' | 'unsupported' = pushSupported
        ? Notification.permission
        : 'unsupported'
      let pushSubscribed = false
      if (pushSupported && pushPermission === 'granted') {
        try {
          const reg = await navigator.serviceWorker.ready
          pushSubscribed = !!(await reg.pushManager.getSubscription())
        } catch {
          /* subscription check is optional */
        }
      }
      const lines = selfCheckLines({
        version: S.config.version,
        build: S.config.build,
        workerOk: !!workerOk,
        swActive: !!navigator.serviceWorker?.controller,
        pushKey: !!S.config.pushKey,
        pushSupported,
        pushPermission,
        pushSubscribed,
        sessionAt,
        now: Date.now(),
      })
      list.replaceChildren(
        ...lines.map((line) =>
          el(
            'li',
            { class: line.pass ? 'ok' : 'bad' },
            el('b', {}, line.label),
            el('span', { class: 'check-pill' }, line.pass ? 'Pass' : 'Fail'),
            el('span', { class: 'check-detail' }, line.detail),
          ),
        ),
      )
      summary.textContent = lines.every((line) => line.pass)
        ? 'All checks passed.'
        : 'Checks failed.'
    })()
  })
}

export function openDevices() {
  openSheet((panel) => {
    panel.append(
      el('h2', {}, 'Signed-in devices'),
      hint('Sign-out keeps key.'),
    )
    const err = el('p', { class: 'err-line', role: 'alert' })
    const list = el('div', {})
    const actions = el('div', {})
    panel.append(err, list, actions)
    let sessions: DeviceSession[] = []
    let editing = ''
    const fail = (e: unknown) => {
      err.textContent = errorText(errCode(e))
    }
    function paint() {
      list.innerHTML = ''
      actions.innerHTML = ''
      for (const s of sessions) list.append(deviceRow(s))
      if (!sessions.length) list.append(hint('Loading…'))
      const others = sessions.filter((s) => !s.current)
      if (!others.length) return
      const all = el('button', { class: 'btn', type: 'button' }, 'Sign out others')
      all.addEventListener('click', async () => {
        if (!S.me?.hasKey) {
          toast(KEY_NEED, 4200)
          return
        }
        const n = others.length
        if (!confirm(`Sign out ${n} other devices? This device and key stay.`)) return
        try {
          const res = await api<{ signedOut: number }>('/api/sessions/signout-others', { method: 'POST', body: {} })
          const count = res.signedOut || 0
          toast(`Signed out ${count} ${count === 1 ? 'device' : 'devices'}. This device stays in.`, 3600)
          await load()
        } catch (e) {
          fail(e)
        }
      })
      actions.append(all)
    }
    async function load() {
      try {
        sessions = (await api<{ sessions: DeviceSession[] }>('/api/sessions')).sessions || []
        err.textContent = ''
        paint()
      } catch (e) {
        fail(e)
      }
    }
    function deviceRow(s: DeviceSession) {
      const box = el('div', { class: 'device-row' })
      const client = `${s.client[0].toUpperCase()}${s.client.slice(1)}`
      box.append(
        el(
          'div',
          { class: 'device-main' },
          el('b', {}, s.label, s.current ? el('span', { class: 'badge' }, 'This device') : null),
          el('span', {}, `${client} · Signed in ${dayLabel(s.createdAt)} · ${seenText(s.lastSeenAt)}`),
        ),
      )
      if (s.current && editing === s.id) {
        const input = el('input', { type: 'text', value: s.label, maxlength: 40, 'aria-label': 'Device name' })
        const save = el('button', { class: 'btn small primary', type: 'button' }, 'Save')
        const cancel = el('button', { class: 'btn small', type: 'button' }, 'Cancel')
        const done = async () => {
          const raw = input.value
          const label = raw.trim()
          if (!label || label.length > 40 || /[\u0000-\u001f\u007f<>]/.test(raw)) {
            err.textContent = errorText('invalid_label')
            input.focus()
            return
          }
          save.disabled = true
          try {
            await api(`/api/sessions/${s.id}`, { method: 'PATCH', body: { label } })
            editing = ''
            await load()
          } catch (e) {
            fail(e)
            save.disabled = false
          }
        }
        save.addEventListener('click', () => void done())
        cancel.addEventListener('click', () => {
          editing = ''
          paint()
        })
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault()
            void done()
          }
        })
        box.append(el('div', { class: 'device-edit' }, input, el('div', { class: 'phone-row' }, save, cancel)))
      } else if (s.current) {
        box.append(
          el('button', { class: 'btn small', type: 'button', onclick: () => { editing = s.id; paint() } }, 'Rename'),
        )
      } else {
        const out = el('button', { class: 'btn small', type: 'button' }, 'Sign out')
        out.addEventListener('click', async () => {
          if (!S.me?.hasKey) {
            toast(KEY_NEED, 4200)
            return
          }
          if (!confirm(      `Sign out "${s.label}"? That device needs your key.`)) return
          try {
            await api(`/api/sessions/${s.id}`, { method: 'DELETE' })
            toast(`Signed out ${s.label}`)
            await load()
          } catch (e) {
            fail(e)
          }
        })
        box.append(out)
      }
      return box
    }
    void load()
  })
}

export function openAdmin() {
  openSheet((panel) => {
    panel.append(el('h2', {}, 'Admin dashboard'), hint('Owner tools.'))
    const note = pn('')
    const logList = el('ul', { class: 'privacy-list' })
    const cardsList = el('div', {})
    const paintCards = (cards: CheckupCard[] = []) => {
      cardsList.replaceChildren(...S.members.map((m) => checkupCard(m.name, cards.find((c) => c.id === m.id) || null)))
    }
    let log: Array<[string, string, number]> = []
    const paint = () => {
      markAtmo(row, S.circle?.atmo || 'midnight')
      note.textContent = `Circle colour: ${atmoName(S.circle?.atmo)}. Members can override.`
      logList.innerHTML = ''
      if (!log.length) logList.append(el('li', {}, 'No changes yet.'))
      for (const [key, by, at] of log) logList.append(el('li', {}, `${atmoName(key)} · ${by} · ${whenLabel(at)}`))
    }
    const row = atmoDots(async (key) => {
      try {
        const res = await api<{ atmo: string; log: Array<[string, string, number]> }>('/api/admin', {
          method: 'POST',
          body: { atmo: key },
        })
        if (S.circle) S.circle.atmo = res.atmo
        localStorage.removeItem(LS.atmos)
        applyAtmo()
        writeSnapshot()
        log = res.log
        paint()
        toast('Circle colour saved.')
      } catch (e) {
        toastError(e)
      }
    })
    const backupBtn = el('button', { class: 'btn small', type: 'button' }, 'Backup circle') as HTMLButtonElement
    backupBtn.addEventListener('click', async () => {
      if (backupBtn.disabled) return
      backupBtn.disabled = true
      try {
        const data = await api<Record<string, unknown>>('/api/backup')
        const name = `orbit-backup-${safeFilename(S.circle?.name || 'circle')}-${new Date().toISOString().slice(0, 10)}.json`
        if (await saveFile(name, new Blob([JSON.stringify(data)], { type: 'application/json' }))) toast('Backup ready')
      } catch (e) {
        toastError(e)
      } finally {
        backupBtn.disabled = false
      }
    })
    const restoreInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true }) as HTMLInputElement
    const restoreBtn = el('button', { class: 'btn small', type: 'button' }, 'Restore backup')
    restoreBtn.addEventListener('click', () => restoreInput.click())
    restoreInput.addEventListener('change', async () => {
      const file = restoreInput.files?.[0]
      restoreInput.value = ''
      if (!file) return
      if (file.size > 256 * 1024) {
        toast(errorText('backup_too_large'))
        return
      }
      let data: unknown
      try {
        data = JSON.parse(await file.text())
      } catch {
        toast(errorText('invalid_backup'))
        return
      }
      if (!confirm('Restore this backup into this empty circle? Current messages and moments are replaced.')) return
      try {
        await api('/api/restore', { method: 'POST', body: data })
        toast('Backup restored.')
        setTimeout(() => location.reload(), 400)
      } catch (e) {
        toastError(e)
      }
    })
    const copiesList = el('div', {})
    const restoreCopy = async (id: string) => {
      if (!confirm('Restore this saved copy? A saved copy of the current state is made first.')) return
      try {
        await api(`/api/rollback/${id}/restore`, { method: 'POST' })
        toast('Saved copy restored.')
        setTimeout(() => location.reload(), 400)
      } catch (e) {
        toastError(e)
      }
    }
    panel.append(
      el('div', { class: 'field' }, el('label', {}, 'Circle colour'), row, note),
      el('div', { class: 'field' }, el('label', {}, 'Recent changes'), logList),
      el('div', { class: 'field' }, el('label', {}, 'Device cards'), cardsList),
      el(
        'div',
        { class: 'field' },
        el('label', {}, 'Backup and restore'),
        el('div', { class: 'row' }, backupBtn, restoreBtn),
        restoreInput,
        pn('Owner only. Restore into an empty circle.'),
      ),
      el('div', { class: 'field' }, el('label', {}, 'Saved copies'), copiesList),
    )
    void api<{ copies: Array<{ id: string; kind: string; label: string; by: string; at: number }> }>('/api/rollback')
      .then((res) => {
        if (!copiesList.isConnected) return
        if (!res.copies?.length) {
          copiesList.append(hint('No saved copies yet.'))
          return
        }
        for (const c of res.copies) {
          copiesList.append(
            el(
              'div',
              { class: 'row' },
              el('span', {}, `${c.kind === 'settings' ? 'Settings' : 'Messages and moments'} · ${c.label} · ${whenLabel(c.at)}`),
              el('button', { class: 'btn small', type: 'button', onclick: () => void restoreCopy(c.id) }, 'Restore'),
            ),
          )
        }
      })
      .catch(toastError)
    paint()
    paintCards()
    void api<{ atmo: string; log: Array<[string, string, number]> }>('/api/admin')
      .then((res) => {
        if (!note.isConnected) return
        if (S.circle) S.circle.atmo = res.atmo
        applyAtmo()
        log = res.log
        paint()
      })
      .catch(toastError)
    void api<{ cards: CheckupCard[] }>('/api/checkup')
      .then((res) => { if (cardsList.isConnected) paintCards(res.cards) })
      .catch(toastError)
  })
}


// Lazy feature chunk: admin dashboard.
import type { CheckupCard } from '../app'
import { safeFilename, saveFile } from './files'
const {
  LS,
  S,
  api,
  applyAtmo,
  atmoDots,
  atmoName,
  checkupCard,
  el,
  errorText,
  hint,
  markAtmo,
  openSheet,
  pn,
  toast,
  toastError,
  whenLabel,
  writeSnapshot,
} = (window as any).__orbit as typeof import('../app')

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
        const res = await fetch('/api/backup', {
          headers: { authorization: `Bearer ${S.token}` },
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (!res.ok) {
          let code = 'invalid_backup'
          try {
            code = (await res.json())?.error || code
          } catch {
            /* keep default */
          }
          toast(errorText(code))
          return
        }
        const name = `orbit-backup-${safeFilename(S.circle?.name || 'circle')}-${new Date().toISOString().slice(0, 10)}.zip`
        if (await saveFile(name, await res.blob())) toast('Backup ready')
      } catch {
        toast(errorText('network'))
      } finally {
        backupBtn.disabled = false
      }
    })
    const restoreInput = el('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', hidden: true }) as HTMLInputElement
    const restoreBtn = el('button', { class: 'btn small', type: 'button' }, 'Restore backup')
    restoreBtn.addEventListener('click', () => restoreInput.click())
    restoreInput.addEventListener('change', async () => {
      const file = restoreInput.files?.[0]
      restoreInput.value = ''
      if (!file) return
      if (file.size > 26 * 1024 * 1024) {
        toast(errorText('backup_too_large'))
        return
      }
      if (!confirm('Restore this backup into this empty circle? Current messages and moments are replaced.')) return
      try {
        const res = await fetch('/api/restore', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${S.token}`,
            'content-type': file.name.toLowerCase().endsWith('.json') ? 'application/json' : 'application/zip',
          },
          credentials: 'same-origin',
          cache: 'no-store',
          body: await file.arrayBuffer(),
        })
        if (!res.ok) {
          let code = 'invalid_backup'
          try {
            code = (await res.json())?.error || code
          } catch {
            /* keep default */
          }
          toast(errorText(code))
          return
        }
        toast('Backup restored.')
        setTimeout(() => location.reload(), 400)
      } catch {
        toast(errorText('network'))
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


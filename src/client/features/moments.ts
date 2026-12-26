// Lazy feature chunk: moments.
import type { Moment } from '../app'
import { saveMomentToCalendar } from './files'
const {
  ICON,
  S,
  api,
  celebrate,
  closeSheet,
  el,
  emptyState,
  hint,
  openSheet,
  refreshCards,
  setView,
  toast,
  toastError,
  untilLabel,
  whenLabel,
} = (window as any).__orbit as typeof import('../app')

export function openMoments() {
  openSheet((panel) => {
    setView('moments')
    panel.append(el('h2', {}, 'Shared moments'), hint('Plans and countdowns.'))

    const after = () => {
      closeSheet(false, false, true)
      openMoments()
      refreshCards()
    }
    const list = el('div', {})
    if (S.moments.length === 0) list.append(emptyState('Nothing planned yet', 'Add a moment.'))
    for (const m of S.moments) {
      list.append(
        el(
          'div',
          { class: 'moment' },
          el(
            'div',
            { class: 't' },
            el('b', {}, m.title),
            el(
              'span',
              {},
              m.at ? `${whenLabel(m.at)} · ` : 'Note',
              m.at ? el('span', { class: 'until', 'data-at': String(m.at) }, untilLabel(m.at)) : null,
            ),
          ),
          m.at
            ? el(
                'button',
                {
                  class: 'x cal',
                  type: 'button',
                  title: 'Add to calendar',
                  'aria-label': `Add ${m.title} to your calendar`,
                  onclick: () => void saveMomentToCalendar(m),
                },
                el('span', { class: 'x-ic', html: ICON.calendar }),
              )
            : null,
          el(
            'button',
            {
              class: 'x',
              type: 'button',
              'aria-label': `Mark ${m.title} done`,
              onclick: async () => {
                try {
                  await api(`/api/moments/${m.id}/done`, { method: 'POST' })
                  S.moments = S.moments.filter((x) => x.id !== m.id)
                  after()
                } catch {
                  toast('Update failed')
                }
              },
            },
            el('span', { class: 'x-ic', html: ICON.check }),
          ),
          m.createdBy === S.me?.id
            ? [
                el(
                  'button',
                  {
                    class: 'x',
                    type: 'button',
                    'aria-label': `Edit ${m.title}`,
                    onclick: async () => {
                      const t = prompt('Edit moment', m.title)?.trim()
                      if (!t) return
                      try {
                        const r = await api<{ moment: Moment }>(`/api/moments/${m.id}`, { method: 'PATCH', body: { title: t } })
                        Object.assign(S.moments.find((x) => x.id === m.id) || m, r.moment)
                        after()
                      } catch (e) {
                        toastError(e)
                      }
                    },
                  },
                  'Edit',
                ),
                el(
                  'button',
                  {
                    class: 'x',
                    type: 'button',
                    'aria-label': `Delete ${m.title}`,
                    onclick: async () => {
                      if (!confirm('Delete this moment?')) return
                      try {
                        await api(`/api/moments/${m.id}`, { method: 'DELETE' })
                        S.moments = S.moments.filter((x) => x.id !== m.id)
                        after()
                      } catch (e) {
                        toastError(e)
                      }
                    },
                  },
                  'Del',
                ),
              ]
            : null,
        ),
      )
    }
    panel.append(list)

    const title = el('input', { type: 'text', placeholder: 'Dinner at ours', maxlength: 120, 'aria-label': 'What' })
    const at = el('input', { type: 'datetime-local', 'aria-label': 'When (optional)' })
    const add = el('button', { class: 'btn primary', type: 'button' }, 'Add to the circle')
    add.addEventListener('click', async () => {
      const t = title.value.trim()
      if (!t) {
        title.focus()
        return
      }
      const when = at.value ? new Date(at.value).getTime() : null
      try {
        const res = await api<{ moment: Moment }>('/api/moments', { body: { title: t, at: when } })
        S.moments.push(res.moment)
        S.moments.sort((a, b) => (a.at || Infinity) - (b.at || Infinity))
        celebrate(add)
        after()
      } catch (e) {
        toastError(e)
      }
    })
    panel.append(
      el('div', { class: 'mt16' }, el('div', { class: 'field' }, el('label', {}, 'What'), title), el('div', { class: 'field' }, el('label', {}, 'When (optional)'), at), add),
    )
  })
}


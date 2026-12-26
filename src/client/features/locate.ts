// Lazy feature chunk: locate.
import type { Me, Place } from '../app'
import { mapsHref } from './files'
const __orbit = (window as any).__orbit as typeof import('../app')
const {
  ICON,
  S,
  api,
  closeSheet,
  el,
  freshPlace,
  hint,
  openSheet,
  seenText,
  setSharing,
  toast,
  toastError,
} = __orbit

function openLocate(replace = false) {
  openSheet((panel) => {
    panel.append(el('h2', {}, 'Locate'))
    if (!S.sharing) {
      panel.append(
        hint('Sharing is off.'),
        el(
          'button',
          { class: 'btn primary wide', type: 'button', onclick: () => { closeSheet(); void setSharing(true) } },
          'Share my spot',
        ),
      )
      return
    }
    const spots: Array<[string, Place, boolean]> = []
    const own = S.sharing ? S.myPlace || S.me?.place : null
    if (freshPlace(own)) spots.push(['You', own, true])
    for (const m of S.members) {
      if (m.id !== S.me?.id && freshPlace(m.place)) spots.push([m.name, m.place, false])
    }
    spots.sort((a, b) => b[1].at - a[1].at)
    if (!spots.length) panel.append(hint('No spots yet.'))
    for (const [name, p, mine] of spots) {
      const label = p.label || 'Shared spot'
      const card = el(
        'div',
        { class: 'device-row spot-card' },
        el(
          'div',
          { class: 'device-main' },
          el('b', {}, label),
          el('span', {}, `Person: ${name}`),
          el('span', {}, `Updated ${seenText(p.at)}`),
        ),
        el(
          'a',
          {
            class: 'btn small',
            href: mapsHref(p),
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Map for ${label}`,
          },
          el('span', { class: 'btn-ic', html: ICON.spot }),
          'Map',
        ),
      )
      if (mine) {
        const input = el('input', {
          type: 'text',
          value: p.label || '',
          maxlength: 40,
          placeholder: 'Name this spot',
          'aria-label': 'Spot label',
        })
        const save = el('button', { class: 'btn small primary', type: 'button' }, 'Save')
        save.addEventListener('click', async () => {
          save.disabled = true
          try {
            const res = await api<{ me: Me }>('/api/place', {
              method: 'POST',
              body: { lat: p.lat, lng: p.lng, acc: p.acc, label: input.value },
            })
            if (res.me.place) {
              S.myPlace = res.me.place
              if (S.me) S.me.place = res.me.place
            }
            toast('Spot saved')
            openLocate(true)
          } catch (e) {
            save.disabled = false
            toastError(e)
          }
        })
        card.append(el('div', { class: 'device-edit' }, input, el('div', { class: 'phone-row' }, save)))
      }
      panel.append(card)
    }
  }, { replace })
}

// Coarse, cached and cheap: one place for the watch options so the two callers
// cannot drift apart.
export { openLocate }

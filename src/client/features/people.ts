// Lazy feature chunk: people.
import type { Me, MemberState, Reserved } from '../app'
import {
  inviteAsk,
  inviteMailtoHref,
  inviteSmsHref,
  mapsHref,
  newInviteLink,
  saveCircleContacts,
  saveContact,
  shareContact,
} from './files'
const {
  ICON,
  S,
  STATE_WORD,
  api,
  avatar,
  canShare,
  closeSheet,
  copyPhone,
  copyText,
  el,
  freshPlace,
  hint,
  openPlay,
  openSettings,
  openSheet,
  platformKind,
  popSheet,
  presenceClass,
  presenceState,
  presenceWord,
  reconcile,
  scrollToBottom,
  sendAsk,
  setPeopleSheet,
  setPersonId,
  setState,
  setView,
  smsHref,
  telHref,
  textareaEl,
  toast,
  toastError,
} = (window as any).__orbit as typeof import('../app')

export function openPerson(m: Me, replace = false) {
  if (!m || m.id === S.me?.id) return
  const explicitState = m.state && m.state !== 'here' ? m.state : ''
  const state = explicitState ? STATE_WORD[explicitState] : presenceWord(m.id)
  const stateTone = explicitState || presenceState(m.id)
  const place = freshPlace(m.place) ? m.place : null
  openSheet((panel) => {
    setPersonId(m.id)
    panel.append(
      el(
        'div',
        { class: 'contact-head' },
        avatar(m.name, m.hue, presenceClass(m.id)),
        el(
          'div',
          { class: 'contact-id' },
          el('h2', {}, m.name),
          el('div', { class: 'contact-sub' }, el('span', { class: 'state-dot', 'data-state': stateTone }), state),
          m.note ? el('div', { class: 'contact-note' }, m.note) : null,
          m.phone
            ? el('a', { class: 'contact-phone', href: telHref(m.phone) }, m.phone)
            : el('div', { class: 'contact-phone muted' }, 'No number yet'),
        ),
      ),
    )
    if (m.phone) {
      panel.append(
        el(
          'div',
          { class: 'contact-actions' },
          el('a', { class: 'btn primary', href: telHref(m.phone) }, el('span', { class: 'btn-ic', html: ICON.phone }), 'Call'),
          el('a', { class: 'btn', href: smsHref(m.phone) }, el('span', { class: 'btn-ic', html: ICON.message }), 'Text'),
        ),
      )
      panel.append(
        el(
          'div',
          { class: 'contact-secondary' },
          el('button', { class: 'btn small', type: 'button', onclick: () => void copyPhone(m.phone!) }, el('span', { class: 'btn-ic', html: ICON.copy }), 'Copy number'),
          el('button', { class: 'btn small', type: 'button', onclick: () => void saveContact(m) }, el('span', { class: 'btn-ic', html: ICON.install }), 'Save contact'),
        ),
      )
    } else {
      panel.append(hint('No number yet.'))
    }
    if (place) {
      panel.append(
        el(
          'a',
          {
            class: 'btn small wide mb8',
            href: mapsHref(place),
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          el('span', { class: 'btn-ic', html: ICON.compass }),
          'Directions to spot',
        ),
      )
    }
    if (m.phone && canShare()) {
      panel.append(
        el(
          'button',
          { class: 'btn small wide mb8', type: 'button', onclick: () => void shareContact(m) },
          el('span', { class: 'btn-ic', html: ICON.share }),
          'Share contact',
        ),
      )
    }
    panel.append(
      el(
        'div',
        { class: 'row mt10' },
        el(
          'button',
          {
            class: 'btn small',
            type: 'button',
            onclick: () => {
              closeSheet()
              textareaEl.focus({ preventScroll: true })
              scrollToBottom(true)
            },
          },
          'Message',
        ),
        el(
          'button',
          { class: 'btn small', type: 'button', onclick: () => { closeSheet(); sendAsk(m) } },
          el('span', { class: 'btn-ic', html: ICON.compass }),
          'Ask where they are',
        ),
      ),
    )
    panel.append(
      el(
        'button',
        {
          class: 'btn small danger wide mt12',
          type: 'button',
          onclick: () => openRemoveMember(m),
        },
        'Remove from orbit',
      ),
    )
  }, { replace })
}

export function openRemoveMember(m: Me) {
  openSheet((panel) => {
    panel.append(el('h2', {}, `Remove ${m.name}?`))
    panel.append(
      el(
        'p',
        { class: 'hint' },
        'Seat held 30 days.',
      ),
    )
    let busy = false
    const go = async (deleteContent: boolean) => {
      if (busy) return
      busy = true
      try {
        await api(`/api/members/${m.id}/remove`, { method: 'POST', body: { deleteContent } })
        closeSheet(false, false, true)
        await reconcile()
        toast(deleteContent ? `${m.name} removed and their content deleted` : `${m.name} removed from the orbit`)
      } catch (e) {
        busy = false
        toastError(e)
      }
    }
    panel.append(
      el(
        'button',
        { class: 'btn wide mb8', type: 'button', onclick: () => void go(false) },
        'Remove, keep history',
      ),
      el(
        'button',
        { class: 'btn danger wide mb8', type: 'button', onclick: () => void go(true) },
        'Remove and delete content',
      ),
      el('button', { class: 'btn small', type: 'button', onclick: () => popSheet() }, 'Cancel'),
    )
  })
}

export async function releaseReserved(r: Reserved) {
  if (!confirm(`Release ${r.name}'s seat? Invite links stop.`)) return
  try {
    await api(`/api/members/${r.id}/release`, { method: 'POST' })
    await reconcile()
    if (document.querySelector('.sheet')) openPeople(false, true)
    toast('Seat released')
  } catch (e) {
    toastError(e)
  }
}

export async function openRejoinLink(r: Reserved) {
  try {
    const res = await api<{ token: string; path: string; expiresAt: number }>(`/api/members/${r.id}/rejoin-link`, {
      method: 'POST',
    })
    const url = location.origin + res.path
    const until = new Date(res.expiresAt).toLocaleDateString()
    openSheet((panel) => {
      panel.append(el('h2', {}, `Invite ${r.name} back`))
      panel.append(
        el(
          'p',
          { class: 'hint' },
          `Restores ${r.name}'s seat until ${until}. New link cancels it.`,
        ),
      )
      panel.append(
        el(
          'div',
          { class: 'codebox' },
          el('div', { class: 'code', style: { fontSize: '12px', wordBreak: 'break-all', userSelect: 'all' } }, url),
        ),
      )
      panel.append(
        el(
          'div',
          { class: 'row mb8' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => copyText(url) }, 'Copy link'),
          el(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: () => {
                if (navigator.share) {
                  navigator
                    .share({
                      title: `Come back to ${S.circle?.name || 'Orbit'}`,
                      text: `Your seat in ${S.circle?.name || 'our orbit'} is here. Works once.`,
                      url,
                    })
                    .catch(() => {})
                } else {
                  copyText(url)
                }
              },
            },
            'Share',
          ),
        ),
      )
      panel.append(
        el('button', { class: 'btn small wide', type: 'button', onclick: () => popSheet() }, 'Back to people'),
      )
    })
  } catch (e) {
    toastError(e)
  }
}

export function openPeople(invite = false, replace = false) {
  if (!S.circle) return
  openSheet((panel) => {
    setView('people')
    setPeopleSheet(true)
    const seats = S.members.length + S.reserved.length
    panel.append(el('h2', {}, 'In your orbit'), hint(`${seats}/${S.config.capacity} seats filled · live presence.`))

    const ownPhone = S.me?.phone
    panel.append(
      el(
        'button',
        {
          class: 'card-row mb10',
          type: 'button',
          'aria-label': ownPhone ? 'Edit your phone number' : 'Add your phone number',
          onclick: () => {
            closeSheet(false, false, true)
            openSettings()
          },
        },
        el('span', { class: 'ic', html: ICON.phone }),
        el(
          'div',
          { class: 'txt' },
          el('div', { class: 'k' }, ownPhone ? 'Your number' : 'Call shortcuts'),
          el('div', { class: 'v' }, ownPhone || 'Add a number'),
        ),
        el('span', { class: 'when' }, ownPhone ? 'Edit' : 'Add'),
      ),
    )

    panel.append(
      el(
        'button',
        {
          class: 'card-row card-play mb10',
          type: 'button',
          onclick: () => openPlay(),
        },
        el('span', { class: 'ic', html: ICON.spark }),
        el(
          'div',
          { class: 'txt' },
          el('div', { class: 'k' }, 'A little fun'),
          el('div', { class: 'v' }, 'Spark, dare or memory'),
        ),
        el('span', { class: 'when' }, 'Play'),
      ),
    )

    const list = el('div', { class: 'people-list' })
    const rowFor = (m: Me) => {
      const state = m.id === S.me?.id ? 'here' : presenceState(m.id)
      const explicitState = m.state && m.state !== 'here' ? m.state : ''
      const mark = explicitState ? STATE_WORD[explicitState] : m.id === S.me?.id ? 'here' : presenceWord(m.id)
      const main = el(
        'button',
        {
          class: 'person-main',
          type: 'button',
          onclick: () => {
            if (m.id === S.me?.id) {
              closeSheet(false, false, true)
              openSettings()
            } else {
              openPerson(m)
            }
          },
        },
        avatar(m.name, m.hue, m.id === S.me?.id ? 'here' : presenceClass(m.id)),
        el(
          'div',
          { class: 'person-text' },
          el('div', { class: 'nm' }, m.name + (m.id === S.me?.id ? ' (you)' : '')),
          el(
            'div',
            { class: `st ${explicitState || (state === 'here' ? 'here' : state === 'idle' ? 'idle' : '')}`, 'data-state': explicitState || state },
            mark,
          ),
          m.note ? el('div', { class: 'person-note' }, m.note) : null,
        ),
      )
      const actions = el('div', { class: 'person-actions' })
      if (m.id !== S.me?.id && m.phone) {
        actions.append(
          el(
            'a',
            {
              class: 'call-btn',
              href: telHref(m.phone),
              'aria-label': `Call ${m.name} at ${m.phone}`,
              title: `Call ${m.name} — ${m.phone}`,
            },
            el('span', { html: ICON.phone }),
          ),
        )
      }
      if (m.id !== S.me?.id) {
        actions.append(
          el(
            'button',
            {
              class: 'ask-btn',
              type: 'button',
              title: `Ask ${m.name} where they are`,
              'aria-label': `Ask ${m.name} where they are`,
              onclick: () => {
                closeSheet()
                sendAsk(m)
              },
            },
            el('span', { class: 'ask-ic', html: ICON.compass }),
          ),
        )
      }
      return el('div', { class: 'person', 'data-id': m.id }, main, actions.children.length ? actions : null)
    }
    for (const m of S.members.slice(0, 3)) list.append(rowFor(m))
    panel.append(list)
    const late: Array<() => void> = []
    if (S.members.length > 3) {
      late.push(() => {
        for (const m of S.members.slice(3)) list.append(rowFor(m))
      })
    }
    late.push(() => {
    if (S.members.some((m) => m.phone)) {
      panel.append(
        el(
          'button',
          {
            class: 'btn small wide mb10',
            type: 'button',
            onclick: () => void saveCircleContacts(),
          },
          'Save contacts',
        ),
      )
    }

    const segState = el('div', { class: 'seg states' })
    const choices: Array<[MemberState, string]> = [
      ['here', 'Here'],
      ['busy', 'Busy'],
      ['away', 'Away'],
      ['sleep', 'Sleeping'],
    ]
    for (const choice of choices) {
      segState.append(
        el(
          'button',
          {
            type: 'button',
            class: S.me?.state === choice[0] ? 'on' : '',
            onclick: () => void setState(choice[0]),
          },
          el('span', { class: 'state-dot', 'data-state': choice[0] }),
          choice[1],
        ),
      )
    }
    panel.append(el('div', { class: 'field mt10' }, el('label', {}, 'State — visible to all'), segState))

    const seatsFull = seats >= S.config.capacity
    if (S.reserved.length) {
      panel.append(el('p', { class: 'hint mt10' }, 'Held seats — 30 days'))
      const held = el('div', { class: 'people-list' })
      for (const r of S.reserved) {
        const daysLeft = Math.max(1, Math.ceil((r.expiresAt - Date.now()) / 86400000))
        held.append(
          el(
            'div',
            { class: 'person', 'data-id': r.id, style: { flexDirection: 'column', alignItems: 'stretch', gap: '8px' } },
            el(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
              avatar(r.name, r.hue, 'away'),
              el(
                'div',
                { class: 'person-text' },
                el('div', { class: 'nm' }, r.name),
                el('div', { class: 'st' }, `Seat held · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`),
              ),
            ),
            el(
              'div',
              { class: 'row' },
              el('button', { class: 'btn small', type: 'button', onclick: () => void openRejoinLink(r) }, 'Invite back'),
              el('button', { class: 'btn small', type: 'button', onclick: () => void releaseReserved(r) }, 'Release seat'),
            ),
          ),
        )
      }
      panel.append(held)
    }
    if (seatsFull) {
      panel.append(
        hint('Circle full.'),
      )
    } else if (S.me && S.members[0]?.id !== S.me.id) {
      panel.append(hint('Owner invites new people.'))
    } else {
    const code = S.circle!.code
    const codeButton = el(
      'button',
      {
        class: 'code code-copy',
        type: 'button',
        'aria-label': `Copy invite code ${code}`,
        onclick: () => copyText(code, 'code'),
      },
      code,
    )
    panel.append(
      el(
        'div',
        { class: 'codebox' },
        codeButton,
        el('div', { class: 'cap' }, 'Tap to copy code.'),
      ),
    )

    const circleName = S.circle!.name
    const inviteButton = (label: string, mode: 'once' | 'day', run: (link: string) => void | Promise<void>) => {
      const btn = el('button', { class: 'btn', type: 'button' }, label) as HTMLButtonElement
      btn.addEventListener('click', async () => {
        if (btn.disabled) return
        btn.disabled = true
        try {
          await run(await newInviteLink(mode))
        } catch (e) {
          toastError(e)
        } finally {
          btn.disabled = false
        }
      })
      return btn
    }
    const linkText = (link: string) => `${inviteAsk(circleName)}\n${link}`
    const copyInvite = (link: string) => copyText(link, 'invite')
    const shareInvite = async (link: string) => {
      if (navigator.share) {
        navigator.share({ title: 'Join my orbit', text: inviteAsk(circleName), url: link }).catch(() => {})
      } else {
        copyText(linkText(link), 'invite')
      }
    }
    panel.append(
      el('p', { class: 'hint mt10' }, 'Links last 24 hours or work once.'),
      el(
        'div',
        { class: 'row invite-more mb8' },
        inviteButton('Copy one-time link', 'once', copyInvite),
        inviteButton('Copy 24-hour link', 'day', copyInvite),
      ),
    )
    const inviteMore = el(
      'div',
      { class: 'row invite-more' },
      inviteButton('Share', 'once', shareInvite),
      ...(platformKind() === 'desktop'
        ? []
        : [
            inviteButton('Text invite', 'once', (link) => {
              const href = inviteSmsHref(linkText(link))
              if (href) location.href = href
            }),
          ]),
      inviteButton('Email invite', 'once', (link) => {
        location.href = inviteMailtoHref(circleName, linkText(link))
      }),
    )
    panel.append(inviteMore)
    panel.append(
      el(
        'button',
        {
          class: 'btn small wide',
          type: 'button',
          onclick: async () => {
            if (!confirm('New code ends old.')) return
            try {
              const res = await api<{ code: string }>('/api/invite', { method: 'POST' })
              S.circle!.code = res.code
              closeSheet(false, false, true)
              openPeople()
              toast('New code.')
            } catch (e) {
              toastError(e)
            }
          },
        },
        'New invite code',
      ),
    )
    }
    })
    const runLate = () => {
      if (!panel.isConnected) return
      for (const fn of late) fn()
      if (invite) panel.querySelector('.codebox')?.scrollIntoView({ block: 'center' })
    }
    requestAnimationFrame(() => setTimeout(runLate, 200))
  }, { replace })
}


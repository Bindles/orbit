// Lazy feature chunk: gate.
import type { Boot, Circle, Me, Reserved } from '../app'
const __orbit = (window as any).__orbit as typeof import('../app')
const {
  $,
  ICON,
  LS,
  S,
  api,
  closeSheet,
  copyText,
  deviceLabel,
  el,
  errCode,
  errorText,
  fetchBoot,
  fine,
  hint,
  hydrate,
  localStorage,
  openPeople,
  openSheet,
  setCore_activeView,
  setCore_navEl,
  setCore_offlineEl,
  setCore_sendErrorCleanup,
  setCore_sendErrorEl,
  setCore_sendErrorTextEl,
  setCore_sendRetry,
  setCore_sendRetryBtn,
  setCore_updateEl,
} = __orbit
let navEl = __orbit.navEl
let sendErrorCleanup = __orbit.sendErrorCleanup

let offlineEl = __orbit.offlineEl
void offlineEl
let updateEl = __orbit.updateEl
void updateEl
let activeView = __orbit.activeView
void activeView
let sendErrorEl = __orbit.sendErrorEl
void sendErrorEl
let sendErrorTextEl = __orbit.sendErrorTextEl
void sendErrorTextEl
let sendRetryBtn = __orbit.sendRetryBtn
void sendRetryBtn
let sendRetry = __orbit.sendRetry
void sendRetry

function renderRejoinGate(token: string) {
  const app = $('#app')!
  navEl?.remove()
  setCore_navEl(navEl = null)
  setCore_offlineEl(offlineEl = null)
  setCore_updateEl(updateEl = null)
  setCore_activeView(activeView = 'chat')
  app.hidden = false
  app.innerHTML = ''
  const err = el('div', { class: 'err', role: 'alert' })
  const submit = el('button', { class: 'btn primary', type: 'submit' }, 'Rejoin the circle')
  let busy = false
  const form = el(
    'form',
    {
      onsubmit: async (ev: Event) => {
        ev.preventDefault()
        if (busy) return
        busy = true
        submit.disabled = true
        err.textContent = ''
        submit.textContent = 'Joining…'
        try {
          const result = await api<{
            token: string
            signInKey?: string
            me: Me
            circle: Circle
            members: Me[]
            reserved?: Reserved[]
          }>('/api/rejoin', { body: { token, device: deviceLabel() } })
          S.token = result.token
          localStorage.setItem(LS.token, result.token)
          history.replaceState(null, '', location.pathname + location.hash)
          const next = await fetchBoot()
          const fallback: Boot = {
            me: result.me,
            circle: result.circle,
            members: result.members || [result.me],
            reserved: result.reserved || [],
            messages: [],
            pinned: null,
            moments: [],
            counts: { messages: 0, photos: 0 },
            sparks: [],
            memories: [],
            config: S.config,
          }
          hydrate(next ?? fallback, 'server')
          if (result.signInKey) {
            const freshKey = result.signInKey
            setTimeout(() => openSignInKeySheet(freshKey, 'first'), 700)
          }
        } catch (e) {
          err.textContent = errorText(errCode(e))
          submit.disabled = false
          submit.textContent = 'Rejoin the circle'
          busy = false
        }
      },
    },
    hint('Restores seat.'),
    submit,
    err,
  )
  app.append(
    el(
      'div',
      { class: 'gate' },
      el(
        'div',
        { class: 'mark', 'aria-hidden': 'true' },
        el('img', { class: 'mark-img', src: '/icon-192.png', alt: '', width: 84, height: 84 }),
      ),
      el('h1', {}, 'Welcome ', el('span', {}, 'back.')),
      form,
      el(
        'button',
        {
          class: 'gate-alt',
          type: 'button',
          onclick: () => {
            history.replaceState(null, '', location.pathname + location.hash)
            renderGate('create')
          },
        },
        'Use a key instead',
      ),
    ),
  )
}

function renderGate(mode: 'create' | 'join' | 'signin', code = '', invite = '') {
  const app = $('#app')!
  navEl?.remove()
  setCore_navEl(navEl = null)
  setCore_offlineEl(offlineEl = null)
  setCore_updateEl(updateEl = null)
  sendErrorCleanup?.()
  setCore_sendErrorEl(sendErrorEl = null)
  setCore_sendErrorTextEl(sendErrorTextEl = null)
  setCore_sendRetryBtn(sendRetryBtn = null)
  setCore_sendRetry(sendRetry = null)
  setCore_sendErrorCleanup(sendErrorCleanup = null)
  setCore_activeView(activeView = 'chat')
  app.hidden = false
  app.innerHTML = ''

  const state = { mode, busy: false }
  let activeInvite = invite
  const nameInput = el('input', {
    id: 'gate-name',
    type: 'text',
    placeholder: 'Your name',
    maxlength: 24,
    autocomplete: 'nickname',
  })
  const circleInput = el('input', {
    id: 'gate-circle',
    type: 'text',
    placeholder: 'Circle name',
    maxlength: 40,
  })
  const codeInput = el('input', {
    id: 'gate-code',
    type: 'text',
    placeholder: '7-character code',
    maxlength: 8,
    autocapitalize: 'characters',
    spellcheck: false,
    value: code,
    style: { letterSpacing: '.24em', textTransform: 'uppercase', fontFamily: 'ui-monospace, monospace' },
  })
  const keyInput = el('input', {
    id: 'gate-key',
    type: 'text',
    placeholder: 'XXXX-XXXX-XXXX-XXXX',
    maxlength: 24,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: false,
    style: { letterSpacing: '.12em', textTransform: 'uppercase', fontFamily: 'ui-monospace, monospace' },
  })
  const submit = el('button', { class: 'btn primary', type: 'submit' }, 'Create our circle')
  const err = el('div', { class: 'err', role: 'alert' })

  const circleField = el('div', { class: 'field' }, el('label', { for: 'gate-circle' }, 'Circle name'), circleInput)
  const codeField = el('div', { class: 'field' }, el('label', { for: 'gate-code' }, 'Invite code'), codeInput)
  const useCode = () => {
    activeInvite = ''
    const url = new URL(location.href)
    url.searchParams.delete('invite')
    history.replaceState(null, '', url.pathname + url.search + url.hash)
    switchMode('join')
    codeInput.focus()
  }
  const inviteField = el(
    'div',
    { class: 'field' },
    el('label', {}, 'Invite link'),
    fine('Once or 24 hours.'),
    el('button', { class: 'gate-alt', type: 'button', onclick: () => useCode() }, 'Use the code instead'),
  )
  const keyField = el(
    'div',
    { class: 'field' },
    el('label', { for: 'gate-key' }, 'Sign-in key'),
    keyInput,
    el(
      'p',
      { class: 'fine mt6' },
      '16-key. No key? Make one.',
    ),
  )

  const nameField = el('div', { class: 'field' }, el('label', { for: 'gate-name' }, 'Your name'), nameInput)
  const switchLink = el('button', { class: 'gate-alt', type: 'button' }, 'Sign in with a key')
  switchLink.addEventListener('click', () => switchMode(state.mode === 'signin' ? 'create' : 'signin'))

  const form = el(
    'form',
    {
      onsubmit: async (ev: Event) => {
        ev.preventDefault()
        if (state.busy) return
        const signingIn = state.mode === 'signin'
        const usingInvite = state.mode === 'join' && !!activeInvite
        const name = nameInput.value.trim()
        if (!signingIn && !name) {
          err.textContent = 'Add your name.'
          return
        }
        if (signingIn && keyInput.value.replace(/[^0-9a-z]/gi, '').length !== 16) {
          err.textContent = 'Use your 16-char key.'
          keyInput.focus()
          return
        }
        state.busy = true
        submit.disabled = true
        err.textContent = ''
        const was = submit.textContent
        submit.textContent = signingIn ? 'Signing in…' : 'Opening…'
        try {
          const path =
            state.mode === 'create' ? '/api/circle' : state.mode === 'join' ? '/api/join' : '/api/signin'
          const device = deviceLabel()
          const body =
            state.mode === 'create'
              ? { name, circleName: circleInput.value.trim(), device }
              : state.mode === 'join'
                ? usingInvite
                  ? { name, invite: activeInvite, device }
                  : { name, code: codeInput.value, device }
                : { key: keyInput.value, device }
          const result = await api<{
            token: string
            me: Me
            circle: Circle
            members: Me[]
            reserved?: Reserved[]
            signInKey?: string
          }>(path, { body })
          S.token = result.token
          localStorage.setItem(LS.token, result.token)
          if (usingInvite) history.replaceState(null, '', location.pathname + location.hash)
          // The create/join response only proves the session. One boot request
          // then brings the whole first screen and seeds the offline snapshot,
          // so a brand-new member waits for the same single call as everyone.
          const next = await fetchBoot()
          if (!next && !S.token) return
          const fallback: Boot = {
            me: result.me,
            circle: result.circle,
            members: result.members || [result.me],
            reserved: result.reserved || [],
            messages: [],
            pinned: null,
            moments: [],
            counts: { messages: 0, photos: 0 },
            sparks: [],
            memories: [],
            config: S.config,
          }
          hydrate(next ?? fallback, 'server')
          if (result.signInKey) {
            const freshKey = result.signInKey
            setTimeout(() => openSignInKeySheet(freshKey, 'first'), 700)
          } else if (state.mode === 'create') {
            setTimeout(() => openPeople(true), 700)
          }
        } catch (e) {
          const code = errCode(e)
          err.textContent = errorText(code)
          if (code === 'invalid_invite') useCode()
          if (code === 'invalid_code') codeInput.focus()
          if (code === 'invalid_key') keyInput.focus()
          submit.disabled = false
          submit.textContent = was
          state.busy = false
        }
      },
    },
    nameField,
    circleField,
    codeField,
    inviteField,
    keyField,
    err,
    submit,
  )

  const seg = el(
    'div',
    { class: 'seg', role: 'tablist' },
    el(
      'button',
      {
        type: 'button',
        class: mode === 'create' ? 'on' : '',
        onclick: () => switchMode('create'),
      },
      'Start a circle',
    ),
    el(
      'button',
      { type: 'button', class: mode === 'join' ? 'on' : '', onclick: () => switchMode('join') },
      'Join one',
    ),
  )

  function switchMode(next: 'create' | 'join' | 'signin') {
    state.mode = next
    const signingIn = next === 'signin'
    const usingInvite = next === 'join' && !!activeInvite
    seg.hidden = signingIn
    ;(seg.children[0] as HTMLElement).className = next === 'create' ? 'on' : ''
    ;(seg.children[1] as HTMLElement).className = next === 'join' ? 'on' : ''
    nameField.hidden = signingIn
    circleField.hidden = next !== 'create'
    codeField.hidden = next !== 'join' || usingInvite
    inviteField.hidden = !usingInvite
    keyField.hidden = !signingIn
    submit.textContent = signingIn ? 'Sign in' : next === 'create' ? 'Create our circle' : 'Join the circle'
    switchLink.textContent = signingIn ? 'New? Start or join' : 'Sign in with a key'
    setTimeout(() => (signingIn ? keyInput : nameInput).focus({ preventScroll: true }), 60)
  }

  switchMode(mode)

  app.append(
    el(
      'div',
      { class: 'gate' },
      el(
        'div',
        { class: 'mark', 'aria-hidden': 'true' },
        el('img', { class: 'mark-img', src: '/icon-192.png', alt: '', width: 84, height: 84 }),
      ),
      el('h1', {}, 'Your people, ', el('span', {}, 'one tap'), ' away.'),
      el(
        'p',
        { class: 'lede' },
        'Private chat and more.',
      ),
      seg,
      form,
      switchLink,
      el(
        'p',
        { class: 'fine' },
        'No passwords.',
      ),
      el('a', { class: 'gate-alt', href: '/privacy' }, 'Privacy note'),
    ),
  )
}

/** The key is shown once; only its hash is kept. */
function openSignInKeySheet(key: string, mode: 'first' | 'created' | 'rotated') {
  const copy = {
    first: {
      title: 'Save your sign-in key',
      hint: 'Save this key.',
    },
    created: {
      title: 'Your sign-in key',
      hint: 'Save this key.',
    },
    rotated: {
      title: 'Your new sign-in key',
      hint: 'New key ends old.',
    },
  }[mode]
  openSheet((panel) => {
    panel.append(
      el('h2', {}, copy.title),
      hint(copy.hint),
      el('div', { class: 'codebox keybox' }, el('code', { class: 'code' }, key)),
    )
    panel.append(
      el(
        'button',
        { class: 'btn primary', type: 'button', onclick: () => copyText(key, 'key') },
        el('span', { class: 'btn-ic', html: ICON.copy }),
        'Copy key',
      ),
    )
    panel.append(
      el(
        'button',
        { class: 'btn mt8', type: 'button', onclick: () => closeSheet() },
        'Done',
      ),
    )
  })
}

/* ------------------------------------------------------------------ */
/* home shell                                                         */
/* ------------------------------------------------------------------ */

export { renderRejoinGate, renderGate, openSignInKeySheet }

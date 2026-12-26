// Lazy feature chunk: settings.
import type { Me } from '../app'
import { safeFilename, saveFile } from './files'
const {
  ACCENTS,
  ApiError,
  CHECKUP_NOTICE,
  ICON,
  KEY_NEED,
  LS,
  PREVIEW_NOTICE,
  S,
  Sound,
  TONE_NOTICE,
  api,
  applyAtmo,
  applyFs,
  applyTheme,
  askPrivacy,
  atmoDots,
  atmoName,
  autoGrow,
  checkupOn,
  clearLocalData,
  closeSheet,
  copyText,
  disablePush,
  el,
  enablePush,
  errCode,
  errorText,
  fine,
  hint,
  installFallback,
  isDesktopShell,
  isInstalledApp,
  isWidgetInstalled,
  makeSignInKey,
  markAtmo,
  offlineNow,
  openAdmin,
  openCheckup,
  openDevices,
  openPalette,
  openPeople,
  openSelfCheck,
  openSheet,
  phoneValid,
  platformKind,
  pn,
  previewOn,
  reconcile,
  refreshOrbit,
  reportCheckup,
  resetCheckupSent,
  savePushPrefs,
  setSettingsField,
  setView,
  signOut,
  switchInput,
  toast,
  toastError,
  toneOn,
  widgetUrl,
} = (window as any).__orbit as typeof import('../app')

export function openInstall() {
  localStorage.setItem(LS.installSeen, '1')
  const kind = platformKind()
  const url = location.origin + '/'
  const installed = isInstalledApp()
  const desktopShell = isDesktopShell()
  const native = !!S.canInstall
  const title = installed
    ? desktopShell
      ? 'Orbit installed'
      : 'Already installed'
    : native
      ? 'Your circle, one tap.'
      : kind === 'ios'
        ? 'Orbit, in two taps'
        : kind === 'desktop'
          ? 'Orbit on desktop'
          : 'Orbit at home'
  const subtitle = installed
    ? desktopShell
      ? 'No browser bar.'
      : 'No address bar.'
    : native
      ? 'Full screen.'
      : kind === 'ios'
        ? 'Share sheet. No store.'
        : 'With your apps.'
  const heroTitle = el('h2', {}, title)
  const heroHint = hint(subtitle)
  openSheet((panel) => {
    panel.append(
      el(
        'div',
        { class: 'install-hero' },
        el('div', { class: 'install-mark' }, el('img', { src: '/icon-192.png', alt: '', width: 76, height: 76 })),
        el(
          'div',
          { class: 'install-intro' },
          el('div', { class: 'install-kicker' }, 'ORBIT'),
          heroTitle,
          heroHint,
        ),
      ),
    )

    if (installed) {
      panel.append(
        el(
          'div',
          { class: 'install-done' },
          el('span', { class: 'install-done-ic', html: ICON.check }),
          el(
            'div',
            {},
            el('b', {}, desktopShell ? 'Desktop app' : 'Installed here'),
            el('span', {}, desktopShell ? 'Already Orbit.' : 'Already installed.'),
          ),
        ),
      )
    } else if (native) {
      const install = el(
        'button',
        { class: 'btn primary install-prompt', type: 'button' },
        el('span', { class: 'btn-ic', html: ICON.install }),
        'Install Orbit',
      )
      const nativeNote = el('p', { class: 'hint install-note' }, 'One tap installs.')
      const fallbackSlot = el('div', { class: 'install-fallback-slot' })
      install.addEventListener('click', async () => {
        const ev = S.canInstall
        S.canInstall = null
        install.disabled = true
        try {
          ev.prompt()
          const choice = await ev.userChoice
          if (choice && choice.outcome === 'accepted') {
            Sound.play('join')
            closeSheet()
            toast('Find Orbit at home.', 3200)
            return
          }
        } catch {
          /* fall through to the manual path below */
        }
        install.remove()
        nativeNote.remove()
        heroTitle.textContent = kind === 'ios' ? 'Orbit, in two taps' : kind === 'desktop' ? 'Orbit on desktop' : 'Orbit at home'
        heroHint.textContent = kind === 'ios' ? 'Share sheet. No store.' : 'Menu, Install.'
        fallbackSlot.append(installFallback(kind))
      })
      panel.append(install, nativeNote, fallbackSlot)
    } else {
      panel.append(installFallback(kind))
    }

    const widgetHere = isWidgetInstalled()
    const widgetCard = el(
      'button',
      { class: 'widget-card', type: 'button' },
      el('span', { class: 'widget-card-ic', html: ICON.orbit }),
      el(
        'div',
        { class: 'widget-card-copy' },
        el('b', {}, widgetHere ? 'Open Orbit Now' : 'Add Orbit Now to home'),
        el(
          'span',
          {},
          widgetHere ? 'Your tile is ready.' : 'Six last signals.',
        ),
      ),
      el('span', { class: 'widget-card-go', 'aria-hidden': 'true' }, '→'),
    )
    widgetCard.addEventListener('click', () => {
      closeSheet()
      openWidget()
    })
    panel.append(widgetCard)

    const shareBar = el(
      'div',
      { class: 'install-share' },
      el(
        'div',
        { class: 'install-share-head' },
        el('span', { class: 'install-share-ic', html: ICON.share }),
        el('div', {}, el('b', {}, 'Every device, one link'), el('span', {}, 'Send to you or circle.')),
      ),
    )
    const link = el('div', { class: 'linkrow' }, el('code', {}, url))
    link.append(
      el(
        'button',
        { class: 'btn small', type: 'button', onclick: () => copyText(url) },
        el('span', { class: 'btn-ic', html: ICON.copy }),
        'Copy',
      ),
    )
    shareBar.append(link)
    if (typeof navigator.share === 'function') {
      const share = el(
        'button',
        { class: 'btn small install-share-btn', type: 'button' },
        el('span', { class: 'btn-ic', html: ICON.share }),
        'Share link',
      )
      share.addEventListener('click', () => {
        navigator.share({ title: 'Orbit', text: 'Join my circle on Orbit.', url }).catch(() => undefined)
      })
      shareBar.append(share)
    }
    panel.append(shareBar)
    panel.append(fine('Share code in People.'))
  })
}

export function openPrivacyNote() {
  openSheet((panel) => {
    panel.append(el('h2', {}, 'Privacy note'))
    panel.append(fine('Also /privacy (no JS).'))
    const body = el('div', {}, fine('Loading note…'))
    panel.append(body)
    panel.append(
      el(
        'a',
        { class: 'btn small mt8', href: '/privacy' },
        'Open the web page',
      ),
    )
    // The full note is rendered from the same static page; keeping it out of
    // the main bundle saves more than 2 kB gzip on every launch.
    void fetch('/privacy')
      .then((res) => {
        if (!res.ok) throw new Error('privacy')
        return res.text()
      })
      .then((html) => {
        const sections = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('section')
        if (!sections.length) throw new Error('privacy')
        body.innerHTML = ''
        sections.forEach((section) => {
          const box = el('div', { class: 'field' }, el('label', {}, section.querySelector('h2')?.textContent || ''))
          section.querySelectorAll(':scope > p, :scope > ul').forEach((node) => {
            if (node.tagName === 'UL') {
              const list = el('ul', { class: 'privacy-list' })
              node.querySelectorAll('li').forEach((li) => list.append(el('li', {}, li.textContent || '')))
              box.append(list)
            } else box.append(fine(node.textContent || ''))
          })
          body.append(box)
        })
      })
      .catch(() => {
        body.innerHTML = ''
        body.append(
          el(
            'p',
            { class: 'fine' },
            'See /privacy: Lost key rule; honest description for a small private circle.',
          ),
        )
      })
  })
}

export function openSettings() {
  openSheet((panel) => {
    setView('settings')
    panel.append(el('h2', {}, 'Settings'))
    panel.append(hint(S.circle?.name || 'Orbit'))
    if (S.circle) {
      const days = Math.max(1, Math.ceil((Date.now() - S.circle.createdAt) / 86400000))
      panel.append(hint(`Together for ${days} ${days === 1 ? 'day' : 'days'}.`))
    }
    panel.append(
      el(
        'button',
        {
          class: 'settings-search',
          type: 'button',
          onclick: () => {
            const returnTo = document.querySelector<HTMLElement>('.nav-btn[data-view="settings"]')
            closeSheet(false, false, true)
            openPalette(returnTo)
          },
        },
        el('span', { html: ICON.search }),
        el('span', {}, 'Search & jump'),
        el('kbd', {}, 'Ctrl K'),
      ),
    )

    const name = el('input', { id: 'your-name', type: 'text', value: S.me?.name || '', maxlength: 24 })
    setSettingsField('name', name)
    name.addEventListener('change', async () => {
      const value = name.value.trim()
      if (!value || value === S.me?.name) return
      try {
        const res = await api<{ me: Me }>('/api/me', { method: 'PATCH', body: { name: value } })
        S.me!.name = res.me.name
        const idx = S.members.findIndex((m) => m.id === S.me!.id)
        if (idx >= 0) S.members[idx].name = res.me.name
        refreshOrbit()
        toast('Name updated')
      } catch (e) {
        toastError(e)
      }
    })
    panel.append(el('div', { class: 'field' }, el('label', { for: 'your-name' }, 'Your name'), name))

    const note = el('input', {
      id: 'your-note',
      type: 'text',
      value: S.me?.note || '',
      maxlength: 80,
      placeholder: 'Deep work until 3',
      autocomplete: 'off',
    })
    setSettingsField('note', note)
    const saveNote = el('button', { class: 'btn small primary', type: 'button' }, 'Save note')
    const saveNoteNow = async () => {
      if (saveNote.disabled) return
      const value = note.value.replace(/\s+/g, ' ').trim()
      if (value.length > 80) return
      saveNote.disabled = true
      try {
        const res = await api<{ me: Me }>('/api/me/note', { method: 'PATCH', body: { note: value } })
        S.me!.note = res.me.note
        const idx = S.members.findIndex((m) => m.id === S.me!.id)
        if (idx >= 0) S.members[idx].note = res.me.note
        refreshOrbit()
        toast(res.me.note ? 'Status note saved' : 'Status note cleared')
      } catch (e) {
        toastError(e)
      } finally {
        saveNote.disabled = false
      }
    }
    saveNote.addEventListener('click', () => void saveNoteNow())
    note.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') {
        ev.preventDefault()
        void saveNoteNow()
      }
    })
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', { for: 'your-note' }, 'Status note'),
        note,
        el('div', { class: 'phone-row' }, saveNote, pn('80 chars; circle only.')),
      ),
    )

    const phone = el('input', {
      id: 'your-phone',
      type: 'tel',
      value: S.me?.phone || '',
      maxlength: 24,
      autocomplete: 'tel',
      inputmode: 'tel',
      placeholder: '+31 6 1234 5678',
    })
    setSettingsField('phone', phone)
    const saveNumber = el('button', { class: 'btn small primary', type: 'button' }, 'Save number')
    const savePhone = async () => {
      const value = phone.value.replace(/\s+/g, ' ').trim()
      if (!phoneValid(value)) {
        toast('3–15 digits; + country.')
        phone.focus()
        return
      }
      saveNumber.disabled = true
      try {
        const res = await api<{ me: Me }>('/api/me/phone', { method: 'PATCH', body: { phone: value } })
        S.me!.phone = res.me.phone
        const idx = S.members.findIndex((m) => m.id === S.me!.id)
        if (idx >= 0) S.members[idx].phone = res.me.phone
        phone.value = res.me.phone || ''
        refreshOrbit()
        toast(res.me.phone ? 'Phone number saved' : 'Phone number removed')
      } catch (e) {
        toastError(e)
      } finally {
        saveNumber.disabled = false
      }
    }
    saveNumber.addEventListener('click', () => void savePhone())
    phone.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') {
        ev.preventDefault()
        void savePhone()
      }
    })
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', { for: 'your-phone' }, 'Your phone number'),
        phone,
        el(
          'div',
          { class: 'phone-row' },
          saveNumber,
          pn('Circle only.'),
        ),
      ),
    )

    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', {}, 'Signed-in devices'),
        el(
          'div',
          { class: 'phone-row' },
          el('button', { class: 'btn small', type: 'button', onclick: () => openDevices() }, 'Manage devices'),
          pn('Sign out a device.'),
        ),
      ),
    )

    let hasKey = !!S.me?.hasKey
    // The badge stays in Settings until a key exists, including after a key
    // is made on another device while this sheet is open.
    const keyBadge = el('span', { class: 'badge' }, 'No sign-in key')
    keyBadge.hidden = hasKey
    const newKey = el(
      'button',
      { class: `btn small key-create ${hasKey ? '' : 'primary'}`, type: 'button' },
      hasKey ? 'Create a new key' : 'Create a key',
    )
    const keyNote = pn(hasKey ? 'New key saved.' : 'No key yet. Make one.')
    const paintKey = () => {
      newKey.textContent = hasKey ? 'Create a new key' : 'Create a key'
      newKey.classList.toggle('primary', !hasKey)
      keyBadge.hidden = hasKey
      keyNote.textContent = hasKey ? 'New key saved.' : 'No key yet. Make one.'
    }
    // The key can be made on another device while this tab is open. Read the
    // status again so a first key never becomes a silent replacement.
    void api<{ me: Me }>('/api/me')
      .then((res) => {
        if (!S.me) return
        S.me.hasKey = !!res.me.hasKey
        if (S.me.hasKey !== hasKey) {
          hasKey = S.me.hasKey
          paintKey()
        }
      })
      .catch(() => undefined)
    newKey.addEventListener('click', async () => {
      if (newKey.disabled) return
      if (
        !confirm(
          hasKey ? 'New key retires old.' : 'Create a device key.',
        )
      )
        return
      newKey.disabled = true
      const result = await makeSignInKey(hasKey)
      if (result === 'exists') {
        hasKey = true
        paintKey()
        newKey.disabled = false
      } else if (result === 'error') {
        newKey.disabled = false
      }
    })
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('div', { class: 'label-row' }, el('label', {}, 'Sign-in key'), keyBadge),
        el('div', { class: 'phone-row' }, newKey, keyNote),
      ),
    )

    const fs = localStorage.getItem(LS.fs) || 'm'
    const segFs = el('div', { class: 'seg' })
    for (const [key, label] of [['s', 'Small'], ['m', 'Default'], ['l', 'Large']] as const) {
      segFs.append(
        el(
          'button',
          {
            type: 'button',
            class: fs === key ? 'on' : '',
            onclick: () => {
              localStorage.setItem(LS.fs, key)
              applyFs()
              ;[...segFs.children].forEach((c) => (c as HTMLElement).classList.remove('on'))
              ;(segFs.children[[...segFs.children].findIndex((c) => c.textContent === label)] as HTMLElement)?.classList.add('on')
            },
          },
          label,
        ),
      )
    }
    panel.append(el('div', { class: 'field' }, el('label', {}, 'Text size'), segFs))

    const sw = el('div', { class: 'swatches' })
    const chosen = localStorage.getItem(LS.theme) || 'amber'
    const chosenPreset = ACCENTS.find((x) => x.key === chosen)
    const chosenCustom = !chosenPreset && /^#[0-9a-f]{6}$/i.test(chosen)
    for (const accent of ACCENTS) {
      const dot = el('button', {
        class: `swatch ${chosen === accent.key ? 'on' : ''}`,
        type: 'button',
        'aria-label': accent.name,
        title: accent.name,
        style: { background: accent.a },
      })
      dot.addEventListener('click', () => {
        localStorage.setItem(LS.theme, accent.key)
        applyTheme()
        const kids = sw.children
        for (let i = 0; i < kids.length; i++) kids[i].classList.remove('on')
        dot.classList.add('on')
        Sound.play('pulse')
      })
      sw.append(dot)
    }
    const customDot = el(
      'label',
      {
        class: `swatch custom ${chosenCustom ? 'on' : ''}`,
        title: 'Mix your own accent',
      },
      el('input', {
        type: 'color',
        class: 'swatch-input',
        value: chosenCustom ? chosen : chosenPreset?.a || '#ffb86b',
        'aria-label': 'Custom accent colour',
        oninput: (ev: Event) => {
          const value = (ev.target as HTMLInputElement).value
          localStorage.setItem(LS.theme, value)
          applyTheme()
          for (const kid of Array.from(sw.children)) kid.classList.remove('on')
          customDot.classList.add('on')
          Sound.play('pulse')
        },
      }),
    )
    sw.append(customDot)
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', {}, 'Accent'),
        el('div', { class: 'accent-row' }, sw, el('span', { class: 'accent-note' }, 'Tap a colour.')),
      ),
    )

    const atmoNote = el('span', { class: 'accent-note' }, '')
    const circleBtn = el(
      'button',
      { class: 'btn small ghost', type: 'button', onclick: () => { localStorage.removeItem(LS.atmos); applyAtmo(); paintAtmo() } },
      'Use circle',
    )
    const paintAtmo = () => {
      const local = localStorage.getItem(LS.atmos)
      markAtmo(atmoRow, local || S.circle?.atmo || 'midnight')
      const name = atmoName(S.circle?.atmo)
      atmoNote.textContent = local ? `Your pick. Circle: ${name}.` : `Circle colour: ${name}.`
      circleBtn.hidden = !local
    }
    const atmoRow = atmoDots((key) => {
      localStorage.setItem(LS.atmos, key)
      applyAtmo()
      paintAtmo()
      Sound.play('pulse')
    })
    paintAtmo()
    panel.append(
      el('div', { class: 'field' }, el('label', {}, 'Atmosphere'), el('div', { class: 'accent-row' }, atmoRow, atmoNote), circleBtn),
    )

    let soundOn = localStorage.getItem(LS.sound) !== 'off'
    const soundLabel = () => `${soundOn ? ICON.volume : ICON.mute}<span>${soundOn ? 'Sounds on' : 'Sounds off'}</span>`
    const soundBtn = el('button', { class: `btn ${soundOn ? '' : 'ghost'}`, type: 'button', html: soundLabel() })
    soundBtn.addEventListener('click', () => {
      soundOn = !soundOn
      localStorage.setItem(LS.sound, soundOn ? 'on' : 'off')
      soundBtn.innerHTML = soundLabel()
      soundBtn.className = `btn ${soundOn ? '' : 'ghost'}`
      if (soundOn) Sound.play('pulse')
    })
    panel.append(el('div', { class: 'field' }, el('label', {}, 'Sound effects'), soundBtn))

    // notifications: permission is asked only from this switch
    const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    let pushOn = false
    let pushBusy = false
    let pushTouched = false
    const pushInput = switchInput('Notifications')
    const pushNote = pn('')
    const testBtn = el(
      'button',
      {
        class: 'btn small wide mb8',
        type: 'button',
        hidden: true,
        onclick: async () => {
          try {
            const res = await api<{ sent: number; results: string[] }>('/api/push/test', { method: 'POST' })
            toast(res.sent ? `Test sent to ${res.sent} device(s)` : 'No device yet')
          } catch (e) {
            toastError(e)
          }
        },
      },
      'Send test alert',
    )
    const paintPush = (note: string, canToggle = true) => {
      pushInput.checked = pushOn
      pushInput.disabled = !canToggle || pushBusy
      pushNote.textContent = note
      testBtn.hidden = !pushOn || !S.config.pushKey
    }
    const pushOffNote = 'Off. Tap for alerts.'
    // iPhone web push has no action buttons; Android and desktop alerts do.
    const pushActionsNote = pn(
      platformKind() === 'ios'
        ? 'iPhone alerts open Orbit. No Reply button.'
        : 'Android and desktop alerts have Reply and Open buttons.',
    )
    if (!S.config.pushKey) paintPush('Push not set up.', false)
    else if (!pushSupported) paintPush('No alerts here.', false)
    else if (Notification.permission === 'denied') paintPush('Alerts blocked.', false)
    else {
      paintPush(pushOffNote)
      // Without granted permission there is no push subscription to read, and
      // Playwright WebKit can freeze while querying PushManager on an active
      // worker. Only read it when the browser has allowed notifications.
      if (Notification.permission === 'granted') {
        void navigator.serviceWorker.ready
          .then((reg) => reg.pushManager.getSubscription())
          .then((sub) => {
            if (!pushInput.isConnected || pushBusy || pushTouched) return
            if (sub) {
              pushOn = true
              paintPush('Alerts on.')
            }
          })
          .catch(() => undefined)
      }
    }
    pushInput.addEventListener('change', async () => {
      if (pushBusy) return
      pushTouched = true
      if (offlineNow) {
        pushInput.checked = pushOn
        toast('Offline. Try later.')
        return
      }
      pushBusy = true
      pushInput.disabled = true
      const wantOn = pushInput.checked
      const ok = wantOn ? await enablePush() : await disablePush()
      pushBusy = false
      if (ok) pushOn = wantOn
      const blocked = pushSupported && Notification.permission === 'denied'
      paintPush(
        blocked
          ? 'Alerts blocked.'
          : pushOn
            ? 'Alerts on.'
            : pushOffNote,
        !blocked,
      )
    })
    const prefSwitch = (label: string, key: string, onNote: string, offNote: string) => {
      const input = switchInput(label)
      const note = pn('')
      const paint = () => {
        input.checked = localStorage.getItem(key) === 'on'
        note.textContent = input.checked ? onNote : offNote
      }
      paint()
      input.onchange = () => {
        localStorage.setItem(key, input.checked ? 'on' : 'off')
        paint()
        void savePushPrefs()
      }
      return el('div', { class: 'field' }, el('label', { class: 'toggle-row' }, el('span', {}, label), input), note)
    }
    const privacy = el('div', { class: 'field' }, el('label', {}, 'Privacy'))
    const tonePref = switchInput('Tone assist')
    const toneNote = pn('')
    const paintTone = () => {
      tonePref.checked = toneOn() && S.config.ai
      tonePref.disabled = !S.config.ai
      toneNote.textContent = !S.config.ai ? 'Not set up here.' : toneOn() ? 'On. Text goes outside.' : 'Off. Button hidden.'
    }
    paintTone()
    tonePref.addEventListener('change', () => {
      if (!tonePref.checked) {
        localStorage.setItem(LS.tone, 'off')
        paintTone()
        autoGrow()
        return
      }
      tonePref.checked = false
      askPrivacy('Use tone assist?', TONE_NOTICE, () => {
        localStorage.setItem(LS.tone, 'on')
        paintTone()
        autoGrow()
      })
    })
    privacy.append(el('label', { class: 'toggle-row' }, el('span', {}, 'Tone assist'), tonePref), toneNote)
    const previewPref = switchInput('Push previews')
    const previewNote = pn('')
    const paintPreview = () => {
      const on = previewOn()
      previewPref.checked = on
      previewNote.textContent = on ? 'On. Sender and text sent.' : 'Off. No message text.'
    }
    paintPreview()
    previewPref.addEventListener('change', () => {
      if (!previewPref.checked) {
        localStorage.setItem(LS.preview, 'off')
        paintPreview()
        void savePushPrefs()
        return
      }
      previewPref.checked = false
      askPrivacy('Show push previews?', PREVIEW_NOTICE, () => {
        localStorage.setItem(LS.preview, 'on')
        paintPreview()
        void savePushPrefs()
      })
    })
    privacy.append(el('label', { class: 'toggle-row' }, el('span', {}, 'Push previews'), previewPref), previewNote)
    const devPref = switchInput('Device checkup')
    const devNote = pn('')
    const paintDev = () => {
      devPref.checked = checkupOn()
      devNote.textContent = devPref.checked ? 'On. Shared with the circle.' : 'Off. Not shared.'
    }
    paintDev()
    devPref.addEventListener('change', () => {
      if (!devPref.checked) {
        localStorage.setItem(LS.checkup, 'off')
        paintDev()
        void api('/api/checkup', { method: 'DELETE' }).catch(() => undefined)
        return
      }
      devPref.checked = false
      askPrivacy('Share device checkup?', CHECKUP_NOTICE, () => {
        localStorage.setItem(LS.checkup, 'on')
        paintDev()
        resetCheckupSent()
        void reportCheckup()
      })
    })
    privacy.append(el('label', { class: 'toggle-row' }, el('span', {}, 'Device checkup'), devPref), devNote)
    panel.append(
      el('div', { class: 'field' }, el('label', { class: 'toggle-row' }, el('span', {}, 'Notifications'), pushInput), pushNote, pushActionsNote),
      testBtn,
      prefSwitch('Mute this room', LS.mute, 'On. No alerts from this room.', 'Off. Alerts arrive here.'),
      prefSwitch('Quiet hours', LS.quiet, 'On. 22:00–07:00. Asks still arrive.', 'Off. Alerts always arrive.'),
      privacy,
    )

    const installed = isInstalledApp()
    const kind = platformKind()
    const getAppLabel = installed
      ? 'Orbit Now'
      : S.canInstall || kind === 'desktop'
        ? 'Install Orbit'
        : kind === 'ios'
          ? 'Install on iOS'
          : 'Install on Android'
    const getApp = el(
      'button',
      { class: 'btn', type: 'button' },
      el('span', { class: 'btn-ic', html: ICON.install }),
      getAppLabel,
    )
    getApp.addEventListener('click', () => {
      closeSheet(false, false, !installed)
      if (installed) openWidget()
      else openInstall()
    })
    panel.append(el('div', { class: 'mb8' }, getApp))
    if (!installed) {
      panel.append(
        el(
          'p',
          { class: 'hint' },
          kind === 'ios'
            ? 'Safari: Share → Home.'
            : kind === 'android'
              ? 'Chrome: menu, Install.'
              :         'Use the address bar.',
        ),
      )
    }

    const isOwner = !!(S.me && S.members[0]?.id === S.me.id)
    const topRow = el(
      'div',
      { class: 'row mt14' },
      ...(isOwner
        ? [el('button', { class: 'btn small', type: 'button', onclick: () => { closeSheet(false, false, true); openPeople() } }, 'Invite people')]
        : []),
      el('button', { class: 'btn small', type: 'button', onclick: () => { closeSheet(); openWidget() } }, 'Widget'),
    )
    if (isOwner) {
      topRow.append(
        el('button', { class: 'btn small', type: 'button', onclick: () => { closeSheet(); openAdmin() } }, 'Admin dashboard'),
      )
    }
    panel.append(topRow)

    const selfCheckBtn = el(
      'button',
      { class: 'btn small', type: 'button', onclick: () => openSelfCheck() },
      'Run self-check',
    )
    const checkupBtn = el(
      'button',
      { class: 'btn small', type: 'button', onclick: () => openCheckup() },
      'Device checkup',
    )
    const clearLocalBtn = el('button', { class: 'btn small danger', type: 'button' }, 'Clear local data') as HTMLButtonElement
    clearLocalBtn.addEventListener('click', async () => {
      if (
        !confirm('Clear local data? Key stays.')
      )
        return
      clearLocalBtn.disabled = true
      try {
        await clearLocalData()
        toast('Local data cleared')
      } finally {
        clearLocalBtn.disabled = false
      }
    })
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', {}, 'This device'),
        el('div', { class: 'phone-row' }, selfCheckBtn, checkupBtn, clearLocalBtn),
        pn('Private checks.'),
      ),
    )

    const exportBtn = el('button', { class: 'btn small', type: 'button' }, 'Export my data')
    exportBtn.addEventListener('click', async () => {
      if (exportBtn.disabled || !S.token) return
      exportBtn.disabled = true
      exportBtn.textContent = 'Preparing export…'
      try {
        const res = await fetch('/api/export', {
          headers: { authorization: `Bearer ${S.token}` },
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (!res.ok) {
          let code = `http_${res.status}`
          try {
            const data = await res.json()
            if (data?.error) code = data.error
          } catch {
            /* not JSON */
          }
          throw new ApiError(code, res.status)
        }
        const blob = await res.blob()
        const name = `orbit-${safeFilename(S.circle?.name || 'circle')}-${new Date().toISOString().slice(0, 10)}.zip`
        if (await saveFile(name, blob)) toast('Export ready')
      } catch (e) {
        toastError(e)
      } finally {
        exportBtn.disabled = false
        exportBtn.textContent = 'Export my data'
      }
    })
    const deleteDataBtn = el('button', { class: 'btn small danger', type: 'button' }, 'Delete my data') as HTMLButtonElement
    deleteDataBtn.addEventListener('click', async () => {
      if (!confirm('Delete all your messages? This cannot be undone.')) return
      deleteDataBtn.disabled = true
      try {
        await api('/api/me/delete-data', { method: 'POST' })
        await reconcile()
        toast('Messages deleted.', 3600)
      } catch (e) {
        toastError(e)
      } finally {
        deleteDataBtn.disabled = false
      }
    })
    panel.append(
      el(
        'div',
        { class: 'field' },
        el('label', {}, 'Your data'),
        el(
          'div',
          { class: 'phone-row' },
          exportBtn,
          deleteDataBtn,
          el('button', { class: 'btn small', type: 'button', onclick: () => openPrivacyNote() }, 'Privacy note'),
        ),
        pn('Export; delete wipes.'),
      ),
    )
    panel.append(
      el(
        'button',
        {
          class: 'btn mt14',
          type: 'button',
          onclick: () => {
            if (!S.me?.hasKey) {
              toast(KEY_NEED, 4200)
              return
            }
            if (!confirm('Sign out? Seat stays.')) return
            closeSheet()
            signOut()
          },
        },
        'Sign out',
      ),
    )

    panel.append(
      el(
        'button',
        {
          class: 'btn danger mt10',
          type: 'button',
          onclick: async () => {
            if (!confirm('Leave? Content goes.')) return
            try {
              await api('/api/leave', { method: 'POST' })
            } catch (e) {
              const code = errCode(e)
              if (code === 'unauthorized') {
                closeSheet()
                signOut()
                return
              }
              toast(errorText(code))
              return
            }
            // The realtime leave broadcast can land before this response and
            // already close the sheet, sign out and toast once. Do not do it
            // a second time; signOut() closes the sheet without history.back().
            if (!S.token) return
            signOut()
            toast('You left the circle.', 4000)
          },
        },
        'Leave the circle',
      ),
    )

    if (S.members.length <= 1) {
      panel.append(
        el(
          'button',
          {
            class: 'btn danger',
            type: 'button',
            style: { marginTop: '10px' },
            onclick: async () => {
              if (
                !confirm(`Delete "${S.circle?.name || 'this circle'}" and all its data?`)
              )
                return
              try {
                await api('/api/circle', { method: 'DELETE' })
              } catch (e) {
                toastError(e)
                return
              }
              closeSheet()
              signOut()
              toast('Circle deleted')
            },
          },
          'Delete the circle',
        ),
      )
    }

    panel.append(
      el(
        'p',
        { class: 'fine mt16' },
        `${S.config.version ? `Orbit ${S.config.version}` : 'Orbit'}${S.config.build ? ` · build ${S.config.build}` : ''} · server can read messages.`,
      ),
    )
  })
}

export function openWidgetHelp(url: string) {
  openSheet((panel) => {
    panel.append(
      el('h2', {}, 'Install Orbit Now'),
      el(
        'p',
        { class: 'fine' },
        'Open Orbit in browser.',
      ),
    )
    const link = el('div', { class: 'linkrow' }, el('code', {}, url))
    link.append(
      el(
        'button',
        { class: 'btn small', type: 'button', onclick: () => copyText(url) },
        el('span', { class: 'btn-ic', html: ICON.copy }),
        'Copy',
      ),
    )
    panel.append(link)
  })
}

export function handoffWidgetToken(target: Window) {
  if (!S.token) return
  const origin = location.origin
  const token = S.token
  let settled = false
  const stop = () => {
    if (settled) return
    settled = true
    window.removeEventListener('message', onMessage)
    window.clearTimeout(timer)
  }
  const onMessage = (ev: MessageEvent) => {
    if (settled || ev.origin !== origin || ev.source !== target) return
    if (ev.data?.type !== 'orbit-mini-ready') return
    try {
      target.postMessage({ type: 'orbit-handoff', token }, origin)
    } catch {
      /* the mini falls back to its own sign-in or shared storage */
    }
    stop()
  }
  const timer = window.setTimeout(stop, 15000)
  window.addEventListener('message', onMessage)
}

export function openWidget() {
  // Orbit Now is a separate, installable home-screen surface. Carry the
  // install intent until it has its own icon, and mark the source so a launch
  // inside the installed full app cannot be mistaken for an installed widget.
  // A new browser window gets the session over a same-origin handshake, never
  // in the URL. Same-tab navigation keeps the token already on this device.
  const installed = isWidgetInstalled()
  const url = widgetUrl({ install: !installed, fromOrbit: true })
  if (!installed && isInstalledApp()) {
    // An installed PWA has no browser chrome, so its own install prompt cannot
    // fire. Open the widget page in a browser context and keep Orbit open.
    // WebView2 cannot leave its own window; give the user a copyable link there
    // instead of navigating the chrome-less app to a page it cannot install.
    if (isDesktopShell()) {
      openWidgetHelp(url)
      return
    }
    const opened = window.open(url, '_blank')
    if (opened) {
      handoffWidgetToken(opened)
      return
    }
    openWidgetHelp(url)
    return
  }
  location.href = url
}


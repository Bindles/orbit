// Lazy feature chunk: install sheet, privacy note and Orbit Now helpers.
const {
  ICON,
  LS,
  S,
  Sound,
  closeSheet,
  copyText,
  el,
  fine,
  hint,
  installFallback,
  isDesktopShell,
  isInstalledApp,
  isWidgetInstalled,
  openSheet,
  platformKind,
  toast,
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

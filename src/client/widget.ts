// One contract for the full app and the Orbit Now home-screen surface.
// Keeping the storage key, install URL and platform check here means the two
// bundles cannot disagree about whether the widget is already there.

export const TOKEN_KEY = 'orbit.token'
export const WIDGET_KEY = 'orbit.widget.installed'
export const WIDGET_START = '/mini?widget=1'

export function isWidgetInstalled(): boolean {
  try {
    return localStorage.getItem(WIDGET_KEY) === '1'
  } catch {
    return false
  }
}

export function markWidgetInstalled(on = true): void {
  try {
    if (on) localStorage.setItem(WIDGET_KEY, '1')
    else localStorage.removeItem(WIDGET_KEY)
  } catch {
    /* private mode */
  }
}

export function widgetUrl(opts: { install?: boolean; fromOrbit?: boolean } = {}): string {
  const url = new URL(WIDGET_START, location.origin)
  if (opts.install) url.searchParams.set('install', '1')
  if (opts.fromOrbit) url.searchParams.set('from', 'orbit')
  return url.pathname + url.search
}

export function platformKind(): 'ios' | 'android' | 'desktop' {
  const ua = navigator.userAgent || ''
  if (/iPad|iPhone|iPod/.test(ua) || ((navigator as any).platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1)) {
    return 'ios'
  }
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

// M7 toast rules: one stack of at most two, short text (48 characters at
// most), placed above the composer. Kept DOM-free so the unit tests are cheap.

export const TOAST_MAX = 2
export const TOAST_CHARS = 48

export function toastText(message: string, max = TOAST_CHARS): string {
  const text = message.replace(/\s+/g, ' ').trim()
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

// How many of the oldest toasts to drop before a new one joins the stack.
export function toastDrop(active: number, max = TOAST_MAX): number {
  return Math.max(0, active - max + 1)
}

// Bottom offset in px from the layout viewport to sit 8px above the composer
// dock, or 0 to keep the CSS fallback when the dock is off screen.
export function toastLift(viewBottom: number, dockTop: number): number {
  const lift = viewBottom - dockTop + 8
  return dockTop > 40 && lift > 56 ? Math.round(lift) : 0
}

// A member who joined before sign-in keys gets one gentle offer per week, and
// never again once a key exists.
export const KEY_NUDGE_EVERY = 7 * 24 * 60 * 60 * 1000

/**
 * Whether the no-key offer is due, given the stored shown time in ms.
 * 0 or anything unreadable (including the old '1' flag) counts as never shown.
 */
export function keyNudgeDue(shownAt: number, now: number): boolean {
  if (!Number.isFinite(shownAt) || shownAt <= 0) return true
  return now - shownAt >= KEY_NUDGE_EVERY
}

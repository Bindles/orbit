// Lazy chunk loader with retry support. One promise is kept per loader so a
// second tap while a chunk is downloading does not fetch it twice. A failed
// load clears the slot and reports the error; the next call tries again.

export type Loader<T> = () => Promise<T>

export function lazyLoader<T>(load: Loader<T>, onError: (error: unknown) => void): Loader<T> {
  let pending: Promise<T> | null = null
  return () => {
    if (!pending) {
      pending = load().catch((error) => {
        pending = null
        onError(error)
        throw error
      })
    }
    return pending
  }
}

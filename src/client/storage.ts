// Guarded localStorage. Some browsers throw on any access (private mode, blocked
// storage, full disk). Reads and writes then fall back to memory, so startup and
// saved settings never crash the app.

export type SafeStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  keys(): string[]
}

export function safeStorage(win?: { localStorage?: Storage } | null): SafeStorage {
  let real: Storage | null = null
  try {
    real = win?.localStorage ?? null
  } catch {
    real = null
  }
  const mem: Record<string, string> = {}
  const keys = () => {
    let list: string[] = []
    try {
      if (real) list = Object.keys(real)
    } catch {
      /* blocked storage reads as empty */
    }
    return [...new Set([...list, ...Object.keys(mem)])]
  }
  return {
    getItem(k) {
      if (k in mem) return mem[k]
      try {
        return real?.getItem(k) ?? null
      } catch {
        return null
      }
    },
    setItem(k, v) {
      mem[k] = v
      try {
        real?.setItem(k, v)
      } catch {
        /* keep the memory copy */
      }
    },
    removeItem(k) {
      delete mem[k]
      try {
        real?.removeItem(k)
      } catch {
        /* ignore */
      }
    },
    keys,
  }
}

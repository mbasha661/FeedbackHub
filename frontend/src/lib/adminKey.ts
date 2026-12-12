/** Admin API key: sessionStorage only (never localStorage), per CLAUDE.md. */

export const ADMIN_KEY_STORAGE_KEY = 'ffg.adminKey'

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function getAdminKey(): string | null {
  const value = getStorage()?.getItem(ADMIN_KEY_STORAGE_KEY)
  return value ? value : null
}

export function setAdminKey(key: string): void {
  try {
    getStorage()?.setItem(ADMIN_KEY_STORAGE_KEY, key.trim())
  } catch {
    // storage disabled: key only lives for this render
  }
}

export function clearAdminKey(): void {
  getStorage()?.removeItem(ADMIN_KEY_STORAGE_KEY)
}

export const adminKey = { get: getAdminKey, set: setAdminKey, clear: clearAdminKey }

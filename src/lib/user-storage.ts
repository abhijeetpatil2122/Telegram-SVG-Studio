/* Per-user localStorage scoping (v8.14.5).
   localStorage is shared by every Telegram account used in the same
   WebView, so a bare global key leaks one account's data into the
   next account on the same phone (the v8.14.3 Inventory bug class).
   Low-stakes per-user values (favourites, download count, theme,
   recent colours, the settings mirror) are stored under
   `<base>:<telegramUserId>`; dev / no-user sessions use
   `<base>:dev` and never touch Telegram data.

   Legacy migration is claim-and-delete: the first real account that
   reads a value it has no scoped copy of yet claims the old global
   value into its scoped key and deletes the global key, so no other
   account can pick it up afterwards. That preserves existing users'
   data without a server round-trip, at the cost of one caveat: if
   two accounts share a device, whichever opens the updated app
   first claims the legacy values — the owner should open their main
   account once before testing a second account. Dev/no-user reads
   never claim (and never see) the legacy global value. */

export const FAVOURITES_KEY = 'sf-fav-templates'
export const DOWNLOADS_KEY = 'sf-downloads'
export const THEME_KEY = 'sf-theme'
export const RECENT_COLOURS_KEY = 'sf-recent-colours'

export type UserStorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem?: (key: string) => void
}

function isRealUserId(userId: number | null | undefined): userId is number {
  return typeof userId === 'number' && Number.isSafeInteger(userId) && userId > 0
}

export function scopedStorageKey(base: string, userId: number | null | undefined): string {
  return isRealUserId(userId) ? `${base}:${userId}` : `${base}:dev`
}

/** Read this account's value, claiming the legacy global value on
    first read (real accounts only — see header). Null when absent. */
export function readUserStorage(
  storage: UserStorageLike, base: string, userId: number | null | undefined,
): string | null {
  try {
    const scoped = storage.getItem(scopedStorageKey(base, userId))
    if (scoped !== null) return scoped
    if (!isRealUserId(userId)) return null
    const legacy = storage.getItem(base)
    if (legacy === null) return null
    try { storage.setItem(scopedStorageKey(base, userId), legacy) } catch { /* quota */ }
    try { storage.removeItem?.(base) } catch { /* optional */ }
    return legacy
  } catch {
    return null
  }
}

export function writeUserStorage(
  storage: UserStorageLike, base: string, userId: number | null | undefined, value: string,
): void {
  try {
    storage.setItem(scopedStorageKey(base, userId), value)
  } catch { /* quota */ }
}

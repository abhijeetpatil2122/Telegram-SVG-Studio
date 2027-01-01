import type { TelegramWebApp } from './telegram.js'

/** Structural twin of app/types Creation (kept local so this lib
    stays importable from NodeNext tests without the app graph). */
export type StoredCreation = {
  id: string
  title: string
  kind: string
  created: number
  thumb?: string
  filename?: string
  dataUrl?: string
}

/* Per-user Inventory (v8.14.3). Creations live in localStorage on
   the device (no server/blob copy), but localStorage is shared by
   every Telegram account used in the same WebView — the old single
   'sf-creations' key meant a second account on the same phone saw
   the first account's whole Inventory. Storage is now keyed by
   Telegram user id; the legacy global key is migrated only into
   the server-verified owner's inventory (see App), never into
   whoever opens the app next, and then removed. */

export const LEGACY_CREATIONS_KEY = 'sf-creations'

export function creationsStorageKey(userId: number | null | undefined): string {
  return userId && Number.isSafeInteger(userId) && userId > 0
    ? `sf-creations:${userId}`
    : 'sf-creations:dev'
}

/** Telegram user id for storage scoping only (never auth — the
    server verifies initData for anything that matters). */
export function telegramUserId(tg: TelegramWebApp | undefined): number | null {
  const unsafe = tg?.initDataUnsafe?.user?.id
  if (typeof unsafe === 'number' && unsafe > 0) return unsafe
  try {
    const user = new URLSearchParams(tg?.initData || '').get('user')
    const id = user ? (JSON.parse(user) as { id?: unknown }).id : null
    return typeof id === 'number' && id > 0 ? id : null
  } catch {
    return null
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function parseCreations(raw: string | null): StoredCreation[] {
  try {
    const parsed = JSON.parse(raw || '[]') as unknown
    return Array.isArray(parsed)
      ? parsed.filter((c): c is StoredCreation => Boolean(c && typeof c === 'object' && 'id' in c))
      : []
  } catch {
    return []
  }
}

export function loadCreations(storage: StorageLike, userId: number | null | undefined): StoredCreation[] {
  try {
    return parseCreations(storage.getItem(creationsStorageKey(userId)))
  } catch {
    return []
  }
}

export function saveCreations(
  storage: StorageLike, userId: number | null | undefined, creations: StoredCreation[],
): void {
  try {
    storage.setItem(creationsStorageKey(userId), JSON.stringify(creations.slice(0, 60)))
  } catch { /* quota */ }
}

/** Clear only this user's inventory storage. Other accounts'
    scoped keys and the legacy global key are deliberately left
    untouched — clearing must never reach across accounts. The
    shell also empties its creations state, whose save effect then
    writes an empty list back under this same scoped key. */
export function clearCreations(
  storage: StorageLike, userId: number | null | undefined,
): void {
  try {
    storage.removeItem(creationsStorageKey(userId))
  } catch { /* storage unavailable; state still empties */ }
}

/** One-time legacy migration, owner only: merge the old global
    inventory into the owner's, dedupe by id, remove the global key
    so no other account can ever pick it up. Returns the merged
    list, or null when there was nothing to migrate. */
export function migrateLegacyCreations(
  storage: StorageLike, userId: number | null | undefined, current: StoredCreation[],
): StoredCreation[] | null {
  if (!userId) return null
  let legacyRaw: string | null = null
  try { legacyRaw = storage.getItem(LEGACY_CREATIONS_KEY) } catch { return null }
  if (!legacyRaw) return null
  const legacy = parseCreations(legacyRaw)
  try { storage.removeItem(LEGACY_CREATIONS_KEY) } catch { /* optional */ }
  if (!legacy.length) return null
  const seen = new Set(current.map(c => c.id))
  const merged = [...current, ...legacy.filter(c => !seen.has(c.id))]
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .slice(0, 60)
  saveCreations(storage, userId, merged)
  return merged
}

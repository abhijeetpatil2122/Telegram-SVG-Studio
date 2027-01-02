import type { TelegramWebApp } from './telegram.js'
import {
  cloudAvailable, cloudGetChunked, cloudRemoveChunked, cloudSetChunked,
} from './cloud-storage.js'

/** How to rebuild a preset creation exactly (v8.14.17): preset +
    the exact creation params + output target. A few hundred chars
    for text designs instead of a ~400KB file, so Inventory syncs
    through CloudStorage and regenerates on demand. `orderId` is
    the paid order that bought this exact design — the server
    re-verifies it (owner + preset + design hash + paid + already
    exported) before regenerating a paid creation, so a recipe
    alone never bypasses payment. */
export type CreationRecipe = {
  presetId: string
  params: Record<string, unknown>
  target: 'sticker' | 'emoji'
  orderId?: string
}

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
  recipe?: CreationRecipe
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

/** Persist creations (newest first), quota-aware. Each creation can
    carry a ~400KB base64 dataUrl plus a 512px thumbnail, so the
    60-item cap alone can far exceed the ~5MB localStorage quota
    (shared by every account in the WebView). The old save swallowed
    the quota error and persisted nothing: new creations showed for
    the session, then vanished on reopen while the old list froze.
    Now a failed write trims oldest-first — stored file data, then
    thumbnails, then whole oldest entries — retrying until it fits,
    so the newest creation always lands. Returns what was actually
    persisted. A failed setItem leaves the previous value intact,
    so retrying with a smaller payload is safe. */
export function saveCreations(
  storage: StorageLike, userId: number | null | undefined, creations: StoredCreation[],
): StoredCreation[] {
  const key = creationsStorageKey(userId)
  let list = creations.slice(0, 60).map(c => ({ ...c }))
  for (;;) {
    try {
      storage.setItem(key, JSON.stringify(list))
      return list
    } catch {
      // Oldest entry still carrying file data loses it first.
      let idx = -1
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].dataUrl) { idx = i; break }
      }
      if (idx >= 0) { delete list[idx].dataUrl; continue }
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].thumb) { idx = i; break }
      }
      if (idx >= 0) { delete list[idx].thumb; continue }
      if (list.length > 1) { list = list.slice(0, -1); continue }
      // One bare entry still does not fit: storage is unavailable
      // or full of other keys. Keep the previous value untouched.
      return []
    }
  }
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

/* ---------- CloudStorage Inventory (v8.14.17) ----------
   The cloud document is a compact index: metadata + recipe per
   creation, chunked under the 4096-char value cap. File data and
   thumbnails never go to the cloud for recipe creations — they
   regenerate server-side (paid ones entitlement-checked) and are
   cached locally only, trimmed by the quota-aware local save.
   Convert creations have no recipe; their file data syncs only
   while it is small, otherwise they stay local (honest limit:
   a big converted file cannot live in CloudStorage). */

export const INVENTORY_CLOUD_KEY = 'sf-inventory-v2'
/** Cloud index budget in chars (~46 chunks). Oldest convert file
    data/thumbs trim first, then oldest entries stay local-only. */
export const INVENTORY_CLOUD_BUDGET = 160_000
export const INVENTORY_MAX_ITEMS = 60

function isRecipe(value: unknown): value is CreationRecipe {
  if (!value || typeof value !== 'object') return false
  const r = value as Partial<CreationRecipe>
  return typeof r.presetId === 'string' && Boolean(r.presetId)
    && Boolean(r.params) && typeof r.params === 'object' && !Array.isArray(r.params)
    && (r.target === 'sticker' || r.target === 'emoji')
    && (r.orderId === undefined || typeof r.orderId === 'string')
}

/** Strip a creation to its cloud form: recipe creations drop file
    data + thumbnail (regenerable); convert creations keep theirs
    until the budget trimmer needs the room. */
export function cloudCreation(c: StoredCreation): StoredCreation {
  const base: StoredCreation = {
    id: c.id, title: c.title, kind: c.kind, created: c.created, filename: c.filename,
  }
  if (c.recipe && isRecipe(c.recipe)) return { ...base, recipe: c.recipe }
  return { ...base, thumb: c.thumb, dataUrl: c.dataUrl }
}

export function serializeCloudInventory(creations: StoredCreation[]): string {
  let items = creations.slice(0, INVENTORY_MAX_ITEMS).map(cloudCreation)
  const render = () => JSON.stringify({ v: 2, items })
  // Budget trim, oldest first: convert file data, then thumbs,
  // then whole oldest entries (they remain in the local cache).
  while (render().length > INVENTORY_CLOUD_BUDGET) {
    let idx = -1
    for (let i = items.length - 1; i >= 0; i--) if (items[i].dataUrl) { idx = i; break }
    if (idx >= 0) { items = items.map((c, i) => i === idx ? { ...c, dataUrl: undefined } : c); continue }
    for (let i = items.length - 1; i >= 0; i--) if (items[i].thumb) { idx = i; break }
    if (idx >= 0) { items = items.map((c, i) => i === idx ? { ...c, thumb: undefined } : c); continue }
    if (items.length > 1) { items = items.slice(0, -1); continue }
    break
  }
  return render()
}

export function parseCloudInventory(raw: string | null | undefined): StoredCreation[] | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; items?: unknown }
    if (parsed.v !== 2 || !Array.isArray(parsed.items)) return null
    return parsed.items
      .filter((c): c is StoredCreation => Boolean(
        c && typeof c === 'object' && typeof (c as StoredCreation).id === 'string'))
      .map(c => ({
        ...c,
        recipe: isRecipe(c.recipe) ? c.recipe : undefined,
      }))
      .slice(0, INVENTORY_MAX_ITEMS)
  } catch { return null }
}

/** Merge cloud index with the local cache by id: cloud recipe +
    local file/thumb cache combine; local-only creations (convert,
    or made offline) survive and upload on the next sync. */
export function mergeCreations(
  cloud: StoredCreation[], local: StoredCreation[],
): StoredCreation[] {
  const byId = new Map<string, StoredCreation>()
  for (const c of local) byId.set(c.id, c)
  for (const c of cloud) {
    const cached = byId.get(c.id)
    byId.set(c.id, cached
      ? { ...c, thumb: cached.thumb ?? c.thumb, dataUrl: cached.dataUrl ?? c.dataUrl, recipe: c.recipe ?? cached.recipe }
      : c)
  }
  return [...byId.values()]
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .slice(0, INVENTORY_MAX_ITEMS)
}

export async function loadCloudInventory(
  tg: TelegramWebApp | undefined,
): Promise<StoredCreation[] | null> {
  if (!cloudAvailable(tg)) return null
  return parseCloudInventory(await cloudGetChunked(tg, INVENTORY_CLOUD_KEY))
}

/* After an explicit Clear, the shell's save effect fires with an
   empty list — suppress that one sync so Clear really removes the
   cloud keys instead of rewriting an empty document. A new
   creation (non-empty) always syncs. */
let suppressEmptySyncUntil = 0

export async function saveCloudInventory(
  tg: TelegramWebApp | undefined, creations: StoredCreation[],
): Promise<boolean> {
  if (!cloudAvailable(tg)) return false
  if (!creations.length && Date.now() < suppressEmptySyncUntil) return true
  return cloudSetChunked(tg, INVENTORY_CLOUD_KEY, serializeCloudInventory(creations))
}

/** Clear Inventory everywhere: cloud index removed, local scoped
    key removed. Other accounts are untouched (their cloud and
    their local key are separate). */
export async function clearCloudInventory(
  tg: TelegramWebApp | undefined,
  storage: StorageLike,
  userId: number | null | undefined,
): Promise<void> {
  suppressEmptySyncUntil = Date.now() + 10_000
  clearCreations(storage, userId)
  await cloudRemoveChunked(tg, INVENTORY_CLOUD_KEY)
}

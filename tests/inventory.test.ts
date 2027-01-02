import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  LEGACY_CREATIONS_KEY, creationsStorageKey, loadCreations,
  migrateLegacyCreations, saveCreations, telegramUserId,
} from '../src/lib/inventory.js'

/* v8.14.3: Inventory was global on the device — a second Telegram
   account saw the first account's creations. Storage is per user
   id now; legacy global inventory migrates to the owner only. */

function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}
const creation = (id: string, created = 1) =>
  ({ id, title: id, kind: 'TGS sticker', created })

describe('per-user inventory storage', () => {
  it('keys storage by Telegram user id; dev/no-user is separate', () => {
    expect(creationsStorageKey(111)).toBe('sf-creations:111')
    expect(creationsStorageKey(222)).toBe('sf-creations:222')
    expect(creationsStorageKey(null)).toBe('sf-creations:dev')
    expect(creationsStorageKey(0)).toBe('sf-creations:dev')
  })

  it('second account sees an empty inventory, first keeps theirs', () => {
    const storage = fakeStorage()
    saveCreations(storage, 111, [creation('a')])
    expect(loadCreations(storage, 111).map(c => c.id)).toEqual(['a'])
    expect(loadCreations(storage, 222)).toEqual([])
    saveCreations(storage, 222, [creation('b')])
    expect(loadCreations(storage, 111).map(c => c.id)).toEqual(['a'])
    expect(loadCreations(storage, 222).map(c => c.id)).toEqual(['b'])
  })

  it('legacy global inventory migrates to owner only and is removed', () => {
    const storage = fakeStorage({
      [LEGACY_CREATIONS_KEY]: JSON.stringify([creation('old', 5), creation('older', 3)]),
    })
    // A non-owner opening first never touches the legacy key
    // (App only calls migration after server-verified isAdmin).
    expect(loadCreations(storage, 222)).toEqual([])
    expect(storage.map.has(LEGACY_CREATIONS_KEY)).toBe(true)
    const merged = migrateLegacyCreations(storage, 111, [creation('new', 9)])
    expect(merged?.map(c => c.id)).toEqual(['new', 'old', 'older'])
    expect(storage.map.has(LEGACY_CREATIONS_KEY)).toBe(false)
    expect(loadCreations(storage, 111).map(c => c.id)).toEqual(['new', 'old', 'older'])
    expect(loadCreations(storage, 222)).toEqual([])
    // Idempotent: nothing left to migrate.
    expect(migrateLegacyCreations(storage, 111, merged ?? [])).toBeNull()
  })

  it('telegramUserId reads unsafe user, falls back to initData', () => {
    expect(telegramUserId({ initDataUnsafe: { user: { id: 42 } } })).toBe(42)
    const initData = new URLSearchParams({ user: JSON.stringify({ id: 77 }) }).toString()
    expect(telegramUserId({ initData })).toBe(77)
    expect(telegramUserId(undefined)).toBeNull()
    expect(telegramUserId({ initData: 'user=not-json' })).toBeNull()
  })

  it('quota: newest creation always lands, oldest data trimmed first', () => {
    // Storage that rejects payloads over a byte budget, like a
    // full localStorage quota. A failed write keeps the old value.
    const quotaStorage = (budget: number) => {
      const map = new Map<string, string>()
      return {
        map,
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (v.length > budget) throw new Error('QuotaExceededError')
          map.set(k, v)
        },
        removeItem: (k: string) => { map.delete(k) },
      }
    }
    const big = (id: string, created: number) => ({
      ...creation(id, created),
      thumb: `data:image/webp;base64,${'t'.repeat(400)}`,
      dataUrl: `data:application/octet-stream;base64,${'d'.repeat(4000)}`,
    })
    // Room for roughly one full creation plus bare metadata.
    const storage = quotaStorage(6000)
    const saved = saveCreations(storage, 111, [big('new', 3), big('mid', 2), big('old', 1)])
    const loaded = loadCreations(storage, 111)
    // The newest creation is persisted with its file data intact —
    // it must not vanish on reopen the way the old save allowed.
    expect(loaded[0].id).toBe('new')
    expect(loaded[0].dataUrl).toBeTruthy()
    expect(saved.map(c => c.id)).toEqual(loaded.map(c => c.id))
    // Older entries lose stored file data before being dropped.
    for (const c of loaded.slice(1)) expect(c.dataUrl).toBeUndefined()

    // Extreme quota: even thumbnails go, oldest entries drop,
    // but the newest bare entry still persists.
    const tiny = quotaStorage(100)
    saveCreations(tiny, 111, [big('new', 3), big('old', 1)])
    const tinyLoaded = loadCreations(tiny, 111)
    expect(tinyLoaded.map(c => c.id)).toEqual(['new'])
    expect(tinyLoaded[0].dataUrl).toBeUndefined()
    expect(tinyLoaded[0].thumb).toBeUndefined()
  })

  it('app wires per-user key + owner-only migration; no Video filter', () => {
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('loadCreations(window.localStorage, userId)')
    expect(app).toContain('saveCreations(window.localStorage, userId, creations)')
    expect(app).toContain('if (!isAdmin || legacyMigrated.current) return')
    expect(app).not.toContain("localStorage.setItem('sf-creations'")
    const inventory = readFileSync(new URL('../src/screens/Inventory.tsx', import.meta.url), 'utf8')
    expect(inventory).toContain("const FILTERS = ['All', 'Stickers', 'Emoji', 'SVG'] as const")
    expect(inventory).not.toContain("'Video'")
  })
})

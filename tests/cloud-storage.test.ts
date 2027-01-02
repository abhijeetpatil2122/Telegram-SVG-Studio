import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  CLOUD_CHUNK_SIZE, CLOUD_MAX_CHUNKS, CLOUD_VALUE_LIMIT,
  chunkValue, cloudChecksum, cloudGetChunked, cloudMetaFor,
  cloudRemoveChunked, cloudSetChunked, joinChunks, parseCloudMeta,
} from '../src/lib/cloud-storage.js'
import {
  DEFAULT_PREFS, loadCloudPrefs, parsePrefs, readLocalPrefs,
  resetPrefsStateForTests, savePrefsPatch, serializePrefs,
} from '../src/lib/prefs.js'
import {
  INVENTORY_CLOUD_BUDGET, clearCloudInventory, cloudCreation,
  mergeCreations, parseCloudInventory, serializeCloudInventory,
  type StoredCreation,
} from '../src/lib/inventory.js'
import { inventoryEntitled } from '../api/preset.js'
import type { TelegramWebApp } from '../src/lib/telegram.js'

/* v8.14.17: smart CloudStorage — chunked prefs + recipe Inventory.
   CloudStorage is per Telegram user, so isolation is structural;
   these tests pin chunking/caps, migration, merge and the paid
   regeneration entitlement. */

function fakeCloud() {
  const map = new Map<string, string>()
  const cloud = {
    map,
    getItem: (k: string, cb: (e: string | null, v?: string) => void) =>
      cb(null, map.get(k) ?? ''),
    setItem: (k: string, v: string, cb?: (e: string | null, ok?: boolean) => void) => {
      if (v.length > CLOUD_VALUE_LIMIT) return cb?.('value too large', false)
      map.set(k, v); cb?.(null, true)
    },
    getItems: (ks: string[], cb: (e: string | null, v?: Record<string, string>) => void) =>
      cb(null, Object.fromEntries(ks.map(k => [k, map.get(k) ?? '']))),
    removeItem: (k: string, cb?: (e: string | null, ok?: boolean) => void) => {
      map.delete(k); cb?.(null, true)
    },
    removeItems: (ks: string[], cb?: (e: string | null, ok?: boolean) => void) => {
      for (const k of ks) map.delete(k); cb?.(null, true)
    },
  }
  return cloud
}

const tgWith = (cloud: ReturnType<typeof fakeCloud>, userId = 111) => ({
  initData: 'query_id=x&hash=y',
  initDataUnsafe: { user: { id: userId } },
  CloudStorage: cloud,
}) as unknown as TelegramWebApp

function fakeLocal(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

describe('chunked CloudStorage', () => {
  it('chunks stay under the 4096-char value cap and round-trip', async () => {
    const value = 'x'.repeat(CLOUD_CHUNK_SIZE * 3 + 17)
    const chunks = chunkValue(value)
    expect(chunks).toHaveLength(4)
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CLOUD_VALUE_LIMIT)
    const cloud = fakeCloud()
    await expect(cloudSetChunked(tgWith(cloud), 'sf-test', value)).resolves.toBe(true)
    for (const v of cloud.map.values()) expect(v.length).toBeLessThanOrEqual(CLOUD_VALUE_LIMIT)
    await expect(cloudGetChunked(tgWith(cloud), 'sf-test')).resolves.toBe(value)
  })

  it('corrupt or missing chunk reads as absent, never partial', async () => {
    const cloud = fakeCloud()
    await cloudSetChunked(tgWith(cloud), 'sf-test', 'y'.repeat(8000))
    cloud.map.set('sf-test:1', 'tampered')
    await expect(cloudGetChunked(tgWith(cloud), 'sf-test')).resolves.toBeNull()
    const meta = cloudMetaFor('abc', 1)
    expect(joinChunks(meta, ['abc'])).toBe('abc')
    expect(joinChunks(meta, ['abd'])).toBeNull()
    expect(parseCloudMeta('{"v":1,"chunks":9999,"length":1,"sum":"x"}')).toBeNull()
    expect(cloudChecksum('abc')).toHaveLength(8)
  })

  it('over-ceiling values are refused; shrink removes stale chunks; remove clears all', async () => {
    const cloud = fakeCloud()
    const huge = 'z'.repeat(CLOUD_CHUNK_SIZE * (CLOUD_MAX_CHUNKS + 1))
    await expect(cloudSetChunked(tgWith(cloud), 'sf-big', huge)).resolves.toBe(false)
    await cloudSetChunked(tgWith(cloud), 'sf-test', 'a'.repeat(9000))
    expect(cloud.map.size).toBe(4) // 3 chunks + meta
    await cloudSetChunked(tgWith(cloud), 'sf-test', 'small')
    expect([...cloud.map.keys()].sort()).toEqual(['sf-test:0', 'sf-test:meta'])
    await cloudRemoveChunked(tgWith(cloud), 'sf-test')
    expect(cloud.map.size).toBe(0)
  })

  it('no initData / no CloudStorage is a clean no-op', async () => {
    await expect(cloudGetChunked(undefined, 'x')).resolves.toBeNull()
    await expect(cloudSetChunked(undefined, 'x', 'y')).resolves.toBe(false)
  })
})

describe('cloud prefs', () => {
  it('parse/serialize caps favourites, recents, downloads', () => {
    const prefs = parsePrefs(JSON.stringify({
      autoplay: true, theme: 'ocean',
      favourites: Array.from({ length: 100 }, (_, i) => `p${i}`),
      recentColours: ['#ff0000', 'not-a-colour', '#FF0000'],
      downloads: 5,
    }))!
    expect(prefs.favourites).toHaveLength(64)
    expect(prefs.recentColours).toEqual(['#ff0000'])
    expect(serializePrefs(prefs).length).toBeLessThan(CLOUD_VALUE_LIMIT)
    expect(parsePrefs('nope')).toBeNull()
    expect(DEFAULT_PREFS.autoplay).toBe(false)
  })

  it('first run migrates local mirrors (incl. claimed legacy) up; cloud wins after', async () => {
    resetPrefsStateForTests()
    const cloud = fakeCloud()
    const local = fakeLocal({
      'sf-theme': 'rose', // legacy global, claimed by first account
      'sf-fav-templates:111': JSON.stringify(['flag']),
      'sf-downloads:111': '3',
    })
    const first = await loadCloudPrefs(tgWith(cloud, 111), local)
    expect(first.source).toBe('local')
    expect(first.prefs).toMatchObject({ theme: 'rose', favourites: ['flag'], downloads: 3 })
    expect(local.map.has('sf-theme')).toBe(false) // legacy claimed + deleted
    await vi.waitFor(() => expect(cloud.map.has('sf-prefs-v2:meta')).toBe(true))

    // Second device, same account: cloud value applies, mirrors follow.
    resetPrefsStateForTests()
    const local2 = fakeLocal()
    const second = await loadCloudPrefs(tgWith(cloud, 111), local2)
    expect(second.source).toBe('cloud')
    expect(second.prefs.theme).toBe('rose')
    expect(local2.map.get('sf-theme:111')).toBe('rose')
  })

  it('second account has its own cloud + mirrors (isolation)', async () => {
    resetPrefsStateForTests()
    const cloudA = fakeCloud()
    const cloudB = fakeCloud() // Telegram scopes CloudStorage per user
    const local = fakeLocal()
    savePrefsPatch(tgWith(cloudA, 111), { theme: 'midnight', favourites: ['flag'] }, local)
    await vi.waitFor(() => expect(cloudA.map.has('sf-prefs-v2:meta')).toBe(true))
    resetPrefsStateForTests()
    const other = await loadCloudPrefs(tgWith(cloudB, 222), local)
    expect(other.prefs.theme).toBe('telegram')
    expect(other.prefs.favourites).toEqual([])
    expect(readLocalPrefs(local, 111).theme).toBe('midnight')
    expect(readLocalPrefs(local, 222).theme).toBe('telegram')
  })

  it('patch merges fields instead of overwriting the document', async () => {
    resetPrefsStateForTests()
    const cloud = fakeCloud()
    const local = fakeLocal()
    savePrefsPatch(tgWith(cloud, 111), { favourites: ['flag'] }, local)
    savePrefsPatch(tgWith(cloud, 111), { theme: 'forest' }, local)
    await vi.waitFor(() => expect(cloud.map.has('sf-prefs-v2:meta')).toBe(true))
    const stored = parsePrefs(cloud.map.get('sf-prefs-v2:0'))!
    expect(stored.favourites).toEqual(['flag'])
    expect(stored.theme).toBe('forest')
  })
})

const recipeCreation = (id: string, created = 1): StoredCreation => ({
  id, title: id, kind: 'Preset sticker', created, filename: 'flag.tgs',
  thumb: 'data:image/webp;base64,thumb', dataUrl: 'data:application/octet-stream;base64,file',
  recipe: {
    presetId: 'flag', target: 'sticker', orderId: 'sf_abc',
    params: { presetId: 'flag', text: 'Hi', content: 'text' },
  },
})

describe('cloud inventory recipes', () => {
  it('recipe creations sync without file data or thumbnail', () => {
    const cloud = cloudCreation(recipeCreation('a'))
    expect(cloud.dataUrl).toBeUndefined()
    expect(cloud.thumb).toBeUndefined()
    expect(cloud.recipe?.orderId).toBe('sf_abc')
    const raw = serializeCloudInventory([recipeCreation('a')])
    expect(raw).not.toContain('base64')
    expect(parseCloudInventory(raw)?.[0].recipe?.presetId).toBe('flag')
  })

  it('budget trims oldest convert data before dropping entries', () => {
    const big = (id: string, created: number): StoredCreation => ({
      id, title: id, kind: 'SVG to TGS', created,
      dataUrl: `data:x;base64,${'d'.repeat(60_000)}`,
    })
    const raw = serializeCloudInventory([big('new', 3), big('mid', 2), big('old', 1), recipeCreation('r', 4)])
    expect(raw.length).toBeLessThanOrEqual(INVENTORY_CLOUD_BUDGET)
    const items = parseCloudInventory(raw)!
    expect(items.map(c => c.id)).toContain('r')
    expect(items.find(c => c.id === 'old')?.dataUrl).toBeUndefined()
  })

  it('merge combines cloud recipe with local cache, keeps local-only', () => {
    const cloud = [{ ...recipeCreation('a', 2), thumb: undefined, dataUrl: undefined }]
    const local = [recipeCreation('a', 2), { id: 'b', title: 'b', kind: 'SVG', created: 1 }]
    const merged = mergeCreations(cloud, local)
    expect(merged.map(c => c.id)).toEqual(['a', 'b'])
    expect(merged[0].dataUrl).toBeTruthy()
    expect(merged[0].recipe).toBeTruthy()
  })

  it('clear removes cloud keys and only this user local key', async () => {
    const cloud = fakeCloud()
    const local = fakeLocal({ 'sf-creations:111': '[]', 'sf-creations:222': '[]' })
    await cloudSetChunked(tgWith(cloud, 111), 'sf-inventory-v2', serializeCloudInventory([recipeCreation('a')]))
    await clearCloudInventory(tgWith(cloud, 111), local, 111)
    expect(cloud.map.size).toBe(0)
    expect(local.map.has('sf-creations:111')).toBe(false)
    expect(local.map.has('sf-creations:222')).toBe(true)
  })

  it('app/editor/inventory wiring pins', () => {
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('loadCloudPrefs(tg)')
    expect(app).toContain('loadCloudInventory(tg)')
    expect(app).toContain("action: 'inventory-export'")
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('orderId: unlock?.orderId')
    expect(editor).toContain('savePrefsPatch(ctx.tg, { recentColours: next })')
    const profile = readFileSync(new URL('../src/screens/Profile.tsx', import.meta.url), 'utf8')
    expect(profile).toContain('clearCloudInventory(ctx.tg')
  })
})

describe('paid regeneration entitlement', () => {
  const order = {
    id: 'sf_abc', userId: 111, presetId: 'flag', presetName: 'Flag',
    stars: 50, creationHash: 'h'.repeat(64), status: 'paid' as const,
    createdAt: '2027-01-01T00:00:00Z', exportedAt: '2027-01-01T00:01:00Z',
  }
  it('buyer of the exact exported design only', () => {
    expect(inventoryEntitled(order, 111, 'flag', 'h'.repeat(64))).toBe(true)
    expect(inventoryEntitled(order, 222, 'flag', 'h'.repeat(64))).toBe(false) // other user
    expect(inventoryEntitled(order, 111, 'flag', 'x'.repeat(64))).toBe(false) // changed design
    expect(inventoryEntitled(order, 111, 'pepe-banner', 'h'.repeat(64))).toBe(false)
    expect(inventoryEntitled(null, 111, 'flag', 'h'.repeat(64))).toBe(false) // recipe alone
    expect(inventoryEntitled({ ...order, status: 'refunded' }, 111, 'flag', 'h'.repeat(64))).toBe(false)
    expect(inventoryEntitled({ ...order, exportedAt: undefined }, 111, 'flag', 'h'.repeat(64))).toBe(false)
  })
})

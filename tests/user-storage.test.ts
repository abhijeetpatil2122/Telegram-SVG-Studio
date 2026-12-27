import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DOWNLOADS_KEY, FAVOURITES_KEY, RECENT_COLOURS_KEY, THEME_KEY,
  readUserStorage, scopedStorageKey, writeUserStorage,
} from '../src/lib/user-storage.js'

/* v8.14.5: favourites / downloads / theme / recent colours were bare
   global localStorage keys, so a second Telegram account in the same
   WebView saw the first account's values (same bug class as the
   v8.14.3 Inventory fix). Keys are scoped by user id now; the legacy
   global value is claim-and-delete on first real-account read. */

function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

describe('per-user storage scoping', () => {
  it('keys by Telegram user id; dev/no-user/invalid is separate', () => {
    expect(scopedStorageKey(FAVOURITES_KEY, 111)).toBe('sf-fav-templates:111')
    expect(scopedStorageKey(FAVOURITES_KEY, 222)).toBe('sf-fav-templates:222')
    expect(scopedStorageKey(FAVOURITES_KEY, null)).toBe('sf-fav-templates:dev')
    expect(scopedStorageKey(FAVOURITES_KEY, undefined)).toBe('sf-fav-templates:dev')
    expect(scopedStorageKey(FAVOURITES_KEY, 0)).toBe('sf-fav-templates:dev')
    expect(scopedStorageKey(FAVOURITES_KEY, -5)).toBe('sf-fav-templates:dev')
    expect(scopedStorageKey(FAVOURITES_KEY, 1.5)).toBe('sf-fav-templates:dev')
  })

  it('second account sees nothing of the first, for every scoped key', () => {
    const storage = fakeStorage()
    for (const base of [FAVOURITES_KEY, DOWNLOADS_KEY, THEME_KEY, RECENT_COLOURS_KEY]) {
      writeUserStorage(storage, base, 111, 'mine')
      expect(readUserStorage(storage, base, 111)).toBe('mine')
      expect(readUserStorage(storage, base, 222)).toBeNull()
      expect(readUserStorage(storage, base, null)).toBeNull()
      writeUserStorage(storage, base, 222, 'theirs')
      expect(readUserStorage(storage, base, 111)).toBe('mine')
      expect(readUserStorage(storage, base, 222)).toBe('theirs')
      // Writes never recreate the bare global key.
      expect(storage.map.has(base)).toBe(false)
    }
  })

  it('legacy global value is claimed by first real account and deleted', () => {
    const storage = fakeStorage({ [FAVOURITES_KEY]: '["flag"]' })
    expect(readUserStorage(storage, FAVOURITES_KEY, 111)).toBe('["flag"]')
    expect(storage.map.get('sf-fav-templates:111')).toBe('["flag"]')
    expect(storage.map.has(FAVOURITES_KEY)).toBe(false)
    // The second account can no longer pick the legacy value up.
    expect(readUserStorage(storage, FAVOURITES_KEY, 222)).toBeNull()
    expect(readUserStorage(storage, FAVOURITES_KEY, 111)).toBe('["flag"]')
  })

  it('existing scoped value wins; legacy is not claimed over it', () => {
    const storage = fakeStorage({
      [THEME_KEY]: 'paper',
      'sf-theme:111': 'midnight',
    })
    expect(readUserStorage(storage, THEME_KEY, 111)).toBe('midnight')
    expect(storage.map.get(THEME_KEY)).toBe('paper')
  })

  it('dev/no-user never claims or sees legacy Telegram data', () => {
    const storage = fakeStorage({ [DOWNLOADS_KEY]: '7' })
    expect(readUserStorage(storage, DOWNLOADS_KEY, null)).toBeNull()
    expect(readUserStorage(storage, DOWNLOADS_KEY, undefined)).toBeNull()
    expect(storage.map.get(DOWNLOADS_KEY)).toBe('7')
    expect(storage.map.has('sf-downloads:dev')).toBe(false)
    // Dev has its own scope, independent of the legacy value.
    writeUserStorage(storage, DOWNLOADS_KEY, null, '1')
    expect(readUserStorage(storage, DOWNLOADS_KEY, null)).toBe('1')
    expect(storage.map.get(DOWNLOADS_KEY)).toBe('7')
    // A real account can still claim the legacy value afterwards.
    expect(readUserStorage(storage, DOWNLOADS_KEY, 111)).toBe('7')
    expect(storage.map.has(DOWNLOADS_KEY)).toBe(false)
  })

  it('app/profile/editor/settings wire the scoped helper, no bare keys', () => {
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('readUserStorage(window.localStorage, THEME_KEY, userId)')
    expect(app).toContain('readUserStorage(window.localStorage, FAVOURITES_KEY, userId)')
    expect(app).toContain('writeUserStorage(window.localStorage, DOWNLOADS_KEY, userId')
    expect(app).not.toMatch(/localStorage\.(get|set)Item\('sf-(fav-templates|downloads|theme)'/)
    const profile = readFileSync(new URL('../src/screens/Profile.tsx', import.meta.url), 'utf8')
    expect(profile).toContain('readUserStorage(window.localStorage, DOWNLOADS_KEY, telegramUserId(ctx.tg))')
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('readUserStorage(window.localStorage, RECENT_COLOURS_KEY, tgUserId)')
    expect(editor).toContain('writeUserStorage(window.localStorage, RECENT_COLOURS_KEY, tgUserId')
    // Write-only dead key removed (nothing ever read it).
    expect(editor).not.toContain('sf-custom-font-name')
    const settings = readFileSync(new URL('../src/lib/settings.ts', import.meta.url), 'utf8')
    expect(settings).toContain('readUserStorage(store, SETTINGS_KEY, userId)')
    expect(settings).not.toMatch(/store\?\.setItem\(SETTINGS_KEY/)
  })
})

import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS, SETTINGS_KEY,
  loadSettings, parseSettings, saveSettings,
} from '../src/lib/settings.js'
import type { TelegramWebApp } from '../src/lib/telegram.js'
import { scopedStorageKey } from '../src/lib/user-storage.js'
import { profileForTier } from '../src/lib/perf.js'
import { shrinkSvgText } from '../src/lib/image.js'

function localMock(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
  }
}

function tgMock(overrides: Partial<TelegramWebApp> = {}): TelegramWebApp {
  return {
    initData: 'query_id=AAE&hash=abc',
    isVersionAtLeast: () => true,
    ...overrides,
  } as TelegramWebApp
}

describe('settings defaults', () => {
  it('autoplay off by default; legacy fullscreen key ignored', () => {
    expect(DEFAULT_SETTINGS).toEqual({ autoplay: false })
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{"fullscreen":true}')).toEqual({ autoplay: false })
    expect(parseSettings('{"fullscreen":true,"autoplay":true}')).toEqual({ autoplay: true })
  })

  it('autoplay budget exists per tier but is opt-in only', () => {
    expect(profileForTier('low').autoplayMax).toBe(1)
    expect(profileForTier('medium').autoplayMax).toBe(2)
    expect(profileForTier('high').autoplayMax).toBe(4)
  })
})

describe('CloudStorage persistence', () => {
  it('loads from CloudStorage and mirrors locally', async () => {
    const store = localMock()
    const tg = tgMock({
      CloudStorage: {
        getItem: (_k, cb) => cb(null, JSON.stringify({ fullscreen: true, autoplay: true })), // legacy key
        setItem: vi.fn(),
      },
    })
    await expect(loadSettings(tg, store)).resolves.toEqual({ autoplay: true })
    expect(store.map.get(scopedStorageKey(SETTINGS_KEY, null))).not.toContain('fullscreen')
    expect(store.map.has(SETTINGS_KEY)).toBe(false)
  })

  it('falls back to localStorage outside Telegram / on cloud error', async () => {
    const store = localMock({ [scopedStorageKey(SETTINGS_KEY, null)]: JSON.stringify({ autoplay: true }) })
    await expect(loadSettings(undefined, store)).resolves.toEqual({ autoplay: true })
    const tg = tgMock({
      CloudStorage: { getItem: (_k, cb) => cb('boom'), setItem: vi.fn() },
    })
    await expect(loadSettings(tg, store)).resolves.toEqual({ autoplay: true })
  })

  it('saves to CloudStorage and the local mirror', () => {
    const store = localMock()
    const setItem = vi.fn()
    const tg = tgMock({ CloudStorage: { getItem: (_k, cb) => cb(null, ''), setItem } })
    saveSettings(tg, { autoplay: true }, store)
    expect(setItem).toHaveBeenCalledWith(SETTINGS_KEY, JSON.stringify({ autoplay: true }))
    expect(store.map.get(scopedStorageKey(SETTINGS_KEY, null))).not.toContain('fullscreen')
    expect(store.map.has(SETTINGS_KEY)).toBe(false)
  })
  it('local mirror is scoped per user; legacy mirror claimed once (v8.14.5)', async () => {
    const store = localMock({ [SETTINGS_KEY]: JSON.stringify({ autoplay: true }) })
    const tgFor = (id: number) => tgMock({
      initDataUnsafe: { user: { id } },
      CloudStorage: { getItem: (_k, cb) => cb('boom'), setItem: vi.fn() },
    } as Partial<TelegramWebApp>)
    // First real account claims the legacy global mirror, then it is gone.
    await expect(loadSettings(tgFor(111), store)).resolves.toEqual({ autoplay: true })
    expect(store.map.has(SETTINGS_KEY)).toBe(false)
    expect(store.map.get(scopedStorageKey(SETTINGS_KEY, 111))).toContain('true')
    // Second account does not inherit the first account's mirror.
    await expect(loadSettings(tgFor(222), store)).resolves.toEqual({ autoplay: false })
    saveSettings(tgFor(222), { autoplay: true }, store)
    expect(store.map.get(scopedStorageKey(SETTINGS_KEY, 222))).toContain('true')
    await expect(loadSettings(tgFor(111), store)).resolves.toEqual({ autoplay: true })
  })
})

describe('fullscreen launch (v8.1)', () => {
  it('launch requests fullscreen on Bot API 8.0+, expand fallback', () => {
    const src = readFileSync(new URL('../src/lib/telegram.ts', import.meta.url), 'utf8')
    const init = src.slice(src.indexOf('export function initializeTelegram'))
    expect(init).toContain('requestFullscreen')
    expect(init).toContain("isVersionAtLeast('8.0')")
    expect(init).toContain('fullscreenChanged')
    expect(init).toContain('expand')
  })

  it('no fullscreen setting or toggle remains in app/settings/profile', () => {
    for (const file of ['../src/lib/settings.ts', '../src/app/App.tsx', '../src/screens/Profile.tsx']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(src).not.toMatch(/applyFullscreenSetting|settings\.fullscreen|fullscreen: (next|true|false)/)
    }
  })
})

describe('upload pipeline has no arbitrary size rejects', () => {
  it('shrinkSvgText strips cruft and trims precision', () => {
    const svg = '<svg><!-- hi --><metadata>x</metadata><path d="M1.23456 2.34567" inkscape:label="a"/></svg>'
    const out = shrinkSvgText(svg)
    expect(out).not.toContain('metadata')
    expect(out).not.toContain('inkscape')
    expect(out).toContain('1.23')
  })

  it('no user-facing MB rejects in upload paths', () => {
    for (const file of ['../src/lib/image.ts', '../src/lib/slotshapes.ts', '../src/App.tsx']) {
      const src = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(src).not.toMatch(/over \d+ MB|MAX_UPLOAD_BYTES/)
    }
  })
})

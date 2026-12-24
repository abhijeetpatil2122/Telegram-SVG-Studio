import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS, SETTINGS_KEY, applyFullscreenSetting,
  loadSettings, parseSettings, saveSettings,
} from '../src/lib/settings.js'
import type { TelegramWebApp } from '../src/lib/telegram.js'
import { profileForTier } from '../src/lib/perf.js'
import { shrinkSvgText } from '../src/lib/image.js'

function localMock(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed))
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
  }
}

function tgMock(overrides: Partial<TelegramWebApp> = {}): TelegramWebApp {
  return {
    initData: 'query_id=AAE&hash=abc',
    isFullscreen: false,
    isVersionAtLeast: () => true,
    requestFullscreen: vi.fn(),
    exitFullscreen: vi.fn(),
    ...overrides,
  } as TelegramWebApp
}

describe('settings defaults', () => {
  it('normal mode + autoplay off by default', () => {
    expect(DEFAULT_SETTINGS).toEqual({ fullscreen: false, autoplay: false })
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{"fullscreen":true}')).toEqual({ fullscreen: true, autoplay: false })
  })

  it('autoplay budget exists per tier but is opt-in only', () => {
    expect(profileForTier('low').autoplayMax).toBe(2)
    expect(profileForTier('medium').autoplayMax).toBe(4)
    expect(profileForTier('high').autoplayMax).toBe(6)
  })
})

describe('CloudStorage persistence', () => {
  it('loads from CloudStorage and mirrors locally', async () => {
    const store = localMock()
    const tg = tgMock({
      CloudStorage: {
        getItem: (_k, cb) => cb(null, JSON.stringify({ fullscreen: true, autoplay: true })),
        setItem: vi.fn(),
      },
    })
    await expect(loadSettings(tg, store)).resolves.toEqual({ fullscreen: true, autoplay: true })
    expect(store.map.get(SETTINGS_KEY)).toContain('"fullscreen":true')
  })

  it('falls back to localStorage outside Telegram / on cloud error', async () => {
    const store = localMock({ [SETTINGS_KEY]: JSON.stringify({ fullscreen: false, autoplay: true }) })
    await expect(loadSettings(undefined, store)).resolves.toEqual({ fullscreen: false, autoplay: true })
    const tg = tgMock({
      CloudStorage: { getItem: (_k, cb) => cb('boom'), setItem: vi.fn() },
    })
    await expect(loadSettings(tg, store)).resolves.toEqual({ fullscreen: false, autoplay: true })
  })

  it('saves to CloudStorage and the local mirror', () => {
    const store = localMock()
    const setItem = vi.fn()
    const tg = tgMock({ CloudStorage: { getItem: (_k, cb) => cb(null, ''), setItem } })
    saveSettings(tg, { fullscreen: true, autoplay: false }, store)
    expect(setItem).toHaveBeenCalledWith(SETTINGS_KEY, JSON.stringify({ fullscreen: true, autoplay: false }))
    expect(store.map.get(SETTINGS_KEY)).toContain('"fullscreen":true')
  })
})

describe('fullscreen toggle', () => {
  it('requests fullscreen only when turned on', () => {
    const tg = tgMock()
    expect(applyFullscreenSetting(tg, true)).toBe('request')
    expect(tg.requestFullscreen).toHaveBeenCalledTimes(1)
    expect(tg.exitFullscreen).not.toHaveBeenCalled()
  })

  it('exits fullscreen when turned off, no-ops when already normal', () => {
    const tg = tgMock({ isFullscreen: true })
    expect(applyFullscreenSetting(tg, false)).toBe('exit')
    expect(tg.exitFullscreen).toHaveBeenCalledTimes(1)
    const normal = tgMock({ isFullscreen: false })
    expect(applyFullscreenSetting(normal, false)).toBeNull()
    expect(normal.exitFullscreen).not.toHaveBeenCalled()
  })

  it('launch never requests fullscreen (normal mode default)', () => {
    const src = readFileSync(new URL('../src/lib/telegram.ts', import.meta.url), 'utf8')
    const init = src.slice(src.indexOf('export function initializeTelegram'))
    expect(init).not.toContain('requestFullscreen')
    expect(init).toContain('expand')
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

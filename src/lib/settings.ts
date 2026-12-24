import type { TelegramWebApp } from './telegram.js'

/* User settings, persisted in Telegram CloudStorage (WebApp API) so
   they follow the user across devices, with a localStorage mirror for
   instant first paint and as the fallback outside Telegram / dev.
   Defaults are deliberately light: normal (non-fullscreen) mode and
   autoplay OFF — a low-end phone should open the app smoothly. */

export type AppSettings = {
  fullscreen: boolean
  autoplay: boolean
}

export const DEFAULT_SETTINGS: AppSettings = { fullscreen: false, autoplay: false }
export const SETTINGS_KEY = 'sf-settings-v1'

export function parseSettings(raw: string | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      fullscreen: parsed.fullscreen === true,
      autoplay: parsed.autoplay === true,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

type LocalStore = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

function localStore(): LocalStore | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** Synchronous mirror read — lets the first frame use the right
    settings while CloudStorage is still answering. */
export function readLocalSettings(store: LocalStore | null = localStore()): AppSettings {
  try {
    return parseSettings(store?.getItem(SETTINGS_KEY))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function cloudGet(tg: TelegramWebApp): Promise<string | null> {
  return new Promise(resolve => {
    let done = false
    const finish = (value: string | null) => {
      if (!done) { done = true; resolve(value) }
    }
    // CloudStorage can hang on old clients; never block the home grid.
    const timer = setTimeout(() => finish(null), 1200)
    try {
      tg.CloudStorage!.getItem(SETTINGS_KEY, (error: string | null, value?: string) => {
        clearTimeout(timer)
        finish(error ? null : value ?? null)
      })
    } catch {
      clearTimeout(timer)
      finish(null)
    }
  })
}

/** Load settings: CloudStorage is the source of truth inside Telegram;
    localStorage mirror/fallback everywhere else. */
export async function loadSettings(
  tg: TelegramWebApp | undefined,
  store: LocalStore | null = localStore(),
): Promise<AppSettings> {
  const local = readLocalSettings(store)
  if (!tg?.initData || !tg.CloudStorage) return local
  const cloudRaw = await cloudGet(tg)
  if (cloudRaw === null) return local
  const settings = parseSettings(cloudRaw)
  try { store?.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch { /* mirror optional */ }
  return settings
}

export function saveSettings(
  tg: TelegramWebApp | undefined,
  settings: AppSettings,
  store: LocalStore | null = localStore(),
): void {
  const raw = JSON.stringify(settings)
  try { store?.setItem(SETTINGS_KEY, raw) } catch { /* mirror optional */ }
  if (tg?.initData && tg.CloudStorage) {
    try { tg.CloudStorage.setItem(SETTINGS_KEY, raw) } catch { /* keep mirror */ }
  }
}

/** Apply the fullscreen setting through the WebApp API. Returns the
    method actually called ('request' | 'exit' | null) for tests/UI. */
export function applyFullscreenSetting(
  tg: TelegramWebApp | undefined,
  fullscreen: boolean,
): 'request' | 'exit' | null {
  if (!tg?.initData) return null
  try {
    if (fullscreen) {
      if (tg.isFullscreen) return null
      if (tg.isVersionAtLeast && !tg.isVersionAtLeast('8.0')) return null
      tg.requestFullscreen?.()
      return tg.requestFullscreen ? 'request' : null
    }
    if (!tg.isFullscreen) return null
    tg.exitFullscreen?.()
    return tg.exitFullscreen ? 'exit' : null
  } catch {
    return null
  }
}

import type { TelegramWebApp } from './telegram.js'
import { telegramUserId } from './inventory.js'
import { readUserStorage, writeUserStorage } from './user-storage.js'
import { savePrefsPatch } from './prefs.js'

/* User settings, persisted in Telegram CloudStorage (WebApp API) so
   they follow the user across devices, with a localStorage mirror for
   instant first paint and as the fallback outside Telegram / dev.
   CloudStorage is already per-user, so its key stays bare; the local
   mirror is scoped by Telegram user id (v8.14.5) so a second account
   in the same WebView never paints with the first account's mirror.
   The legacy global mirror is claim-and-delete on first real-account
   read, like the other low-stakes keys (see user-storage.ts).
   The app always runs in normal mode. Default is deliberately light:
   autoplay OFF — a low-end phone should open the app smoothly. */

export type AppSettings = {
  autoplay: boolean
}

export const DEFAULT_SETTINGS: AppSettings = { autoplay: false }
export const SETTINGS_KEY = 'sf-settings-v1'

export function parseSettings(raw: string | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    // Legacy payloads may carry a `fullscreen` key from older versions;
    // it is ignored — normal mode only.
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return {
      autoplay: parsed.autoplay === true,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

type LocalStore = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem?: (key: string) => void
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
export function readLocalSettings(
  store: LocalStore | null = localStore(),
  userId?: number | null,
): AppSettings {
  try {
    return parseSettings(store ? readUserStorage(store, SETTINGS_KEY, userId) : null)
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
  const userId = telegramUserId(tg)
  const local = readLocalSettings(store, userId)
  if (!tg?.initData || !tg.CloudStorage) return local
  const cloudRaw = await cloudGet(tg)
  if (cloudRaw === null) return local
  const settings = parseSettings(cloudRaw)
  if (store) writeUserStorage(store, SETTINGS_KEY, userId, JSON.stringify(settings))
  return settings
}

export function saveSettings(
  tg: TelegramWebApp | undefined,
  settings: AppSettings,
  store: LocalStore | null = localStore(),
): void {
  const raw = JSON.stringify(settings)
  if (store) writeUserStorage(store, SETTINGS_KEY, telegramUserId(tg), raw)
  if (tg?.initData && tg.CloudStorage) {
    try { tg.CloudStorage.setItem(SETTINGS_KEY, raw) } catch { /* keep mirror */ }
  }
  // v8.14.17: autoplay also lives in the compact prefs document
  // with theme/favourites/recents/downloads.
  savePrefsPatch(tg, { autoplay: settings.autoplay }, store)
}


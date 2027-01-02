import type { TelegramWebApp } from './telegram.js'
import { telegramUserId } from './inventory.js'
import {
  DOWNLOADS_KEY, FAVOURITES_KEY, RECENT_COLOURS_KEY, THEME_KEY,
  readUserStorage, writeUserStorage, type UserStorageLike,
} from './user-storage.js'
import { cloudAvailable, cloudGetChunked, cloudSetChunked } from './cloud-storage.js'

/* One compact CloudStorage prefs document (v8.14.17): settings
   (autoplay), theme, favourites, recent colours and the download
   count follow the Telegram user across devices, the way the
   other Mini Apps keep per-user data. CloudStorage is per user +
   bot, so account isolation is structural — a second account on
   this phone reads its own (empty) prefs, never the first's.
   The user-scoped localStorage mirrors stay only for instant
   first paint; they are written from the cloud value on load and
   claimed-then-deleted legacy globals migrate up on first run
   (readUserStorage claim rule, owner opens main account first).
   The whole document is a few hundred chars — one chunk today,
   chunked anyway so growth never hits the 4096-char value cap. */

export const PREFS_CLOUD_KEY = 'sf-prefs-v2'
export const SETTINGS_MIRROR_KEY = 'sf-settings-v1'

export type CloudPrefs = {
  autoplay: boolean
  theme: string
  favourites: string[]
  recentColours: string[]
  downloads: number
}

export const DEFAULT_PREFS: CloudPrefs = {
  autoplay: false, theme: 'telegram', favourites: [], recentColours: [], downloads: 0,
}

const hexColour = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export function parsePrefs(raw: string | null | undefined): CloudPrefs | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw) as Partial<CloudPrefs>
    return {
      autoplay: p.autoplay === true,
      theme: typeof p.theme === 'string' && p.theme ? p.theme.slice(0, 24) : DEFAULT_PREFS.theme,
      favourites: Array.isArray(p.favourites)
        ? [...new Set(p.favourites.filter((x): x is string => typeof x === 'string'))].slice(0, 64)
        : [],
      recentColours: Array.isArray(p.recentColours)
        ? [...new Set(p.recentColours.filter(hexColour).map(c => c.toLowerCase()))].slice(0, 12)
        : [],
      downloads: Number.isSafeInteger(p.downloads) && (p.downloads as number) > 0
        ? Math.min(p.downloads as number, 1_000_000) : 0,
    }
  } catch { return null }
}

export function serializePrefs(prefs: CloudPrefs): string {
  return JSON.stringify({ v: 2, ...parsePrefs(JSON.stringify(prefs)) })
}

function localStore(): UserStorageLike | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

/** Snapshot from the user-scoped local mirrors (legacy globals are
    claimed into this account by readUserStorage on the way). */
export function readLocalPrefs(
  store: UserStorageLike | null, userId: number | null | undefined,
): CloudPrefs {
  if (!store) return { ...DEFAULT_PREFS }
  const json = <T,>(raw: string | null, fallback: T): T => {
    try { return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
  }
  const settings = json<{ autoplay?: unknown }>(
    readUserStorage(store, SETTINGS_MIRROR_KEY, userId), {})
  return parsePrefs(JSON.stringify({
    autoplay: settings.autoplay === true,
    theme: readUserStorage(store, THEME_KEY, userId) || DEFAULT_PREFS.theme,
    favourites: json(readUserStorage(store, FAVOURITES_KEY, userId), []),
    recentColours: json(readUserStorage(store, RECENT_COLOURS_KEY, userId), []),
    downloads: Number(readUserStorage(store, DOWNLOADS_KEY, userId) || 0),
  })) ?? { ...DEFAULT_PREFS }
}

/** Write every mirror from a prefs value (instant paint next open). */
export function mirrorPrefs(
  store: UserStorageLike | null, userId: number | null | undefined, prefs: CloudPrefs,
): void {
  if (!store) return
  writeUserStorage(store, SETTINGS_MIRROR_KEY, userId, JSON.stringify({ autoplay: prefs.autoplay }))
  writeUserStorage(store, THEME_KEY, userId, prefs.theme)
  writeUserStorage(store, FAVOURITES_KEY, userId, JSON.stringify(prefs.favourites))
  writeUserStorage(store, RECENT_COLOURS_KEY, userId, JSON.stringify(prefs.recentColours))
  writeUserStorage(store, DOWNLOADS_KEY, userId, String(prefs.downloads))
}

/* In-memory merged document per user, so a patch (theme tap) never
   overwrites fields it did not touch (favourites) with stale local
   values. Loaded once from cloud; patches before load queue behind
   the load and merge over the cloud value. */
type PrefsState = {
  prefs: CloudPrefs
  loaded: Promise<CloudPrefs>
  timer: ReturnType<typeof setTimeout> | null
  dirtyFields: Set<keyof CloudPrefs>
}
const states = new Map<string, PrefsState>()
const stateKey = (userId: number | null | undefined) => String(userId ?? 'dev')

function stateFor(
  tg: TelegramWebApp | undefined, store: UserStorageLike | null,
): PrefsState {
  const userId = telegramUserId(tg)
  const key = stateKey(userId)
  let state = states.get(key)
  if (!state) {
    state = {
      prefs: readLocalPrefs(store, userId),
      loaded: Promise.resolve(readLocalPrefs(store, userId)),
      timer: null,
      dirtyFields: new Set(),
    }
    states.set(key, state)
  }
  return state
}

/** Load prefs: cloud is the source of truth in Telegram. When the
    cloud has nothing yet, the local snapshot (including claimed
    legacy values) migrates up. `source` tells the shell whether
    to apply the result over its first-paint state. */
export async function loadCloudPrefs(
  tg: TelegramWebApp | undefined,
  store: UserStorageLike | null = localStore(),
): Promise<{ prefs: CloudPrefs; source: 'cloud' | 'local' }> {
  const userId = telegramUserId(tg)
  const state = stateFor(tg, store)
  const run = async (): Promise<{ prefs: CloudPrefs; source: 'cloud' | 'local' }> => {
    if (!cloudAvailable(tg)) return { prefs: state.prefs, source: 'local' }
    const cloud = parsePrefs(await cloudGetChunked(tg, PREFS_CLOUD_KEY))
    if (cloud) {
      // A patch that landed while loading wins field-by-field via
      // state.prefs already holding it; only adopt cloud wholesale
      // when nothing changed locally in the meantime.
      if (!state.dirtyFields.size) state.prefs = cloud
      else {
        const patched = state.prefs
        state.prefs = { ...cloud }
        for (const field of state.dirtyFields) {
          ;(state.prefs as Record<string, unknown>)[field] = patched[field]
        }
      }
      mirrorPrefs(store, userId, state.prefs)
      return { prefs: state.prefs, source: 'cloud' }
    }
    // First run for this account: migrate local mirrors up.
    mirrorPrefs(store, userId, state.prefs)
    void cloudSetChunked(tg, PREFS_CLOUD_KEY, serializePrefs(state.prefs))
    return { prefs: state.prefs, source: 'local' }
  }
  const result = run()
  state.loaded = result.then(r => r.prefs)
  return result
}

function scheduleCloudSave(
  tg: TelegramWebApp | undefined, state: PrefsState,
): void {
  if (!cloudAvailable(tg)) return
  if (state.timer) clearTimeout(state.timer)
  state.timer = setTimeout(() => {
    state.timer = null
    void state.loaded.then(() =>
      cloudSetChunked(tg, PREFS_CLOUD_KEY, serializePrefs(state.prefs)))
  }, 400)
}

/** Patch one or more prefs fields: mirrors update synchronously
    (instant paint + Profile/Editor reads), cloud writes debounced. */
export function savePrefsPatch(
  tg: TelegramWebApp | undefined,
  patch: Partial<CloudPrefs>,
  store: UserStorageLike | null = localStore(),
): CloudPrefs {
  const userId = telegramUserId(tg)
  const state = stateFor(tg, store)
  state.prefs = parsePrefs(JSON.stringify({ ...state.prefs, ...patch })) ?? state.prefs
  for (const field of Object.keys(patch) as Array<keyof CloudPrefs>) state.dirtyFields.add(field)
  mirrorPrefs(store, userId, state.prefs)
  scheduleCloudSave(tg, state)
  return state.prefs
}

/** Download count lives in prefs now; the mirror keeps Profile's
    synchronous read working. */
export function incrementDownloads(
  tg: TelegramWebApp | undefined,
  store: UserStorageLike | null = localStore(),
): number {
  const state = stateFor(tg, store)
  return savePrefsPatch(tg, { downloads: state.prefs.downloads + 1 }, store).downloads
}

/** Test hook: forget in-memory state between cases. */
export function resetPrefsStateForTests(): void {
  for (const state of states.values()) if (state.timer) clearTimeout(state.timer)
  states.clear()
}

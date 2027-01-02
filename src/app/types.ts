import type { Dispatch, SetStateAction } from 'react'
import type { ArtworkTarget } from '../lib/image'
import type { BrowseState } from '../lib/browse'
import type { PresetDef } from '../lib/presets'
import type { AppSettings } from '../lib/settings'
import type { TelegramWebApp } from '../lib/telegram'
import type { ThemeName } from './themes'
import type { CreationRecipe } from '../lib/inventory'

export type Screen = 'inventory' | 'create' | 'profile' | 'presets' | 'editor' | 'svgtools' | 'tosvg' | 'svgtotgs' | 'admin'
export type Tab = 'inventory' | 'create' | 'profile'
export type Motion = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float' | 'pop' | 'spin'

export type Creation = {
  id: string
  title: string
  kind: string
  created: number
  thumb?: string
  filename?: string
  dataUrl?: string
  /** Preset creations carry a compact recipe (v8.14.17): the file
      regenerates server-side instead of living in storage. */
  recipe?: CreationRecipe
}

export type ConvertResult = {
  svg: string
  tgsBlob: Blob | null
  webpBlob: Blob | null
  pngBlob: Blob | null
  webmBlob?: Blob | null
  webmNote?: string
  tgsBytes: number
  paths: number
  profile: string
  note: string
}

export type CtaState = { label: string; onClick: () => void; disabled?: boolean; busy?: boolean; hidden?: boolean }

/** The one seam between the shell (state, Telegram, network) and screens. */
export type Ctx = {
  tg: TelegramWebApp | undefined
  inside: boolean
  go: (screen: Screen) => void
  openPreset: (preset: PresetDef) => void
  setCta: (cta: CtaState | null) => void
  setNotice: (notice: string) => void
  authHeaders: () => Record<string, string>
  canSend: boolean
  sending: string
  sendToChat: (blob: Blob | null, filename: string, paid?: { presetId: string; unlockToken?: string; creationParams?: Record<string, unknown> }) => Promise<void>
  downloading: string
  download: (blob: Blob | null, filename: string, type: string) => Promise<void>
  saveCreation: (title: string, kind: string, blob: Blob | null, filename: string, thumb?: Blob | null, recipe?: CreationRecipe) => Promise<void>
  /** Regenerate a recipe creation's file (paid = entitlement-checked server-side). */
  regenerateCreation: (creation: Creation) => Promise<Blob | null>
  convert: (file: File, opts: {
    motion: Motion
    target: ArtworkTarget
    quality?: string
    padding?: number
    removeBackground?: boolean
    tolerance?: number
  }) => Promise<ConvertResult>
  creations: Creation[]
  setCreations: Dispatch<SetStateAction<Creation[]>>
  favourites: string[]
  toggleFavourite: (id: string) => void
  /** v8.12.0 browse separation state, owned by the shell so back
      from the editor restores tab/category/page exactly. */
  browse: BrowseState
  setBrowse: (patch: Partial<BrowseState>) => void
  /** Presets with owner pricing overrides merged (v8.13.0). */
  presets: PresetDef[]
  /** True only when the server verified this Telegram user as an
      owner/admin (ADMIN_TELEGRAM_IDS). Gates the Settings admin row. */
  isAdmin: boolean
  /** Owner free-creation bypass (v8.14.1): true = owner creates
      paid presets free; false = owner pays real Stars like a user
      (payment testing). Persisted server-side per owner. */
  ownerFreeCreation: boolean
  setOwnerFreeCreation: (free: boolean) => Promise<void>
  updatePresetPricing: (presetId: string, paid: boolean, priceStars: number) => Promise<void>
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
  settings: AppSettings
  settingsReady: boolean
  updateSettings: (patch: Partial<AppSettings>) => void
}

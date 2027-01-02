export type TelegramButton = {
  text: string
  color?: string
  textColor?: string
  isVisible?: boolean
  isActive?: boolean
  isProgressVisible?: boolean
  setText: (text: string) => void
  setParams: (params: {
    text?: string
    color?: string
    text_color?: string
    is_active?: boolean
    is_visible?: boolean
    has_shine_effect?: boolean
    position?: 'left' | 'right' | 'top' | 'bottom'
    icon_custom_emoji_id?: string
  }) => void
  show: () => void
  hide: () => void
  enable: () => void
  disable: () => void
  showProgress: (leaveActive?: boolean) => void
  hideProgress: () => void
  onClick: (callback: () => void) => void
  offClick: (callback: () => void) => void
}

export type TelegramWebApp = {
  version?: string
  platform?: string
  initData?: string
  initDataUnsafe?: {
    user?: {
      id?: number
      first_name?: string
      last_name?: string
      username?: string
      is_premium?: boolean
      photo_url?: string
      language_code?: string
    }
    start_param?: string
  }
  colorScheme?: 'light' | 'dark'
  themeParams?: Record<string, string>
  safeAreaInset?: { top?: number; right?: number; bottom?: number; left?: number }
  contentSafeAreaInset?: { top?: number; right?: number; bottom?: number; left?: number }
  viewportHeight?: number
  viewportStableHeight?: number
  isExpanded?: boolean
  isFullscreen?: boolean
  isOrientationLocked?: boolean
  isVerticalSwipesEnabled?: boolean
  ready?: () => void
  expand?: () => void
  requestFullscreen?: () => void
  exitFullscreen?: () => void
  close?: () => void
  lockOrientation?: () => void
  unlockOrientation?: () => void
  addToHomeScreen?: () => void
  checkHomeScreenStatus?: (callback?: (status: string) => void) => void
  hideKeyboard?: () => void
  showConfirm?: (message: string, callback?: (confirmed: boolean) => void) => void
  isVersionAtLeast?: (version: string) => boolean
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  setBottomBarColor?: (color: string) => void
  enableClosingConfirmation?: () => void
  disableClosingConfirmation?: () => void
  disableVerticalSwipes?: () => void
  enableVerticalSwipes?: () => void
  downloadFile?: (
    params: { url: string; file_name: string },
    callback?: (accepted: boolean) => void,
  ) => void
  openTelegramLink?: (url: string) => void
  openInvoice?: (url: string, callback?: (status: string) => void) => void
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void
  showPopup?: (
    params: {
      title?: string
      message: string
      buttons?: Array<{ id: string; type?: 'default' | 'destructive' | 'ok' | 'cancel'; text: string }>
    },
    callback?: (id?: string) => void,
  ) => void
  showAlert?: (message: string, callback?: () => void) => void
  MainButton?: TelegramButton
  BottomButton?: TelegramButton
  SecondaryButton?: TelegramButton
  SettingsButton?: {
    isVisible?: boolean
    show: () => void
    hide: () => void
    onClick: (callback: () => void) => void
    offClick: (callback: () => void) => void
  }
  DeviceStorage?: {
    setItem: (key: string, value: string, callback?: (error: string | null, success?: boolean) => void) => void
    getItem: (key: string, callback: (error: string | null, value?: string) => void) => void
    removeItem: (key: string, callback?: (error: string | null, success?: boolean) => void) => void
  }
  CloudStorage?: {
    setItem: (key: string, value: string, callback?: (error: string | null, success?: boolean) => void) => void
    getItem: (key: string, callback: (error: string | null, value?: string) => void) => void
    getItems?: (keys: string[], callback: (error: string | null, values?: Record<string, string>) => void) => void
    setItems?: (items: Record<string, string>, callback?: (error: string | null, success?: boolean) => void) => void
    removeItem?: (key: string, callback?: (error: string | null, success?: boolean) => void) => void
    removeItems?: (keys: string[], callback?: (error: string | null, success?: boolean) => void) => void
    getKeys?: (callback: (error: string | null, keys?: string[]) => void) => void
  }
  BackButton?: {
    show: () => void
    hide: () => void
    onClick: (callback: () => void) => void
    offClick: (callback: () => void) => void
  }
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void
    selectionChanged: () => void
  }
  onEvent?: (event: string, callback: () => void) => void
  offEvent?: (event: string, callback: () => void) => void
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
    /* Set by the index.html boot script, which already applied the
       theme and requested fullscreen before first paint. */
    __sfBootFullscreen?: boolean
  }
}

const themeVars: Record<string, string> = {
  bg_color: '--tg-theme-bg-color',
  text_color: '--tg-theme-text-color',
  hint_color: '--tg-theme-hint-color',
  link_color: '--tg-theme-link-color',
  button_color: '--tg-theme-button-color',
  button_text_color: '--tg-theme-button-text-color',
  secondary_bg_color: '--tg-theme-secondary-bg-color',
  header_bg_color: '--tg-theme-header-bg-color',
  bottom_bar_bg_color: '--tg-theme-bottom-bar-bg-color',
  accent_text_color: '--tg-theme-accent-text-color',
  section_bg_color: '--tg-theme-section-bg-color',
  section_header_text_color: '--tg-theme-section-header-text-color',
  section_separator_color: '--tg-theme-section-separator-color',
  subtitle_text_color: '--tg-theme-subtitle-text-color',
  destructive_text_color: '--tg-theme-destructive-text-color',
  section_footnote_text_color: '--tg-theme-section-footnote-text-color',
  card_bg_color: '--tg-theme-card-bg-color',
}

function setInsets(prefix: string, values?: TelegramWebApp['safeAreaInset']) {
  if (!values) return
  const root = document.documentElement
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = values[side]
    if (typeof value === 'number') root.style.setProperty(`--tg-${prefix}-${side}`, `${value}px`)
  }
}

export function getTelegramWebApp(): TelegramWebApp | undefined {
  return window.Telegram?.WebApp
}

export function isInsideTelegram(tg?: TelegramWebApp): boolean {
  return Boolean(tg?.initData)
}

export function applyTelegramTheme(tg?: TelegramWebApp) {
  const root = document.documentElement
  if (!tg) {
    root.dataset.telegramTheme = window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
    return
  }
  for (const [key, cssName] of Object.entries(themeVars)) {
    const value = tg.themeParams?.[key]
    if (value) root.style.setProperty(cssName, value)
  }
  root.dataset.telegramTheme = tg.colorScheme || 'dark'
  root.dataset.telegramFullscreen = tg.isFullscreen ? '1' : '0'
  root.style.colorScheme = tg.colorScheme || 'dark'
  setInsets('safe-area-inset', tg.safeAreaInset)
  setInsets('content-safe-area-inset', tg.contentSafeAreaInset)
  if (typeof tg.viewportStableHeight === 'number' && tg.viewportStableHeight > 0) {
    root.style.setProperty('--app-viewport-stable-height', `${tg.viewportStableHeight}px`)
    // Shell height follows viewportStableHeight and re-syncs on every
    // viewport/inset event. Stable height does not change when the
    // MainButton shows/hides, so the shell does not reflow like a reload.
    root.style.setProperty('--app-shell-height', `${tg.viewportStableHeight}px`)
  }
  if (typeof tg.viewportHeight === 'number' && tg.viewportHeight > 0) {
    root.style.setProperty('--app-viewport-height', `${tg.viewportHeight}px`)
  }
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', tg.themeParams?.secondary_bg_color || tg.themeParams?.bg_color || '#171719')
  try {
    tg.setHeaderColor?.('secondary_bg_color')
    tg.setBackgroundColor?.('secondary_bg_color')
    tg.setBottomBarColor?.('secondary_bg_color')
  } catch {
    // Older Telegram clients may not support every chrome colour method.
  }
}

export function haptic(
  tg: TelegramWebApp | undefined,
  kind: 'selection' | 'success' | 'error' | 'warning' | 'light' | 'medium',
) {
  try {
    if (kind === 'selection') tg?.HapticFeedback?.selectionChanged()
    else if (kind === 'success' || kind === 'error' || kind === 'warning') {
      tg?.HapticFeedback?.notificationOccurred(kind)
    } else {
      tg?.HapticFeedback?.impactOccurred(kind)
    }
  } catch {
    // Haptics are progressive enhancement.
  }
}


/**
 * Initialise Telegram before first render. Theme colours, chrome
 * colours, ready() and fullscreen are already done by the inline
 * boot script in index.html (earliest place, before first paint —
 * requesting fullscreen from here flashed white while the WebView
 * resized); this only re-requests them if that script did not run,
 * then wires inset/theme sync and event listeners before React
 * paints.
 */
export function initializeTelegram(): TelegramWebApp | undefined {
  const tg = getTelegramWebApp()
  applyTelegramTheme(tg)
  if (!tg || !isInsideTelegram(tg)) return tg
  try {
    if (!window.__sfBootFullscreen) {
      tg.ready?.()
      if (tg.requestFullscreen && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
        tg.requestFullscreen()
      } else {
        tg.expand?.()
      }
    }
    tg.lockOrientation?.()
    tg.disableVerticalSwipes?.()
  } catch {
    // Older clients may not support every method.
  }
  const update = () => applyTelegramTheme(tg)
  tg.onEvent?.('themeChanged', update)
  tg.onEvent?.('safeAreaChanged', update)
  tg.onEvent?.('contentSafeAreaChanged', update)
  tg.onEvent?.('viewportChanged', update)
  tg.onEvent?.('fullscreenChanged', update)
  applyTelegramTheme(tg)
  return tg
}

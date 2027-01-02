import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Package, Sparkles, User, Wand2 } from 'lucide-react'
import { themeFromStorage, type ThemeName } from './themes'
import type { ConvertResult, Creation, CtaState, Ctx, Motion, Screen, Tab } from './types'
import { BrandMark, Spinner } from '../components/ui'
import { CraftingMark } from '../components/CraftingMark'
import { CreateScreen } from '../screens/Home'
import type { ArtworkTarget } from '../lib/image'
import { PRESETS, applyPresetPricing, type PresetDef, type PresetPricing } from '../lib/presets'
import { DEFAULT_BROWSE, type BrowseState } from '../lib/browse'
import { loadSettings, readLocalSettings, saveSettings, type AppSettings } from '../lib/settings'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from '../lib/telegram'
import { loadCloudInventory, loadCreations, mergeCreations, migrateLegacyCreations, saveCloudInventory, saveCreations, telegramUserId, type CreationRecipe } from '../lib/inventory'
import { incrementDownloads, loadCloudPrefs, savePrefsPatch } from '../lib/prefs'
import { FAVOURITES_KEY, THEME_KEY, readUserStorage, writeUserStorage } from '../lib/user-storage'

/* StickerForge v8 shell. State, Telegram wiring and network live here;
   screens are small modules behind the Ctx seam, lazy-loaded except
   Create so the home screen parses as little as possible. Dock-only
   navigation: no Telegram MainButton/SecondaryButton anywhere (hidden
   once on mount), every action in-app, no in-app Back button
   (Telegram BackButton method only). Fullscreen; autoplay is
   the one CloudStorage setting. The liquid-glass header collapses via
   a --collapse CSS var (0..1 over 64px of view scroll) written straight
   to the shell node — scrolling never re-renders React. */

const PresetsScreen = lazy(() => import('../screens/Library').then(m => ({ default: m.PresetsScreen })))
const EditorScreen = lazy(() => import('../screens/Editor').then(m => ({ default: m.EditorScreen })))
const InventoryScreen = lazy(() => import('../screens/Inventory').then(m => ({ default: m.InventoryScreen })))
const ProfileScreen = lazy(() => import('../screens/Profile').then(m => ({ default: m.ProfileScreen })))
const AdminScreen = lazy(() => import('../components/AdminPanel').then(m => ({ default: m.AdminScreen })))
const ToSvgScreen = lazy(() => import('../screens/Convert').then(m => ({ default: m.ToSvgScreen })))
const SvgToTgsScreen = lazy(() => import('../screens/Convert').then(m => ({ default: m.SvgToTgsScreen })))
const SvgToolsScreen = lazy(() => import('../screens/Convert').then(m => ({ default: m.SvgToolsScreen })))

const TABS = [
  { value: 'inventory', icon: Package, label: 'Inventory' },
  { value: 'create', icon: Sparkles, label: 'Create' },
  { value: 'profile', icon: User, label: 'Profile' },
] as const

const SCREEN_TITLES: Record<Screen, string> = {
  create: 'Create', inventory: 'Inventory', profile: 'Profile',
  presets: 'Preset library', editor: 'Preset',
  tosvg: 'PNG to SVG', svgtotgs: 'SVG to TGS', svgtools: 'SVG tools', admin: 'Admin',
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('read failed')); r.readAsDataURL(blob)
  })
}
async function thumbFromBlob(blob: Blob): Promise<string | undefined> {
  try {
    const url = URL.createObjectURL(blob); const img = new Image(); img.src = url; await img.decode()
    // Real-quality 512px thumbnail (WebP keeps localStorage small); the
    // inventory grid is ~170px wide, so this stays crisp on retina.
    const SIZE = 512
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE
    const scale = Math.min(SIZE / img.naturalWidth, SIZE / img.naturalHeight)
    const g = c.getContext('2d')!
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
    g.drawImage(img, (SIZE - img.naturalWidth * scale) / 2, (SIZE - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale)
    URL.revokeObjectURL(url)
    const webp = c.toDataURL('image/webp', 0.92)
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png')
  } catch { return undefined }
}

/* Browser dev bypass: ?dev=<key> checked against a SHA-256 hash (the key
   itself is not in the code). Sets a session flag so reloads keep access.
   Everyone else outside Telegram stays on the gate screen. */
const DEV_KEY_HASH = '0e2129614134a7c23f12f22d488445ed8dbcb1e1dfb21a315c3bb15b0a42fdee'
function useDevBypass(): boolean {
  const [dev, setDev] = useState(() => {
    try { return window.sessionStorage.getItem('sf-dev') === '1' } catch { return false }
  })
  useEffect(() => {
    if (dev) return
    const key = new URLSearchParams(window.location.search).get('dev')
    if (!key || !window.crypto?.subtle) return
    let alive = true
    window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)).then(buf => {
      const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
      if (alive && hex === DEV_KEY_HASH) {
        try { window.sessionStorage.setItem('sf-dev', '1'); window.sessionStorage.setItem('sf-dev-key', key) } catch { /* optional */ }
        window.history.replaceState(null, '', window.location.pathname)
        setDev(true)
      }
    }).catch(() => { /* stay gated */ })
    return () => { alive = false }
  }, [dev])
  return dev
}

export default function App() {
  const tg = useMemo(() => getTelegramWebApp(), [])
  const insideTelegram = isInsideTelegram(tg)
  const devBypass = useDevBypass()
  // Per-user storage scope (v8.14.5): computed before theme/favourites
  // state so their first read is already this account's, not global.
  const userId = telegramUserId(tg)
  const [tab, setTab] = useState<Tab>('create')
  const [screen, setScreen] = useState<Screen>('create')
  const [theme, setThemeState] = useState<ThemeName>(() => themeFromStorage(readUserStorage(window.localStorage, THEME_KEY, userId)))
  const [favourites, setFavourites] = useState<string[]>(() => {
    // Filter to presets that still exist (v8.8.0 removed 8) so stale
    // favourite ids never inflate counts or break the favourites tab.
    try {
      const saved = JSON.parse(readUserStorage(window.localStorage, FAVOURITES_KEY, userId) || '[]') as unknown
      const ids = new Set(PRESETS.map(p => p.id))
      return Array.isArray(saved) ? [...new Set(saved.filter((x): x is string => typeof x === 'string' && ids.has(x)))] : []
    } catch { return [] }
  })
  const [creations, setCreations] = useState<Creation[]>(() => loadCreations(window.localStorage, userId))
  const [notice, setNoticeState] = useState('')
  // Notice toast auto-dismisses (v8.2.1 — it used to stick forever).
  // noticeSeq resets the timer even when the same text repeats.
  const [noticeSeq, setNoticeSeq] = useState(0)
  const setNotice = useCallback((message: string) => {
    setNoticeState(message)
    if (message) setNoticeSeq(seq => seq + 1)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNoticeState(''), 4000)
    return () => window.clearTimeout(timer)
  }, [notice, noticeSeq])
  const [downloading, setDownloading] = useState('')
  const [presetDef, setPresetDef] = useState<PresetDef>(PRESETS[0])
  // v8.13.0: owner pricing overrides + admin flag come from the
  // server catalog (Blob-backed). Code defaults paint instantly;
  // the catalog merges over them when it resolves. isAdmin is
  // server-verified from initData — the client never decides it.
  const [presets, setPresets] = useState<PresetDef[]>(PRESETS)
  const [isAdmin, setIsAdmin] = useState(false)
  const [ownerFreeCreation, setOwnerFreeCreationState] = useState(true)
  // v8.12.0 browse separation: tab/category/page live in the shell
  // (screens unmount in the editor), and the editor remembers where
  // it was opened from + that scroll position, so Telegram Back
  // returns to the exact place the user entered from.
  const [browse, setBrowseState] = useState<BrowseState>(DEFAULT_BROWSE)
  const setBrowse = useCallback((patch: Partial<BrowseState>) => {
    setBrowseState(prev => ({ ...prev, ...patch }))
  }, [])
  const editorOrigin = useRef<{ screen: Screen; scrollTop: number }>({ screen: 'create', scrollTop: 0 })
  const pendingRestore = useRef<{ screen: Screen; scrollTop: number } | null>(null)
  const [cta, setCta] = useState<CtaState | null>(null)
  const [sendConfigured, setSendConfigured] = useState(false)
  const [sending, setSending] = useState('')
  // Settings: local mirror paints instantly; CloudStorage (source of
  // truth in Telegram) resolves before home previews fetch/play.
  const [settings, setSettings] = useState<AppSettings>(() => readLocalSettings(undefined, userId))
  const [settingsReady, setSettingsReady] = useState(false)
  useEffect(() => {
    let alive = true
    // Cloud prefs (v8.14.17): theme/favourites/recents/downloads +
    // autoplay follow the Telegram user. Local mirrors painted the
    // first frame; a cloud value applies over them, a first-run
    // local snapshot migrates up instead.
    loadCloudPrefs(tg).then(({ prefs, source }) => {
      if (!alive || source !== 'cloud') return
      setThemeState(themeFromStorage(prefs.theme))
      const ids = new Set(PRESETS.map(p => p.id))
      setFavourites(prefs.favourites.filter(id => ids.has(id)))
      setSettings({ autoplay: prefs.autoplay })
    }).catch(() => { /* mirrors stay */ })
    loadSettings(tg).then(loaded => {
      if (!alive) return
      setSettings(prev => (prev.autoplay === loaded.autoplay ? prev : loaded))
      setSettingsReady(true)
    }).catch(() => { if (alive) setSettingsReady(true) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch }
      saveSettings(tg, next)
      return next
    })
    haptic(tg, 'selection')
  }, [tg])
  useEffect(() => {
    fetch('/api/config').then(r => r.json())
      .then((d: { sendConfigured?: boolean }) => setSendConfigured(Boolean(d.sendConfigured)))
      .catch(() => setSendConfigured(false))
  }, [])
  const canSend = insideTelegram && sendConfigured && Boolean(tg?.initData)
  const sendToChat = useCallback(async (blob: Blob | null, filename: string, paid?: { presetId: string; unlockToken?: string; creationParams?: Record<string, unknown> }) => {
    if (!blob || sending) return
    if (!tg?.initData) { setNotice('Open StickerForge inside Telegram to send to chat.'); return }
    setSending(filename)
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const response = await fetch('/api/bot?action=send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tg.initData, filename, mime: blob.type, dataBase64: btoa(binary), ...paid }),
      })
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; deliveredAs?: string }
      if (!response.ok || !data.ok) throw new Error(data.error || 'Send to chat failed.')
      setNotice(data.deliveredAs === 'document'
        ? 'Sent to your chat with @TgsForgeBot as a file.'
        : 'Sent to your chat with @TgsForgeBot — tap it there to save or forward.')
      haptic(tg, 'success')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Send to chat failed.') }
    finally { setSending('') }
  }, [sending, tg, setNotice])

  useEffect(() => {
    try { tg?.MainButton?.hide(); tg?.SecondaryButton?.hide() } catch { /* optional */ }
    applyTelegramTheme(tg)
  }, [tg])
  useEffect(() => { document.documentElement.dataset.sfTheme = theme; writeUserStorage(window.localStorage, THEME_KEY, userId, theme) }, [theme, userId])
  useEffect(() => { writeUserStorage(window.localStorage, FAVOURITES_KEY, userId, JSON.stringify(favourites)) }, [favourites, userId])
  const setTheme = useCallback((next: ThemeName) => {
    setThemeState(next)
    savePrefsPatch(tg, { theme: next })
  }, [tg])
  const toggleFavourite = useCallback((id: string) => {
    haptic(tg, 'selection')
    setFavourites(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [id, ...prev]
      savePrefsPatch(tg, { favourites: next })
      return next
    })
  }, [tg])
  // Inventory: local cache (quota-trimmed) + CloudStorage index of
  // compact recipes. Cloud sync starts only after the cloud index
  // has loaded/merged, so a fresh device never overwrites the
  // cloud with its empty local list.
  const inventoryCloudReady = useRef(false)
  useEffect(() => {
    let alive = true
    loadCloudInventory(tg).then(cloud => {
      if (!alive) return
      inventoryCloudReady.current = true
      if (cloud) setCreations(current => mergeCreations(cloud, current))
    }).catch(() => { inventoryCloudReady.current = true })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    saveCreations(window.localStorage, userId, creations)
    if (!inventoryCloudReady.current) return
    const timer = window.setTimeout(() => { void saveCloudInventory(tg, creations) }, 600)
    return () => window.clearTimeout(timer)
  }, [creations, userId, tg])

  const go = useCallback((next: Screen) => {
    haptic(tg, 'selection'); setScreen(next)
    if (next === 'inventory' || next === 'create' || next === 'profile') setTab(next)
    setNotice('')
  }, [tg, setNotice])

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {}
    if (tg?.initData) headers['X-Telegram-Init-Data'] = tg.initData
    try {
      const devKey = window.sessionStorage.getItem('sf-dev-key')
      if (devKey) headers['X-Dev-Key'] = devKey
    } catch { /* optional */ }
    return headers
  }, [tg])
  // v8.14.1: pricing applies live for everyone already in the app —
  // catalog re-fetches on an interval and whenever the app regains
  // focus/visibility, so an admin price/paid change shows up within
  // seconds without a reload (server reads Blob uncached).
  useEffect(() => {
    if (!insideTelegram && !devBypass) return
    let alive = true
    let inFlight = false
    let lastLoadAt = 0
    const loadCatalog = () => {
      // Focus + visibilitychange fire together when returning from
      // the invoice sheet; without this guard both fetched and the
      // editor preview rebuilt twice. One in-flight load at a time,
      // and event-driven reloads within 2s of the last are dropped
      // (the 15s interval still keeps pricing live).
      const now = Date.now()
      if (inFlight || now - lastLoadAt < 2000) return
      inFlight = true
      lastLoadAt = now
      fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ action: 'catalog' }),
      }).then(r => r.json()).then((d: { presets?: PresetPricing[]; isAdmin?: boolean; ownerFreeCreation?: boolean }) => {
        if (!alive) return
        if (Array.isArray(d.presets)) setPresets(applyPresetPricing(PRESETS, d.presets))
        setIsAdmin(Boolean(d.isAdmin))
        if (typeof d.ownerFreeCreation === 'boolean') setOwnerFreeCreationState(d.ownerFreeCreation)
      }).catch(() => { /* code defaults stay */ })
        .finally(() => { inFlight = false })
    }
    loadCatalog()
    const timer = window.setInterval(loadCatalog, 15000)
    const onVisible = () => { if (!document.hidden) loadCatalog() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', loadCatalog)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', loadCatalog)
    }
  }, [insideTelegram, devBypass, authHeaders])
  // v8.14.3: the pre-per-user global inventory migrates only into
  // the server-verified owner's account, then the global key is
  // removed — a second account on this device starts empty.
  const legacyMigrated = useRef(false)
  useEffect(() => {
    if (!isAdmin || legacyMigrated.current) return
    legacyMigrated.current = true
    setCreations(current => migrateLegacyCreations(window.localStorage, userId, current) ?? current)
  }, [isAdmin, userId])
  const setOwnerFreeCreation = useCallback(async (free: boolean) => {
    const response = await fetch('/api/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ action: 'admin-owner-free', free }),
    })
    const data = await response.json().catch(() => ({})) as { error?: string; ownerFreeCreation?: boolean }
    if (!response.ok) throw new Error(data.error || 'Admin update failed.')
    setOwnerFreeCreationState(Boolean(data.ownerFreeCreation))
  }, [authHeaders])
  const updatePresetPricing = useCallback(async (presetId: string, paid: boolean, priceStars: number) => {
    const response = await fetch('/api/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ action: 'admin-update', presetId, paid, priceStars }),
    })
    const data = await response.json().catch(() => ({})) as {
      error?: string; preset?: PresetPricing; presets?: PresetPricing[]
    }
    if (!response.ok) throw new Error(data.error || 'Admin update failed.')
    if (Array.isArray(data.presets)) setPresets(applyPresetPricing(PRESETS, data.presets))
    else if (data.preset) setPresets(prev => applyPresetPricing(prev, [data.preset!]))
  }, [authHeaders])
  // Every screen opens at the top — never inherit the last page's scroll.
  const viewRef = useRef<HTMLDivElement>(null)
  const shellRef = useRef<HTMLElement>(null)
  const collapseValue = useRef(-1)
  const collapseTarget = useRef(0)
  // v8.12.1: no rAF lerp loop. The old spring smoothing kept a
  // requestAnimationFrame chain alive after every scroll tick,
  // rewriting --collapse (header width/top/padding/font-size =
  // layout + paint) each frame. Now the value is quantized to
  // 1/20 steps and written only when the step changes, directly
  // from the scroll handler — normal motion, far fewer layouts.
  const applyCollapse = useCallback((scrollTop: number, immediate = false) => {
    const shell = shellRef.current
    if (!shell) return
    collapseTarget.current = Math.min(1, Math.max(0, scrollTop / 64))
    const stepped = immediate
      ? collapseTarget.current
      : Math.round(collapseTarget.current * 20) / 20
    if (stepped === collapseValue.current) return
    collapseValue.current = stepped
    shell.style.setProperty('--collapse', stepped.toFixed(3))
    shell.dataset.collapsed = stepped > 0.5 ? '1' : '0'
  }, [])
  const onViewScroll = useCallback(() => {
    applyCollapse(viewRef.current?.scrollTop ?? 0)
  }, [applyCollapse])
  useEffect(() => {
    const restore = pendingRestore.current
    if (restore && restore.screen === screen) {
      pendingRestore.current = null
      // Double rAF: the paginated grid must lay out before the
      // saved offset is reachable.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        viewRef.current?.scrollTo({ top: restore.scrollTop, left: 0 })
        applyCollapse(restore.scrollTop, true)
      }))
      return
    }
    viewRef.current?.scrollTo({ top: 0, left: 0 })
    applyCollapse(0, true)
  }, [screen, presetDef.id, applyCollapse])

  const isSubPage = screen !== 'inventory' && screen !== 'create' && screen !== 'profile'
  useEffect(() => {
    const back = tg?.BackButton
    if (!insideTelegram || !back) return
    if (!isSubPage) { try { back.hide() } catch { /* optional */ } return }
    const onBack = () => {
      if (screen === 'editor') {
        pendingRestore.current = { ...editorOrigin.current }
        go(editorOrigin.current.screen)
      } else if (screen === 'admin') go('profile')
      else go('create')
    }
    try { back.onClick(onBack); back.show() } catch { /* optional */ }
    return () => { try { back.offClick(onBack) } catch { /* optional */ } }
  }, [tg, insideTelegram, isSubPage, screen, go])
  const download = useCallback(async (blob: Blob | null, filename: string, contentType: string) => {
    if (!blob || downloading) return
    setDownloading(filename); let handed = false
    try {
      if (insideTelegram && tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
        const response = await fetch('/api/export', { method: 'POST', headers: { 'X-Export-Type': contentType, 'X-Export-Name': filename, ...(tg?.initData ? { 'X-Telegram-Init-Data': tg.initData } : {}) }, body: blob })
        const data = await response.json().catch(() => ({})) as { url?: string; error?: string }
        if (!response.ok || !data.url) throw new Error(data.error || 'Download could not be prepared.')
        handed = true
        tg.downloadFile({ url: data.url, file_name: filename }, accepted => {
          setDownloading(''); setNotice(accepted ? `${filename} download accepted by Telegram.` : 'Download cancelled.')
        })
      } else {
        const url = URL.createObjectURL(blob); const a = document.createElement('a')
        a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setNotice(`${filename} download started.`)
        incrementDownloads(tg)
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Download failed.') }
    finally { if (!handed) setDownloading('') }
  }, [downloading, insideTelegram, tg, setNotice, userId])

  const saveCreation = useCallback(async (title: string, kind: string, blob: Blob | null, filename: string, thumbBlob?: Blob | null, recipe?: CreationRecipe) => {
    const thumb = thumbBlob ? await thumbFromBlob(thumbBlob) : undefined
    let dataUrl: string | undefined
    if (blob && blob.size < 300_000) { try { dataUrl = await blobToDataUrl(blob) } catch { /* optional */ } }
    setCreations(prev => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, kind, created: Date.now(), thumb, filename, dataUrl, recipe }, ...prev])
  }, [])

  // Regenerate a recipe creation's TGS from the server (paid ones
  // are entitlement-checked there against the buying order), then
  // cache the file locally so repeat sends/downloads are instant.
  const regenerateCreation = useCallback(async (creation: Creation): Promise<Blob | null> => {
    if (!creation.recipe) return null
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          ...creation.recipe.params,
          action: 'inventory-export',
          presetId: creation.recipe.presetId,
          orderId: creation.recipe.orderId,
        }),
      })
      const data = await response.json().catch(() => ({})) as { tgsBase64?: string; error?: string }
      if (!response.ok || !data.tgsBase64) throw new Error(data.error || 'Could not remake this creation.')
      const blob = new Blob(
        [Uint8Array.from(atob(data.tgsBase64), c => c.charCodeAt(0))],
        { type: 'application/x-tgsticker' },
      )
      const dataUrl = await blobToDataUrl(blob).catch(() => undefined)
      if (dataUrl) {
        setCreations(prev => prev.map(c => c.id === creation.id ? { ...c, dataUrl } : c))
      }
      return blob
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not remake this creation.')
      return null
    }
  }, [authHeaders, setNotice])

  const convert = useCallback(async (file: File, opts: { motion: Motion; target: ArtworkTarget; quality?: string; padding?: number; removeBackground?: boolean; tolerance?: number }): Promise<ConvertResult> => {
    const { prepareArtwork, renderStaticExport } = await import('../lib/image')
    const prepared = await prepareArtwork(file, { removeBackground: Boolean(opts.removeBackground), tolerance: opts.tolerance ?? 32 })
    const padding = (opts.padding ?? 2) / 100
    let webpBlob: Blob | null = null, pngBlob: Blob | null = null
    try { webpBlob = (await renderStaticExport(prepared, opts.target, 'webp', padding)).blob } catch { /* optional */ }
    try { pngBlob = (await renderStaticExport(prepared, opts.target, 'png', padding)).blob } catch { /* optional */ }
    const response = await fetch('/api/vectorize', {
      method: 'POST',
      headers: { 'Content-Type': prepared.uploadType, ...authHeaders(), 'X-Trace-Options': JSON.stringify({ removeBackground: Boolean(opts.removeBackground), quality: opts.quality || 'auto', motion: opts.motion, padding }) },
      body: prepared.upload,
    })
    const data = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) throw new Error(String(data.error || 'Conversion failed.'))
    let tgsBlob: Blob | null = null
    if (typeof data.tgs === 'string' && data.tgs) {
      tgsBlob = new Blob([Uint8Array.from(atob(data.tgs), c => c.charCodeAt(0))], { type: 'application/x-tgsticker' })
    }
    return { svg: String(data.svg || ''), tgsBlob, webpBlob, pngBlob, tgsBytes: Number(data.tgsBytes || tgsBlob?.size || 0), paths: Number(data.paths || 0), profile: String(data.profile || 'Auto'), note: String(data.tgsError || prepared.sourceNote || '') }
  }, [authHeaders])

  const openPreset = useCallback((preset: PresetDef) => {
    editorOrigin.current = {
      screen: screen === 'presets' ? 'presets' : 'create',
      scrollTop: viewRef.current?.scrollTop ?? 0,
    }
    setPresetDef(preset); go('editor')
  }, [go, screen])
  // Memoized (v8.2.1): a fresh ctx object every render made the
  // editor preview rebuild on unrelated state (notice, CTA). Notice
  // and CTA themselves are deliberately not ctx fields.
  const ctx = useMemo<Ctx>(() => ({
    tg, go, download, downloading, setNotice, saveCreation, regenerateCreation, convert, creations, setCreations,
    theme, setTheme, inside: insideTelegram, canSend, sending, sendToChat, setCta, openPreset,
    favourites, toggleFavourite, authHeaders, settings, settingsReady, updateSettings,
    browse, setBrowse, presets, isAdmin, ownerFreeCreation, setOwnerFreeCreation, updatePresetPricing,
  }), [tg, go, download, downloading, setNotice, saveCreation, regenerateCreation, convert, creations, setCreations,
    theme, setTheme, insideTelegram, canSend, sending, sendToChat, setCta, openPreset, favourites,
    toggleFavourite, authHeaders, settings, settingsReady, updateSettings, browse, setBrowse,
    presets, isAdmin, ownerFreeCreation, setOwnerFreeCreation, updatePresetPricing])

  if ((!insideTelegram || !tg?.initData) && !devBypass) {
    return (
      <main className="app-shell gate-shell">
        <div className="gate-card">
          <BrandMark size={72} />
          <h1>StickerForge</h1>
          <p>Open StickerForge in Telegram to create preset TGS stickers, convert PNG to SVG and SVG to TGS.</p>
          <a className="btn btn-primary gate-button" href="https://t.me/TgsForgeBot">Open @TgsForgeBot</a>
        </div>
      </main>
    )
  }

  const tabIndex = TABS.findIndex(t => t.value === tab)
  // Live pricing: editor reads the catalog-merged preset so a price
  // change lands even while the editor is already open.
  const activePreset = presets.find(p => p.id === presetDef.id) ?? presetDef
  const headerTitle = screen === 'editor' ? activePreset.name : SCREEN_TITLES[screen]
  // Dynamic pill width (v8.3.2): measure the actual heading text at its
  // collapsed size so short names shrink to a small pill and long names
  // get a wider one. Written as a CSS var; CSS clamps + transitions it.
  useEffect(() => {
    const shell = shellRef.current
    if (!shell) return
    const measure = () => {
      try {
        const canvas = document.createElement('canvas')
        const ctx2d = canvas.getContext('2d')
        if (!ctx2d) return
        ctx2d.font = '750 15.5px Inter, -apple-system, system-ui, sans-serif'
        const textW = ctx2d.measureText(headerTitle).width
        ctx2d.font = '800 18px Inter, -apple-system, system-ui, sans-serif'
        const brandW = ctx2d.measureText('StickerForge').width
        // v8.4.3: collapsed pill carries NAME ONLY. v8.9.1: long
        // names (Announcement Duck) overflowed the pill on device —
        // pill width is capped to the space between Telegram's
        // floating controls (shell - 132px) and the title font
        // shrinks just enough for the full name to fit centred
        // inside it, expanded and collapsed alike.
        // v8.9.2: 4% safety factor — canvas measures Inter, the
        // device may render a slightly wider system font.
        const labelW = (isSubPage ? textW : Math.max(textW, brandW)) * 1.04
        const avail = Math.max(120, shell.clientWidth - 132)
        const fit = Math.min(1, (avail - 44) / Math.max(1, labelW))
        const collapsedSize = Math.max(9, 15.5 * fit)
        shell.style.setProperty('--header-pill-w', `${Math.ceil(Math.min(avail, labelW * fit + 44))}px`)
        shell.style.setProperty('--header-title-collapsed', `${collapsedSize.toFixed(2)}px`)
        shell.style.setProperty('--header-title-expanded', `${(19 * collapsedSize / 15.5).toFixed(2)}px`)
      } catch { /* CSS fallback width applies */ }
    }
    measure()
    document.fonts?.ready.then(measure).catch(() => {})
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [headerTitle, isSubPage])
  return (
    <main ref={shellRef} className="app-shell" data-collapsed="0">
      <header className={`app-header glass-bar${isSubPage ? ' is-subpage' : ''}`}>
        {/* One centred group. Main tabs expanded: Crafting logo badge +
            StickerForge wordmark; the mark shrinks away as the bar
            contracts and the label crossfades to the screen name, so
            the collapsed pill is name-only and never clips it.
            Subpages: name only, centred. Labels stack in one grid
            cell at natural width — no measured label-box width to
            interpolate (that clipped "Create" to "C" in v8.4.2). */}
        <span className="header-brand header-centre">
          <span className="header-mark-slot" aria-hidden="true">
            <CraftingMark size={36} />
          </span>
          <span className="header-labels">
            {!isSubPage && <strong className="wordmark">StickerForge</strong>}
            {isSubPage
              ? <h1 key={headerTitle} className="header-title">{headerTitle}</h1>
              : <span key={headerTitle} className="header-title" aria-hidden="true">{headerTitle}</span>}
          </span>
        </span>
      </header>
      <div className="views">
        <div ref={viewRef} className="view" onScroll={onViewScroll}>
          <Suspense fallback={<div className="page"><div className="preset-skeleton screen-skeleton" aria-label="Loading" /></div>}>
            {screen === 'create' && <CreateScreen ctx={ctx} />}
            {screen === 'presets' && <PresetsScreen ctx={ctx} />}
            {screen === 'editor' && <EditorScreen key={activePreset.id} ctx={ctx} preset={activePreset} />}
            {screen === 'inventory' && <InventoryScreen ctx={ctx} />}
            {screen === 'profile' && <ProfileScreen ctx={ctx} />}
            {screen === 'admin' && ctx.isAdmin && <AdminScreen ctx={ctx} />}
            {screen === 'tosvg' && <ToSvgScreen ctx={ctx} />}
            {screen === 'svgtotgs' && <SvgToTgsScreen ctx={ctx} />}
            {screen === 'svgtools' && <SvgToolsScreen ctx={ctx} />}
          </Suspense>
          {notice && <button type="button" className="notice" aria-live="polite" onClick={() => setNoticeState('')}>{notice}</button>}
        </div>
      </div>
      {cta && (
        <div className={`action-bar${cta.hidden ? ' is-hidden' : ''}`} aria-hidden={cta.hidden || undefined}>
          <button type="button" className="btn btn-primary cta-main" disabled={cta.disabled || cta.busy || cta.hidden}
            tabIndex={cta.hidden ? -1 : undefined} onClick={cta.onClick}>
            {cta.busy ? <Spinner size={18} /> : <Wand2 size={18} />} {cta.label}
          </button>
        </div>
      )}
      <nav className="tab-bar" aria-label="Main">
        <span className="dock-indicator" aria-hidden="true"
          style={{ transform: `translateX(calc(${tabIndex} * (100% + 4px)))` }} />
        {TABS.map(({ value, icon: Icon, label }) => (
          <button key={value} type="button" className={tab === value ? 'is-active' : ''}
            onClick={() => go(value)} aria-current={tab === value ? 'page' : undefined}>
            <Icon size={21} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </main>
  )
}

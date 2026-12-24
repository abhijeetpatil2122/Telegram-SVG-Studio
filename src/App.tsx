import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownToLine, BadgeCheck, ChevronLeft, FileImage, ImagePlus,
  ChevronDown, Heart, LoaderCircle, MoveHorizontal, MoveVertical, Package, Plus, RotateCw, Search, Shapes, Sparkles,
  Trash2, Type, User, Wand2,
} from 'lucide-react'
import { Segmented } from './components/Segmented'
const ColourPicker = lazy(() => import('./components/ColourPicker').then(m => ({ default: m.ColourPicker })))
import { SliderRow } from './components/SliderRow'
import { TgsPreview } from './components/TgsPreview'
import { HeroAnimation } from './components/HeroAnimation'
import type { ArtworkTarget } from './lib/image'
import { fetchQueue } from './lib/perf'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from './lib/telegram'
import { applyFullscreenSetting, loadSettings, readLocalSettings, saveSettings, type AppSettings } from './lib/settings'
import { fileBaseName, formatBytes } from './lib/format'
import { PRESETS, PRESET_CATEGORIES, type AnimMode, type PresetCategory, type PresetDef } from './lib/presets'
import { SLOT_FONTS, parseUploadedFont, type SlotStyle } from './lib/slotshapes'
import { PresetPreview } from './components/PresetPreview'

/* StickerForge v5 — Inventory / Create / Profile dock only. No Telegram
   MainButton/SecondaryButton anywhere; every action is in-app. Heading
   style kept: small thin centred sticky name, solid top zone, blur fade. */

/* Telegram paper-plane glyph only: the exact inner plane from the
   circular Telegram logo (Simple Icons path), circle removed, cropped
   to the plane's own bounds. Sizes: 20 primary pill, 16 small buttons. */
function TelegramPlane({ size = 20 }: { size?: number }) {
  return (
    <svg className="send-plane" width={size} height={size} viewBox="4.2 6.9 13.7 11.5" fill="currentColor" aria-hidden="true">
      <path d="M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  )
}

type Screen = 'inventory' | 'create' | 'profile' | 'presets' | 'editor' | 'svgtools' | 'tosvg' | 'svgtotgs'
type Tab = 'inventory' | 'create' | 'profile'
type Motion = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float' | 'pop' | 'spin'
type ThemeName = 'telegram' | 'paper' | 'midnight' | 'ocean' | 'rose' | 'forest' | 'mono'
/* Our own themes, shown as colour-preview cards. Telegram follows
   themeParams exactly (solid, no gradient); the rest are ours. */
const THEMES: Array<{ value: ThemeName; name: string; hint: string; bg: string; card: string; accent: string; text: string }> = [
  { value: 'telegram', name: 'Telegram', hint: 'Follows your Telegram theme', bg: '#eceaf4', card: '#ffffff', accent: '#2f7bff', text: '#16161a' },
  { value: 'paper', name: 'Paper', hint: 'Warm paper, terracotta ink', bg: '#f6f0e4', card: '#fffdf6', accent: '#c7512c', text: '#33241a' },
  { value: 'midnight', name: 'Midnight', hint: 'Deep plum night', bg: '#1d1226', card: '#2c1c3d', accent: '#ff5c9e', text: '#ffeef8' },
  { value: 'ocean', name: 'Ocean', hint: 'Deep sea teal', bg: '#07222b', card: '#0d3340', accent: '#2dd4bf', text: '#e6fffb' },
  { value: 'rose', name: 'Rose', hint: 'Soft rose light', bg: '#fbeef2', card: '#ffffff', accent: '#d6336c', text: '#3d1626' },
  { value: 'forest', name: 'Forest', hint: 'Pine dark green', bg: '#0f2018', card: '#1a3325', accent: '#4ade80', text: '#ecfdf3' },
  { value: 'mono', name: 'Mono', hint: 'Pure black and white', bg: '#111113', card: '#1e1e21', accent: '#f5f5f7', text: '#f5f5f7' },
]
type Creation = { id: string; title: string; kind: string; created: number; thumb?: string; filename?: string; dataUrl?: string }
type ConvertResult = { svg: string; tgsBlob: Blob | null; webpBlob: Blob | null; pngBlob: Blob | null; webmBlob?: Blob | null; webmNote?: string; tgsBytes: number; paths: number; profile: string; note: string }

const MOTIONS: Array<{ value: Motion; label: string }> = [
  { value: 'pop', label: 'Pop' }, { value: 'wiggle', label: 'Wobble' },
  { value: 'float', label: 'Float' }, { value: 'spin', label: 'Spin' },
  { value: 'pulse', label: 'Pulse' }, { value: 'still', label: 'Still' },
]
function loadCreations(): Creation[] {
  try { return JSON.parse(window.localStorage.getItem('sf-creations') || '[]') as Creation[] } catch { return [] }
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

type Ctx = {
  tg: ReturnType<typeof getTelegramWebApp>
  go: (s: Screen) => void
  download: (blob: Blob | null, filename: string, type: string) => Promise<void>
  downloading: string; setNotice: (s: string) => void
  saveCreation: (title: string, kind: string, blob: Blob | null, filename: string, thumb?: Blob | null) => Promise<void>
  convert: (file: File, opts: { motion: Motion; target: ArtworkTarget; quality?: string; padding?: number; removeBackground?: boolean; tolerance?: number }) => Promise<ConvertResult>
  creations: Creation[]; setCreations: React.Dispatch<React.SetStateAction<Creation[]>>
  theme: ThemeName; setTheme: (t: ThemeName) => void
  openPreset: (p: PresetDef) => void
  favourites: string[]; toggleFavourite: (id: string) => void
  inside: boolean
  canSend: boolean
  sendConfigured: boolean
  sending: string
  sendToChat: (blob: Blob | null, filename: string) => Promise<void>
  setCta: (cta: CtaState | null) => void
  authHeaders: () => Record<string, string>
  settings: AppSettings
  settingsReady: boolean
  updateSettings: (patch: Partial<AppSettings>) => void
}
type CtaState = { label: string; onClick: () => void; disabled?: boolean; busy?: boolean }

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
  const [tab, setTab] = useState<Tab>('create')
  const [screen, setScreen] = useState<Screen>('create')
  const [theme, setTheme] = useState<ThemeName>(() => {
    const saved = window.localStorage.getItem('sf-theme')
    if (saved === 'sheet') return 'paper' // v4.1 names renamed in v4.2
    if (saved === 'arcade') return 'midnight'
    return THEMES.some(t => t.value === saved) ? saved as ThemeName : 'telegram'
  })
  const [favourites, setFavourites] = useState<string[]>(() => {
    try { return JSON.parse(window.localStorage.getItem('sf-fav-templates') || '[]') as string[] } catch { return [] }
  })
  const [creations, setCreations] = useState<Creation[]>(loadCreations)
  const [notice, setNotice] = useState('')
  const [downloading, setDownloading] = useState('')
  const [presetDef, setPresetDef] = useState<PresetDef>(PRESETS[0])
  const [cta, setCta] = useState<CtaState | null>(null)
  const [sendConfigured, setSendConfigured] = useState(false)
  const [sending, setSending] = useState('')
  // Settings: local mirror paints instantly; CloudStorage (source of
  // truth in Telegram) resolves before home previews fetch/play.
  const [settings, setSettings] = useState<AppSettings>(() => readLocalSettings())
  const [settingsReady, setSettingsReady] = useState(false)
  useEffect(() => {
    let alive = true
    loadSettings(tg).then(loaded => {
      if (!alive) return
      setSettings(loaded)
      setSettingsReady(true)
      applyFullscreenSetting(tg, loaded.fullscreen)
    }).catch(() => { if (alive) setSettingsReady(true) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch }
      saveSettings(tg, next)
      if (patch.fullscreen !== undefined) applyFullscreenSetting(tg, next.fullscreen)
      return next
    })
    haptic(tg, 'selection')
  }, [tg])
  // Keep the toggle honest if the user exits fullscreen from Telegram UI.
  useEffect(() => {
    if (!insideTelegram || !tg?.onEvent) return
    const onFullscreen = () => {
      applyTelegramTheme(tg)
      setSettings(prev => {
        if (prev.fullscreen === Boolean(tg.isFullscreen)) return prev
        const next = { ...prev, fullscreen: Boolean(tg.isFullscreen) }
        saveSettings(tg, next)
        return next
      })
    }
    tg.onEvent('fullscreenChanged', onFullscreen)
    return () => tg.offEvent?.('fullscreenChanged', onFullscreen)
  }, [tg, insideTelegram])
  useEffect(() => {
    fetch('/api/config').then(r => r.json())
      .then((d: { sendConfigured?: boolean }) => setSendConfigured(Boolean(d.sendConfigured)))
      .catch(() => setSendConfigured(false))
  }, [])
  const canSend = insideTelegram && sendConfigured && Boolean(tg?.initData)
  const sendToChat = useCallback(async (blob: Blob | null, filename: string) => {
    if (!blob || sending) return
    if (!tg?.initData) { setNotice('Open StickerForge inside Telegram to send to chat.'); return }
    setSending(filename)
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const response = await fetch('/api/bot?action=send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tg.initData, filename, mime: blob.type, dataBase64: btoa(binary) }),
      })
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; deliveredAs?: string }
      if (!response.ok || !data.ok) throw new Error(data.error || 'Send to chat failed.')
      setNotice(data.deliveredAs === 'document'
        ? 'Sent to your chat with @TgsForgeBot as a file.'
        : 'Sent to your chat with @TgsForgeBot — tap it there to save or forward.')
      haptic(tg, 'success')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Send to chat failed.') }
    finally { setSending('') }
  }, [sending, tg])

  useEffect(() => {
    try { tg?.MainButton?.hide(); tg?.SecondaryButton?.hide() } catch { /* optional */ }
    applyTelegramTheme(tg)
  }, [tg])
  useEffect(() => { document.documentElement.dataset.sfTheme = theme; window.localStorage.setItem('sf-theme', theme) }, [theme])
  useEffect(() => { try { window.localStorage.setItem('sf-fav-templates', JSON.stringify(favourites)) } catch { /* quota */ } }, [favourites])
  const toggleFavourite = useCallback((id: string) => {
    haptic(tg, 'selection')
    setFavourites(prev => prev.includes(id) ? prev.filter(x => x !== id) : [id, ...prev])
  }, [tg])
  useEffect(() => { try { window.localStorage.setItem('sf-creations', JSON.stringify(creations.slice(0, 60))) } catch { /* quota */ } }, [creations])

  const go = useCallback((next: Screen) => {
    haptic(tg, 'selection'); setScreen(next)
    if (next === 'inventory' || next === 'create' || next === 'profile') setTab(next)
    setNotice('')
  }, [tg])

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {}
    if (tg?.initData) headers['X-Telegram-Init-Data'] = tg.initData
    try {
      const devKey = window.sessionStorage.getItem('sf-dev-key')
      if (devKey) headers['X-Dev-Key'] = devKey
    } catch { /* optional */ }
    return headers
  }, [tg])
  // Every screen opens at the top — never inherit the last page's scroll.
  const viewRef = useRef<HTMLDivElement>(null)
  useEffect(() => { viewRef.current?.scrollTo({ top: 0, left: 0 }) }, [screen, presetDef.id])

  const isSubPage = screen !== 'inventory' && screen !== 'create' && screen !== 'profile'
  useEffect(() => {
    const back = tg?.BackButton
    if (!insideTelegram || !back) return
    if (!isSubPage) { try { back.hide() } catch { /* optional */ } return }
    const onBack = () => go(screen === 'editor' ? 'presets' : 'create')
    try { back.onClick(onBack); back.show() } catch { /* optional */ }
    return () => { try { back.offClick(onBack) } catch { /* optional */ } }
  }, [tg, insideTelegram, isSubPage, screen, go])
  const download = useCallback(async (blob: Blob | null, filename: string, contentType: string) => {
    if (!blob || downloading) return
    setDownloading(filename); let handed = false
    try {
      if (insideTelegram && tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
        const response = await fetch('/api/export', { method: 'POST', headers: { 'X-Export-Type': contentType, 'X-Export-Name': filename }, body: blob })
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
        try { window.localStorage.setItem('sf-downloads', String(Number(window.localStorage.getItem('sf-downloads') || 0) + 1)) } catch { /* optional */ }
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Download failed.') }
    finally { if (!handed) setDownloading('') }
  }, [downloading, insideTelegram, tg])

  const saveCreation = useCallback(async (title: string, kind: string, blob: Blob | null, filename: string, thumbBlob?: Blob | null) => {
    const thumb = thumbBlob ? await thumbFromBlob(thumbBlob) : undefined
    let dataUrl: string | undefined
    if (blob && blob.size < 300_000) { try { dataUrl = await blobToDataUrl(blob) } catch { /* optional */ } }
    setCreations(prev => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title, kind, created: Date.now(), thumb, filename, dataUrl }, ...prev])
  }, [])

  const convert = useCallback(async (file: File, opts: { motion: Motion; target: ArtworkTarget; quality?: string; padding?: number; removeBackground?: boolean; tolerance?: number }): Promise<ConvertResult> => {
    const { prepareArtwork, renderStaticExport } = await import('./lib/image')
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

  const ctx: Ctx = { tg, go, download, downloading, setNotice, saveCreation, convert, creations, setCreations, theme, setTheme, inside: insideTelegram, canSend, sendConfigured, sending, sendToChat, setCta, openPreset: p => { setPresetDef(p); go('editor') }, favourites, toggleFavourite, authHeaders, settings, settingsReady, updateSettings }

  if ((!insideTelegram || !tg?.initData) && !devBypass) {
    return (
      <main className="app-shell gate-shell">
        <div className="gate-card">
          <div className="hero-small gate-hero"><HeroAnimation /></div>
          <h1>StickerForge</h1>
          <p>Open StickerForge in Telegram to create preset TGS stickers, convert PNG to SVG and SVG to TGS.</p>
          <a className="gate-button" href="https://t.me/TgsForgeBot">Open @TgsForgeBot</a>
        </div>
      </main>
    )
  }

  return (
    <main className="app-shell">
      <header className="app-header"><div className="header-title"><strong>StickerForge</strong></div></header>
      <div className="views"><div ref={viewRef} className={`view${cta ? ' has-cta' : ''}`}>
        {screen === 'inventory' && <InventoryScreen ctx={ctx} />}
        {screen === 'create' && <CreateScreen ctx={ctx} />}
        {screen === 'profile' && <ProfileScreen ctx={ctx} />}
        {screen === 'presets' && <PresetsScreen ctx={ctx} />}
        {screen === 'editor' && <EditorScreen key={presetDef.id} ctx={ctx} preset={presetDef} />}
        {screen === 'svgtools' && <SvgToolsScreen ctx={ctx} />}
        {screen === 'tosvg' && <ToSvgScreen ctx={ctx} />}
        {screen === 'svgtotgs' && <SvgToTgsScreen ctx={ctx} />}
        {notice && <p className="notice" role="status">{notice}</p>}
      </div></div>
      {cta && (
        <div className="action-bar">
          <button className="cta-float" disabled={cta.disabled || cta.busy} onClick={cta.onClick}>
            {cta.busy ? <LoaderCircle className="spin" size={19} /> : <Wand2 size={19} />} {cta.label}
          </button>
        </div>
      )}
      <nav className="tab-bar" aria-label="Main">
        <span className="dock-indicator" style={{ transform: `translateX(calc(${['inventory', 'create', 'profile'].indexOf(tab)} * (100% + 4px)))` }} />
        {([['inventory', Package, 'Inventory'], ['create', Sparkles, 'Create'], ['profile', User, 'Profile']] as const).map(([value, Icon, label]) => (
          <button key={value} className={tab === value ? 'is-active' : ''} onClick={() => go(value)} aria-current={tab === value ? 'page' : undefined}>
            <Icon size={21} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </main>
  )
}

function SubPage({ title, sub, ctx, children, cta }: { title: string; sub?: string; ctx: Ctx; children: React.ReactNode; cta?: CtaState }) {
  const ctaRef = useRef(cta)
  ctaRef.current = cta
  useEffect(() => {
    if (!ctaRef.current) return
    ctx.setCta({ ...ctaRef.current, onClick: () => ctaRef.current?.onClick() })
    return () => ctx.setCta(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cta?.label, cta?.disabled, cta?.busy])
  return (
    <section className="page">
      <div className="page-head">
        {!ctx.inside && (
          <button className="back-btn" aria-label="Back" onClick={() => ctx.go('create')}><ChevronLeft size={22} /></button>
        )}
        <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      </div>
      {children}
    </section>
  )
}

function UploadZone({ accept, label, hint, file, onFile }: { accept: string; label: string; hint: string; file: File | null; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setUrl(''); return }
    let alive = true
    let objectUrl = ''
    // Downscale before decoding for the thumbnail: showing the picked
    // photo must not decode a full-size camera image on low-end phones.
    void (async () => {
      try {
        const bitmap = await createImageBitmap(file, { resizeWidth: 256, resizeQuality: 'medium' } as ImageBitmapOptions)
        const c = document.createElement('canvas')
        c.width = bitmap.width; c.height = bitmap.height
        c.getContext('2d')?.drawImage(bitmap, 0, 0)
        bitmap.close()
        if (alive) setUrl(c.toDataURL('image/webp', 0.8))
        c.width = 0; c.height = 0
      } catch {
        objectUrl = URL.createObjectURL(file)
        if (alive) setUrl(objectUrl)
      }
    })()
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [file])
  return (
    <button className="upload-zone" onClick={() => ref.current?.click()} onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
      <input ref={ref} type="file" accept={accept} hidden onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      {url ? <img src={url} alt="" className="upload-thumb" /> : <ImagePlus size={30} />}
      <strong>{file ? file.name : label}</strong>
      <span>{file ? `${formatBytes(file.size)} · tap to replace` : hint}</span>
    </button>
  )
}

function ResultCard({ result, base, ctx }: { result: ConvertResult; base: string; ctx: Ctx }) {
  const [tgsUrl, setTgsUrl] = useState('')
  const [pngUrl, setPngUrl] = useState('')
  const [webmUrl, setWebmUrl] = useState('')
  useEffect(() => {
    if (!result.tgsBlob) { setTgsUrl(''); return }
    const u = URL.createObjectURL(result.tgsBlob); setTgsUrl(u); return () => URL.revokeObjectURL(u)
  }, [result.tgsBlob])
  useEffect(() => {
    if (!result.pngBlob) { setPngUrl(''); return }
    const u = URL.createObjectURL(result.pngBlob); setPngUrl(u); return () => URL.revokeObjectURL(u)
  }, [result.pngBlob])
  useEffect(() => {
    if (!result.webmBlob) { setWebmUrl(''); return }
    const u = URL.createObjectURL(result.webmBlob); setWebmUrl(u); return () => URL.revokeObjectURL(u)
  }, [result.webmBlob])
  const svgBlob = result.svg ? new Blob([result.svg], { type: 'image/svg+xml' }) : null
  const primary = result.webmBlob
    ? { blob: result.webmBlob, filename: `${base}.webm`, type: 'video/webm', label: 'WebM' }
    : result.tgsBlob
      ? { blob: result.tgsBlob, filename: `${base}.tgs`, type: 'application/x-tgsticker', label: 'TGS' }
      : result.webpBlob
        ? { blob: result.webpBlob, filename: `${base}.webp`, type: 'image/webp', label: 'WebP' }
        : null
  const files: Array<{ blob: Blob | null; filename: string; type: string; label: string }> = [
    ...(result.webmBlob ? [{ blob: result.webmBlob, filename: `${base}.webm`, type: 'video/webm', label: 'WebM' }] : []),
    { blob: result.tgsBlob, filename: `${base}.tgs`, type: 'application/x-tgsticker', label: 'TGS' },
    { blob: result.webpBlob, filename: `${base}.webp`, type: 'image/webp', label: 'WebP' },
    { blob: result.pngBlob, filename: `${base}.png`, type: 'image/png', label: 'PNG' },
    { blob: svgBlob, filename: `${base}.svg`, type: 'image/svg+xml', label: 'SVG' },
  ]
  return (
    <div className="card result-card">
      <div className="result-stage checker">
        {webmUrl ? <video src={webmUrl} className="result-video" muted playsInline preload="metadata" controls />
          : tgsUrl ? <TgsPreview src={tgsUrl} autoplay={ctx.settings.autoplay} /> : pngUrl ? <img src={pngUrl} alt="Result" /> : <p>No preview</p>}
      </div>
      <p className="result-meta">
        {result.webmBlob ? `Animated WebM · ${formatBytes(result.webmBlob.size)}${result.webmBlob.size > 256 * 1024 ? ' · over Telegram 256 KB video-sticker cap' : ''} · ` : ''}
        {result.tgsBlob ? `TGS ${formatBytes(result.tgsBytes)} · ${result.paths} paths · ${result.profile}` : 'Static export ready'}
        {result.webmNote ? ` · ${result.webmNote}` : ''}{result.note ? ` · ${result.note}` : ''}
      </p>
      {primary && (ctx.canSend ? (
        <div className="send-row">
          <button className="dl is-primary send-main" disabled={Boolean(ctx.sending)}
            onClick={() => void ctx.sendToChat(primary.blob, primary.filename)}>
            {ctx.sending === primary.filename ? <LoaderCircle className="spin" size={17} /> : <TelegramPlane size={20} />}
            {ctx.sending === primary.filename ? 'Sending…' : 'Send to chat'}
          </button>
          <button className="dl dl-icon" aria-label={`Download ${primary.label}`} title={`Download ${primary.label}`}
            disabled={Boolean(ctx.downloading)} onClick={() => void ctx.download(primary.blob, primary.filename, primary.type)}>
            {ctx.downloading === primary.filename ? <LoaderCircle className="spin" size={18} /> : <ArrowDownToLine size={18} />}
          </button>
        </div>
      ) : (
        <>
          <div className="send-row">
            <button className="dl is-primary send-main" disabled={Boolean(ctx.downloading)}
              onClick={() => void ctx.download(primary.blob, primary.filename, primary.type)}>
              {ctx.downloading === primary.filename ? <LoaderCircle className="spin" size={17} /> : <ArrowDownToLine size={17} />}
              {ctx.downloading === primary.filename ? 'Preparing…' : `Download ${primary.label}`}
            </button>
          </div>
          <p className="hint send-hint">{ctx.inside
            ? 'Send to chat unlocks once @TgsForgeBot is connected (bot token in Vercel).'
            : 'Open inside Telegram via @TgsForgeBot to send stickers straight to chat.'}</p>
        </>
      ))}
      <div className="download-row secondary-files">
        {files.map(f => (
          <button key={f.label} className="dl" disabled={!f.blob || Boolean(ctx.downloading)}
            onClick={() => void ctx.download(f.blob, f.filename, f.type)}>
            {ctx.downloading === f.filename ? <LoaderCircle className="spin" size={15} /> : <ArrowDownToLine size={15} />}
            {ctx.downloading === f.filename ? 'Preparing…' : f.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const cardDocCache = new Map<string, Promise<Record<string, unknown> | null>>()
function fetchCardDoc(ctx: Ctx, preset: PresetDef): Promise<Record<string, unknown> | null> {
  let cached = cardDocCache.get(preset.id)
  if (!cached) {
    cached = (async () => {
      await fetchQueue.acquire(`card-${preset.id}`)
      try {
        return await fetch('/api/preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
          body: JSON.stringify({ action: 'card', presetId: preset.id }),
        })
      } finally { fetchQueue.release(`card-${preset.id}`) }
    })().then(async r => {
      const data = await r.json().catch(() => ({})) as { doc?: Record<string, unknown> }
      return r.ok && data.doc ? data.doc : null
    }).catch(() => null)
    cardDocCache.set(preset.id, cached)
  }
  return cached
}

function PresetCard({ preset, ctx, onClick, compact }: { preset: PresetDef; ctx: Ctx; onClick: () => void; compact?: boolean }) {
  const fav = ctx.favourites.includes(preset.id)
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Fetch the card document only when the card nears the viewport —
    // opening home must not fire 16 preset requests at once. Also wait
    // for settings (CloudStorage) so autoplay preference is known
    // before any preview loads.
    if (!ctx.settingsReady) return
    let alive = true
    const load = () => { fetchCardDoc(ctx, preset).then(next => { if (alive) setDoc(next) }) }
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { load(); return () => { alive = false } }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); load() }
    }, { rootMargin: '240px' })
    observer.observe(el)
    return () => { alive = false; observer.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.id, ctx.settingsReady])
  return (
    <div ref={wrapRef} className={`template-card-wrap${compact ? ' is-compact' : ''}`}>
      <button className="template-card preset-card" onClick={onClick}>
        {doc
          ? <PresetPreview document={doc} label={preset.name} autoplay={ctx.settings.autoplay} />
          : <div className="preset-preview preset-skeleton" role="img" aria-label={`${preset.name} preview loading`} />}
        <span className="template-meta">{preset.name}</span>
        {!compact && <small className="preset-sub">{preset.sub}</small>}
      </button>
      <button className={`fav-btn${fav ? ' is-fav' : ''}`} aria-label={fav ? `Remove ${preset.name} from favourites` : `Favourite ${preset.name}`}
        aria-pressed={fav} onClick={() => ctx.toggleFavourite(preset.id)}>
        <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

function CreateScreen({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState<'all' | 'favourites' | PresetCategory>('all')
  const shown = PRESETS.filter(p =>
    filter === 'all' || (filter === 'favourites' ? ctx.favourites.includes(p.id) : p.category === filter))
  const activeCat = PRESET_CATEGORIES.find(c => c.id === filter)
  return (
    <section className="page home-compact">
      <div className="home-head">
        <div>
          <h1>Create</h1>
          <p>Preset animations with your text or logo inside.</p>
        </div>
        <div className="hero-mini"><HeroAnimation /></div>
      </div>

      <div className="chip-row home-chips" role="tablist" aria-label="Preset categories">
        <button role="tab" aria-selected={filter === 'all'} className={`chip${filter === 'all' ? ' is-active' : ''}`}
          onClick={() => setFilter('all')}>All {PRESETS.length}</button>
        {PRESET_CATEGORIES.map(cat => (
          <button key={cat.id} role="tab" aria-selected={filter === cat.id}
            className={`chip${filter === cat.id ? ' is-active' : ''}`} onClick={() => setFilter(cat.id)}>{cat.name}</button>
        ))}
        <button role="tab" aria-selected={filter === 'favourites'}
          className={`chip${filter === 'favourites' ? ' is-active' : ''}`} onClick={() => setFilter('favourites')}>
          <Heart size={13} fill={filter === 'favourites' ? 'currentColor' : 'none'} /> Favourites
        </button>
      </div>
      <p className="home-cat-sub">{filter === 'favourites'
        ? 'Your starred presets, one tap away.'
        : activeCat ? activeCat.sub : 'Every preset, grouped by Characters, Badges & Gifts, Text & Lettering, Objects & Chat.'}</p>

      {shown.length ? (
        <div className="preset-grid-compact">
          {shown.map(p => <PresetCard key={p.id} preset={p} ctx={ctx} compact onClick={() => ctx.openPreset(p)} />)}
        </div>
      ) : (
        <div className="card empty">
          <Heart size={28} />
          <strong>No favourites yet</strong>
          <p>Tap the heart on any preset to keep it here.</p>
        </div>
      )}

      <h2 className="section-title home-convert-title">Convert</h2>
      <div className="card pad home-convert">
        <button className="card row-card inset-row" onClick={() => ctx.go('tosvg')}>
          <span className="row-icon tint-green"><Wand2 size={18} /></span>
          <span className="row-text"><strong>PNG to SVG</strong><small>Trace a picture into clean paths</small></span>
          <ChevronLeft size={18} className="row-chevron" />
        </button>
        <button className="card row-card inset-row" onClick={() => ctx.go('svgtotgs')}>
          <span className="row-icon tint-violet"><Shapes size={18} /></span>
          <span className="row-text"><strong>SVG to TGS</strong><small>Vector art into an animated sticker</small></span>
          <ChevronLeft size={18} className="row-chevron" />
        </button>
        <button className="card row-card inset-row" onClick={() => ctx.go('svgtools')}>
          <span className="row-icon tint-blue"><FileImage size={18} /></span>
          <span className="row-text"><strong>SVG tools</strong><small>Shrink an SVG or export PNG</small></span>
          <ChevronLeft size={18} className="row-chevron" />
        </button>
      </div>
    </section>
  )
}

function PresetsScreen({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'favourites' | PresetCategory>('all')
  const shown = PRESETS.filter(p =>
    (filter === 'all' || (filter === 'favourites' ? ctx.favourites.includes(p.id) : p.category === filter))
    && (!query.trim() || `${p.name} ${p.sub}`.toLowerCase().includes(query.trim().toLowerCase())))
  return (
    <SubPage title="Preset library" sub="Pre-made animations with your text or logo inside. Tap one to customise." ctx={ctx}>
      <label className="search-field">
        <Search size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search presets" aria-label="Search presets" />
      </label>
      <div className="chip-row filter-row">
        <button className={`chip${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>All {PRESETS.length}</button>
        {PRESET_CATEGORIES.map(cat => (
          <button key={cat.id} className={`chip${filter === cat.id ? ' is-active' : ''}`} onClick={() => setFilter(cat.id)}>{cat.name}</button>
        ))}
        <button className={`chip${filter === 'favourites' ? ' is-active' : ''}`} onClick={() => setFilter('favourites')}>
          <Heart size={14} fill={filter === 'favourites' ? 'currentColor' : 'none'} /> Favourites {ctx.favourites.length}
        </button>
      </div>
      {shown.length ? (
        <div className="template-grid">
          {shown.map(p => <PresetCard key={p.id} preset={p} ctx={ctx} onClick={() => ctx.openPreset(p)} />)}
        </div>
      ) : (
        <div className="card empty">
          <Heart size={30} />
          <strong>{filter === 'favourites' && !query ? 'No favourites yet' : 'Nothing matches'}</strong>
          <p>{filter === 'favourites' && !query ? 'Tap the heart on any preset to keep it here and on Create.' : 'Try a different search.'}</p>
        </div>
      )}
    </SubPage>
  )
}

type EditorResult = { tgs: Blob; png: Blob | null; webp: Blob | null; bytes: number }


/* Our collapsible editor section: header row with summary chips,
   smooth spring expand. Primary content stays open above these. */
function EditorSection({ title, summary, open, onToggle, children }: {
  title: string; summary: string[]; open: boolean; onToggle: () => void; children: React.ReactNode
}) {
  return (
    <div className={`card pad editor-accordion${open ? ' is-open' : ''}`}>
      <button className="accordion-head" aria-expanded={open} onClick={onToggle}>
        <span className="accordion-title">{title}</span>
        <span className="accordion-summary">
          {summary.map(chip => <span key={chip} className="summary-chip">{chip}</span>)}
        </span>
        <ChevronDown size={19} className={`accordion-chevron${open ? ' is-open' : ''}`} />
      </button>
      <div className="accordion-body" hidden={!open}>
        <div className="accordion-inner">{children}</div>
      </div>
    </div>
  )
}

function EditorScreen({ ctx, preset }: { ctx: Ctx; preset: PresetDef }) {
  const [text, setText] = useState(preset.defaultText)
  const [secondaryText, setSecondaryText] = useState(preset.secondary?.defaultText ?? '')
  const [openSection, setOpenSection] = useState<string | null>(null)
  const [content, setContent] = useState<'text' | 'logo'>(preset.slotType === 'logo' ? 'logo' : 'text')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoSvg, setLogoSvg] = useState('')
  const [fontId, setFontId] = useState(preset.defaultFontId ?? 'baloo-2')
  const [lines, setLines] = useState(1)
  const [customFont, setCustomFont] = useState<{ name: string; base64: string } | null>(null)
  const [colour, setColour] = useState(preset.defaultColour)
  const [accent, setAccent] = useState(preset.defaultAccent)
  const [gradient, setGradient] = useState(false)
  const [gradientTo, setGradientTo] = useState('#38bdf8')
  const [outline, setOutline] = useState(false)
  const [outlineWidth, setOutlineWidth] = useState(6)
  const [outlineColour, setOutlineColour] = useState('#16202b')
  const [size, setSize] = useState(100)
  const [dx, setDx] = useState(0)
  const [dy, setDy] = useState(0)
  const [rotation, setRotation] = useState(0)
  const [mode, setMode] = useState<AnimMode>('normal')
  const [gentleMotion, setGentleMotion] = useState(false)
  const [previewState, setPreviewState] = useState<'loading' | 'updating' | 'ready'>('loading')
  const [logoBusy, setLogoBusy] = useState(false)
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [picker, setPicker] = useState<'colour' | 'accent' | 'gradientTo' | 'outlineColour' | null>(null)
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<EditorResult | null>(null)
  const fontInput = useRef<HTMLInputElement>(null)
  const recent = useMemo<string[]>(() => {
    try { return JSON.parse(window.localStorage.getItem('sf-recent-colours') || '[]') as string[] } catch { return [] }
  }, [picker])

  const style: SlotStyle = {
    colour, gradient, gradientTo, outline, outlineWidth, outlineColour,
    size, dx, dy, rotation,
  }

  const presetParams = useCallback((action: 'preview' | 'export') => ({
    action, presetId: preset.id, text, secondaryText, content,
    logoSvg: content === 'logo' ? logoSvg : undefined,
    fontId, uploadedFontBase64: customFont?.base64,
    accent, mode, gentleMotion, style,
  }), [preset, text, secondaryText, content, logoSvg, fontId, customFont, accent, mode, gentleMotion,
    colour, gradient, gradientTo, outline, outlineWidth, outlineColour, size, dx, dy, rotation]) // eslint-disable-line react-hooks/exhaustive-deps

  const buildDoc = useCallback(async (): Promise<Record<string, unknown>> => {
    const response = await fetch('/api/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
      body: JSON.stringify(presetParams('preview')),
    })
    const data = await response.json().catch(() => ({})) as { doc?: Record<string, unknown>; error?: string }
    if (!response.ok || !data.doc) throw new Error(data.error || 'Preview could not be built.')
    return data.doc
  }, [presetParams, ctx])

  useEffect(() => {
    // Display-font CSS is render-blocking weight on home; load it only
    // when an editor (font chips) actually opens.
    if (document.querySelector('link[data-sf-fonts]')) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.dataset.sfFonts = '1'
    link.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Roboto:wght@500;700;900&family=Open+Sans:wght@600;800&family=Montserrat:wght@600;800&family=Poppins:wght@600;800&family=Lobster&family=Luckiest+Guy&family=Baloo+2:wght@600;800&family=Big+Shoulders+Display:wght@700;900&family=Caveat:wght@700&family=Comic+Neue:wght@700&family=Fredoka:wght@500;700&family=JetBrains+Mono:wght@700;800&family=Pacifico&family=Playfair+Display:wght@700;900&family=Rubik+Mono+One&family=Russo+One&family=Saira+Stencil+One&family=Space+Grotesk:wght@500;700&display=swap'
    document.head.appendChild(link)
  }, [])
  const previewVersion = useRef(0)
  useEffect(() => {
    const version = ++previewVersion.current
    setPreviewState(prev => (prev === 'ready' ? 'updating' : 'loading'))
    const timer = window.setTimeout(() => {
      buildDoc()
        .then(next => {
          if (previewVersion.current !== version) return
          setDoc(next); setPreviewState('ready')
        })
        .catch(error => {
          if (previewVersion.current !== version) return
          setPreviewState('ready')
          ctx.setNotice(error instanceof Error ? error.message : 'Preview could not be built.')
        })
    }, 240)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildDoc])

  const pickLogo = async (file: File) => {
    setLogoFile(file); setResult(null); setLogoSvg(''); setLogoBusy(true)
    try {
      if (/svg|xml/.test(file.type) || /\.(svg|xml)$/i.test(file.name)) {
        const { shrinkSvgText } = await import('./lib/image')
        const shrunk = shrinkSvgText(await file.text())
        if (shrunk.length <= 2_500_000) {
          setLogoSvg(shrunk)
        } else {
          // Very detailed SVG: rasterize + trace it down instead of
          // rejecting the user's logo for its file size.
          ctx.setNotice('Simplifying your logo…')
          const made = await ctx.convert(file, { motion: 'still', target: 'sticker', quality: 'auto' })
          if (!made.svg) throw new Error('That logo could not be read.')
          setLogoSvg(made.svg)
          ctx.setNotice('Logo simplified — it is now inside the preset.')
        }
      } else {
        ctx.setNotice('Tracing your logo…')
        const made = await ctx.convert(file, { motion: 'still', target: 'sticker', quality: 'auto' })
        if (!made.svg) throw new Error('That logo could not be traced.')
        setLogoSvg(made.svg)
        ctx.setNotice('Logo traced — it is now inside the preset.')
      }
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'That logo could not be used.')
    } finally { setLogoBusy(false) }
  }

  const pickFont = async (file: File) => {
    try {
      const parsed = await parseUploadedFont(file)
      setCustomFont(parsed)
      try { window.localStorage.setItem('sf-custom-font-name', parsed.name) } catch { /* optional */ }
      ctx.setNotice(`Font “${parsed.name}” loaded and applied.`)
      haptic(ctx.tg, 'success')
    } catch {
      ctx.setNotice('That font file could not be read. Use a .ttf, .otf or .woff font.')
    }
  }

  const stillFrame = async (built: Record<string, unknown>, px: number, type: 'image/png' | 'image/webp'): Promise<Blob | null> => {
    try {
      const host = document.createElement('div')
      host.style.cssText = `position:fixed;left:-9999px;top:0;width:${px}px;height:${px}px;background:transparent`
      document.body.appendChild(host)
      const lottie = (await import('lottie-web')).default
      const item = lottie.loadAnimation({
        container: host, renderer: 'canvas', loop: false, autoplay: false,
        animationData: JSON.parse(JSON.stringify(built)) as Record<string, unknown>,
        rendererSettings: { clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' },
      })
      await new Promise<void>(resolve => {
        item.addEventListener('DOMLoaded', () => resolve())
        window.setTimeout(resolve, 1200)
      })
      item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
      const canvas = host.querySelector('canvas')
      const blob = canvas
        ? await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.92))
        : null
      item.destroy(); host.remove()
      return blob
    } catch { return null }
  }

  const make = async () => {
    setBusy(true); setResult(null)
    try {
      const response = await fetch('/api/preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
        body: JSON.stringify(presetParams('export')),
      })
      const data = await response.json().catch(() => ({})) as { doc?: Record<string, unknown>; tgsBase64?: string; error?: string }
      if (!response.ok || !data.doc || !data.tgsBase64) throw new Error(data.error || 'Could not make it.')
      const built = data.doc
      const tgs = new Blob([Uint8Array.from(atob(data.tgsBase64), c => c.charCodeAt(0))], { type: 'application/x-tgsticker' })
      const px = target === 'emoji' ? 100 : 512
      const [png, webp] = await Promise.all([
        stillFrame(built, px, 'image/png'),
        stillFrame(built, px, 'image/webp'),
      ])
      setResult({ tgs, png, webp, bytes: tgs.size })
      await ctx.saveCreation(`${preset.name}: ${content === 'logo' ? (logoFile?.name || 'logo') : text}`,
        target === 'emoji' ? 'Preset emoji' : 'Preset sticker', tgs, `${preset.id}.tgs`, png)
      haptic(ctx.tg, 'success')
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'Could not make it.')
    } finally { setBusy(false) }
  }

  const colourRow = (label: string, value: string, key: typeof picker) => (
    <button className="colour-trigger" onClick={() => setPicker(key)} aria-haspopup="dialog">
      <span className="colour-dot" style={{ background: value }} />
      <span className="row-text"><strong>{label}</strong><small>{value}</small></span>
    </button>
  )
  const pickerValue = picker === 'colour' ? colour
    : picker === 'accent' ? accent
    : picker === 'gradientTo' ? gradientTo : outlineColour
  const pickerSet = (value: string) => {
    if (picker === 'colour') setColour(value)
    else if (picker === 'accent') setAccent(value)
    else if (picker === 'gradientTo') setGradientTo(value)
    else if (picker === 'outlineColour') setOutlineColour(value)
  }

  const fixed = Boolean(preset.fixedFit)
  const rowCount = preset.lineSelector ? lines : (preset.maxLines ?? 4)
  const maxPerLine = preset.maxCharsPerLine ?? 30
  const cleanText = (value: string, lineCount: number) => {
    if (!preset.maxCharsPerLine) return value.slice(0, 60)
    const parts = value.replace(/\r\n?/g, '\n').split('\n')
    if (lineCount <= 1) return parts.join(' ').slice(0, maxPerLine)
    if (parts.length > lineCount) {
      const head = parts.slice(0, lineCount - 1)
      head.push(parts.slice(lineCount - 1).filter(Boolean).join(' '))
      return head.map(l => l.slice(0, maxPerLine)).join('\n')
    }
    return parts.map(l => l.slice(0, maxPerLine)).join('\n')
  }
  const swatchRow = (label: string, swatches: string[] | undefined, value: string,
    apply: (v: string) => void, pickerKey: typeof picker) => swatches ? (
    <div className="swatch-block">
      <p className="field-label">{label}</p>
      <div className="swatch-row">
        {swatches.map(c => (
          <button key={c} className={`swatch${value.toLowerCase() === c ? ' is-active' : ''}`}
            style={{ background: c }} aria-label={`${label} ${c}`} aria-pressed={value.toLowerCase() === c}
            onClick={() => apply(c)}>{value.toLowerCase() === c && <span className="swatch-check">✓</span>}</button>
        ))}
        <button className="swatch swatch-custom" aria-label={`Custom ${label.toLowerCase()}`}
          onClick={() => setPicker(pickerKey)}><Plus size={15} /></button>
      </div>
    </div>
  ) : null
  const previewBusy = previewState !== 'ready' || logoBusy
  const fontName = customFont?.name ?? SLOT_FONTS.find(f => f.id === fontId)?.name ?? 'Font'
  const toggleSection = (id: string) => setOpenSection(prev => (prev === id ? null : id))

  return (
    <SubPage title={preset.name} sub={preset.sub} ctx={ctx}
      cta={{ label: busy ? 'Making…' : 'Make TGS sticker', onClick: () => void make(), busy }}>
      <div className="card pad editor-card">
        <p className="field-label editor-section">Preview</p>
        <div className={`preset-stage checker${previewBusy ? ' is-updating' : ''}`} aria-busy={previewBusy}>
          {doc
            ? <PresetPreview document={doc} label={preset.name} mode="editor" paused={picker !== null} />
            : <div className="preset-preview preset-preview-empty" aria-hidden="true" />}
          {previewBusy && (
            <div className="preview-overlay" role="status" aria-live="polite">
              <LoaderCircle className="spin" size={22} />
              <span>{logoBusy ? 'Tracing logo…' : previewState === 'loading' ? 'Loading animation…' : 'Updating animation…'}</span>
            </div>
          )}
        </div>
        {preset.slotType === 'both' && (
          <Segmented columns={2} value={content} onChange={setContent}
            options={[{ value: 'text', label: 'Words' }, { value: 'logo', label: 'Logo / image' }]} />
        )}
        {content === 'text' && preset.slotType !== 'logo' ? (
          <div className="words-block">
            <div className="words-head">
              <p className="field-label">{preset.textLabel ?? (preset.id === 'gift-notebook' ? 'Note on the page' : 'Your words')}</p>
              {preset.maxCharsPerLine && (
                <span className="char-count">{text.replace(/\n/g, '').length}/{maxPerLine * rowCount}</span>
              )}
            </div>
            {preset.multiline
              ? <textarea className="text-input editor-text" value={text} rows={preset.lineSelector ? lines : 2}
                  placeholder={preset.id === 'verified-badge' ? 'Your initials, e.g. AB' : 'Type something short and punchy'} aria-label="Preset text"
                  onChange={e => setText(cleanText(e.target.value, rowCount))} />
              : <input className="text-input" value={text} maxLength={maxPerLine}
                  placeholder={preset.id === 'verified-badge' ? 'Your initials, e.g. AB' : 'Type something short and punchy'} aria-label="Preset text"
                  onChange={e => setText(cleanText(e.target.value, 1))} />}
            {preset.maxCharsPerLine && (
              <p className="hint">
                {preset.lineSelector
                  ? `Fits ${rowCount} row${rowCount > 1 ? 's' : ''} on the artwork, ${maxPerLine} characters a row.`
                  : rowCount > 1
                    ? `Up to ${rowCount} rows, ${maxPerLine} characters a row.`
                    : `One row, up to ${maxPerLine} characters.`}
              </p>
            )}
            {preset.lineSelector && (
              <div className="rows-picker">
                <span className="rows-label">Rows on artwork</span>
                <div className="chip-row" role="radiogroup" aria-label="Rows on artwork">
                  {[1, 2, 3].map(n => (
                    <button key={n} role="radio" aria-checked={lines === n}
                      className={`chip row-chip${lines === n ? ' is-active' : ''}`}
                      onClick={() => { setLines(n); setText(cleanText(text, n)) }}>{n}</button>
                  ))}
                </div>
              </div>
            )}
            {preset.pushOption && (
              <div className="rows-picker">
                <span className="rows-label">Duck mood</span>
                <Segmented columns={2} value={mode} onChange={setMode}
                  options={[{ value: 'normal', label: 'Steady' }, { value: 'push', label: 'Shake it' }]} />
              </div>
            )}
          </div>
        ) : (
          <div className="logo-upload-box">
            <UploadZone accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.xml"
              label={logoBusy ? 'Tracing logo…' : 'Choose logo'} hint="PNG, JPG, WebP or SVG — traced into the preset"
              file={logoFile} onFile={f => void pickLogo(f)} />
            <p className="hint">{logoBusy
              ? 'Tracing your logo into the preset — watch the preview update.'
              : 'Transparent PNG logos work best. Need a cleaner trace first? Use PNG to SVG on Create.'}</p>
          </div>
        )}
        {preset.motionOption && (
          <div className="switch-row motion-row"><span>Gentle motion<small className="motion-hint">Soft float and pulse — off keeps the exact still card</small></span>
            <button role="switch" aria-checked={gentleMotion} aria-label="Gentle motion"
              className={`switch${gentleMotion ? ' is-on' : ''}`} onClick={() => setGentleMotion(!gentleMotion)}><span /></button>
          </div>
        )}
        {preset.secondary && (
          <div className="words-block">
            <div className="words-head">
              <p className="field-label">{preset.secondary.label}</p>
              <span className="char-count">{secondaryText.length}/{preset.secondary.maxChars}</span>
            </div>
            <input className="text-input" value={secondaryText} maxLength={preset.secondary.maxChars}
              placeholder="Signed by…"
              aria-label={preset.secondary.label}
              onChange={e => setSecondaryText(e.target.value.replace(/\n/g, ' ').slice(0, preset.secondary!.maxChars))} />
            <p className="hint">{preset.secondary.hint}. Leave empty to skip it.</p>
          </div>
        )}
      </div>

      {preset.slotType !== 'logo' && (
      <EditorSection title="Typeface" summary={[fontName]}
        open={openSection === 'typeface'} onToggle={() => toggleSection('typeface')}>
        <div className="font-grid">
          {SLOT_FONTS.map(f => (
            <button key={f.id} className={`chip${!customFont && fontId === f.id ? ' is-active' : ''}`}
              style={{ fontFamily: f.stack }} onClick={() => { setCustomFont(null); setFontId(f.id) }}>{f.name}</button>
          ))}
          <button className={`chip upload-font${customFont ? ' is-active' : ''}`} onClick={() => fontInput.current?.click()}>
            <Plus size={14} /> {customFont ? customFont.name : 'Upload font'}
          </button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) void pickFont(f); e.target.value = '' }} />
        </div>
        <p className="hint">Clean defaults up top, display faces below. Upload your own .ttf / .otf / .woff and it applies instantly.</p>
      </EditorSection>
      )}

      {!(preset.slotType === 'logo' && preset.hideAccent) && (
      <EditorSection title="Colours" summary={[colour, ...(preset.hideAccent ? [] : [accent])]}
        open={openSection === 'colours'} onToggle={() => toggleSection('colours')}>
        {fixed ? (<>
          {content === 'text' && preset.slotType !== 'logo'
            ? swatchRow('Word colour', preset.textSwatches, colour, setColour, 'colour')
            : <p className="hint">Your logo keeps its own colours here.</p>}
          {!preset.hideAccent && swatchRow(preset.accentLabel ?? 'Artwork colour', preset.accentSwatches, accent, setAccent, 'accent')}
          {preset.id === 'cube-text' && (<>
            <div className="switch-row"><span>Gradient cube face</span>
              <button role="switch" aria-checked={gradient} className={`switch${gradient ? ' is-on' : ''}`} onClick={() => setGradient(!gradient)}><span /></button>
            </div>
            {gradient && (
              <div className="custom-colour">{colourRow('Gradient to', gradientTo, 'gradientTo')}</div>
            )}
          </>)}
        </>) : (<>
        <div className="custom-colour">
          {content === 'text' && colourRow('Word colour', colour, 'colour')}
          {colourRow('Artwork colour', accent, 'accent')}
          {gradient && colourRow('Gradient to', gradientTo, 'gradientTo')}
          {outline && colourRow('Outline colour', outlineColour, 'outlineColour')}
        </div>
        <div className="switch-row"><span>Gradient words</span>
          <button role="switch" aria-checked={gradient} className={`switch${gradient ? ' is-on' : ''}`} onClick={() => setGradient(!gradient)}><span /></button>
        </div>
        <div className="switch-row"><span>Outline</span>
          <button role="switch" aria-checked={outline} className={`switch${outline ? ' is-on' : ''}`} onClick={() => setOutline(!outline)}><span /></button>
        </div>
        <SliderRow icon={<Shapes size={17} />} tint="green" label="Outline width" value={outlineWidth}
          display={`${outlineWidth}px`} min={1} max={20} disabled={!outline} onChange={setOutlineWidth} />
        </>)}
        {picker && (
          <Suspense fallback={null}><ColourPicker label={picker === 'colour' ? 'Words' : picker === 'accent' ? 'Artwork' : picker === 'gradientTo' ? 'Gradient' : 'Outline'}
            value={pickerValue} recent={recent} onChange={pickerSet}
            onClose={finalHex => {
              setPicker(null)
              try {
                const next = [finalHex, ...recent.filter(c => c !== finalHex)].slice(0, 12)
                window.localStorage.setItem('sf-recent-colours', JSON.stringify(next))
              } catch { /* quota */ }
            }} /></Suspense>
        )}
      </EditorSection>
      )}

      <EditorSection title="Fit & placement" summary={[`${size}%`]}
        open={openSection === 'fit'} onToggle={() => toggleSection('fit')}>
        <SliderRow icon={<Type size={17} />} tint="blue" label="Size" value={size} display={`${size}%`} min={50} max={160} onChange={setSize} />
        {!fixed && (<>
        <SliderRow icon={<MoveHorizontal size={17} />} tint="violet" label="Move left / right" value={dx} display={`${dx}px`} min={-90} max={90} onChange={setDx} />
        <SliderRow icon={<MoveVertical size={17} />} tint="pink" label="Move up / down" value={dy} display={`${dy}px`} min={-90} max={90} onChange={setDy} />
        <SliderRow icon={<RotateCw size={17} />} tint="amber" label="Tilt" value={rotation} display={`${rotation}°`} min={-45} max={45} onChange={setRotation} />
        </>)}
        {fixed && <p className="hint">Placement is locked to the artwork so words never drift off it — size is yours to play with.</p>}
      </EditorSection>

      <EditorSection title="Output" summary={[target === 'sticker' ? 'Sticker 512' : 'Emoji 100']}
        open={openSection === 'output'} onToggle={() => toggleSection('output')}>
        <Segmented columns={2} value={target} onChange={setTarget}
          options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <p className="hint">TGS is always a 512×512 canvas at 60 FPS (Telegram scales emoji down), looped, max 64 KB. PNG and WebP stills keep a transparent background.</p>
      </EditorSection>


      {result && (
        <div className="card result-card">
          <p className="result-meta">TGS ready · {formatBytes(result.bytes)} · {preset.name}</p>
          {ctx.canSend ? (
            <div className="send-row">
              <button className="dl is-primary send-main" disabled={Boolean(ctx.sending)}
                onClick={() => void ctx.sendToChat(result.tgs, `${preset.id}.tgs`)}>
                {ctx.sending === `${preset.id}.tgs` ? <LoaderCircle className="spin" size={17} /> : <TelegramPlane size={20} />}
                {ctx.sending === `${preset.id}.tgs` ? 'Sending…' : 'Send to chat'}
              </button>
              <button className="dl dl-icon" aria-label="Download TGS" title="Download TGS"
                disabled={Boolean(ctx.downloading)} onClick={() => void ctx.download(result.tgs, `${preset.id}.tgs`, 'application/x-tgsticker')}>
                {ctx.downloading === `${preset.id}.tgs` ? <LoaderCircle className="spin" size={18} /> : <ArrowDownToLine size={18} />}
              </button>
            </div>
          ) : (
            <div className="send-row">
              <button className="dl is-primary send-main" disabled={Boolean(ctx.downloading)}
                onClick={() => void ctx.download(result.tgs, `${preset.id}.tgs`, 'application/x-tgsticker')}>
                {ctx.downloading === `${preset.id}.tgs` ? <LoaderCircle className="spin" size={17} /> : <ArrowDownToLine size={17} />}
                {ctx.downloading === `${preset.id}.tgs` ? 'Preparing…' : 'Download TGS'}
              </button>
            </div>
          )}
          <div className="download-row secondary-files">
            <button className="dl" disabled={!result.png || Boolean(ctx.downloading)}
              onClick={() => void ctx.download(result.png, `${preset.id}.png`, 'image/png')}>
              {ctx.downloading === `${preset.id}.png` ? <LoaderCircle className="spin" size={15} /> : <ArrowDownToLine size={15} />}
              {ctx.downloading === `${preset.id}.png` ? 'Preparing…' : 'PNG still'}
            </button>
            <button className="dl" disabled={!result.webp || Boolean(ctx.downloading)}
              onClick={() => void ctx.download(result.webp, `${preset.id}.webp`, 'image/webp')}>
              {ctx.downloading === `${preset.id}.webp` ? <LoaderCircle className="spin" size={15} /> : <ArrowDownToLine size={15} />}
              {ctx.downloading === `${preset.id}.webp` ? 'Preparing…' : 'WebP still'}
            </button>
          </div>
        </div>
      )}
    </SubPage>
  )
}

function SvgToTgsScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [motion, setMotion] = useState<Motion>('pop')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [padding, setPadding] = useState(2)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConvertResult | null>(null)
  const make = async () => {
    if (!file) return
    setBusy(true); setResult(null)
    try {
      const made = await ctx.convert(file, { motion, target, padding })
      setResult(made)
      await ctx.saveCreation(file.name, 'SVG to TGS', made.tgsBlob, `${fileBaseName(file)}.tgs`, made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Conversion failed.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="SVG to TGS" sub="Vector art in, animated Telegram sticker out." ctx={ctx}
      cta={{ label: busy ? 'Making…' : 'Make TGS', onClick: () => void make(), busy, disabled: !file }}>
      <UploadZone accept=".svg,.xml,image/svg+xml" label="Choose SVG" hint="SVG or XML file" file={file} onFile={setFile} />
      <div className="card pad">
        <p className="field-label">Motion</p>
        <div className="motion-grid">
          {MOTIONS.map(m => (
            <button key={m.value} className={`motion-card${motion === m.value ? ' is-active' : ''}`} onClick={() => setMotion(m.value)}>
              <span className={`motion-thumb motion-${m.value}`}><Sparkles size={22} /></span>
              <small>{m.label}</small>
            </button>
          ))}
        </div>
        <p className="field-label">Size</p>
        <Segmented columns={2} value={target} onChange={setTarget} options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <SliderRow icon={<Shapes size={17} />} tint="blue" label="Padding" value={padding} display={`${padding}%`} min={0} max={10} onChange={setPadding} />
      </div>
      {result && file && <ResultCard result={result} base={fileBaseName(file)} ctx={ctx} />}
    </SubPage>
  )
}


function InventoryScreen({ ctx }: { ctx: Ctx }) {
  const [filter, setFilter] = useState('All')
  const kinds = ['All', 'Stickers', 'Emoji', 'SVG', 'Video']
  const match = (c: Creation) =>
    filter === 'All' ? true
    : filter === 'Stickers' ? /sticker|text/i.test(c.kind)
    : filter === 'Emoji' ? /emoji|strip/i.test(c.kind)
    : filter === 'SVG' ? /svg/i.test(c.kind)
    : /video/i.test(c.kind)
  const items = ctx.creations.filter(match)
  const downloadCreation = async (c: Creation) => {
    if (!c.dataUrl) { ctx.setNotice('This creation was too large to keep locally; remake it to download again.'); return }
    const blob = await (await fetch(c.dataUrl)).blob()
    const type = c.filename?.endsWith('.webm') ? 'video/webm' : c.filename?.endsWith('.svg') ? 'image/svg+xml' : 'application/x-tgsticker'
    await ctx.download(blob, c.filename || 'sticker.tgs', type)
  }
  return (
    <section className="page">
      <h1>Inventory</h1>
      <p className="page-sub">Your stickers, emoji and exports, kept on this device.</p>
      <div className="chip-row filter-row">
        {kinds.map(k => <button key={k} className={`chip${filter === k ? ' is-active' : ''}`} onClick={() => setFilter(k)}>{k}</button>)}
      </div>
      {!items.length ? (
        <div className="card empty">
          <Package size={34} />
          <strong>{ctx.creations.length ? 'Nothing in this filter' : 'Inventory is empty'}</strong>
          <p>Make a sticker or emoji and it will be stored here.</p>
          <button className="cta-inline" onClick={() => ctx.go('create')}>Start creating</button>
        </div>
      ) : (
        <div className="feed-grid">
          {items.map(c => (
            <div key={c.id} className="card feed-card">
              <div className="feed-thumb checker">
                {c.dataUrl && c.filename?.endsWith('.tgs')
                  ? <span className="feed-tgs"><TgsPreview src={c.dataUrl} autoplay={ctx.settings.autoplay} /></span>
                  : c.thumb ? <img src={c.thumb} alt="" /> : <Sparkles size={26} />}
              </div>
              <strong className="feed-title" title={c.title}>{c.title}</strong>
              <small className="feed-meta" title={`${c.kind} · ${new Date(c.created).toLocaleDateString()}`}>{c.kind} · {new Date(c.created).toLocaleDateString()}</small>
              <div className="feed-actions">
                {ctx.canSend && c.dataUrl && (
                  <button className="icon-btn" aria-label="Send to chat" disabled={Boolean(ctx.sending)}
                    onClick={() => void fetch(c.dataUrl as string).then(r => r.blob()).then(b => ctx.sendToChat(b, c.filename || 'sticker.webm'))}>
                    {ctx.sending === (c.filename || 'sticker.webm') ? <LoaderCircle className="spin" size={17} /> : <TelegramPlane size={16} />}
                  </button>
                )}
                <button className="icon-btn" aria-label="Download" disabled={Boolean(ctx.downloading)} onClick={() => void downloadCreation(c)}>
                  {ctx.downloading === c.filename ? <LoaderCircle className="spin" size={17} /> : <ArrowDownToLine size={17} />}
                </button>
                <button className="icon-btn danger" aria-label="Delete" onClick={() => ctx.setCreations(prev => prev.filter(x => x.id !== c.id))}><Trash2 size={17} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function ProfileScreen({ ctx }: { ctx: Ctx }) {
  const user = ctx.tg?.initDataUnsafe?.user
  const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : 'Guest'
  const [photoOk, setPhotoOk] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideSection, setGuideSection] = useState(0)
  const guideDrag = useRef<number | null>(null)
  const guideSheetRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (guideOpen) guideSheetRef.current?.scrollTo(0, 0) }, [guideOpen])
  const downloads = Number(window.localStorage.getItem('sf-downloads') || 0)
  const packs = ctx.creations.filter(c => /strip|pack/i.test(c.kind)).length
  return (
    <section className="page">
      <h1>Profile</h1>
      <div className="card profile-card">
        {user?.photo_url && photoOk
          ? <img className="avatar avatar-img" src={user.photo_url} alt="" referrerPolicy="no-referrer" onError={() => setPhotoOk(false)} />
          : <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>}
        <span className="row-text">
          <strong className="profile-name">{name}{user?.is_premium && <BadgeCheck size={17} className="premium-badge" />}</strong>
          <small>{user?.username ? `@${user.username}` : 'Open inside Telegram for your account'}</small>
        </span>
      </div>
      <div className="stats-row">
        <div className="card stat"><strong>{ctx.creations.length}</strong><small>Creations</small></div>
        <div className="card stat"><strong>{packs}</strong><small>Packs</small></div>
        <div className="card stat"><strong>{downloads}</strong><small>Downloads</small></div>
      </div>
      <button className="card row-card profile-inventory-row" onClick={() => ctx.go('inventory')}>
        <span className="row-icon tint-blue"><Package size={20} /></span>
        <span className="row-text"><strong>Inventory</strong><small>Your packs & creations, downloads and deletes</small></span>
        <ChevronLeft size={18} className="row-chevron" />
      </button>
      <h2 className="section-title">Settings</h2>
      <div className="card pad settings-card">
        <div className="switch-row settings-row">
          <span>Fullscreen<small className="motion-hint">Off opens in normal mode; on uses the whole screen</small></span>
          <button role="switch" aria-checked={ctx.settings.fullscreen} aria-label="Fullscreen"
            className={`switch${ctx.settings.fullscreen ? ' is-on' : ''}`}
            onClick={() => ctx.updateSettings({ fullscreen: !ctx.settings.fullscreen })}><span /></button>
        </div>
        <div className="switch-row settings-row">
          <span>Autoplay previews<small className="motion-hint">Off keeps previews still until you tap; on plays visible ones</small></span>
          <button role="switch" aria-checked={ctx.settings.autoplay} aria-label="Autoplay previews"
            className={`switch${ctx.settings.autoplay ? ' is-on' : ''}`}
            onClick={() => ctx.updateSettings({ autoplay: !ctx.settings.autoplay })}><span /></button>
        </div>
        <p className="hint settings-note">Saved to your Telegram account (CloudStorage), so they follow you across devices.</p>
      </div>
      <div className="card pad">
        <p className="field-label">Theme</p>
        <div className="theme-grid">
          {THEMES.map(theme => (
            <button key={theme.value} className={`theme-card${ctx.theme === theme.value ? ' is-active' : ''}`}
              aria-pressed={ctx.theme === theme.value} onClick={() => ctx.setTheme(theme.value)}>
              <span className="theme-mock" style={{ background: theme.bg }}>
                <span className="theme-mock-card" style={{ background: theme.card }}>
                  <i style={{ background: theme.text }} /><i style={{ background: theme.text }} />
                </span>
                <span className="theme-mock-btn" style={{ background: theme.accent }} />
              </span>
              <span className="row-text"><strong>{theme.name}</strong><small>{theme.hint}</small></span>
            </button>
          ))}
        </div>
      </div>
      <h2 className="section-title">Guide</h2>
      <button className="card row-card" onClick={() => setGuideOpen(true)}>
        <span className="row-icon tint-amber"><Sparkles size={20} /></span>
        <span className="row-text"><strong>How StickerForge works</strong><small>Presets, fonts, packs and Telegram limits</small></span>
        <ChevronLeft size={18} className="row-chevron" />
      </button>
      {guideOpen && createPortal(
        <div className="picker-overlay" role="dialog" aria-label="Guide" onClick={() => setGuideOpen(false)}>
          <div ref={guideSheetRef} className="picker-sheet guide-sheet" onClick={e => e.stopPropagation()}
            onTouchStart={e => { guideDrag.current = e.touches[0].clientY }}
            onTouchEnd={e => {
              if (guideDrag.current !== null && e.changedTouches[0].clientY - guideDrag.current > 70) setGuideOpen(false)
              guideDrag.current = null
            }}>
            <div className="sheet-grabber" />
            <div className="picker-head"><strong>Guide</strong>
              <button className="icon-btn" aria-label="Close guide" onClick={() => setGuideOpen(false)}>✕</button>
            </div>
            {([
              ['Preset stickers', 'Pick a preset on Create — Characters, Badges & Gifts, Text & Lettering or Objects & Chat. Add your words or a logo, open Typeface / Colours / Fit & placement to tune it, then Make TGS sticker. The animation stays, your content goes inside it.'],
              ['Fonts & logo', 'Choose a built-in font or upload your own .ttf / .otf / .woff — it applies instantly. Transparent PNG logos trace cleanest; use PNG to SVG on Create first for a cleaner logo.'],
              ['Send & download', 'Send to chat delivers the sticker to your chat with @TgsForgeBot — tap it there to save or forward. The small download icon saves the .tgs file instead. Everything you make is kept in Inventory.'],
              ['Add to a pack', 'Open @Stickers → /newanimated for TGS stickers or /newemojipack for custom emoji → upload the downloaded .tgs → choose an emoji → /publish. Static WebP/PNG packs use /newpack.'],
              ['Telegram limits', 'TGS: 512×512 canvas, 60 FPS, up to 3s loop, max 64 KB. Static sticker: one side 512px. Static emoji: 100×100. StickerForge enforces these on export.'],
            ] as Array<[string, string]>).map(([title, body], i) => (
              <div key={title} className="guide-item">
                <button className="guide-item-head" aria-expanded={guideSection === i}
                  onClick={() => setGuideSection(guideSection === i ? -1 : i)}>
                  <span>{title}</span><ChevronLeft size={17} className={`guide-chevron${guideSection === i ? ' is-open' : ''}`} />
                </button>
                {guideSection === i && <p>{body}</p>}
              </div>
            ))}
          </div>
        </div>, document.body)}
    </section>
  )
}

function SvgToolsScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState('')
  const [mode, setMode] = useState<'shrink' | 'png'>('shrink')
  const [decimals, setDecimals] = useState(2)
  const [size, setSize] = useState<'512' | '1024' | '2048'>('1024')
  const [transparent, setTransparent] = useState(true)
  const [busy, setBusy] = useState(false)
  const pick = async (f: File) => { setFile(f); setSource(await f.text()) }
  const shrunk = useMemo(() => source.replace(/-?\d+\.\d+/g, m => {
    const v = Number(m).toFixed(decimals).replace(/\.?0+$/, '')
    return v === '-0' ? '0' : v
  }), [source, decimals])
  const make = async () => {
    if (!file || !source) return
    setBusy(true)
    try {
      const base = fileBaseName(file)
      if (mode === 'shrink') {
        const blob = new Blob([shrunk], { type: 'image/svg+xml' })
        await ctx.saveCreation(file.name, 'SVG shrink', blob, `${base}.svg`, null)
        await ctx.download(blob, `${base}.svg`, 'image/svg+xml')
      } else {
        const px = Number(size)
        const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
        const img = new Image(); img.src = url; await img.decode()
        const canvas = document.createElement('canvas'); canvas.width = px; canvas.height = px
        const c = canvas.getContext('2d')!
        if (!transparent) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, px, px) }
        const scale = Math.min(px / img.naturalWidth, px / img.naturalHeight)
        c.drawImage(img, (px - img.naturalWidth * scale) / 2, (px - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale)
        URL.revokeObjectURL(url)
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('encode failed')), 'image/png'))
        await ctx.saveCreation(file.name, 'SVG to PNG', blob, `${base}.png`, blob)
        await ctx.download(blob, `${base}.png`, 'image/png')
      }
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Could not process the SVG.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="SVG tools" sub="Shrink an SVG or export it as PNG." ctx={ctx}
      cta={{ label: busy ? 'Working…' : mode === 'shrink' ? 'Download shrunk SVG' : 'Download PNG', onClick: () => void make(), busy, disabled: !file }}>
      <UploadZone accept=".svg,.xml,image/svg+xml" label="Choose SVG" hint="SVG or XML file" file={file} onFile={f => void pick(f)} />
      <div className="card pad">
        <Segmented columns={2} value={mode} onChange={setMode} options={[{ value: 'shrink', label: 'Shrink' }, { value: 'png', label: 'To PNG' }]} />
        {mode === 'shrink' ? (
          <>
            <SliderRow icon={<Shapes size={17} />} tint="violet" label="Decimal places" value={decimals} display={String(decimals)} min={0} max={5} onChange={setDecimals} />
            {source && <p className="hint">Before {formatBytes(new Blob([source]).size)} · after {formatBytes(new Blob([shrunk]).size)} · saved {formatBytes(Math.max(0, new Blob([source]).size - new Blob([shrunk]).size))}</p>}
          </>
        ) : (
          <>
            <p className="field-label">Size</p>
            <Segmented columns={3} value={size} onChange={setSize} options={[{ value: '512', label: '512' }, { value: '1024', label: '1024' }, { value: '2048', label: '2048' }]} />
            <div className="switch-row"><span>Transparent background</span>
              <button role="switch" aria-checked={transparent} className={`switch${transparent ? ' is-on' : ''}`} onClick={() => setTransparent(!transparent)}><span /></button>
            </div>
          </>
        )}
      </div>
      {source && <div className="card pad"><div className="svg-preview checker" dangerouslySetInnerHTML={{ __html: source.replace(/<script[\s\S]*?<\/script>/gi, '') }} /></div>}
    </SubPage>
  )
}

function ToSvgScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [style, setStyle] = useState<'poster' | 'photo' | 'bw'>('poster')
  const [detail, setDetail] = useState(6)
  const [edges, setEdges] = useState<'smooth' | 'straight'>('smooth')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConvertResult | null>(null)
  const make = async () => {
    if (!file) return
    setBusy(true); setResult(null)
    try {
      let input = file
      if (style === 'bw') {
        const url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode()
        const canvas = document.createElement('canvas')
        const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
        canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale)
        const c = canvas.getContext('2d', { willReadFrequently: true })!
        c.drawImage(img, 0, 0, canvas.width, canvas.height); URL.revokeObjectURL(url)
        const data = c.getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 0; i < data.data.length; i += 4) {
          const lum = 0.299 * data.data[i] + 0.587 * data.data[i + 1] + 0.114 * data.data[i + 2]
          const v = lum > 140 ? 255 : 0
          data.data[i] = v; data.data[i + 1] = v; data.data[i + 2] = v
          if (v === 255) data.data[i + 3] = 0
        }
        c.putImageData(data, 0, 0)
        const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('encode failed')), 'image/png'))
        input = new File([blob], 'bw.png', { type: 'image/png' })
      }
      const quality = style === 'photo' ? 'detail' : detail >= 8 ? 'detail' : detail >= 5 ? 'auto' : detail >= 3 ? 'balanced' : 'compact'
      const made = await ctx.convert(input, { motion: 'still', target: 'sticker', quality: edges === 'straight' && quality === 'auto' ? 'balanced' : quality })
      setResult(made)
      const svgBlob = made.svg ? new Blob([made.svg], { type: 'image/svg+xml' }) : null
      await ctx.saveCreation(file.name, 'Image to SVG', svgBlob, `${fileBaseName(file)}.svg`, made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Tracing failed.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Image to SVG" sub="Trace a picture into clean vector paths." ctx={ctx}
      cta={{ label: busy ? 'Tracing…' : 'Make SVG', onClick: () => void make(), busy, disabled: !file }}>
      <UploadZone accept="image/png,image/jpeg,image/webp,image/gif" label="Choose picture" hint="PNG, JPG, WebP or GIF" file={file} onFile={setFile} />
      <div className="card pad">
        <p className="field-label">Style</p>
        <Segmented columns={3} value={style} onChange={setStyle} options={[{ value: 'poster', label: 'Poster' }, { value: 'photo', label: 'Photo' }, { value: 'bw', label: 'B&W' }]} />
        <SliderRow icon={<Shapes size={17} />} tint="green" label="Detail" value={detail} display={`${detail}/10`} min={1} max={10} onChange={setDetail} />
        <p className="field-label">Edges</p>
        <Segmented columns={2} value={edges} onChange={setEdges} options={[{ value: 'smooth', label: 'Smooth' }, { value: 'straight', label: 'Straight' }]} />
      </div>
      {result && file && (
        <>
          <div className="card pad"><div className="svg-preview checker" dangerouslySetInnerHTML={{ __html: result.svg }} /></div>
          <ResultCard result={result} base={fileBaseName(file)} ctx={ctx} />
        </>
      )}
    </SubPage>
  )
}

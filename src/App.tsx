import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, BadgeCheck, ChevronLeft, FileImage, Film, ImagePlus,
  Heart, LayoutGrid, LoaderCircle, Package, Play, Plus, Search, Send, Shapes, Sparkles,
  Trash2, Type, User, Wand2,
} from 'lucide-react'
import { Segmented } from './components/Segmented'
import { ColourPicker } from './components/ColourPicker'
import { SliderRow } from './components/SliderRow'
import { TgsPreview } from './components/TgsPreview'
import { HeroAnimation } from './components/HeroAnimation'
import { prepareArtwork, renderStaticExport, type ArtworkTarget } from './lib/image'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from './lib/telegram'
import { fileBaseName, formatBytes } from './lib/format'
import { FX_OPTIONS, recordTextFxWebM } from './lib/textfx'

/* StickerForge v4 — Feed / Create / Profile dock only. No Telegram
   MainButton/SecondaryButton anywhere; every action is in-app. Heading
   style kept: small thin centred sticky name, solid top zone, blur fade. */

type Screen = 'inventory' | 'create' | 'profile' | 'templates' | 'text' | 'strip'
  | 'svgtools' | 'image' | 'video' | 'tosvg'
type Tab = 'inventory' | 'create' | 'profile'
type TextStyle = 'ribbon' | 'bold' | 'pill' | 'outline' | 'shadow'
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

const FONTS = [
  { name: 'Baloo', stack: '"Baloo 2", ui-rounded, system-ui, sans-serif', family: 'Baloo 2' },
  { name: 'Fredoka', stack: '"Fredoka", system-ui, sans-serif', family: 'Fredoka' },
  { name: 'Pacifico', stack: '"Pacifico", cursive', family: 'Pacifico' },
  { name: 'Playfair', stack: '"Playfair Display", Georgia, serif', family: 'Playfair Display' },
  { name: 'Mono', stack: '"JetBrains Mono", ui-monospace, monospace', family: 'JetBrains Mono' },
  { name: 'Anton', stack: '"Anton", Impact, sans-serif', family: 'Anton' },
  { name: 'Comic', stack: '"Comic Neue", "Comic Sans MS", cursive', family: 'Comic Neue' },
  { name: 'Russo', stack: '"Russo One", system-ui, sans-serif', family: 'Russo One' },
  { name: 'Caveat', stack: '"Caveat", cursive', family: 'Caveat' },
  { name: 'Grotesk', stack: '"Space Grotesk", system-ui, sans-serif', family: 'Space Grotesk' },
  { name: 'Stencil', stack: '"Saira Stencil One", Impact, sans-serif', family: 'Saira Stencil One' },
  { name: 'Shoulders', stack: '"Big Shoulders Display", "Arial Narrow", sans-serif', family: 'Big Shoulders Display' },
]
/* Our own colour approach: curated palettes (text + background pairs),
   a custom picker, and a saved "my palette" — not a copied swatch row. */
const PALETTES = [
  { name: 'Ocean', text: '#ffffff', bg: '#0b6fa4' },
  { name: 'Sunset', text: '#fff7ed', bg: '#e4572e' },
  { name: 'Candy', text: '#ffffff', bg: '#e5488f' },
  { name: 'Forest', text: '#f2fbf2', bg: '#1e7a46' },
  { name: 'Mono', text: '#ffffff', bg: '#1c1c22' },
  { name: 'Neon', text: '#101820', bg: '#39ff88' },
  { name: 'Grape', text: '#ffffff', bg: '#6d28d9' },
  { name: 'Sand', text: '#4a2f14', bg: '#f2c879' },
  { name: 'Sky', text: '#083344', bg: '#7dd3fc' },
  { name: 'Berry', text: '#ffe4ec', bg: '#9d174d' },
]
const MOTIONS: Array<{ value: Motion; label: string }> = [
  { value: 'pop', label: 'Pop' }, { value: 'wiggle', label: 'Wobble' },
  { value: 'float', label: 'Float' }, { value: 'spin', label: 'Spin' },
  { value: 'pulse', label: 'Pulse' }, { value: 'still', label: 'Still' },
]
type Template = {
  id: string; name: string; text: string; style: TextStyle; font: number
  palette: number; motion: Motion; fx: string
}
const TEMPLATES: Template[] = [
  { id: 'water', name: 'Water', text: 'WAVE', style: 'pill', font: 0, palette: 0, motion: 'float', fx: 'water' },
  { id: 'cube', name: 'Cube', text: 'CUBE', style: 'bold', font: 7, palette: 6, motion: 'spin', fx: 'cube' },
  { id: 'wave', name: 'Wave', text: 'hello', style: 'bold', font: 8, palette: 8, motion: 'wiggle', fx: 'wave' },
  { id: 'fire', name: 'Fire', text: 'FIRE!', style: 'bold', font: 5, palette: 1, motion: 'pulse', fx: 'fire' },
  { id: 'neon', name: 'Neon', text: 'NEON', style: 'outline', font: 9, palette: 5, motion: 'pulse', fx: 'neon' },
  { id: 'ice', name: 'Ice', text: 'ICE', style: 'bold', font: 10, palette: 8, motion: 'float', fx: 'ice' },
  { id: 'gold', name: 'Gold', text: 'GOLD', style: 'pill', font: 3, palette: 7, motion: 'pop', fx: 'gold' },
  { id: 'bubble', name: 'Bubble', text: 'pop!', style: 'bold', font: 0, palette: 2, motion: 'pop', fx: 'bubble' },
  { id: 'jelly', name: 'Jelly', text: 'jelly', style: 'bold', font: 1, palette: 9, motion: 'wiggle', fx: 'jelly' },
  { id: 'spin', name: 'Spin', text: 'SPIN', style: 'ribbon', font: 7, palette: 6, motion: 'spin', fx: 'spin' },
  { id: 'bounce', name: 'Bounce', text: 'BOUNCE', style: 'bold', font: 6, palette: 3, motion: 'pop', fx: 'bounce' },
  { id: 'typewriter', name: 'Typewriter', text: 'typing…', style: 'pill', font: 4, palette: 4, motion: 'still', fx: 'type' },
  { id: 'glitch', name: 'Glitch', text: 'GLITCH', style: 'bold', font: 4, palette: 5, motion: 'wiggle', fx: 'glitch' },
  { id: 'rainbow', name: 'Rainbow', text: 'RAINBOW', style: 'bold', font: 1, palette: 2, motion: 'float', fx: 'rainbow' },
  { id: 'shadow', name: 'Shadow', text: 'SHADOW', style: 'shadow', font: 11, palette: 4, motion: 'still', fx: 'shadow' },
  { id: 'outline', name: 'Outline', text: 'OUTLINE', style: 'outline', font: 5, palette: 0, motion: 'pulse', fx: 'outline' },
  { id: 'stickerpop', name: 'Sticker Pop', text: 'WOW!', style: 'bold', font: 6, palette: 2, motion: 'pop', fx: 'pop' },
  { id: 'ribbonwave', name: 'Ribbon Wave', text: "LET'S GO", style: 'ribbon', font: 9, palette: 1, motion: 'wiggle', fx: 'ribbon' },
  { id: 'pixel', name: 'Pixel', text: 'PIXEL', style: 'pill', font: 4, palette: 3, motion: 'still', fx: 'pixel' },
  { id: 'retro', name: 'Retro', text: 'retro', style: 'shadow', font: 2, palette: 7, motion: 'float', fx: 'retro' },
  { id: 'chrome', name: 'Chrome', text: 'CHROME', style: 'bold', font: 11, palette: 4, motion: 'spin', fx: 'chrome' },
  { id: 'candy', name: 'Candy', text: 'candy', style: 'pill', font: 2, palette: 2, motion: 'pulse', fx: 'candy' },
  { id: 'midnight', name: 'Midnight', text: 'night', style: 'pill', font: 8, palette: 6, motion: 'float', fx: 'midnight' },
  { id: 'sunset', name: 'Sunset', text: 'SUNSET', style: 'ribbon', font: 5, palette: 1, motion: 'float', fx: 'sunset' },
  { id: 'forest', name: 'Forest', text: 'FOREST', style: 'bold', font: 10, palette: 3, motion: 'still', fx: 'forest' },
  { id: 'ocean', name: 'Ocean', text: 'ocean', style: 'bold', font: 2, palette: 0, motion: 'wiggle', fx: 'water' },
  { id: 'lava', name: 'Lava', text: 'LAVA', style: 'bold', font: 5, palette: 9, motion: 'pulse', fx: 'lava' },
  { id: 'cloud', name: 'Cloud', text: 'cloud', style: 'pill', font: 0, palette: 8, motion: 'float', fx: 'cloud' },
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
    const c = document.createElement('canvas'); c.width = 160; c.height = 160
    const scale = Math.min(160 / img.naturalWidth, 160 / img.naturalHeight)
    c.getContext('2d')!.drawImage(img, (160 - img.naturalWidth * scale) / 2, (160 - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale)
    URL.revokeObjectURL(url); return c.toDataURL('image/png')
  } catch { return undefined }
}

async function renderTextPng(
  text: string, style: TextStyle, fontIdx: number,
  textColour: string, bgColour: string, sizeScale = 1,
): Promise<File> {
  const size = 1024
  try { await document.fonts.load(`800 100px "${FONTS[fontIdx].family}"`) } catch { /* fallback stack */ }
  const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')!
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []; let line = ''
  for (const w of words) { if ((line + ' ' + w).trim().length > 10 && line) { lines.push(line); line = w } else line = (line + ' ' + w).trim() }
  if (line) lines.push(line)
  const shown = lines.length ? lines : ['Sticker']
  let fontSize = Math.round(300 * sizeScale)
  const setFont = () => { ctx.font = `800 ${fontSize}px ${FONTS[fontIdx].stack}` }
  setFont()
  while (fontSize > 40 && Math.max(...shown.map(l => ctx.measureText(l).width)) > size * 0.78) { fontSize -= 10; setFont() }
  const lineH = fontSize * 1.12, blockH = lineH * shown.length
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
  const drawLines = (fill: string, stroke?: string, lw = 0, dx = 0, dy = 0) => {
    shown.forEach((l, i) => {
      const y = size / 2 - blockH / 2 + lineH * (i + 0.5) + dy
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeText(l, size / 2 + dx, y) }
      ctx.fillStyle = fill; ctx.fillText(l, size / 2 + dx, y)
    })
  }
  if (style === 'pill' || style === 'ribbon') {
    ctx.save(); ctx.translate(size / 2, size / 2)
    if (style === 'ribbon') ctx.rotate(-0.06)
    const w = style === 'ribbon' ? size * 0.92
      : Math.min(size * 0.94, Math.max(...shown.map(l => ctx.measureText(l).width)) + fontSize * 0.9)
    const h = blockH + fontSize * 0.55
    ctx.fillStyle = bgColour; ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, style === 'pill' ? h / 2 : 36); ctx.fill()
    ctx.restore()
    if (style === 'ribbon') {
      ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(-0.06); ctx.translate(-size / 2, -size / 2)
      drawLines(textColour); ctx.restore()
    } else drawLines(textColour)
  } else if (style === 'outline') {
    drawLines('rgba(255,255,255,0.08)', bgColour, fontSize * 0.16)
  } else if (style === 'shadow') {
    drawLines(bgColour, undefined, 0, fontSize * 0.07, fontSize * 0.09)
    drawLines(textColour, 'rgba(255,255,255,0.85)', fontSize * 0.1)
  } else {
    drawLines(textColour, 'rgba(255,255,255,0.92)', fontSize * 0.15)
  }
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('encode failed')), 'image/png'))
  return new File([blob], 'text-sticker.png', { type: 'image/png' })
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
  openTemplate: (t: Template) => void
  favourites: string[]; toggleFavourite: (id: string) => void
  inside: boolean
  canSend: boolean
  sendConfigured: boolean
  sending: string
  sendToChat: (blob: Blob | null, filename: string) => Promise<void>
  setCta: (cta: CtaState | null) => void
}
type CtaState = { label: string; onClick: () => void; disabled?: boolean; busy?: boolean }

export default function App() {
  const tg = useMemo(() => getTelegramWebApp(), [])
  const insideTelegram = isInsideTelegram(tg)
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
  const [textPreset, setTextPreset] = useState<Template>(TEMPLATES[16])
  const [cta, setCta] = useState<CtaState | null>(null)
  const [sendConfigured, setSendConfigured] = useState(false)
  const [sending, setSending] = useState('')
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

  const isSubPage = screen !== 'inventory' && screen !== 'create' && screen !== 'profile'
  useEffect(() => {
    const back = tg?.BackButton
    if (!insideTelegram || !back) return
    if (!isSubPage) { try { back.hide() } catch { /* optional */ } return }
    const onBack = () => go(screen === 'text' ? 'templates' : 'create')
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
    const prepared = await prepareArtwork(file, { removeBackground: Boolean(opts.removeBackground), tolerance: opts.tolerance ?? 32 })
    const padding = (opts.padding ?? 2) / 100
    let webpBlob: Blob | null = null, pngBlob: Blob | null = null
    try { webpBlob = (await renderStaticExport(prepared, opts.target, 'webp', padding)).blob } catch { /* optional */ }
    try { pngBlob = (await renderStaticExport(prepared, opts.target, 'png', padding)).blob } catch { /* optional */ }
    const response = await fetch('/api/vectorize', {
      method: 'POST',
      headers: { 'Content-Type': prepared.uploadType, 'X-Trace-Options': JSON.stringify({ removeBackground: Boolean(opts.removeBackground), quality: opts.quality || 'auto', motion: opts.motion, padding }) },
      body: prepared.upload,
    })
    const data = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) throw new Error(String(data.error || 'Conversion failed.'))
    let tgsBlob: Blob | null = null
    if (typeof data.tgs === 'string' && data.tgs) {
      tgsBlob = new Blob([Uint8Array.from(atob(data.tgs), c => c.charCodeAt(0))], { type: 'application/x-tgsticker' })
    }
    return { svg: String(data.svg || ''), tgsBlob, webpBlob, pngBlob, tgsBytes: Number(data.tgsBytes || tgsBlob?.size || 0), paths: Number(data.paths || 0), profile: String(data.profile || 'Auto'), note: String(data.tgsError || prepared.sourceNote || '') }
  }, [])

  const ctx: Ctx = { tg, go, download, downloading, setNotice, saveCreation, convert, creations, setCreations, theme, setTheme, inside: insideTelegram, canSend, sendConfigured, sending, sendToChat, setCta, openTemplate: t => { setTextPreset(t); go('text') }, favourites, toggleFavourite }

  return (
    <main className="app-shell">
      <header className="app-header"><div className="header-title"><strong>StickerForge</strong></div></header>
      <div className="views"><div className={`view${cta ? ' has-cta' : ''}`}>
        {screen === 'inventory' && <InventoryScreen ctx={ctx} />}
        {screen === 'create' && <CreateScreen ctx={ctx} />}
        {screen === 'profile' && <ProfileScreen ctx={ctx} />}
        {screen === 'templates' && <TemplatesScreen ctx={ctx} />}
        {screen === 'text' && <TextScreen key={textPreset.id} ctx={ctx} preset={textPreset} />}
        {screen === 'strip' && <StripScreen ctx={ctx} />}
        {screen === 'svgtools' && <SvgToolsScreen ctx={ctx} />}
        {screen === 'image' && <ImageScreen ctx={ctx} />}
        {screen === 'video' && <VideoScreen ctx={ctx} />}
        {screen === 'tosvg' && <ToSvgScreen ctx={ctx} />}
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
        <span className="dock-indicator" style={{ transform: `translateX(${['inventory', 'create', 'profile'].indexOf(tab) * 100}%)` }} />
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
    const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u)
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
        {webmUrl ? <video src={webmUrl} className="result-video" autoPlay loop muted playsInline />
          : tgsUrl ? <TgsPreview src={tgsUrl} /> : pngUrl ? <img src={pngUrl} alt="Result" /> : <p>No preview</p>}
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
            {ctx.sending ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}
            {ctx.sending ? 'Sending…' : 'Send to chat'}
          </button>
          <button className="dl dl-icon" aria-label={`Download ${primary.label}`} title={`Download ${primary.label}`}
            disabled={Boolean(ctx.downloading)} onClick={() => void ctx.download(primary.blob, primary.filename, primary.type)}>
            <ArrowDownToLine size={18} />
          </button>
        </div>
      ) : (
        <>
          <div className="send-row">
            <button className="dl is-primary send-main" disabled={Boolean(ctx.downloading)}
              onClick={() => void ctx.download(primary.blob, primary.filename, primary.type)}>
              <ArrowDownToLine size={17} /> Download {primary.label}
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
            <ArrowDownToLine size={15} /> {f.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/* Animated template preview. Letter-split effects (wave, water, rainbow…)
   animate per letter with stagger; Typewriter really types, holds, deletes
   and loops with a blinking caret; the rest are whole-word effects. */
const LETTER_FX = new Set(['water', 'wave', 'bounce', 'rainbow', 'fire', 'lava', 'bubble', 'jelly', 'candy', 'cloud', 'sunset', 'ribbon'])
function TemplatePreview({ text, style, fx, fontStack, bg, fg, big, fontSize }: {
  text: string; style: TextStyle; fx: string; fontStack: string; bg: string; fg: string; big?: boolean; fontSize?: number
}) {
  const [typed, setTyped] = useState(0)
  useEffect(() => {
    if (fx !== 'type') return
    setTyped(0)
    let count = 0, deleting = false, hold = 0
    const id = window.setInterval(() => {
      if (hold > 0) { hold -= 1; return }
      if (!deleting) {
        count += 1
        if (count >= text.length) { count = text.length; deleting = true; hold = 9 }
      } else {
        count -= 1
        if (count <= 0) { count = 0; deleting = false; hold = 3 }
      }
      setTyped(count)
    }, 170)
    return () => window.clearInterval(id)
  }, [fx, text])
  const shown = fx === 'type' ? text.slice(0, typed) : text
  return (
    <span className={`template-preview${big ? ' big' : ''} style-${style} fx-${fx}`} data-text={text}
      style={{ fontFamily: fontStack, fontSize, ['--tpl' as string]: bg, ['--tpl-text' as string]: fg }}>
      {LETTER_FX.has(fx)
        ? [...shown].map((ch, i) => (
          <span key={i} className="tpl-letter" style={{ ['--i' as string]: i }}>{ch === ' ' ? '\u00a0' : ch}</span>
        ))
        : shown}
      {fx === 'type' && <span className="tpl-caret" aria-hidden="true" />}
    </span>
  )
}

function TemplateCard({ template, ctx, onClick }: { template: Template; ctx: Ctx; onClick: () => void }) {
  const pal = PALETTES[template.palette]
  const fav = ctx.favourites.includes(template.id)
  return (
    <div className="template-card-wrap">
      <button className="template-card" onClick={onClick}>
        <TemplatePreview text={template.text} style={template.style} fx={template.fx}
          fontStack={FONTS[template.font].stack} bg={pal.bg} fg={pal.text} />
        <span className="template-meta">{template.name}</span>
      </button>
      <button className={`fav-btn${fav ? ' is-fav' : ''}`} aria-label={fav ? `Remove ${template.name} from favourites` : `Favourite ${template.name}`}
        aria-pressed={fav} onClick={() => ctx.toggleFavourite(template.id)}>
        <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

function CreateScreen({ ctx }: { ctx: Ctx }) {
  const tools: Array<{ screen: Screen; icon: React.ReactNode; title: string; sub: string; tint: string }> = [
    { screen: 'svgtools', icon: <Shapes size={22} />, title: 'SVG tools', sub: 'Shrink or export PNG', tint: 'violet' },
    { screen: 'image', icon: <FileImage size={22} />, title: 'Image to sticker', sub: 'PNG, JPG, WebP, GIF', tint: 'blue' },
    { screen: 'video', icon: <Film size={22} />, title: 'Video sticker', sub: 'MP4, MOV, WebM, GIF', tint: 'pink' },
    { screen: 'tosvg', icon: <Wand2 size={22} />, title: 'Image to SVG', sub: 'Trace a picture', tint: 'green' },
  ]
  return (
    <section className="page">
      <div className="create-hero">
        <div><h1>Create</h1><p>Stickers & custom emoji, made here.</p></div>
        <div className="hero-small"><HeroAnimation /></div>
      </div>
      <h2 className="section-title">Animated text</h2>
      <div className="carousel">
        {TEMPLATES.slice(0, 8).map(t => <TemplateCard key={t.id} template={t} ctx={ctx} onClick={() => ctx.openTemplate(t)} />)}
        <button className="template-card all-card" onClick={() => ctx.go('templates')}>
          <LayoutGrid size={26} /><strong>All templates</strong><span className="template-meta">{TEMPLATES.length} styles</span>
        </button>
      </div>
      {ctx.favourites.length > 0 && (
        <>
          <h2 className="section-title">Favourites</h2>
          <div className="carousel">
            {TEMPLATES.filter(t => ctx.favourites.includes(t.id)).map(t => (
              <TemplateCard key={t.id} template={t} ctx={ctx} onClick={() => ctx.openTemplate(t)} />
            ))}
          </div>
        </>
      )}
      <button className="card row-card" onClick={() => ctx.go('strip')}>
        <span className="row-icon tint-amber"><Type size={20} /></span>
        <span className="row-text"><strong>Emoji strip</strong><small>One emoji per letter, whole pack</small></span>
        <ChevronLeft size={18} className="row-chevron" />
      </button>
      <h2 className="section-title">Convert</h2>
      <div className="tool-grid">
        {tools.map(tool => (
          <button key={tool.screen} className="card tool-card" onClick={() => ctx.go(tool.screen)}>
            <span className={`row-icon tint-${tool.tint}`}>{tool.icon}</span>
            <strong>{tool.title}</strong><small>{tool.sub}</small>
          </button>
        ))}
      </div>
    </section>
  )
}

function TemplatesScreen({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'favourites'>('all')
  const shown = TEMPLATES.filter(t =>
    (filter === 'all' || ctx.favourites.includes(t.id))
    && (!query.trim() || `${t.name} ${t.text}`.toLowerCase().includes(query.trim().toLowerCase())))
  return (
    <SubPage title="Templates" sub="Tap one to open it in the text editor. Heart the ones you love." ctx={ctx}>
      <label className="search-field">
        <Search size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search templates" aria-label="Search templates" />
      </label>
      <div className="chip-row filter-row">
        <button className={`chip${filter === 'all' ? ' is-active' : ''}`} onClick={() => setFilter('all')}>All {TEMPLATES.length}</button>
        <button className={`chip${filter === 'favourites' ? ' is-active' : ''}`} onClick={() => setFilter('favourites')}>
          <Heart size={14} fill={filter === 'favourites' ? 'currentColor' : 'none'} /> Favourites {ctx.favourites.length}
        </button>
      </div>
      {shown.length ? (
        <div className="template-grid">
          {shown.map(t => <TemplateCard key={t.id} template={t} ctx={ctx} onClick={() => ctx.openTemplate(t)} />)}
        </div>
      ) : (
        <div className="card empty">
          <Heart size={30} />
          <strong>{filter === 'favourites' && !query ? 'No favourites yet' : 'Nothing matches'}</strong>
          <p>{filter === 'favourites' && !query ? 'Tap the heart on any template to keep it here and on Create.' : 'Try a different search.'}</p>
        </div>
      )}
    </SubPage>
  )
}

function loadMyPalette(): string[] {
  try { return JSON.parse(window.localStorage.getItem('sf-my-palette') || '[]') as string[] } catch { return [] }
}

function StyleControls({ style, setStyle, font, setFont, textColour, setTextColour, bgColour, setBgColour, fontSize, setFontSize }: {
  style: TextStyle; setStyle: (s: TextStyle) => void
  font: number; setFont: (n: number) => void
  textColour: string; setTextColour: (c: string) => void
  bgColour: string; setBgColour: (c: string) => void
  fontSize: number; setFontSize: (n: number) => void
}) {
  const [myPalette, setMyPalette] = useState<string[]>(loadMyPalette)
  const [picker, setPicker] = useState<'bg' | 'text' | null>(null)
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(window.localStorage.getItem('sf-recent-colours') || '[]') as string[] } catch { return [] }
  })
  const closePicker = (finalHex: string) => {
    setPicker(null)
    setRecent(prev => {
      const next = [finalHex, ...prev.filter(c => c !== finalHex)].slice(0, 12)
      try { window.localStorage.setItem('sf-recent-colours', JSON.stringify(next)) } catch { /* quota */ }
      return next
    })
  }
  const saveMy = (list: string[]) => {
    setMyPalette(list)
    try { window.localStorage.setItem('sf-my-palette', JSON.stringify(list.slice(0, 24))) } catch { /* quota */ }
  }
  return (
    <div className="card pad">
      <p className="field-label">Style</p>
      <Segmented columns={5} value={style} onChange={setStyle}
        options={[
          { value: 'ribbon', label: 'Ribbon' }, { value: 'bold', label: 'Bold' },
          { value: 'pill', label: 'Pill' }, { value: 'outline', label: 'Outline' },
          { value: 'shadow', label: 'Shadow' },
        ]} />
      <p className="field-label">Font</p>
      <div className="font-grid">
        {FONTS.map((f, i) => <button key={f.name} className={`chip${font === i ? ' is-active' : ''}`} style={{ fontFamily: f.stack }} onClick={() => setFont(i)}>{f.name}</button>)}
      </div>
      <SliderRow icon={<Type size={17} />} tint="blue" label="Font size" value={fontSize} display={`${fontSize}%`} min={50} max={160} onChange={setFontSize} />
      <p className="field-label">Palette</p>
      <div className="palette-row">
        {PALETTES.map(pal => (
          <button key={pal.name} className={`palette-chip${bgColour === pal.bg && textColour === pal.text ? ' is-active' : ''}`}
            onClick={() => { setBgColour(pal.bg); setTextColour(pal.text) }}>
            <span className="palette-dots"><i style={{ background: pal.bg }} /><i style={{ background: pal.text }} /></span>
            {pal.name}
          </button>
        ))}
      </div>
      <p className="field-label">Custom colour</p>
      <div className="custom-colour">
        <button className="colour-trigger" onClick={() => setPicker('bg')} aria-haspopup="dialog">
          <span className="colour-dot" style={{ background: bgColour }} />
          <span className="row-text"><strong>Background</strong><small>{bgColour}</small></span>
        </button>
        <button className="colour-trigger" onClick={() => setPicker('text')} aria-haspopup="dialog">
          <span className="colour-dot" style={{ background: textColour }} />
          <span className="row-text"><strong>Text</strong><small>{textColour}</small></span>
        </button>
        <button className="chip save-colour" onClick={() => { if (!myPalette.includes(bgColour)) saveMy([bgColour, ...myPalette]) }}>
          <Plus size={15} /> Save colour
        </button>
      </div>
      {picker && (
        <ColourPicker label={picker === 'bg' ? 'Background' : 'Text'}
          value={picker === 'bg' ? bgColour : textColour} recent={recent}
          onChange={picker === 'bg' ? setBgColour : setTextColour} onClose={closePicker} />
      )}
      {myPalette.length > 0 && (
        <>
          <p className="field-label">My palette</p>
          <div className="swatch-row">
            {myPalette.map(c => (
              <button key={c} className={`swatch${bgColour === c ? ' is-active' : ''}`} style={{ background: c }}
                aria-label={`Use ${c}`} title={`${c} — long-press to remove`}
                onClick={() => setBgColour(c)}
                onContextMenu={e => { e.preventDefault(); saveMy(myPalette.filter(x => x !== c)) }} />
            ))}
          </div>
          <p className="hint">Tap to apply as background. Long-press a colour to remove it.</p>
        </>
      )}
    </div>
  )
}

function TextScreen({ ctx, preset }: { ctx: Ctx; preset: Template }) {
  const [text, setText] = useState(preset.text)
  const [style, setStyle] = useState<TextStyle>(preset.style)
  const [font, setFont] = useState(preset.font)
  const [textColour, setTextColour] = useState(PALETTES[preset.palette].text)
  const [bgColour, setBgColour] = useState(PALETTES[preset.palette].bg)
  const [fontSize, setFontSize] = useState(100)
  const [fx, setFx] = useState(preset.fx)
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')
  const [result, setResult] = useState<ConvertResult | null>(null)
  const shown = text || 'Sticker'
  const previewPx = Math.round(44 * (fontSize / 100) * Math.min(1, 9 / Math.max(4, shown.length)))
  const make = async () => {
    setBusy(true); setResult(null)
    try {
      const file = await renderTextPng(shown, style, font, textColour, bgColour, fontSize / 100)
      setPhase('Making…')
      const made = await ctx.convert(file, { motion: preset.motion, target })
      // Primary output: the real template effect, recorded as a seamless
      // 3s WebM loop at Telegram video-sticker size. TGS/WebP/PNG/SVG
      // stay as secondary downloads.
      try {
        setPhase('Recording effect… 3s')
        const recorded = await recordTextFxWebM({
          text: shown, style, fx, fontStack: FONTS[font].stack, fontFamily: FONTS[font].family,
          textColour, bgColour, fontSizeScale: fontSize / 100, size: target === 'emoji' ? 100 : 512,
        })
        made.webmBlob = recorded.blob
        if (!recorded.alphaAttempted) made.webmNote = 'This WebView encoder has no VP9 alpha, so transparency may be lost in the WebM.'
      } catch (e) {
        made.webmNote = e instanceof Error ? e.message : 'Animated WebM could not be recorded here.'
      }
      setResult(made)
      await ctx.saveCreation(shown, 'Text', made.webmBlob || made.tgsBlob,
        made.webmBlob ? 'text-sticker.webm' : 'text-sticker.tgs', made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Could not make it.') }
    finally { setBusy(false); setPhase('') }
  }
  return (
    <SubPage title="Animated text" sub={`${preset.name} template — type it, style it, send it.`} ctx={ctx}
      cta={{ label: busy ? (phase || 'Making…') : 'Make sticker', onClick: () => void make(), busy }}>
      <div className="card pad">
        <div className="text-preview checker">
          <TemplatePreview big text={shown} style={style} fx={fx}
            fontStack={FONTS[font].stack} fontSize={previewPx} bg={bgColour} fg={textColour} />
        </div>
        <input className="text-input" value={text} maxLength={40} placeholder="Your text"
          onChange={e => setText(e.target.value)} aria-label="Sticker text" />
      </div>
      <StyleControls style={style} setStyle={setStyle} font={font} setFont={setFont}
        textColour={textColour} setTextColour={setTextColour} bgColour={bgColour} setBgColour={setBgColour}
        fontSize={fontSize} setFontSize={setFontSize} />
      <div className="card pad">
        <p className="field-label">Effect</p>
        <div className="chip-row fx-row">
          {FX_OPTIONS.map(o => (
            <button key={o.value} className={`chip${fx === o.value ? ' is-active' : ''}`} onClick={() => setFx(o.value)}>{o.label}</button>
          ))}
        </div>
        <p className="hint">The effect is baked into the animated WebM exactly as previewed — 3s seamless loop, Telegram video-sticker size.</p>
        <p className="field-label">Output</p>
        <Segmented columns={2} value={target} onChange={setTarget}
          options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
      </div>
      {result && <ResultCard result={result} base="text-sticker" ctx={ctx} />}
    </SubPage>
  )
}

function StripScreen({ ctx }: { ctx: Ctx }) {
  const [title, setTitle] = useState('HELLO')
  const [style, setStyle] = useState<TextStyle>('pill')
  const [font, setFont] = useState(0)
  const [textColour, setTextColour] = useState(PALETTES[2].text)
  const [bgColour, setBgColour] = useState(PALETTES[2].bg)
  const [fontSize, setFontSize] = useState(100)
  const [fx, setFx] = useState('pop')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')
  const [results, setResults] = useState<Array<{ letter: string; result: ConvertResult }>>([])
  const letters = title.toUpperCase().replace(/\s+/g, '').split('').slice(0, 16)
  const make = async () => {
    if (!letters.length) return
    setBusy(true); setResults([])
    try {
      const made: Array<{ letter: string; result: ConvertResult }> = []
      for (const [index, letter] of letters.entries()) {
        setPhase(`Making ${index + 1}/${letters.length}…`)
        const file = await renderTextPng(letter, style, font, textColour, bgColour, fontSize / 100)
        const result = await ctx.convert(file, { motion: 'pop', target: 'emoji' })
        try {
          setPhase(`Recording ${letter}… ${index + 1}/${letters.length}`)
          const recorded = await recordTextFxWebM({
            text: letter, style, fx, fontStack: FONTS[font].stack, fontFamily: FONTS[font].family,
            textColour, bgColour, fontSizeScale: fontSize / 100, size: 100,
          })
          result.webmBlob = recorded.blob
          if (!recorded.alphaAttempted) result.webmNote = 'No VP9 alpha in this WebView encoder.'
        } catch (e) {
          result.webmNote = e instanceof Error ? e.message : 'Animated WebM could not be recorded here.'
        }
        made.push({ letter, result })
        setResults([...made])
      }
      await ctx.saveCreation(`${title} strip`, 'Emoji strip', made[0]?.result.webmBlob || made[0]?.result.tgsBlob || null,
        made[0]?.result.webmBlob ? 'emoji-strip.webm' : 'emoji-strip.tgs', made[0]?.result.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Could not make the pack.') }
    finally { setBusy(false); setPhase('') }
  }
  return (
    <SubPage title="Emoji strip" sub="One custom emoji per letter." ctx={ctx}
      cta={{ label: busy ? (phase || 'Making pack…') : 'Make emoji pack', onClick: () => void make(), busy, disabled: !letters.length }}>
      <div className="card pad">
        <input className="text-input" value={title} maxLength={32} placeholder="Pack title / letters"
          onChange={e => setTitle(e.target.value)} aria-label="Strip title" />
        <div className="strip-preview">
          {letters.map((l, i) => (
            <span key={i} className={`strip-tile style-${style}`}
              style={{ fontFamily: FONTS[font].stack, fontSize: Math.round(24 * fontSize / 100), ['--tpl' as string]: bgColour, ['--tpl-text' as string]: textColour }}>{l}</span>
          ))}
        </div>
      </div>
      <StyleControls style={style} setStyle={setStyle} font={font} setFont={setFont}
        textColour={textColour} setTextColour={setTextColour} bgColour={bgColour} setBgColour={setBgColour}
        fontSize={fontSize} setFontSize={setFontSize} />
      <div className="card pad">
        <p className="field-label">Effect</p>
        <div className="chip-row fx-row">
          {FX_OPTIONS.filter(o => o.value !== 'type').map(o => (
            <button key={o.value} className={`chip${fx === o.value ? ' is-active' : ''}`} onClick={() => setFx(o.value)}>{o.label}</button>
          ))}
        </div>
        <p className="hint">Each letter is recorded as a real 3s animated WebM emoji (100×100), so a pack takes about 3 seconds per letter. Send them to chat, or download and add via @Stickers (/newemojipack).</p>
      </div>
      {results.map(({ letter, result }, i) => (
        <div key={`${letter}-${i}`} className="strip-result">
          <strong className="strip-letter">{letter}</strong>
          <ResultCard result={result} base={`emoji-${letter.toLowerCase()}`} ctx={ctx} />
        </div>
      ))}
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
              <div className="feed-thumb checker">{c.thumb ? <img src={c.thumb} alt="" /> : <Sparkles size={26} />}</div>
              <strong>{c.title}</strong><small>{c.kind} · {new Date(c.created).toLocaleDateString()}</small>
              <div className="feed-actions">
                {ctx.canSend && c.dataUrl && (
                  <button className="icon-btn" aria-label="Send to chat" disabled={Boolean(ctx.sending)}
                    onClick={() => void fetch(c.dataUrl as string).then(r => r.blob()).then(b => ctx.sendToChat(b, c.filename || 'sticker.webm'))}>
                    <Send size={17} />
                  </button>
                )}
                <button className="icon-btn" aria-label="Download" onClick={() => void downloadCreation(c)}><ArrowDownToLine size={17} /></button>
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
      <button className="card row-card" onClick={() => ctx.go('inventory')}>
        <span className="row-icon tint-blue"><Package size={20} /></span>
        <span className="row-text"><strong>Inventory</strong><small>Your packs & creations, downloads and deletes</small></span>
        <ChevronLeft size={18} className="row-chevron" />
      </button>
      <h2 className="section-title">Settings</h2>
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
      <div className="card pad guide">
        <p><strong>Add downloads to a pack</strong></p>
        <p><strong>Send to chat</strong></p>
        <p>Inside Telegram, results have a Send to chat button — @TgsForgeBot delivers the sticker to your chat with it. Animated text exports as a 3s WebM video sticker with the real template effect.</p>
        <p>Open @Stickers → /newanimated for TGS stickers or /newemojipack for custom emoji → upload the downloaded .tgs → choose an emoji → /publish. Static WebP/PNG packs use /newpack.</p>
        <p><strong>Telegram limits</strong></p>
        <p>TGS: 512×512 canvas, 60 FPS, up to 3s loop, max 64 KB. Static sticker: one side 512px. Static emoji: 100×100.</p>
        <p className="sheet-debug">v4.3.0 · inner {window.innerHeight} · viewport {ctx.tg?.viewportHeight ?? '-'} / stable {ctx.tg?.viewportStableHeight ?? '-'} · safe bottom {ctx.tg?.safeAreaInset?.bottom ?? '-'} · content bottom {ctx.tg?.contentSafeAreaInset?.bottom ?? '-'} · fullscreen {String(ctx.tg?.isFullscreen ?? '-')}</p>
      </div>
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

function ImageScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [motion, setMotion] = useState<Motion>('pop')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [quality, setQuality] = useState('auto')
  const [padding, setPadding] = useState(2)
  const [removeBg, setRemoveBg] = useState(false)
  const [tolerance, setTolerance] = useState(32)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConvertResult | null>(null)
  const [thumbUrl, setThumbUrl] = useState('')
  useEffect(() => {
    if (!file) { setThumbUrl(''); return }
    const u = URL.createObjectURL(file); setThumbUrl(u); return () => URL.revokeObjectURL(u)
  }, [file])
  const make = async () => {
    if (!file) return
    setBusy(true); setResult(null)
    try {
      const made = await ctx.convert(file, { motion, target, quality, padding, removeBackground: removeBg, tolerance })
      setResult(made)
      await ctx.saveCreation(file.name, 'Image sticker', made.tgsBlob, `${fileBaseName(file)}.tgs`, made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Conversion failed.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Image to sticker" sub="PNG, JPG, WebP or GIF (first frame)." ctx={ctx}
      cta={{ label: busy ? 'Making…' : 'Make sticker', onClick: () => void make(), busy, disabled: !file }}>
      <UploadZone accept="image/png,image/jpeg,image/webp,image/gif" label="Choose image" hint="Up to 10 MB" file={file} onFile={setFile} />
      <div className="card pad">
        <p className="field-label">Motion</p>
        <div className="motion-grid">
          {MOTIONS.map(m => (
            <button key={m.value} className={`motion-card${motion === m.value ? ' is-active' : ''}`} onClick={() => setMotion(m.value)}>
              <span className={`motion-thumb motion-${m.value}`}>{thumbUrl ? <img src={thumbUrl} alt="" /> : <Sparkles size={22} />}</span>
              <small>{m.label}</small>
            </button>
          ))}
        </div>
        <p className="field-label">Size</p>
        <Segmented columns={2} value={target} onChange={setTarget} options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <p className="field-label">Tracing quality</p>
        <Segmented columns={4} value={quality} onChange={setQuality}
          options={[{ value: 'auto', label: 'Auto' }, { value: 'detail', label: 'Detail' }, { value: 'balanced', label: 'Balanced' }, { value: 'compact', label: 'Compact' }]} />
        <SliderRow icon={<Shapes size={17} />} tint="blue" label="Padding" value={padding} display={`${padding}%`} min={0} max={10} onChange={setPadding} />
        <div className="switch-row"><span>Remove edge background</span>
          <button role="switch" aria-checked={removeBg} className={`switch${removeBg ? ' is-on' : ''}`} onClick={() => setRemoveBg(!removeBg)}><span /></button>
        </div>
        <SliderRow icon={<Wand2 size={17} />} tint="green" label="Background tolerance" value={tolerance} display={String(tolerance)} min={0} max={80} disabled={!removeBg} onChange={setTolerance} />
      </div>
      {result && file && <ResultCard result={result} base={fileBaseName(file)} ctx={ctx} />}
    </SubPage>
  )
}

function VideoScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [speed, setSpeed] = useState<'0.5' | '1' | '2'>('1')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [start, setStart] = useState(0)
  const [duration, setDuration] = useState(3)
  const [busy, setBusy] = useState(false)
  const [outUrl, setOutUrl] = useState('')
  const [outBlob, setOutBlob] = useState<Blob | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [srcUrl, setSrcUrl] = useState('')
  useEffect(() => {
    if (!file) { setSrcUrl(''); return }
    const u = URL.createObjectURL(file); setSrcUrl(u); return () => URL.revokeObjectURL(u)
  }, [file])
  const make = async () => {
    const video = videoRef.current
    if (!file || !video) return
    if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
      ctx.setNotice('Video export is not supported in this browser/WebView. Try Chrome or Telegram on Android.')
      return
    }
    setBusy(true); setOutBlob(null); setOutUrl('')
    try {
      const px = target === 'emoji' ? 100 : 512
      const canvas = document.createElement('canvas'); canvas.width = px; canvas.height = px
      const c = canvas.getContext('2d')!
      const stream = (canvas as HTMLCanvasElement & { captureStream: (fps: number) => MediaStream }).captureStream(30)
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 600_000 })
      const chunks: Blob[] = []
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      const done = new Promise<Blob>(res => { recorder.onstop = () => res(new Blob(chunks, { type: 'video/webm' })) })
      video.currentTime = start
      video.playbackRate = Number(speed)
      await new Promise<void>(res => { video.onseeked = () => res() })
      recorder.start()
      await video.play()
      const clipMs = Math.min(3000, (duration / Number(speed)) * 1000)
      const t0 = performance.now()
      await new Promise<void>(res => {
        const draw = () => {
          const scale = Math.max(px / video.videoWidth, px / video.videoHeight)
          const w = video.videoWidth * scale, h = video.videoHeight * scale
          c.clearRect(0, 0, px, px); c.drawImage(video, (px - w) / 2, (px - h) / 2, w, h)
          if (performance.now() - t0 < clipMs && !video.ended) requestAnimationFrame(draw)
          else res()
        }
        draw()
      })
      video.pause(); recorder.stop()
      const blob = await done
      setOutBlob(blob); setOutUrl(URL.createObjectURL(blob))
      await ctx.saveCreation(file.name, 'Video sticker', blob, 'video-sticker.webm', null)
      if (blob.size > 256 * 1024) ctx.setNotice(`WebM is ${formatBytes(blob.size)} — Telegram video stickers cap at 256 KB; try a shorter clip.`)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Video export failed.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Video sticker" sub="MP4, MOV, WebM or GIF, up to ~8 MB. Exports a 3s WebM loop." ctx={ctx}
      cta={{ label: busy ? 'Recording…' : 'Make video sticker', onClick: () => void make(), busy, disabled: !file }}>
      <UploadZone accept="video/mp4,video/quicktime,video/webm,image/gif" label="Choose video" hint="Up to ~8 MB" file={file}
        onFile={f => { if (f.size > 8 * 1024 * 1024) ctx.setNotice('That file is over ~8 MB; pick a smaller clip.'); else setFile(f) }} />
      {srcUrl && <div className="card pad"><video ref={videoRef} src={srcUrl} className="video-preview" muted loop playsInline controls /></div>}
      <div className="card pad">
        <p className="field-label">Speed</p>
        <Segmented columns={3} value={speed} onChange={setSpeed} options={[{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} />
        <p className="field-label">Size</p>
        <Segmented columns={2} value={target} onChange={setTarget} options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <SliderRow icon={<Film size={17} />} tint="pink" label="Clip start" value={start} display={`${start}s`} min={0} max={30} onChange={setStart} />
        <SliderRow icon={<Play size={17} />} tint="violet" label="Duration" value={duration} display={`${duration}s`} min={1} max={3} onChange={setDuration} />
        <p className="hint">Crop: fill (centre-cropped to square). GIFs play as video where the browser supports it.</p>
      </div>
      {outUrl && (
        <div className="card result-card">
          <div className="result-stage checker"><video src={outUrl} className="video-preview" autoPlay loop muted playsInline /></div>
          <p className="result-meta">WebM ready · {outBlob ? formatBytes(outBlob.size) : ''}</p>
          {ctx.canSend ? (
            <div className="send-row">
              <button className="dl is-primary send-main" disabled={!outBlob || Boolean(ctx.sending)} onClick={() => void ctx.sendToChat(outBlob, 'video-sticker.webm')}>
                {ctx.sending ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} {ctx.sending ? 'Sending…' : 'Send to chat'}
              </button>
              <button className="dl dl-icon" aria-label="Download WebM" disabled={!outBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(outBlob, 'video-sticker.webm', 'video/webm')}><ArrowDownToLine size={18} /></button>
            </div>
          ) : (
            <div className="download-row">
              <button className="dl is-primary" disabled={!outBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(outBlob, 'video-sticker.webm', 'video/webm')}><ArrowDownToLine size={17} /> Download WebM</button>
            </div>
          )}
        </div>
      )}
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

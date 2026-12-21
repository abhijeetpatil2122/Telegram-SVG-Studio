import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, ChevronLeft, Clapperboard, Eraser, FileImage, Film, Home,
  ImagePlus, LayoutGrid, LoaderCircle, Paintbrush, Play, Plus, Shapes, Sparkles,
  Trash2, Type, Undo2, User, Wand2,
} from 'lucide-react'
import { Segmented } from './components/Segmented'
import { SliderRow } from './components/SliderRow'
import { TgsPreview } from './components/TgsPreview'
import { HeroAnimation } from './components/HeroAnimation'
import { prepareArtwork, renderStaticExport, type ArtworkTarget } from './lib/image'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from './lib/telegram'
import { fileBaseName, formatBytes } from './lib/format'

/* StickerForge v4 — Feed / Create / Profile dock only. No Telegram
   MainButton/SecondaryButton anywhere; every action is in-app. Heading
   style kept: small thin centred sticky name, solid top zone, blur fade. */

type Screen = 'feed' | 'create' | 'profile' | 'templates' | 'text' | 'strip'
  | 'svgtools' | 'image' | 'video' | 'tosvg' | 'studio'
type Tab = 'feed' | 'create' | 'profile'
type Motion = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float' | 'pop' | 'spin'
type ThemeName = 'telegram' | 'sheet' | 'arcade'
type Creation = { id: string; title: string; kind: string; created: number; thumb?: string; filename?: string; dataUrl?: string }
type ConvertResult = { svg: string; tgsBlob: Blob | null; webpBlob: Blob | null; pngBlob: Blob | null; tgsBytes: number; paths: number; profile: string; note: string }

const FONTS = [
  { name: 'Rounded', stack: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' },
  { name: 'Bold', stack: 'system-ui, sans-serif' },
  { name: 'Serif', stack: 'Georgia, "Times New Roman", serif' },
  { name: 'Mono', stack: 'ui-monospace, "SF Mono", Menlo, monospace' },
  { name: 'Condensed', stack: '"Arial Narrow", system-ui, sans-serif' },
  { name: 'Display', stack: 'Impact, "Arial Black", sans-serif' },
  { name: 'Hand', stack: '"Segoe Print", "Bradley Hand", cursive' },
  { name: 'Grotesk', stack: '"Helvetica Neue", Arial, sans-serif' },
]
const COLOURS = [
  { name: 'Theme', value: '#2f7bff' }, { name: 'Pink', value: '#ff5c9e' },
  { name: 'Amber', value: '#f5a623' }, { name: 'Green', value: '#2fbf71' },
  { name: 'Blue', value: '#2f7bff' }, { name: 'Violet', value: '#8b5cf6' },
]
const MOTIONS: Array<{ value: Motion; label: string }> = [
  { value: 'pop', label: 'Pop' }, { value: 'wiggle', label: 'Wobble' },
  { value: 'float', label: 'Float' }, { value: 'spin', label: 'Spin' },
  { value: 'pulse', label: 'Pulse' }, { value: 'still', label: 'Still' },
]
type Template = { id: string; text: string; style: 'ribbon' | 'bold' | 'pill'; font: number; colour: number; motion: Motion }
const TEMPLATES: Template[] = [
  { id: 't1', text: 'WOW!', style: 'ribbon', font: 0, colour: 1, motion: 'pop' },
  { id: 't2', text: 'hello', style: 'pill', font: 6, colour: 3, motion: 'float' },
  { id: 't3', text: 'BOOM', style: 'bold', font: 5, colour: 2, motion: 'pulse' },
  { id: 't4', text: 'thanks!', style: 'pill', font: 0, colour: 4, motion: 'wiggle' },
  { id: 't5', text: 'YES', style: 'ribbon', font: 1, colour: 3, motion: 'pop' },
  { id: 't6', text: 'nope', style: 'bold', font: 3, colour: 5, motion: 'wiggle' },
  { id: 't7', text: 'love it', style: 'pill', font: 6, colour: 1, motion: 'pulse' },
  { id: 't8', text: "LET'S GO", style: 'ribbon', font: 4, colour: 4, motion: 'float' },
  { id: 't9', text: 'oops', style: 'bold', font: 2, colour: 2, motion: 'wiggle' },
  { id: 't10', text: 'cool', style: 'pill', font: 7, colour: 5, motion: 'spin' },
  { id: 't11', text: 'HAHA', style: 'ribbon', font: 5, colour: 1, motion: 'pulse' },
  { id: 't12', text: 'bye!', style: 'pill', font: 0, colour: 2, motion: 'float' },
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

async function renderTextPng(text: string, style: Template['style'], fontIdx: number, colour: string): Promise<File> {
  const size = 1024
  const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')!
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []; let line = ''
  for (const w of words) { if ((line + ' ' + w).trim().length > 10 && line) { lines.push(line); line = w } else line = (line + ' ' + w).trim() }
  if (line) lines.push(line)
  const shown = lines.length ? lines : ['Sticker']
  let fontSize = 300
  const setFont = () => { ctx.font = `800 ${fontSize}px ${FONTS[fontIdx].stack}` }
  setFont()
  while (fontSize > 60 && Math.max(...shown.map(l => ctx.measureText(l).width)) > size * 0.78) { fontSize -= 12; setFont() }
  const lineH = fontSize * 1.12, blockH = lineH * shown.length
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  if (style === 'pill') {
    const w = Math.max(...shown.map(l => ctx.measureText(l).width)) + fontSize * 0.9
    const h = blockH + fontSize * 0.55
    ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect((size - w) / 2, (size - h) / 2, w, h, h / 2); ctx.fill()
    ctx.fillStyle = '#ffffff'
  } else if (style === 'ribbon') {
    ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(-0.06)
    const w = size * 0.92, h = blockH + fontSize * 0.5
    ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 36); ctx.fill()
    ctx.fillStyle = '#ffffff'
    shown.forEach((l, i) => ctx.fillText(l, 0, -blockH / 2 + lineH * (i + 0.5)))
    ctx.restore()
  } else {
    ctx.fillStyle = colour; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = fontSize * 0.14; ctx.lineJoin = 'round'
  }
  if (style !== 'ribbon') shown.forEach((l, i) => {
    const y = size / 2 - blockH / 2 + lineH * (i + 0.5)
    if (style === 'bold') ctx.strokeText(l, size / 2, y)
    ctx.fillText(l, size / 2, y)
  })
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
}

export default function App() {
  const tg = useMemo(() => getTelegramWebApp(), [])
  const insideTelegram = isInsideTelegram(tg)
  const [tab, setTab] = useState<Tab>('create')
  const [screen, setScreen] = useState<Screen>('create')
  const [theme, setTheme] = useState<ThemeName>(() => (window.localStorage.getItem('sf-theme') as ThemeName) || 'telegram')
  const [creations, setCreations] = useState<Creation[]>(loadCreations)
  const [notice, setNotice] = useState('')
  const [downloading, setDownloading] = useState('')
  const [textPreset, setTextPreset] = useState<Template>(TEMPLATES[0])

  useEffect(() => {
    try { tg?.MainButton?.hide(); tg?.SecondaryButton?.hide() } catch { /* optional */ }
    applyTelegramTheme(tg)
  }, [tg])
  useEffect(() => { document.documentElement.dataset.sfTheme = theme; window.localStorage.setItem('sf-theme', theme) }, [theme])
  useEffect(() => { try { window.localStorage.setItem('sf-creations', JSON.stringify(creations.slice(0, 60))) } catch { /* quota */ } }, [creations])

  const go = useCallback((next: Screen) => {
    haptic(tg, 'selection'); setScreen(next)
    if (next === 'feed' || next === 'create' || next === 'profile') setTab(next)
    setNotice('')
  }, [tg])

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

  const ctx: Ctx = { tg, go, download, downloading, setNotice, saveCreation, convert, creations, setCreations, theme, setTheme, openTemplate: t => { setTextPreset(t); go('text') } }

  return (
    <main className="app-shell">
      <header className="app-header"><div className="header-title"><strong>StickerForge</strong></div></header>
      <div className="views"><div className="view">
        {screen === 'feed' && <FeedScreen ctx={ctx} />}
        {screen === 'create' && <CreateScreen ctx={ctx} />}
        {screen === 'profile' && <ProfileScreen ctx={ctx} />}
        {screen === 'templates' && <TemplatesScreen ctx={ctx} />}
        {screen === 'text' && <TextScreen key={textPreset.id} ctx={ctx} preset={textPreset} />}
        {screen === 'strip' && <StripScreen ctx={ctx} />}
        {screen === 'svgtools' && <SvgToolsScreen ctx={ctx} />}
        {screen === 'image' && <ImageScreen ctx={ctx} />}
        {screen === 'video' && <VideoScreen ctx={ctx} />}
        {screen === 'tosvg' && <ToSvgScreen ctx={ctx} />}
        {screen === 'studio' && <StudioScreen ctx={ctx} />}
        {notice && <p className="notice" role="status">{notice}</p>}
      </div></div>
      <nav className="tab-bar" aria-label="Main">
        {([['feed', Home, 'Feed'], ['create', Sparkles, 'Create'], ['profile', User, 'Profile']] as const).map(([value, Icon, label]) => (
          <button key={value} className={tab === value ? 'is-active' : ''} onClick={() => go(value)} aria-current={tab === value ? 'page' : undefined}>
            <Icon size={21} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </main>
  )
}

function SubPage({ title, sub, ctx, children, cta }: { title: string; sub?: string; ctx: Ctx; children: React.ReactNode; cta?: { label: string; onClick: () => void; disabled?: boolean; busy?: boolean } }) {
  return (
    <section className="page">
      <div className="page-head">
        <button className="back-btn" aria-label="Back" onClick={() => ctx.go('create')}><ChevronLeft size={22} /></button>
        <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      </div>
      {children}
      {cta && <button className="cta-float" disabled={cta.disabled || cta.busy} onClick={cta.onClick}>{cta.busy ? <LoaderCircle className="spin" size={19} /> : <Wand2 size={19} />} {cta.label}</button>}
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
  useEffect(() => {
    if (!result.tgsBlob) { setTgsUrl(''); return }
    const u = URL.createObjectURL(result.tgsBlob); setTgsUrl(u); return () => URL.revokeObjectURL(u)
  }, [result.tgsBlob])
  useEffect(() => {
    if (!result.pngBlob) { setPngUrl(''); return }
    const u = URL.createObjectURL(result.pngBlob); setPngUrl(u); return () => URL.revokeObjectURL(u)
  }, [result.pngBlob])
  const svgBlob = result.svg ? new Blob([result.svg], { type: 'image/svg+xml' }) : null
  return (
    <div className="card result-card">
      <div className="result-stage checker">
        {tgsUrl ? <TgsPreview src={tgsUrl} /> : pngUrl ? <img src={pngUrl} alt="Result" /> : <p>No preview</p>}
      </div>
      <p className="result-meta">{result.tgsBlob ? `TGS ready · ${formatBytes(result.tgsBytes)} · ${result.paths} paths · ${result.profile}` : 'Static export ready'}{result.note ? ` · ${result.note}` : ''}</p>
      <div className="download-row">
        <button className="dl is-primary" disabled={!result.tgsBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(result.tgsBlob, `${base}.tgs`, 'application/x-tgsticker')}><ArrowDownToLine size={17} /> TGS</button>
        <button className="dl" disabled={!result.webpBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(result.webpBlob, `${base}.webp`, 'image/webp')}>WebP</button>
        <button className="dl" disabled={!result.pngBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(result.pngBlob, `${base}.png`, 'image/png')}>PNG</button>
        <button className="dl" disabled={!svgBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(svgBlob, `${base}.svg`, 'image/svg+xml')}>SVG</button>
      </div>
    </div>
  )
}

function TemplateCard({ template, onClick }: { template: Template; onClick: () => void }) {
  return (
    <button className="template-card" onClick={onClick}>
      <span className={`template-preview style-${template.style} motion-${template.motion}`}
        style={{ fontFamily: FONTS[template.font].stack, ['--tpl' as string]: COLOURS[template.colour].value }}>{template.text}</span>
      <span className="template-meta">{template.style} · {MOTIONS.find(m => m.value === template.motion)?.label}</span>
    </button>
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
        {TEMPLATES.slice(0, 6).map(t => <TemplateCard key={t.id} template={t} onClick={() => ctx.openTemplate(t)} />)}
        <button className="template-card all-card" onClick={() => ctx.go('templates')}>
          <LayoutGrid size={26} /><strong>All templates</strong><span className="template-meta">{TEMPLATES.length} styles</span>
        </button>
      </div>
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
      <h2 className="section-title">Studio</h2>
      <button className="card row-card" onClick={() => ctx.go('studio')}>
        <span className="row-icon tint-pink"><Clapperboard size={20} /></span>
        <span className="row-text"><strong>Animation studio</strong><small>Draw frames, export WebM</small></span>
        <ChevronLeft size={18} className="row-chevron" />
      </button>
    </section>
  )
}

function TemplatesScreen({ ctx }: { ctx: Ctx }) {
  return (
    <SubPage title="Templates" sub="Tap one to open it in the text editor." ctx={ctx}>
      <div className="template-grid">
        {TEMPLATES.map(t => <TemplateCard key={t.id} template={t} onClick={() => ctx.openTemplate(t)} />)}
      </div>
    </SubPage>
  )
}

function StyleControls({ style, setStyle, font, setFont, colour, setColour }: {
  style: Template['style']; setStyle: (s: Template['style']) => void
  font: number; setFont: (n: number) => void; colour: number; setColour: (n: number) => void
}) {
  return (
    <>
      <div className="card pad">
        <p className="field-label">Style</p>
        <Segmented columns={3} value={style} onChange={setStyle}
          options={[{ value: 'ribbon', label: 'Ribbon' }, { value: 'bold', label: 'Bold' }, { value: 'pill', label: 'Pill' }]} />
        <p className="field-label">Font</p>
        <div className="chip-row">
          {FONTS.map((f, i) => <button key={f.name} className={`chip${font === i ? ' is-active' : ''}`} style={{ fontFamily: f.stack }} onClick={() => setFont(i)}>{f.name}</button>)}
        </div>
        <p className="field-label">Colour</p>
        <div className="swatch-row">
          {COLOURS.map((c, i) => (
            <button key={c.name} className={`swatch${colour === i ? ' is-active' : ''}`} aria-label={c.name} title={c.name}
              style={{ background: c.value }} onClick={() => setColour(i)} />
          ))}
        </div>
      </div>
    </>
  )
}

function TextScreen({ ctx, preset }: { ctx: Ctx; preset: Template }) {
  const [text, setText] = useState(preset.text)
  const [style, setStyle] = useState<Template['style']>(preset.style)
  const [font, setFont] = useState(preset.font)
  const [colour, setColour] = useState(preset.colour)
  const [motion, setMotion] = useState<Motion>(preset.motion)
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConvertResult | null>(null)
  const make = async () => {
    setBusy(true); setResult(null)
    try {
      const file = await renderTextPng(text || 'Sticker', style, font, COLOURS[colour].value)
      const made = await ctx.convert(file, { motion, target })
      setResult(made)
      await ctx.saveCreation(text || 'Text sticker', 'Text', made.tgsBlob, 'text-sticker.tgs', made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Could not make it.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Animated text" sub="Type it, style it, send it." ctx={ctx}
      cta={{ label: busy ? 'Making…' : 'Make sticker', onClick: () => void make(), busy }}>
      <div className="card pad">
        <div className="text-preview checker">
          <span className={`template-preview big style-${style} motion-${motion}`}
            style={{ fontFamily: FONTS[font].stack, ['--tpl' as string]: COLOURS[colour].value }}>{text || 'Sticker'}</span>
        </div>
        <input className="text-input" value={text} maxLength={40} placeholder="Your text"
          onChange={e => setText(e.target.value)} aria-label="Sticker text" />
      </div>
      <StyleControls style={style} setStyle={setStyle} font={font} setFont={setFont} colour={colour} setColour={setColour} />
      <div className="card pad">
        <p className="field-label">Motion</p>
        <Segmented columns={3} value={motion} onChange={setMotion} options={MOTIONS} />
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
  const [style, setStyle] = useState<Template['style']>('pill')
  const [font, setFont] = useState(0)
  const [colour, setColour] = useState(1)
  const [motion, setMotion] = useState<Motion>('pop')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Array<{ letter: string; result: ConvertResult }>>([])
  const letters = title.toUpperCase().replace(/\s+/g, '').split('').slice(0, 16)
  const make = async () => {
    if (!letters.length) return
    setBusy(true); setResults([])
    try {
      const made: Array<{ letter: string; result: ConvertResult }> = []
      for (const letter of letters) {
        const file = await renderTextPng(letter, style, font, COLOURS[colour].value)
        made.push({ letter, result: await ctx.convert(file, { motion, target: 'emoji' }) })
        setResults([...made])
      }
      await ctx.saveCreation(`${title} strip`, 'Emoji strip', made[0]?.result.tgsBlob || null, 'emoji-strip.tgs', made[0]?.result.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Could not make the pack.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Emoji strip" sub="One custom emoji per letter." ctx={ctx}
      cta={{ label: busy ? 'Making pack…' : 'Make emoji pack', onClick: () => void make(), busy, disabled: !letters.length }}>
      <div className="card pad">
        <input className="text-input" value={title} maxLength={32} placeholder="Pack title / letters"
          onChange={e => setTitle(e.target.value)} aria-label="Strip title" />
        <div className="strip-preview">
          {letters.map((l, i) => (
            <span key={i} className={`strip-tile style-${style}`}
              style={{ fontFamily: FONTS[font].stack, ['--tpl' as string]: COLOURS[colour].value }}>{l}</span>
          ))}
        </div>
      </div>
      <StyleControls style={style} setStyle={setStyle} font={font} setFont={setFont} colour={colour} setColour={setColour} />
      <div className="card pad">
        <p className="field-label">Motion</p>
        <Segmented columns={3} value={motion} onChange={setMotion} options={MOTIONS} />
        <p className="hint">Download each letter, then add them as a custom emoji pack via @Stickers (/newemojipack). Guide is in Profile.</p>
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

function FeedScreen({ ctx }: { ctx: Ctx }) {
  return (
    <section className="page">
      <h1>Feed</h1>
      <p className="page-sub">Everything you make lands here.</p>
      {!ctx.creations.length ? (
        <div className="card empty">
          <Sparkles size={34} />
          <strong>Nothing here yet</strong>
          <p>Make a sticker or emoji and it will show up in your feed.</p>
          <button className="cta-inline" onClick={() => ctx.go('create')}>Start creating</button>
        </div>
      ) : (
        <div className="feed-grid">
          {ctx.creations.map(c => (
            <div key={c.id} className="card feed-card">
              <div className="feed-thumb checker">{c.thumb ? <img src={c.thumb} alt="" /> : <Sparkles size={26} />}</div>
              <strong>{c.title}</strong><small>{c.kind} · {new Date(c.created).toLocaleDateString()}</small>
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
  const downloadCreation = async (c: Creation) => {
    if (!c.dataUrl) { ctx.setNotice('This creation was too large to keep locally; remake it to download again.'); return }
    const blob = await (await fetch(c.dataUrl)).blob()
    const type = c.filename?.endsWith('.webm') ? 'video/webm' : c.filename?.endsWith('.svg') ? 'image/svg+xml' : 'application/x-tgsticker'
    await ctx.download(blob, c.filename || 'sticker.tgs', type)
  }
  return (
    <section className="page">
      <h1>Profile</h1>
      <div className="card row-card static">
        <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
        <span className="row-text"><strong>{name}</strong><small>{user?.username ? `@${user.username}` : 'Open inside Telegram for your account'}</small></span>
      </div>
      <h2 className="section-title">Packs & creations</h2>
      {!ctx.creations.length ? <div className="card pad"><p className="hint">No creations yet. They will be saved here with downloads.</p></div> : (
        <div className="card list">
          {ctx.creations.map(c => (
            <div key={c.id} className="list-item">
              <span className="list-thumb checker">{c.thumb ? <img src={c.thumb} alt="" /> : <Sparkles size={18} />}</span>
              <span className="row-text"><strong>{c.title}</strong><small>{c.kind} · {new Date(c.created).toLocaleDateString()}</small></span>
              <button className="icon-btn" aria-label="Download" onClick={() => void downloadCreation(c)}><ArrowDownToLine size={18} /></button>
              <button className="icon-btn danger" aria-label="Delete" onClick={() => ctx.setCreations(prev => prev.filter(x => x.id !== c.id))}><Trash2 size={18} /></button>
            </div>
          ))}
        </div>
      )}
      <h2 className="section-title">Settings</h2>
      <div className="card pad">
        <p className="field-label">Theme</p>
        <Segmented columns={3} value={ctx.theme} onChange={ctx.setTheme}
          options={[{ value: 'telegram', label: 'Telegram' }, { value: 'sheet', label: 'Sheet' }, { value: 'arcade', label: 'Arcade' }]} />
      </div>
      <h2 className="section-title">Guide</h2>
      <div className="card pad guide">
        <p><strong>Add downloads to a pack</strong></p>
        <p>Open @Stickers → /newanimated for TGS stickers or /newemojipack for custom emoji → upload the downloaded .tgs → choose an emoji → /publish. Static WebP/PNG packs use /newpack.</p>
        <p><strong>Telegram limits</strong></p>
        <p>TGS: 512×512 canvas, 60 FPS, up to 3s loop, max 64 KB. Static sticker: one side 512px. Static emoji: 100×100.</p>
        <p className="sheet-debug">v4.0.0 · inner {window.innerHeight} · viewport {ctx.tg?.viewportHeight ?? '-'} / stable {ctx.tg?.viewportStableHeight ?? '-'} · safe bottom {ctx.tg?.safeAreaInset?.bottom ?? '-'} · content bottom {ctx.tg?.contentSafeAreaInset?.bottom ?? '-'} · fullscreen {String(ctx.tg?.isFullscreen ?? '-')}</p>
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
            <label className="switch-row"><span>Transparent background</span>
              <button role="switch" aria-checked={transparent} className={`switch${transparent ? ' is-on' : ''}`} onClick={() => setTransparent(!transparent)}><span /></button>
            </label>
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
        <label className="switch-row"><span>Remove edge background</span>
          <button role="switch" aria-checked={removeBg} className={`switch${removeBg ? ' is-on' : ''}`} onClick={() => setRemoveBg(!removeBg)}><span /></button>
        </label>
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
          <div className="download-row">
            <button className="dl is-primary" disabled={!outBlob || Boolean(ctx.downloading)} onClick={() => void ctx.download(outBlob, 'video-sticker.webm', 'video/webm')}><ArrowDownToLine size={17} /> WebM</button>
          </div>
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

function StudioScreen({ ctx }: { ctx: Ctx }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [frames, setFrames] = useState<string[]>([])
  const [colour, setColour] = useState('#2f7bff')
  const [brush, setBrush] = useState(10)
  const [eraser, setEraser] = useState(false)
  const [onion, setOnion] = useState(true)
  const [fps, setFps] = useState(8)
  const [playing, setPlaying] = useState(false)
  const [playIdx, setPlayIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const history = useRef<string[]>([])
  const size = 512
  const snapshot = () => canvasRef.current?.toDataURL('image/png') || ''
  const restore = (dataUrl: string) => {
    const canvas = canvasRef.current; if (!canvas) return
    const c = canvas.getContext('2d')!; c.clearRect(0, 0, size, size)
    if (!dataUrl) return
    const img = new Image(); img.onload = () => c.drawImage(img, 0, 0); img.src = dataUrl
  }
  useEffect(() => {
    if (!playing || !frames.length) return
    const id = window.setInterval(() => setPlayIdx(i => (i + 1) % frames.length), 1000 / fps)
    return () => window.clearInterval(id)
  }, [playing, frames, fps])
  const pos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left) * size / rect.width, y: (e.clientY - rect.top) * size / rect.height }
  }
  const exportWebm = async () => {
    if (!frames.length) return
    if (typeof MediaRecorder === 'undefined') { ctx.setNotice('WebM export is not supported in this browser/WebView.'); return }
    setBusy(true)
    try {
      const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size
      const c = canvas.getContext('2d')!
      const stream = (canvas as HTMLCanvasElement & { captureStream: (fps: number) => MediaStream }).captureStream(fps)
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
      const recorder = new MediaRecorder(stream, { mimeType: mime })
      const chunks: Blob[] = []
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      const done = new Promise<Blob>(res => { recorder.onstop = () => res(new Blob(chunks, { type: 'video/webm' })) })
      recorder.start()
      const loops = Math.max(1, Math.round(3 * fps / frames.length))
      for (let loop = 0; loop < loops; loop++) {
        for (const frame of frames) {
          await new Promise<void>(res => {
            const img = new Image()
            img.onload = () => { c.clearRect(0, 0, size, size); c.drawImage(img, 0, 0); res() }
            img.src = frame
          })
          await new Promise(r => setTimeout(r, 1000 / fps))
        }
      }
      recorder.stop()
      const blob = await done
      await ctx.saveCreation('Studio animation', 'Animation studio', blob, 'animation.webm', null)
      await ctx.download(blob, 'animation.webm', 'video/webm')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Export failed.') }
    finally { setBusy(false) }
  }
  return (
    <SubPage title="Animation studio" sub="Draw frames, play them back, export WebM." ctx={ctx}
      cta={{ label: busy ? 'Exporting…' : 'Export WebM', onClick: () => void exportWebm(), busy, disabled: !frames.length }}>
      <div className="card pad">
        <div className="studio-stage checker">
          {onion && frames.length > 0 && !playing && <img className="onion" src={frames[frames.length - 1]} alt="" />}
          {playing && frames.length > 0
            ? <img className="studio-play" src={frames[playIdx % frames.length]} alt="" />
            : <canvas ref={canvasRef} width={size} height={size} className="studio-canvas"
                onPointerDown={e => { history.current.push(snapshot()); drawing.current = true; last.current = pos(e); (e.target as HTMLElement).setPointerCapture(e.pointerId) }}
                onPointerMove={e => {
                  if (!drawing.current || !last.current) return
                  const c = canvasRef.current!.getContext('2d')!
                  const p = pos(e)
                  c.strokeStyle = colour; c.lineWidth = brush; c.lineCap = 'round'; c.lineJoin = 'round'
                  c.globalCompositeOperation = eraser ? 'destination-out' : 'source-over'
                  c.beginPath(); c.moveTo(last.current.x, last.current.y); c.lineTo(p.x, p.y); c.stroke()
                  last.current = p
                }}
                onPointerUp={() => { drawing.current = false; last.current = null }} />}
        </div>
        <div className="swatch-row">
          {['#2f7bff', '#ff5c9e', '#f5a623', '#2fbf71', '#8b5cf6', '#111111', '#ffffff'].map(c => (
            <button key={c} className={`swatch${colour === c && !eraser ? ' is-active' : ''}`} style={{ background: c }} aria-label={c}
              onClick={() => { setColour(c); setEraser(false) }} />
          ))}
          <button className={`chip${eraser ? ' is-active' : ''}`} onClick={() => setEraser(!eraser)}><Eraser size={15} /> Eraser</button>
        </div>
        <SliderRow icon={<Paintbrush size={17} />} tint="pink" label="Brush size" value={brush} display={`${brush}px`} min={2} max={48} onChange={setBrush} />
        <div className="tool-row">
          <button className="chip" onClick={() => { const prev = history.current.pop(); if (prev !== undefined) restore(prev) }}><Undo2 size={15} /> Undo</button>
          <button className="chip" onClick={() => { history.current.push(snapshot()); restore('') }}>Clear</button>
          <button className="chip" onClick={() => { setFrames(f => [...f, snapshot()]); restore('') }}><Plus size={15} /> Add frame</button>
          <button className="chip" disabled={!frames.length} onClick={() => setPlaying(!playing)}><Play size={15} /> {playing ? 'Stop' : 'Play'}</button>
        </div>
        <label className="switch-row"><span>Onion skin</span>
          <button role="switch" aria-checked={onion} className={`switch${onion ? ' is-on' : ''}`} onClick={() => setOnion(!onion)}><span /></button>
        </label>
        <SliderRow icon={<Play size={17} />} tint="violet" label="FPS" value={fps} display={String(fps)} min={2} max={24} onChange={setFps} />
      </div>
      {frames.length > 0 && (
        <div className="card pad">
          <p className="field-label">Frames ({frames.length})</p>
          <div className="frames-row">
            {frames.map((f, i) => (
              <span key={i} className="frame-thumb checker">
                <img src={f} alt={`Frame ${i + 1}`} onClick={() => restore(f)} />
                <span className="frame-actions">
                  <button aria-label="Duplicate frame" onClick={() => setFrames(prev => [...prev.slice(0, i + 1), f, ...prev.slice(i + 1)])}><Plus size={13} /></button>
                  <button aria-label="Delete frame" onClick={() => setFrames(prev => prev.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                </span>
              </span>
            ))}
          </div>
          <button className="cta-inline" onClick={() => {
            frames.forEach((f, i) => {
              const a = document.createElement('a'); a.href = f; a.download = `frame-${i + 1}.png`
              document.body.appendChild(a); a.click(); a.remove()
            })
          }}>Download frames PNG</button>
        </div>
      )}
    </SubPage>
  )
}

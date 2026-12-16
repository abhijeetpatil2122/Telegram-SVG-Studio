import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, BadgeCheck, Check, ChevronRight, Eraser, Eye, FileCode2,
  FileImage, Gauge, ImagePlus, Info, LoaderCircle, Maximize2, RefreshCw,
  Smile, Sparkles, Sticker, TriangleAlert, WandSparkles, X,
} from 'lucide-react'
import {
  isSvgDocument, prepareArtwork, renderStaticExport, sampleArtworkFile,
  type ArtworkTarget, type PreparedArtwork,
} from './image'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from './telegram'

type Quality = 'auto' | 'detail' | 'balanced' | 'compact'
type Motion = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float'
type PreviewFormat = 'tgs' | 'webp' | 'png' | 'svg'
type PreviewBackground = 'checker' | 'dark' | 'light' | 'chat'
type View = 'create' | 'preview'

type ConversionResult = {
  svg: string
  tgsBlob: Blob | null
  webpBlob: Blob | null
  pngBlob: Blob | null
  tgsBytes: number
  paths: number
  vertices: number
  profile: string
  tgsError: string
  staticWidth: number
  staticHeight: number
  hasTransparency: boolean
  backgroundRemoved: boolean
  trimmed: boolean
  attempts: number
  engine: string
  paletteCoverage: number
}

const qualityOptions: Array<{ value: Quality; label: string; hint: string }> = [
  { value: 'auto', label: 'Auto', hint: 'Best fit' },
  { value: 'detail', label: 'Detail', hint: 'Sharpest' },
  { value: 'balanced', label: 'Balanced', hint: 'Cleaner' },
  { value: 'compact', label: 'Compact', hint: 'Smallest' },
]
const motionOptions: Array<{ value: Motion; label: string }> = [
  { value: 'still', label: 'Still' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'wiggle', label: 'Wiggle' },
  { value: 'float', label: 'Float' },
]

function bytes(value: number): string {
  if (!value) return '—'
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`
}

function fileBaseName(file: File): string {
  return (file.name.replace(/\.[^.]+$/, '') || 'telegram-sticker')
    .replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 60) || 'telegram-sticker'
}

function useObjectUrl(blob: Blob | null): string {
  const url = useMemo(() => blob ? URL.createObjectURL(blob) : '', [blob])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

function TgsPreview({ src }: { src: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    // @ts-expect-error The package exposes its TGS web component through this ESM file.
    import('@lottiefiles/lottie-player/dist/tgs-player.esm.js')
      .then(() => { if (active) setReady(true) })
      .catch(() => { if (active) setError('The TGS preview renderer could not be loaded.') })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const host = mount.current
    if (!host || !ready || !src) return
    setError('')
    const player = document.createElement('tgs-player') as HTMLElement
    player.setAttribute('src', src)
    player.setAttribute('autoplay', '')
    player.setAttribute('loop', '')
    player.setAttribute('mode', 'normal')
    player.setAttribute('strict', '')
    player.style.display = 'block'
    player.style.width = '100%'
    player.style.height = '100%'
    const onError = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      setError(Array.isArray(detail) && detail.length ? detail.join(' · ') : 'The TGS preview could not be rendered.')
    }
    player.addEventListener('error', onError)
    host.replaceChildren(player)
    return () => {
      player.removeEventListener('error', onError)
      host.replaceChildren()
    }
  }, [src, ready])
  return (
    <div className="tgs-preview-wrap">
      <div className="tgs-player-mount" ref={mount} />
      {!ready && !error && <div className="preview-loading">Loading TGS preview…</div>}
      {error && <div className="preview-warning">{error}</div>}
    </div>
  )
}

/** Segmented control with a sliding indicator, like Telegram's own pickers. */
function Segmented<T extends string>({
  options, value, onChange, columns,
}: {
  options: Array<{ value: T; label: string; hint?: string }>
  value: T
  onChange: (value: T) => void
  columns: number
}) {
  const index = Math.max(0, options.findIndex(option => option.value === value))
  const rows = Math.ceil(options.length / columns)
  const column = index % columns
  const row = Math.floor(index / columns)
  return (
    <div
      className="segmented"
      role="radiogroup"
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
    >
      <span
        className="segmented-indicator"
        style={{
          width: `calc((100% - 10px) / ${columns})`,
          height: `calc((100% - 10px) / ${rows})`,
          transform: `translate(${column * 100}%, ${row * 100}%)`,
        }}
      />
      {options.map(option => (
        <button
          key={option.value}
          role="radio"
          aria-checked={value === option.value}
          className={value === option.value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
        >
          <strong>{option.label}</strong>
          {option.hint && <small>{option.hint}</small>}
        </button>
      ))}
    </div>
  )
}

/** Thin Telegram-style slider with a filled track and live value. */
function SliderRow({
  icon, label, value, display, min, max, disabled, onChange,
}: {
  icon: React.ReactNode
  label: string
  value: number
  display: string
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number) => void
}) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className={`list-row slider-row${disabled ? ' is-disabled' : ''}`}>
      <span className="row-icon">{icon}</span>
      <div className="row-main">
        <div className="row-head">
          <strong>{label}</strong>
          <span className="row-value">{display}</span>
        </div>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          style={{ '--fill': `${fill}%` } as React.CSSProperties}
          onChange={event => onChange(Number(event.target.value))}
        />
      </div>
    </div>
  )
}

export default function App() {
  const tg = getTelegramWebApp()
  const insideTelegram = isInsideTelegram(tg)
  const picker = useRef<HTMLInputElement>(null)
  const mainActionRef = useRef<() => void>(() => undefined)

  const [view, setView] = useState<View>('create')
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [quality, setQuality] = useState<Quality>('auto')
  const [motion, setMotion] = useState<Motion>('still')
  const [padding, setPadding] = useState(4)
  const [removeBackground, setRemoveBackground] = useState(true)
  const [tolerance, setTolerance] = useState(34)
  const [result, setResult] = useState<ConversionResult | null>(null)
  const [previewFormat, setPreviewFormat] = useState<PreviewFormat>('tgs')
  const [previewBackground, setPreviewBackground] = useState<PreviewBackground>('checker')
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState('')
  const [dragging, setDragging] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const svgBlob = useMemo(
    () => result?.svg ? new Blob([result.svg], { type: 'image/svg+xml' }) : null,
    [result?.svg],
  )
  const tgsUrl = useObjectUrl(result?.tgsBlob || null)
  const webpUrl = useObjectUrl(result?.webpBlob || null)
  const pngUrl = useObjectUrl(result?.pngBlob || null)
  const svgUrl = useObjectUrl(svgBlob)
  const baseName = file ? fileBaseName(file) : 'telegram-sticker'

  useEffect(() => {
    const applySaved = (saved: string | null | undefined) => {
      if (!saved) return
      try {
        const settings = JSON.parse(saved) as Partial<{
          target: ArtworkTarget; quality: Quality; motion: Motion; padding: number
          removeBackground: boolean; tolerance: number
        }>
        if (settings.target) setTarget(settings.target)
        if (settings.quality) setQuality(settings.quality)
        if (settings.motion) setMotion(settings.motion)
        if (typeof settings.padding === 'number') setPadding(settings.padding)
        if (typeof settings.removeBackground === 'boolean') setRemoveBackground(settings.removeBackground)
        if (typeof settings.tolerance === 'number') setTolerance(settings.tolerance)
      } catch {
        // Ignore stale local settings.
      }
    }
    applySaved(window.localStorage.getItem('stickerforge-settings'))
    try {
      tg?.DeviceStorage?.getItem('stickerforge-settings', (storageError, value) => {
        if (!storageError && value) applySaved(value)
      })
    } catch { /* localStorage already applied */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const serialized = JSON.stringify({
      target, quality, motion, padding, removeBackground, tolerance,
    })
    window.localStorage.setItem('stickerforge-settings', serialized)
    try { tg?.DeviceStorage?.setItem('stickerforge-settings', serialized) } catch { /* optional */ }
  }, [target, quality, motion, padding, removeBackground, tolerance, tg])

  useEffect(() => {
    applyTelegramTheme(tg)
    tg?.ready?.()
    tg?.expand?.()
    if (insideTelegram) {
      try {
        if (!tg?.isVersionAtLeast || tg.isVersionAtLeast('8.0')) tg?.requestFullscreen?.()
        if (window.innerHeight >= window.innerWidth) tg?.lockOrientation?.()
        tg?.disableVerticalSwipes?.()
      } catch { /* older clients simply stay expanded */ }
    }
    const update = () => applyTelegramTheme(tg)
    tg?.onEvent?.('themeChanged', update)
    tg?.onEvent?.('safeAreaChanged', update)
    tg?.onEvent?.('contentSafeAreaChanged', update)
    tg?.onEvent?.('viewportChanged', update)
    tg?.onEvent?.('fullscreenChanged', update)
    return () => {
      tg?.offEvent?.('themeChanged', update)
      tg?.offEvent?.('safeAreaChanged', update)
      tg?.offEvent?.('contentSafeAreaChanged', update)
      tg?.offEvent?.('viewportChanged', update)
      tg?.offEvent?.('fullscreenChanged', update)
    }
  }, [insideTelegram, tg])

  useEffect(() => {
    if (result) tg?.enableClosingConfirmation?.()
    else tg?.disableClosingConfirmation?.()
    return () => tg?.disableClosingConfirmation?.()
  }, [result, tg])

  // Telegram BackButton: closes the guide sheet first, then returns from
  // Preview to Create. Hidden on the root view.
  useEffect(() => {
    if (!infoOpen && view === 'create') {
      tg?.BackButton?.hide()
      return
    }
    const onBack = () => {
      if (infoOpen) setInfoOpen(false)
      else setView('create')
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onBack() }
    if (infoOpen) document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    tg?.BackButton?.show()
    tg?.BackButton?.onClick(onBack)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKeyDown)
      tg?.BackButton?.offClick(onBack)
      tg?.BackButton?.hide()
    }
  }, [infoOpen, view, tg])

  const choose = useCallback(async (next: File) => {
    const extensionAllowed = /\.(?:png|jpe?g|webp|svg|xml)$/i.test(next.name)
    const typeAllowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/xml', 'text/xml'].includes(next.type)
    if (!typeAllowed && !extensionAllowed) {
      setError('Choose a PNG, JPEG, WebP, SVG or SVG-based XML file.')
      haptic(tg, 'error')
      return
    }
    if (next.size > 10 * 1024 * 1024) {
      setError('Source files are limited to 10 MB. The prepared upload is kept under 4 MB.')
      haptic(tg, 'error')
      return
    }
    let preview: Blob = next
    if (isSvgDocument(next)) {
      try {
        const source = await next.text()
        if (!/<svg\b/i.test(source) || /<!DOCTYPE|<!ENTITY/i.test(source)) {
          setError('This XML file does not contain a supported SVG document.')
          return
        }
        preview = new Blob([source], { type: 'image/svg+xml' })
      } catch {
        setError('The SVG/XML file could not be read.')
        return
      }
    }
    setFile(next)
    setSourceUrl(URL.createObjectURL(preview))
    setResult(null)
    setError('')
    setNotice('')
    haptic(tg, 'selection')
  }, [tg])

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl) }, [sourceUrl])

  const convert = useCallback(async () => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    haptic(tg, 'light')
    const messages: string[] = []
    let prepared: PreparedArtwork
    try {
      prepared = await prepareArtwork(file, { removeBackground, tolerance })
    } catch (prepareError) {
      setBusy(false)
      setError(prepareError instanceof Error ? prepareError.message : 'The artwork could not be prepared.')
      haptic(tg, 'error')
      return
    }

    let webpBlob: Blob | null = null
    let pngBlob: Blob | null = null
    let staticWidth = target === 'emoji' ? 100 : 512
    let staticHeight = target === 'emoji' ? 100 : 512
    let hasTransparency = prepared.hasTransparency
    try {
      const webp = await renderStaticExport(prepared, target, 'webp', padding / 100)
      webpBlob = webp.blob
      staticWidth = webp.width
      staticHeight = webp.height
      hasTransparency = webp.hasTransparency
    } catch (staticError) {
      messages.push(staticError instanceof Error ? staticError.message : 'Static WebP export is unavailable.')
    }
    try {
      const png = await renderStaticExport(prepared, target, 'png', padding / 100)
      pngBlob = png.blob
      staticWidth = png.width
      staticHeight = png.height
      hasTransparency = png.hasTransparency
    } catch {
      // PNG is a bonus export; WebP is the preferred static format.
    }

    let svg = ''
    let tgsBlob: Blob | null = null
    let tgsBytes = 0
    let paths = 0
    let vertices = 0
    let profile = 'Auto'
    let tgsError = ''
    let attempts = 0
    let engine = ''
    let paletteCoverage = 0
    try {
      const response = await fetch('/api/vectorize', {
        method: 'POST',
        headers: {
          'Content-Type': prepared.uploadType,
          'X-Trace-Options': JSON.stringify({ removeBackground, quality, motion, padding: padding / 100 }),
        },
        body: prepared.upload,
      })
      const data = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok) {
        tgsError = String(data.error || 'Vector tracing failed.')
        messages.push(tgsError)
      } else {
        svg = String(data.svg || '')
        paths = Number(data.paths || 0)
        vertices = Number(data.vertices || 0)
        profile = String(data.profile || 'Auto')
        attempts = Number(data.attempts || 0)
        engine = String(data.engine || '')
        paletteCoverage = Number(data.paletteCoverage || 0)
        tgsError = String(data.tgsError || '')
        if (typeof data.tgs === 'string' && data.tgs) {
          const binary = Uint8Array.from(atob(data.tgs), char => char.charCodeAt(0))
          tgsBlob = new Blob([binary], { type: 'application/x-tgsticker' })
          tgsBytes = Number(data.tgsBytes || tgsBlob.size)
        } else if (tgsError) {
          messages.push(tgsError)
        }
      }
    } catch (vectorError) {
      tgsError = vectorError instanceof Error ? vectorError.message : 'Vector tracing failed.'
      messages.push(tgsError)
    }

    if (!svg && !webpBlob && !pngBlob) {
      setBusy(false)
      setError(messages[0] || 'No sticker output could be created.')
      haptic(tg, 'error')
      return
    }

    setResult({
      svg, tgsBlob, webpBlob, pngBlob, tgsBytes, paths, vertices, profile, tgsError,
      staticWidth, staticHeight, hasTransparency,
      backgroundRemoved: prepared.backgroundRemoved,
      trimmed: prepared.trimmed,
      attempts, engine, paletteCoverage,
    })
    setPreviewFormat(tgsBlob ? 'tgs' : webpBlob ? 'webp' : svg ? 'svg' : 'png')
    setNotice(messages.filter(Boolean).join(' '))
    setBusy(false)
    setView('preview')
    haptic(tg, tgsBlob ? 'success' : 'warning')
  }, [busy, file, motion, padding, quality, removeBackground, target, tolerance, tg])

  async function download(blob: Blob | null, filename: string, contentType: string) {
    if (!blob || downloading) return
    setDownloading(filename)
    setError('')
    try {
      if (insideTelegram && tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
        const response = await fetch('/api/export', {
          method: 'POST',
          headers: { 'X-Export-Type': contentType, 'X-Export-Name': filename },
          body: blob,
        })
        const data = await response.json().catch(() => ({})) as { url?: string; error?: string }
        if (!response.ok || !data.url) throw new Error(data.error || 'The download could not be prepared.')
        tg.downloadFile({ url: data.url, file_name: filename }, accepted => {
          setNotice(accepted ? `${filename} download accepted by Telegram.` : 'Download cancelled.')
          haptic(tg, accepted ? 'success' : 'warning')
        })
      } else {
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = filename
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setNotice(`${filename} download started.`)
      }
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'The download could not be prepared.')
      haptic(tg, 'error')
    } finally {
      setDownloading('')
    }
  }

  const reset = useCallback(() => {
    const run = () => {
      setFile(null)
      setSourceUrl('')
      setResult(null)
      setError('')
      setNotice('')
      setView('create')
    }
    if (tg?.showPopup) {
      tg.showPopup({
        title: 'Start a new sticker?',
        message: 'Your current artwork and previews will be cleared.',
        buttons: [
          { id: 'cancel', type: 'cancel', text: 'Keep artwork' },
          { id: 'reset', type: 'destructive', text: 'Start over' },
        ],
      }, id => { if (id === 'reset') run() })
    } else if (window.confirm('Clear the current artwork and start over?')) {
      run()
    }
  }, [tg])

  // One native MainButton, always the primary action of the current view.
  // No SecondaryButton: secondary actions live in the interface itself.
  useEffect(() => {
    mainActionRef.current = () => {
      if (view === 'preview' && result?.tgsBlob) {
        void download(result.tgsBlob, `${baseName}.tgs`, 'application/x-tgsticker')
      } else if (!file) {
        picker.current?.click()
      } else {
        void convert()
      }
    }
  })

  useEffect(() => {
    const button = tg?.MainButton || tg?.BottomButton
    if (!insideTelegram || !button) return
    const onClick = () => mainActionRef.current()
    button.onClick(onClick)
    return () => {
      button.offClick(onClick)
      button.hide()
    }
  }, [insideTelegram, tg])

  useEffect(() => {
    const button = tg?.MainButton || tg?.BottomButton
    if (!insideTelegram || !button) return
    if (infoOpen) {
      button.hide()
      return
    }
    const text = busy
      ? 'Creating sticker…'
      : view === 'preview'
        ? result?.tgsBlob ? 'Download TGS' : 'Back to create'
        : !file
          ? 'Choose artwork'
          : target === 'emoji' ? 'Create custom emoji' : 'Create sticker'
    button.setParams({
      text,
      is_active: !busy,
      is_visible: true,
      has_shine_effect: Boolean(file && !busy && view === 'create'),
    })
    if (busy) button.showProgress(false)
    else button.hideProgress()
  }, [busy, file, infoOpen, insideTelegram, result, target, tg, view])

  const previewUrl = previewFormat === 'webp' ? webpUrl : previewFormat === 'png' ? pngUrl : svgUrl
  const select = (action: () => void) => () => { action(); haptic(tg, 'selection') }

  return (
    <main className="app-shell">
      <header className="app-header">
        <span className="header-circle brand-circle"><Sparkles size={20} /></span>
        <div className="header-title">
          <strong>StickerForge</strong>
          <span>{view === 'create' ? 'Telegram sticker studio' : 'Preview & download'}</span>
        </div>
        <button className="header-circle" onClick={() => setInfoOpen(true)} aria-label="How StickerForge works">
          <Info size={20} />
        </button>
      </header>

      {view === 'create' && (
        <div className="view" key="create">
          <section className="group intro-group">
            <div className="intro-row">
              <span className="intro-icon"><WandSparkles size={26} /></span>
              <div>
                <h1>Artwork in. Sharp sticker out.</h1>
                <p>Transparent PNGs and SVGs become valid TGS, static WebP/PNG and editable vectors.</p>
              </div>
            </div>
            <div className="format-pills" aria-label="Telegram limits">
              <span><strong>512²</strong> TGS canvas</span>
              <span><strong>64 KB</strong> max TGS</span>
              <span><strong>60 FPS</strong> loop</span>
              <span><strong>100²</strong> static emoji</span>
            </div>
          </section>

          <h2 className="group-title">Artwork</h2>
          <section className="group">
            {!file ? (
              <>
                <button
                  className={`upload-zone${dragging ? ' is-dragging' : ''}`}
                  onClick={() => picker.current?.click()}
                  onDragOver={event => { event.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={event => {
                    event.preventDefault()
                    setDragging(false)
                    const next = event.dataTransfer.files[0]
                    if (next) void choose(next)
                  }}
                >
                  <span className="upload-symbol"><ImagePlus size={28} /></span>
                  <strong>Choose image</strong>
                  <span>Tap to browse or drop artwork here</span>
                  <small>PNG · JPG · WebP · SVG · XML · up to 10 MB</small>
                </button>
                <button className="list-row action-row" onClick={() => void choose(sampleArtworkFile())}>
                  <span className="row-icon tint-violet"><Sparkles size={19} /></span>
                  <span className="row-main"><strong>Try sample artwork</strong><small>See the full flow instantly</small></span>
                  <ChevronRight size={18} className="row-chevron" />
                </button>
              </>
            ) : (
              <div className="list-row selected-row">
                <span className="selected-thumb"><img src={sourceUrl} alt="Selected artwork" /></span>
                <span className="row-main">
                  <strong className="selected-name">{file.name}</strong>
                  <small>{bytes(file.size)} · {(file.type.split('/')[1] || file.name.split('.').pop() || 'FILE').toUpperCase()}</small>
                  <button className="inline-action" onClick={() => picker.current?.click()}>Replace artwork</button>
                </span>
                <button
                  className="round-icon-button" aria-label="Remove artwork"
                  onClick={() => { setFile(null); setSourceUrl(''); setResult(null); setError(''); setNotice('') }}
                ><X size={18} /></button>
              </div>
            )}
            <input
              ref={picker} type="file" hidden
              accept="image/png,image/jpeg,image/webp,image/svg+xml,application/xml,text/xml,.png,.jpg,.jpeg,.webp,.svg,.xml"
              onChange={event => {
                const next = event.target.files?.[0]
                if (next) void choose(next)
                event.currentTarget.value = ''
              }}
            />
          </section>

          <h2 className="group-title">Create for</h2>
          <section className="group padded-group">
            <div className="target-cards">
              <button
                className={target === 'sticker' ? 'is-active' : ''}
                onClick={select(() => { setTarget('sticker'); setResult(null) })}
              >
                <Sticker size={22} />
                <strong>Sticker</strong>
                <small>512 px static</small>
                <span className="radio-dot" />
              </button>
              <button
                className={target === 'emoji' ? 'is-active' : ''}
                onClick={select(() => { setTarget('emoji'); setResult(null) })}
              >
                <Smile size={22} />
                <strong>Custom emoji</strong>
                <small>100 px static</small>
                <span className="radio-dot" />
              </button>
            </div>
          </section>

          <h2 className="group-title">Tracing quality</h2>
          <section className="group padded-group">
            <Segmented
              options={qualityOptions}
              value={quality}
              columns={4}
              onChange={value => select(() => setQuality(value))()}
            />
            <p className="group-footnote">Flat-colour art is traced from exact ink contours. Gradients and detailed art use adaptive profiles until the TGS fits.</p>
          </section>

          <h2 className="group-title">TGS motion</h2>
          <section className="group padded-group">
            <div className="chip-row" role="group" aria-label="TGS motion preset">
              {motionOptions.map(option => (
                <button
                  key={option.value}
                  className={motion === option.value ? 'is-active' : ''}
                  onClick={select(() => setMotion(option.value))}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <h2 className="group-title">Adjust</h2>
          <section className="group">
            <SliderRow
              icon={<Maximize2 size={19} />}
              label="Padding"
              value={padding}
              display={`${padding}%`}
              min={0}
              max={18}
              onChange={setPadding}
            />
            <SliderRow
              icon={<Eraser size={19} />}
              label="Background tolerance"
              value={tolerance}
              display={String(tolerance)}
              min={0}
              max={80}
              disabled={!removeBackground}
              onChange={setTolerance}
            />
            <button
              className={`list-row toggle-row${removeBackground ? ' is-on' : ''}`}
              aria-pressed={removeBackground}
              onClick={select(() => setRemoveBackground(value => !value))}
            >
              <span className="row-icon tint-green"><Eraser size={19} /></span>
              <span className="row-main">
                <strong>Remove edge background</strong>
                <small>Only colours connected to the image edges</small>
              </span>
              <span className="toggle"><span /></span>
            </button>
          </section>

          {error && <div className="message error-message"><TriangleAlert size={17} />{error}</div>}

          {!insideTelegram && (
            <button className="primary-pill" disabled={!file || busy} onClick={() => void convert()}>
              {busy
                ? <><LoaderCircle className="spin" size={19} /> Creating sticker…</>
                : <><WandSparkles size={19} /> {target === 'emoji' ? 'Create custom emoji' : 'Create sticker'}</>}
            </button>
          )}
        </div>
      )}

      {view === 'preview' && (
        <div className="view" key="preview">
          {!result ? (
            <section className="group empty-group">
              <span className="empty-icon"><Eye size={30} /></span>
              <strong>No preview yet</strong>
              <p>Choose artwork and create your sticker first. The exact exported files will appear here.</p>
              <button className="primary-pill" onClick={() => setView('create')}>Go to create</button>
            </section>
          ) : (
            <>
              <section className="group padded-group">
                <div className="preview-head">
                  <span className={`result-status ${result.tgsBlob ? 'is-ready' : 'is-warning'}`}>
                    {result.tgsBlob ? <><BadgeCheck size={15} /> TGS ready</> : 'Static / vector'}
                  </span>
                  <button className="new-file-pill" onClick={reset}><RefreshCw size={15} /> New</button>
                </div>
                <Segmented
                  options={(['tgs', 'webp', 'png', 'svg'] as PreviewFormat[]).map(format => ({
                    value: format, label: format.toUpperCase(),
                  }))}
                  value={previewFormat}
                  columns={4}
                  onChange={value => select(() => setPreviewFormat(value))()}
                />
                <div className={`preview-stage bg-${previewBackground}`} key={previewFormat}>
                  {previewFormat === 'tgs' ? (
                    tgsUrl
                      ? <TgsPreview src={tgsUrl} />
                      : <div className="preview-placeholder">{result.tgsError || 'A TGS file could not be created for this artwork.'}</div>
                  ) : previewUrl ? (
                    previewBackground === 'chat' ? (
                      <div className="chat-preview">
                        <div className="chat-bubble">
                          <img src={previewUrl} alt={`${previewFormat.toUpperCase()} output in a chat preview`} />
                          <span>✨ Looks sharp</span>
                        </div>
                      </div>
                    ) : (
                      <img className="image-preview" src={previewUrl} alt={`${previewFormat.toUpperCase()} output preview`} decoding="async" />
                    )
                  ) : (
                    <div className="preview-placeholder">This format is unavailable for the current artwork.</div>
                  )}
                </div>
                <div className="chip-row background-row" aria-label="Preview background">
                  {(['checker', 'dark', 'light', 'chat'] as PreviewBackground[]).map(background => (
                    <button
                      key={background}
                      className={previewBackground === background ? 'is-active' : ''}
                      onClick={select(() => setPreviewBackground(background))}
                    >
                      {background}
                    </button>
                  ))}
                </div>
                {(webpUrl || pngUrl) && (
                  <div className="scale-preview">
                    <span>Emoji scale</span>
                    {[64, 40, 24].map(size => (
                      <img key={size} src={webpUrl || pngUrl} alt="" style={{ width: size, height: size }} />
                    ))}
                    <small>{result.staticWidth} × {result.staticHeight}px static</small>
                  </div>
                )}
              </section>

              <h2 className="group-title">Export details</h2>
              <section className="group">
                <div className="list-row">
                  <span className="row-icon tint-blue"><FileImage size={19} /></span>
                  <span className="row-main"><strong>TGS size</strong><small>{result.paths.toLocaleString()} paths · {result.vertices.toLocaleString()} vertices</small></span>
                  <span className="row-value">{bytes(result.tgsBytes)}</span>
                </div>
                <div className="list-row">
                  <span className="row-icon tint-violet"><Gauge size={19} /></span>
                  <span className="row-main"><strong>Profile</strong><small>{result.engine === 'contour' ? `Exact ink contours · ${result.paletteCoverage}% palette match` : 'Adaptive tracing profiles'}</small></span>
                  <span className="row-value">{result.profile}</span>
                </div>
                <div className="list-row">
                  <span className="row-icon tint-green"><Sparkles size={19} /></span>
                  <span className="row-main"><strong>Motion</strong><small>{result.hasTransparency ? 'Transparency preserved' : 'No transparency detected'}</small></span>
                  <span className="row-value capitalize">{motion}</span>
                </div>
                {(result.backgroundRemoved || result.trimmed || result.attempts > 1) && (
                  <div className="result-notes">
                    {result.backgroundRemoved && <span><Check size={14} /> Edge background removed</span>}
                    {result.trimmed && <span><Check size={14} /> Margins trimmed</span>}
                    {result.attempts > 1 && <span><Check size={14} /> {result.attempts} profiles checked</span>}
                  </div>
                )}
              </section>

              <h2 className="group-title">Downloads</h2>
              <section className="group">
                <button
                  className="list-row download-row is-primary"
                  disabled={!result.tgsBlob || Boolean(downloading)}
                  onClick={() => void download(result.tgsBlob, `${baseName}.tgs`, 'application/x-tgsticker')}
                >
                  <span className="row-icon"><Sparkles size={19} /></span>
                  <span className="row-main">
                    <strong>Download TGS</strong>
                    <small>{result.tgsBlob ? 'Animated vector · 512 × 512 · 60 FPS' : result.tgsError || 'TGS unavailable'}</small>
                  </span>
                  {downloading.endsWith('.tgs') ? <LoaderCircle className="spin" size={20} /> : <ArrowDownToLine size={20} />}
                </button>
                <button
                  className="list-row download-row"
                  disabled={!result.webpBlob || Boolean(downloading)}
                  onClick={() => void download(result.webpBlob, `${baseName}.webp`, 'image/webp')}
                >
                  <span className="row-icon tint-blue"><FileImage size={19} /></span>
                  <span className="row-main">
                    <strong>Download WebP</strong>
                    <small>{target === 'emoji' ? 'Static custom emoji · 100 × 100' : 'Static sticker · one side 512 px'}</small>
                  </span>
                  {downloading.endsWith('.webp') ? <LoaderCircle className="spin" size={20} /> : <ArrowDownToLine size={20} />}
                </button>
                <button
                  className="list-row download-row"
                  disabled={!result.pngBlob || Boolean(downloading)}
                  onClick={() => void download(result.pngBlob, `${baseName}.png`, 'image/png')}
                >
                  <span className="row-icon tint-green"><FileImage size={19} /></span>
                  <span className="row-main">
                    <strong>Download PNG</strong>
                    <small>Static raster copy with transparency</small>
                  </span>
                  {downloading.endsWith('.png') ? <LoaderCircle className="spin" size={20} /> : <ArrowDownToLine size={20} />}
                </button>
                <button
                  className="list-row download-row"
                  disabled={!svgBlob || Boolean(downloading)}
                  onClick={() => void download(svgBlob, `${baseName}.svg`, 'image/svg+xml')}
                >
                  <span className="row-icon tint-violet"><FileCode2 size={19} /></span>
                  <span className="row-main">
                    <strong>Download SVG</strong>
                    <small>Editable vector source</small>
                  </span>
                  {downloading.endsWith('.svg') ? <LoaderCircle className="spin" size={20} /> : <ArrowDownToLine size={20} />}
                </button>
              </section>

              {error && <div className="message error-message"><TriangleAlert size={17} />{error}</div>}
              {notice && <p className="status-note" role="status">{notice}</p>}
              <button className="text-action" onClick={() => setView('create')}>Adjust settings and create again</button>
            </>
          )}
        </div>
      )}

      <nav className="tab-bar" aria-label="StickerForge sections">
        <button className={view === 'create' ? 'is-active' : ''} onClick={select(() => setView('create'))}>
          <WandSparkles size={21} /><span>Create</span>
        </button>
        <button className={view === 'preview' ? 'is-active' : ''} onClick={select(() => setView('preview'))}>
          <Eye size={21} /><span>Preview</span>
          {result && view !== 'preview' && <i className="tab-badge" />}
        </button>
        <button onClick={select(() => setInfoOpen(true))}>
          <Info size={21} /><span>Guide</span>
        </button>
      </nav>

      {infoOpen && (
        <div className="sheet-backdrop" role="presentation" onClick={() => setInfoOpen(false)}>
          <section
            className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"
            onClick={event => event.stopPropagation()}
          >
            <div className="sheet-grabber" />
            <div className="sheet-header">
              <div>
                <h2 id="sheet-title">How StickerForge works</h2>
                <p>Formats, limits and tips for cleaner Telegram artwork.</p>
              </div>
              <button className="round-icon-button" onClick={() => setInfoOpen(false)} aria-label="Close guide">
                <X size={18} />
              </button>
            </div>

            <h3 className="group-title">Telegram limits</h3>
            <div className="group">
              <div className="list-row">
                <span className="row-icon tint-blue"><Sparkles size={19} /></span>
                <span className="row-main"><strong>TGS animated sticker</strong><small>512 × 512 · 60 FPS · loops · max 3 s</small></span>
                <span className="row-value">64 KB</span>
              </div>
              <div className="list-row">
                <span className="row-icon tint-green"><Sticker size={19} /></span>
                <span className="row-main"><strong>Static sticker</strong><small>WebP/PNG · one side exactly 512 px</small></span>
                <span className="row-value">512 KB</span>
              </div>
              <div className="list-row">
                <span className="row-icon tint-violet"><Smile size={19} /></span>
                <span className="row-main"><strong>Static custom emoji</strong><small>Exactly 100 × 100 px · Premium to use</small></span>
                <span className="row-value">100²</span>
              </div>
            </div>

            <h3 className="group-title">Conversion pipeline</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-blue"><WandSparkles size={19} /></span>
                <span className="row-main">
                  <strong>PNG/JPG/WebP → SVG → TGS</strong>
                  <small>Flat-colour art is traced from its exact sub-pixel ink contours, so straight edges stay straight. Gradients and detailed art use adaptive tracing profiles until the TGS fits.</small>
                </span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-violet"><FileCode2 size={19} /></span>
                <span className="row-main">
                  <strong>SVG/XML → TGS</strong>
                  <small>Groups, transforms, use references, CSS classes, strokes, opacity and gradients are flattened. Convert text to paths and remove images, masks and filters first.</small>
                </span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-green"><FileImage size={19} /></span>
                <span className="row-main">
                  <strong>Static fallback</strong>
                  <small>WebP and PNG preserve the prepared pixels when detailed art cannot fit the 64 KB TGS limit without losing important detail.</small>
                </span>
              </div>
            </div>

            <h3 className="group-title">Better source artwork</h3>
            <div className="group sheet-tips">
              <p><Check size={15} /> Transparent PNG or clean SVG traces best.</p>
              <p><Check size={15} /> Flat colours, bold shapes and clean edges stay sharp.</p>
              <p><Check size={15} /> Photos, hair and soft shadows usually belong in static WebP.</p>
              <p><Check size={15} /> Check the 24 px preview before using custom emoji.</p>
            </div>

            <button className="primary-pill sheet-done" onClick={() => setInfoOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </main>
  )
}

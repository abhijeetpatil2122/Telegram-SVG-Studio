import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, BadgeCheck, Check, FileCode2, FileImage, Gauge, ImagePlus,
  Home, Info, LoaderCircle, PackageOpen, RefreshCw, Send, Smile, Sparkles, Sticker,
  TriangleAlert, WandSparkles, X,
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
type PublishMode = 'create' | 'add'
type PublishFormat = 'animated' | 'static'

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

type AppConfig = { publishConfigured: boolean; botUsername: string | null; version: string }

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

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('The sticker file could not be read for publishing.'))
    reader.onload = () => {
      const result = String(reader.result || '')
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result)
    }
    reader.readAsDataURL(blob)
  })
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

export default function App() {
  const tg = getTelegramWebApp()
  const insideTelegram = isInsideTelegram(tg)
  const picker = useRef<HTMLInputElement>(null)
  const convertRef = useRef<() => void>(() => undefined)
  const fileRef = useRef<File | null>(null)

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
  const [publishing, setPublishing] = useState(false)
  const [downloading, setDownloading] = useState('')
  const [dragging, setDragging] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [publishMode, setPublishMode] = useState<PublishMode>('create')
  const [publishFormat, setPublishFormat] = useState<PublishFormat>('animated')
  const [packTitle, setPackTitle] = useState('')
  const [packShortName, setPackShortName] = useState('')
  const [existingPackName, setExistingPackName] = useState('')
  const [associatedEmoji, setAssociatedEmoji] = useState('✨')
  const [keywords, setKeywords] = useState('')
  const [needsRepainting, setNeedsRepainting] = useState(false)
  const [publishedUrl, setPublishedUrl] = useState('')
  const [homeScreenStatus, setHomeScreenStatus] = useState('')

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
    // Telegram DeviceStorage (Bot API 9.0+) survives WebView cache clears.
    try {
      tg?.DeviceStorage?.getItem('stickerforge-settings', (error, value) => {
        if (!error && value) applySaved(value)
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
        // Fullscreen studio (Bot API 8.0+): safe-area insets keep content
        // clear of Telegram's floating controls and the device notch.
        if (!tg?.isVersionAtLeast || tg.isVersionAtLeast('8.0')) tg?.requestFullscreen?.()
        if (window.innerHeight >= window.innerWidth) tg?.lockOrientation?.()
        // Sliders and sheets own vertical gestures; the header still closes.
        tg?.disableVerticalSwipes?.()
        tg?.checkHomeScreenStatus?.(status => setHomeScreenStatus(status))
      } catch { /* older clients simply stay expanded */ }
    }
    const update = () => applyTelegramTheme(tg)
    const openGuide = () => setInfoOpen(true)
    tg?.SettingsButton?.show()
    tg?.SettingsButton?.onClick(openGuide)
    tg?.onEvent?.('themeChanged', update)
    tg?.onEvent?.('safeAreaChanged', update)
    tg?.onEvent?.('contentSafeAreaChanged', update)
    tg?.onEvent?.('viewportChanged', update)
    tg?.onEvent?.('fullscreenChanged', update)
    tg?.onEvent?.('homeScreenAdded', () => setHomeScreenStatus('added'))
    return () => {
      tg?.SettingsButton?.offClick(openGuide)
      tg?.SettingsButton?.hide()
      tg?.offEvent?.('themeChanged', update)
      tg?.offEvent?.('safeAreaChanged', update)
      tg?.offEvent?.('contentSafeAreaChanged', update)
      tg?.offEvent?.('viewportChanged', update)
      tg?.offEvent?.('fullscreenChanged', update)
    }
  }, [insideTelegram, tg])

  useEffect(() => {
    let active = true
    fetch('/api/config')
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active && data) setConfig(data as AppConfig) })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl) }, [sourceUrl])

  useEffect(() => {
    if (result) tg?.enableClosingConfirmation?.()
    else tg?.disableClosingConfirmation?.()
    return () => tg?.disableClosingConfirmation?.()
  }, [result, tg])

  useEffect(() => {
    if (!infoOpen) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setInfoOpen(false) }
    const onBack = () => setInfoOpen(false)
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    tg?.BackButton?.show()
    tg?.BackButton?.onClick(onBack)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
      tg?.BackButton?.offClick(onBack)
      tg?.BackButton?.hide()
    }
  }, [infoOpen, tg])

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
    setPublishedUrl('')
    setError('')
    setNotice('')
    if (!packTitle) setPackTitle(fileBaseName(next).replace(/[-_]+/g, ' '))
    if (!packShortName) setPackShortName(fileBaseName(next).replace(/-/g, '_'))
    haptic(tg, 'selection')
  }, [packShortName, packTitle, tg])

  const convert = useCallback(async () => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    setPublishedUrl('')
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
      attempts,
      engine,
      paletteCoverage,
    })
    setPreviewFormat(tgsBlob ? 'tgs' : webpBlob ? 'webp' : svg ? 'svg' : 'png')
    setPublishFormat(tgsBlob ? 'animated' : 'static')
    setNotice(messages.filter(Boolean).join(' '))
    setBusy(false)
    haptic(tg, tgsBlob ? 'success' : 'warning')
  }, [busy, file, motion, padding, quality, removeBackground, target, tolerance, tg])

  useEffect(() => { convertRef.current = () => { void convert() } }, [convert])
  const secondaryRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    secondaryRef.current = () => {
      if (!file) void choose(sampleArtworkFile())
      else if (result) reset()
    }
  })

  useEffect(() => {
    const main = tg?.MainButton || tg?.BottomButton
    const secondary = tg?.SecondaryButton
    if (!insideTelegram || !main) return
    const onMain = () => {
      if (!fileRef.current) picker.current?.click()
      else convertRef.current()
    }
    const onSecondary = () => secondaryRef.current()
    main.onClick(onMain)
    secondary?.onClick(onSecondary)
    return () => {
      main.offClick(onMain)
      main.hide()
      secondary?.offClick(onSecondary)
      secondary?.hide()
    }
  }, [insideTelegram, tg])

  useEffect(() => {
    const main = tg?.MainButton || tg?.BottomButton
    const secondary = tg?.SecondaryButton
    if (!insideTelegram || !main) return
    main.setParams({
      text: busy
        ? 'Creating sticker…'
        : !file
          ? 'Choose artwork'
          : result
            ? 'Create again'
            : target === 'emoji' ? 'Create custom emoji' : 'Create sticker',
      is_active: !busy,
      is_visible: true,
      has_shine_effect: Boolean(file && !busy),
    })
    if (busy) main.showProgress(false)
    else main.hideProgress()
    if (secondary && (!file || result)) {
      secondary.setParams({
        text: !file ? 'Try sample' : 'New',
        is_active: !busy,
        is_visible: true,
        position: 'left',
      })
    } else {
      secondary?.hide()
    }
  }, [busy, file, insideTelegram, result, target, tg])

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

  async function publish() {
    if (!result || publishing) return
    if (!insideTelegram || !tg?.initData) {
      setError('Open StickerForge inside Telegram to publish a pack. Downloads still work in the browser.')
      return
    }
    if (config && !config.publishConfigured) {
      setError('Pack publishing needs TELEGRAM_BOT_TOKEN in Vercel environment variables. Downloads are ready now.')
      return
    }
    const blob = publishFormat === 'animated' ? result.tgsBlob : result.webpBlob || result.pngBlob
    if (!blob) {
      setError(publishFormat === 'animated'
        ? 'A valid TGS is required for animated publishing. Choose static publishing or adjust the artwork.'
        : 'A static WebP/PNG is required for static publishing.')
      return
    }
    if (!associatedEmoji.trim()) {
      setError('Choose at least one emoji to associate with the sticker.')
      return
    }
    if (publishMode === 'create' && !packTitle.trim()) {
      setError('Enter a pack title.')
      return
    }
    if (publishMode === 'add' && !existingPackName.trim()) {
      setError('Enter the existing pack short name.')
      return
    }
    setPublishing(true)
    try { tg?.hideKeyboard?.() } catch { /* optional */ }
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          initData: tg.initData,
          mode: publishMode,
          type: target === 'emoji' ? 'custom_emoji' : 'regular',
          format: publishFormat,
          title: packTitle,
          shortName: packShortName,
          existingName: existingPackName,
          needsRepainting: target === 'emoji' && needsRepainting,
          items: [{ dataBase64: await blobToBase64(blob), emoji: associatedEmoji, keywords }],
        }),
      })
      const data = await response.json().catch(() => ({})) as { url?: string; error?: string }
      if (!response.ok || !data.url) throw new Error(data.error || 'Telegram could not publish the pack.')
      setPublishedUrl(data.url)
      setNotice('Your Telegram pack is ready.')
      haptic(tg, 'success')
    } catch (publishError) {
      setError(publishError instanceof Error ? publishError.message : 'The pack could not be published.')
      haptic(tg, 'error')
    } finally {
      setPublishing(false)
    }
  }

  function reset() {
    const run = () => {
      setFile(null)
      setSourceUrl('')
      setResult(null)
      setError('')
      setNotice('')
      setPublishedUrl('')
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
  }

  useEffect(() => { fileRef.current = file }, [file])
  const previewUrl = previewFormat === 'webp' ? webpUrl : previewFormat === 'png' ? pngUrl : svgUrl
  const publishBlob = result
    ? publishFormat === 'animated' ? result.tgsBlob : result.webpBlob || result.pngBlob
    : null

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-icon"><Sparkles size={22} /></span>
          <div><strong>StickerForge</strong><span>PNG · SVG · TGS · WebP</span></div>
        </div>
        <button className="header-info-button" onClick={() => setInfoOpen(true)} aria-label="How StickerForge works">
          <Info size={17} /><span>Guide</span>
        </button>
      </header>

      <section className="hero-card">
        <div>
          <span className="eyebrow"><WandSparkles size={14} /> Telegram vector studio</span>
          <h1>Turn artwork into a sharp Telegram sticker.</h1>
          <p>Trace transparent PNGs and SVGs into valid TGS, static WebP/PNG and editable vector files.</p>
        </div>
        <div className="hero-stats" aria-label="Telegram limits">
          <span><strong>512²</strong><small>TGS canvas</small></span>
          <span><strong>64 KB</strong><small>Max TGS</small></span>
          <span><strong>60 FPS</strong><small>Loop</small></span>
        </div>
      </section>

      <ol className="step-bar" aria-label="Progress">
        {['Artwork', 'Tune', 'Preview', 'Publish'].map((label, index) => {
          const current = result ? 2 : file ? 1 : 0
          return (
            <li key={label} className={index < current ? 'is-done' : index === current ? 'is-current' : ''}>
              <span>{index < current ? <Check size={13} /> : index + 1}</span>{label}
            </li>
          )
        })}
      </ol>

      <section className="surface">
        <div className="section-title">
          <div><h2>1. Choose artwork</h2><p>Transparent, bold artwork traces best.</p></div>
          <span className="section-index">01</span>
        </div>
        {!file ? (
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
            <span className="upload-symbol"><ImagePlus size={27} /></span>
            <strong>Choose image</strong>
            <span>Tap to browse or drop artwork here</span>
            <small>PNG · JPG · WebP · SVG · XML · Up to 10 MB</small>
          </button>
        ) : (
          <div className="selected-file">
            <div className="selected-thumb"><img src={sourceUrl} alt="Selected artwork" /></div>
            <div className="selected-meta">
              <strong>{file.name}</strong>
              <span>{bytes(file.size)} · {(file.type.split('/')[1] || file.name.split('.').pop() || 'FILE').toUpperCase()}</span>
              <button className="inline-action" onClick={() => picker.current?.click()}>Replace artwork</button>
            </div>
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
        {!file && (
          <button className="sample-button" onClick={() => void choose(sampleArtworkFile())}>
            <Sparkles size={16} /> Try sample artwork
          </button>
        )}
      </section>

      <section className="surface">
        <div className="section-title">
          <div><h2>2. Tune the export</h2><p>Settings are remembered on this device.</p></div>
          <span className="section-index">02</span>
        </div>

        <div className="field-label">Create for</div>
        <div className="segmented two">
          <button className={target === 'sticker' ? 'is-active' : ''} onClick={() => { setTarget('sticker'); setResult(null); haptic(tg, 'selection') }}>
            <Sticker size={17} /><span><strong>Sticker</strong><small>512 px static</small></span>
          </button>
          <button className={target === 'emoji' ? 'is-active' : ''} onClick={() => { setTarget('emoji'); setResult(null); haptic(tg, 'selection') }}>
            <Smile size={17} /><span><strong>Custom emoji</strong><small>100 px static</small></span>
          </button>
        </div>

        <div className="field-label"><Gauge size={15} /> Tracing quality</div>
        <div className="segmented four">
          {qualityOptions.map(option => (
            <button key={option.value} className={quality === option.value ? 'is-active' : ''}
              onClick={() => { setQuality(option.value); haptic(tg, 'selection') }}>
              <strong>{option.label}</strong><small>{option.hint}</small>
            </button>
          ))}
        </div>

        <div className="field-label"><Sparkles size={15} /> TGS motion</div>
        <div className="chip-row" role="group" aria-label="TGS motion preset">
          {motionOptions.map(option => (
            <button key={option.value} className={motion === option.value ? 'is-active' : ''}
              onClick={() => { setMotion(option.value); haptic(tg, 'selection') }}>
              {option.label}
            </button>
          ))}
        </div>

        <div className="slider-grid">
          <label>
            <span><strong>Padding</strong><small>{padding}%</small></span>
            <input type="range" min="0" max="18" step="1" value={padding} onChange={event => setPadding(Number(event.target.value))} />
          </label>
          <label>
            <span><strong>Background tolerance</strong><small>{tolerance}</small></span>
            <input type="range" min="0" max="80" step="1" value={tolerance} disabled={!removeBackground}
              onChange={event => setTolerance(Number(event.target.value))} />
          </label>
        </div>

        <button className={`toggle-row${removeBackground ? ' is-on' : ''}`} aria-pressed={removeBackground}
          onClick={() => { setRemoveBackground(value => !value); haptic(tg, 'selection') }}>
          <span><strong>Remove edge background</strong><small>Flood-fills only colours connected to the image edges.</small></span>
          <span className="toggle"><span /></span>
        </button>

        {!insideTelegram && (
          <button className="primary-pill" disabled={!file || busy} onClick={() => void convert()}>
            {busy
              ? <><LoaderCircle className="spin" size={19} /> Creating sticker…</>
              : <><WandSparkles size={19} /> {result ? 'Create again' : 'Create sticker'}</>}
          </button>
        )}
        {insideTelegram && (
          <p className="native-button-hint">Use Telegram’s bottom button to {result ? 'create again' : 'create your sticker'}.</p>
        )}
        {error && <div className="message error-message"><TriangleAlert size={17} />{error}</div>}
      </section>

      {result && (
        <section className="surface result-surface">
          <div className="section-title">
            <div><h2>3. Preview and download</h2><p>Check the actual exported formats.</p></div>
            <span className={`result-status ${result.tgsBlob ? 'is-ready' : 'is-warning'}`}>
              {result.tgsBlob ? <><BadgeCheck size={15} /> TGS ready</> : 'Static / vector'}
            </span>
          </div>

          <div className="preview-tabs" role="tablist" aria-label="Preview format">
            {(['tgs', 'webp', 'png', 'svg'] as PreviewFormat[]).map(format => (
              <button key={format} className={previewFormat === format ? 'is-active' : ''} role="tab"
                aria-selected={previewFormat === format} onClick={() => setPreviewFormat(format)}>
                {format === 'svg' ? <FileCode2 size={15} /> : <FileImage size={15} />}
                <span>{format.toUpperCase()}</span>
              </button>
            ))}
          </div>

          <div className={`preview-stage bg-${previewBackground}`}>
            {previewFormat === 'tgs' ? (
              tgsUrl
                ? <TgsPreview src={tgsUrl} />
                : <div className="preview-placeholder">{result.tgsError || 'A TGS file could not be created for this artwork.'}</div>
            ) : previewUrl ? (
              previewBackground === 'chat' ? (
                <div className="chat-preview">
                  <div className="chat-bubble">
                    <img src={previewUrl} alt={`${previewFormat.toUpperCase()} output in a chat preview`} />
                    <span>{associatedEmoji || '✨'} Looks sharp</span>
                  </div>
                </div>
              ) : (
                <img className="image-preview" src={previewUrl} alt={`${previewFormat.toUpperCase()} output preview`} decoding="async" />
              )
            ) : (
              <div className="preview-placeholder">This format is unavailable for the current artwork.</div>
            )}
          </div>

          <div className="background-row" aria-label="Preview background">
            {(['checker', 'dark', 'light', 'chat'] as PreviewBackground[]).map(background => (
              <button key={background} className={previewBackground === background ? 'is-active' : ''}
                onClick={() => setPreviewBackground(background)}>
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
              <small>{result.staticWidth} × {result.staticHeight}px static export</small>
            </div>
          )}

          <div className="export-stats">
            <div><strong>{bytes(result.tgsBytes)}</strong><span>TGS SIZE</span></div>
            <div><strong>{result.paths.toLocaleString()}</strong><span>PATHS</span></div>
            <div><strong>{result.profile}</strong><span>PROFILE</span></div>
            <div><strong>{motion}</strong><span>MOTION</span></div>
          </div>

          <div className="result-notes">
            {result.backgroundRemoved && <span><Check size={14} /> Edge background removed</span>}
            {result.trimmed && <span><Check size={14} /> Transparent margins trimmed</span>}
            <span><Check size={14} /> {result.hasTransparency ? 'Transparency preserved' : 'No transparency detected'}</span>
            {result.attempts > 1 && <span><Check size={14} /> {result.attempts} tracing profiles checked</span>}
            {result.engine === 'contour' && <span><Check size={14} /> Exact ink contours · {result.paletteCoverage}% palette match</span>}
          </div>

          <div className="download-heading">
            <div><strong>Downloads</strong><span>Prepared separately for Telegram.</span></div>
            <button className="new-file-pill" onClick={reset}><RefreshCw size={15} /> New</button>
          </div>
          <div className="download-list">
            <button className="download-pill is-primary" disabled={!result.tgsBlob || Boolean(downloading)}
              onClick={() => void download(result.tgsBlob, `${baseName}.tgs`, 'application/x-tgsticker')}>
              <span><strong>Download TGS</strong><small>{result.tgsBlob ? 'Animated vector · 512 × 512 · 60 FPS' : result.tgsError || 'TGS unavailable'}</small></span>
              {downloading.endsWith('.tgs') ? <LoaderCircle className="spin" size={19} /> : <ArrowDownToLine size={19} />}
            </button>
            <button className="download-pill" disabled={!result.webpBlob || Boolean(downloading)}
              onClick={() => void download(result.webpBlob, `${baseName}.webp`, 'image/webp')}>
              <span><strong>Download WebP</strong><small>{target === 'emoji' ? 'Static custom emoji · 100 × 100' : 'Static sticker · one side 512 px'}</small></span>
              {downloading.endsWith('.webp') ? <LoaderCircle className="spin" size={19} /> : <ArrowDownToLine size={19} />}
            </button>
            <button className="download-pill" disabled={!result.pngBlob || Boolean(downloading)}
              onClick={() => void download(result.pngBlob, `${baseName}.png`, 'image/png')}>
              <span><strong>Download PNG</strong><small>Static raster copy with transparency</small></span>
              {downloading.endsWith('.png') ? <LoaderCircle className="spin" size={19} /> : <ArrowDownToLine size={19} />}
            </button>
            <button className="download-pill" disabled={!svgBlob || Boolean(downloading)}
              onClick={() => void download(svgBlob, `${baseName}.svg`, 'image/svg+xml')}>
              <span><strong>Download SVG</strong><small>Editable vector source</small></span>
              {downloading.endsWith('.svg') ? <LoaderCircle className="spin" size={19} /> : <ArrowDownToLine size={19} />}
            </button>
          </div>
          {notice && <p className="status-note" role="status">{notice}</p>}
        </section>
      )}

      {result && (
        <section className="surface publish-surface">
          <div className="section-title">
            <div>
              <h2>4. Publish to Telegram</h2>
              <p>{config?.botUsername ? `Publishing through @${config.botUsername}.` : 'Create a pack directly from the Mini App.'}</p>
            </div>
            <span className="section-index"><PackageOpen size={17} /></span>
          </div>

          {!insideTelegram && (
            <div className="message info-message">
              <Info size={17} /> Open this page inside Telegram to publish. Browser downloads remain available.
            </div>
          )}
          {insideTelegram && config && !config.publishConfigured && (
            <div className="message info-message">
              <Info size={17} /> Add <code>TELEGRAM_BOT_TOKEN</code> in Vercel to enable direct publishing.
            </div>
          )}

          <div className="segmented two compact">
            <button className={publishMode === 'create' ? 'is-active' : ''} onClick={() => setPublishMode('create')}>
              <strong>New pack</strong><small>Create set</small>
            </button>
            <button className={publishMode === 'add' ? 'is-active' : ''} onClick={() => setPublishMode('add')}>
              <strong>Existing pack</strong><small>Add sticker</small>
            </button>
          </div>
          <div className="segmented two compact">
            <button className={publishFormat === 'animated' ? 'is-active' : ''} disabled={!result.tgsBlob}
              onClick={() => setPublishFormat('animated')}>
              <strong>Animated TGS</strong><small>Vector loop</small>
            </button>
            <button className={publishFormat === 'static' ? 'is-active' : ''} onClick={() => setPublishFormat('static')}>
              <strong>Static</strong><small>WebP / PNG</small>
            </button>
          </div>

          {publishMode === 'create' ? (
            <div className="form-grid">
              <label>
                <span>Pack title</span>
                <input value={packTitle} maxLength={64} onChange={event => setPackTitle(event.target.value)} placeholder="My sticker pack" />
              </label>
              <label>
                <span>Short name</span>
                <input value={packShortName} maxLength={48} onChange={event => setPackShortName(event.target.value)} placeholder="my_sticker_pack" />
                <small>Telegram adds <code>_by_botusername</code> automatically.</small>
              </label>
            </div>
          ) : (
            <label className="form-field">
              <span>Existing pack short name</span>
              <input value={existingPackName} maxLength={64} onChange={event => setExistingPackName(event.target.value)} placeholder="my_pack_by_yourbot" />
              <small>Only packs created by this bot can be edited through the Bot API.</small>
            </label>
          )}

          <div className="form-grid">
            <label>
              <span>Associated emoji</span>
              <input value={associatedEmoji} maxLength={40} onChange={event => setAssociatedEmoji(event.target.value)} placeholder="✨ 😀" />
            </label>
            <label>
              <span>Keywords</span>
              <input value={keywords} maxLength={160} onChange={event => setKeywords(event.target.value)} placeholder="cute, blue, smile" />
            </label>
          </div>

          {target === 'emoji' && publishMode === 'create' && (
            <button className={`toggle-row${needsRepainting ? ' is-on' : ''}`} aria-pressed={needsRepainting}
              onClick={() => setNeedsRepainting(value => !value)}>
              <span><strong>Adaptive colour emoji</strong><small>Best for simple monochrome icons. Telegram repaints it by context.</small></span>
              <span className="toggle"><span /></span>
            </button>
          )}

          <button className="primary-pill publish-button" disabled={!publishBlob || publishing} onClick={() => void publish()}>
            {publishing
              ? <><LoaderCircle className="spin" size={19} /> Publishing…</>
              : <><Send size={18} /> {publishMode === 'create' ? 'Create Telegram pack' : 'Add to Telegram pack'}</>}
          </button>

          {publishedUrl && (
            <a className="published-link" href={publishedUrl} target="_blank" rel="noreferrer"
              onClick={event => {
                if (insideTelegram && tg?.openTelegramLink) {
                  event.preventDefault()
                  tg.openTelegramLink(publishedUrl)
                }
              }}>
              <BadgeCheck size={18} /> Open your Telegram pack
            </a>
          )}
          <p className="publish-hint">
            Start the bot once before publishing so Telegram allows it to create the pack for your account.
            {target === 'emoji' ? ' Custom emoji use requires Telegram Premium.' : ''}
          </p>
        </section>
      )}

      <footer className="app-footer">
        <span>StickerForge{config?.version ? ` ${config.version}` : ''}</span>
        <span className="footer-actions">
          {insideTelegram && (homeScreenStatus === 'missed' || homeScreenStatus === 'unknown') && (
            <button onClick={() => { try { tg?.addToHomeScreen?.() } catch { /* unsupported */ } }}>
              <Home size={14} /> Add to home screen
            </button>
          )}
          <button onClick={() => setInfoOpen(true)}>Formats & limits</button>
        </span>
      </footer>

      {infoOpen && (
        <div className="info-sheet-backdrop" role="presentation" onClick={() => setInfoOpen(false)}>
          <section className="info-sheet" role="dialog" aria-modal="true" aria-labelledby="info-sheet-title"
            onClick={event => event.stopPropagation()}>
            <div className="info-sheet-grabber" />
            <div className="info-sheet-header">
              <div>
                <h2 id="info-sheet-title">How StickerForge works</h2>
                <p>Formats, limits and tips for cleaner Telegram artwork.</p>
              </div>
              <button className="round-icon-button" onClick={() => setInfoOpen(false)} aria-label="Close information">
                <X size={18} />
              </button>
            </div>
            <div className="info-sheet-block">
              <h3>Telegram limits</h3>
              <div className="info-limit-grid">
                <div><strong>64 KB</strong><span>TGS file</span></div>
                <div><strong>512²</strong><span>TGS canvas</span></div>
                <div><strong>100²</strong><span>Static emoji</span></div>
              </div>
              <p>TGS is gzipped Lottie at 60 FPS, loops, and lasts no more than 3 seconds. Static stickers use one 512 px side; static custom emoji are exactly 100 × 100 px.</p>
            </div>
            <div className="info-sheet-block">
              <h3>Conversion pipeline</h3>
              <div className="info-format-row">
                <span className="info-format-icon"><WandSparkles size={18} /></span>
                <div><strong>PNG/JPG/WebP → SVG → TGS</strong><p>Flat-colour artwork is traced from its exact sub-pixel ink contours, so straight edges stay straight. Gradients and detailed art use VTracer profiles until the TGS fits, then everything is packaged as Telegram-safe Lottie shapes.</p></div>
              </div>
              <div className="info-format-row">
                <span className="info-format-icon"><FileCode2 size={18} /></span>
                <div><strong>SVG/XML → TGS</strong><p>Groups, transforms, internal use references, CSS classes, strokes, opacity and linear/radial gradients are flattened. Text, images, masks, filters and clipping must be converted first.</p></div>
              </div>
              <div className="info-format-row">
                <span className="info-format-icon"><FileImage size={18} /></span>
                <div><strong>Static fallback</strong><p>WebP and PNG preserve the prepared pixels when a detailed image cannot fit the 64 KB TGS limit without losing important detail.</p></div>
              </div>
            </div>
            <div className="info-sheet-block">
              <h3>Better source artwork</h3>
              <ul>
                <li>Use a transparent PNG or clean SVG whenever possible.</li>
                <li>Flat colours, bold shapes and clean edges trace sharply.</li>
                <li>Photos, hair, soft shadows and heavy gradients usually belong in static WebP.</li>
                <li>Check the 24 px preview before publishing custom emoji.</li>
              </ul>
            </div>
            <button className="info-sheet-done" onClick={() => setInfoOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </main>
  )
}

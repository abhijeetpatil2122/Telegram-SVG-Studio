import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, BadgeCheck, Check, ChevronRight, Eye, FileCode2,
  FileImage, Gauge, ImagePlus, Info, LoaderCircle, Maximize2, RefreshCw,
  CircleHelp, Image as ImageIcon, Scissors, SlidersHorizontal,
  Smile, Sparkles, Sticker, TriangleAlert, WandSparkles, X,
} from 'lucide-react'
import {
  isSvgDocument, prepareArtwork, renderStaticExport, sampleArtworkFile,
  type ArtworkTarget, type PreparedArtwork,
} from './lib/image'
import { applyTelegramTheme, getTelegramWebApp, haptic, isInsideTelegram } from './lib/telegram'
import { fileBaseName, formatBytes } from './lib/format'
import { Segmented } from './components/Segmented'
import { SliderRow } from './components/SliderRow'
import { HeroAnimation } from './components/HeroAnimation'
import { TgsPreview } from './components/TgsPreview'

type Quality = 'auto' | 'detail' | 'balanced' | 'compact'
type Motion = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float'
type PreviewFormat = 'tgs' | 'webp' | 'png' | 'svg'
type PreviewBackground = 'checker' | 'dark' | 'light'
type View = 'create' | 'preview'
type HelpTopic = 'guide' | 'quality' | 'motion' | 'downloads'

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
  sourceNote: string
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

function useObjectUrl(blob: Blob | null): string {
  const url = useMemo(() => blob ? URL.createObjectURL(blob) : '', [blob])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

export default function App() {
  const tg = getTelegramWebApp()
  const insideTelegram = isInsideTelegram(tg)
  const picker = useRef<HTMLInputElement>(null)
  const mainActionRef = useRef<() => void>(() => undefined)
  const secondaryActionRef = useRef<() => void>(() => undefined)
  const [buttonsLatched, setButtonsLatched] = useState(false)
  const createViewRef = useRef<HTMLDivElement>(null)
  const previewViewRef = useRef<HTMLDivElement>(null)
  const artworkRef = useRef<HTMLHeadingElement>(null)

  const scrollCreateToArtwork = useCallback(() => {
    requestAnimationFrame(() => {
      const viewEl = createViewRef.current
      const target = artworkRef.current
      if (!viewEl || !target) return
      viewEl.scrollTo({ top: Math.max(0, target.offsetTop - 12), behavior: 'smooth' })
    })
  }, [])

  const [view, setView] = useState<View>('create')
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [quality, setQuality] = useState<Quality>('auto')
  const [motion, setMotion] = useState<Motion>('still')
  const [padding, setPadding] = useState(2)
  const [removeBackground, setRemoveBackground] = useState(true)
  const [tolerance, setTolerance] = useState(34)
  const [result, setResult] = useState<ConversionResult | null>(null)
  const [resultSignature, setResultSignature] = useState('')
  const [previewFormat, setPreviewFormat] = useState<PreviewFormat>('tgs')
  const [previewBackground, setPreviewBackground] = useState<PreviewBackground>('checker')
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState('')
  const [dragging, setDragging] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [sheetDrag, setSheetDrag] = useState(0)
  const [helpTopic, setHelpTopic] = useState<HelpTopic>('guide')
  const sheetStart = useRef<number | null>(null)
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
        // Padding range narrowed to 0-10%: legacy large values made the
        // artwork sit small in the TGS canvas, so migrate them back.
        if (typeof settings.padding === 'number') setPadding(settings.padding > 10 ? 3 : Math.max(0, settings.padding))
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
    const extensionAllowed = /\.(?:png|svg|xml)$/i.test(next.name)
    const typeAllowed = ['image/png', 'image/svg+xml', 'application/xml', 'text/xml'].includes(next.type)
    if (!typeAllowed && !extensionAllowed) {
      setError('That file type is not supported. Choose a PNG or an SVG/XML file.')
      haptic(tg, 'error')
      scrollCreateToArtwork()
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
    scrollCreateToArtwork()
  }, [scrollCreateToArtwork, tg])

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl) }, [sourceUrl])

  const currentSignature = file
    ? [file.name, file.size, file.lastModified, target, quality, motion, padding, removeBackground, tolerance].join('|')
    : ''
  const resultIsCurrent = Boolean(result && resultSignature && resultSignature === currentSignature)

  const convert = useCallback(async () => {
    if (!file || busy) return
    const signatureAtStart = [file.name, file.size, file.lastModified, target, quality, motion, padding, removeBackground, tolerance].join('|')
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
      sourceNote: prepared.sourceNote || '',
    })
    setResultSignature(signatureAtStart)
    setPreviewFormat(tgsBlob ? 'tgs' : webpBlob ? 'webp' : svg ? 'svg' : 'png')
    setNotice(messages.filter(Boolean).join(' '))
    setBusy(false)
    previewViewRef.current?.scrollTo({ top: 0 })
    setView('preview')
    haptic(tg, tgsBlob ? 'success' : 'warning')
  }, [busy, file, motion, padding, quality, removeBackground, target, tolerance, tg])

  async function download(blob: Blob | null, filename: string, contentType: string) {
    if (!blob || downloading) return
    setDownloading(filename)
    setError('')
    let handedToTelegram = false
    try {
      if (insideTelegram && tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
        const response = await fetch('/api/export', {
          method: 'POST',
          headers: { 'X-Export-Type': contentType, 'X-Export-Name': filename },
          body: blob,
        })
        const data = await response.json().catch(() => ({})) as { url?: string; error?: string }
        if (!response.ok || !data.url) throw new Error(data.error || 'The download could not be prepared.')
        handedToTelegram = true
        tg.downloadFile({ url: data.url, file_name: filename }, accepted => {
          setDownloading('')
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
      if (!handedToTelegram) setDownloading('')
    }
  }

  const reset = useCallback(() => {
    const run = () => {
      setFile(null)
      setSourceUrl('')
      setResult(null)
      setError('')
      setNotice('')
      createViewRef.current?.scrollTo({ top: 0 })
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
      if (file && !resultIsCurrent) {
        void convert()
      } else if (result?.tgsBlob) {
        void download(result.tgsBlob, `${baseName}.tgs`, 'application/x-tgsticker')
      } else if (!file) {
        picker.current?.click()
      } else {
        void convert()
      }
    }
  })

  useEffect(() => {
    secondaryActionRef.current = () => {
      if (result || file) reset()
    }
  })

  useEffect(() => {
    const button = tg?.MainButton || tg?.BottomButton
    if (!insideTelegram || !button) return
    const onClick = () => mainActionRef.current()
    button.onClick(onClick)
    const secondary = tg?.SecondaryButton
    const onSecondaryClick = () => secondaryActionRef.current()
    secondary?.onClick(onSecondaryClick)
    return () => {
      button.offClick(onClick)
      button.hide()
      secondary?.offClick(onSecondaryClick)
      secondary?.hide()
    }
  }, [insideTelegram, tg])

  useEffect(() => {
    const button = tg?.MainButton || tg?.BottomButton
    if (!insideTelegram || !button) return
    // Once the native buttons appear they never hide again: hiding them
    // resizes the Telegram WebView and the app visibly reloads/reflows.
    // They stay across Create/Preview switches — Download TGS signals the
    // result is ready, New artwork starts over, Create stays available.
    if ((file || result) && !buttonsLatched) setButtonsLatched(true)
    const showMain = Boolean(buttonsLatched || busy || downloading || file || result)
    if (!showMain) {
      button.hide()
    } else {
      const text = downloading
        ? 'Preparing download…'
        : busy
          ? 'Creating sticker…'
          : file && !resultIsCurrent
            ? result ? 'Create again' : target === 'emoji' ? 'Create custom emoji' : 'Create sticker'
            : result?.tgsBlob
              ? 'Download TGS'
              : !file
                ? 'Choose artwork'
                : 'Create again'
      button.setParams({
        text,
        color: tg?.themeParams?.button_color,
        text_color: tg?.themeParams?.button_text_color,
        is_active: !busy && !infoOpen && !downloading,
        is_visible: true,
        has_shine_effect: Boolean(file && !busy && view === 'create' && !resultIsCurrent),
      })
      if (busy || downloading) button.showProgress(false)
      else button.hideProgress()
    }
    const secondary = tg?.SecondaryButton
    if (secondary) {
      if (showMain && (!tg?.isVersionAtLeast || tg.isVersionAtLeast('7.10'))) {
        secondary.setParams({
          text: 'New artwork',
          position: 'left',
          color: tg?.themeParams?.secondary_bg_color,
          text_color: tg?.themeParams?.accent_text_color || tg?.themeParams?.link_color,
          is_active: !infoOpen && !downloading && Boolean(file || result),
          is_visible: true,
        })
      } else {
        secondary.hide()
      }
    }
  }, [busy, buttonsLatched, downloading, file, infoOpen, insideTelegram, result, resultIsCurrent, target, tg, view])

  const previewUrl = previewFormat === 'webp' ? webpUrl : previewFormat === 'png' ? pngUrl : svgUrl
  const select = (action: () => void) => () => { action(); haptic(tg, 'selection') }
  const openHelp = (topic: HelpTopic) => { setHelpTopic(topic); setInfoOpen(true); haptic(tg, 'selection') }
  const sheetTitle = helpTopic === 'quality' ? 'Tracing quality'
    : helpTopic === 'motion' ? 'TGS motion'
    : helpTopic === 'downloads' ? 'Downloads & packs'
    : 'How StickerForge works'
  const sheetSubtitle = helpTopic === 'quality' ? 'How your artwork becomes clean vector paths.'
    : helpTopic === 'motion' ? 'Movement presets for the animated TGS file.'
    : helpTopic === 'downloads' ? 'Which file to use, and how to add it to a pack.'
    : 'Formats, limits and tips for cleaner Telegram artwork.'

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="header-title">
          <strong>StickerForge</strong>
        </div>
      </header>

      <div className="views">
        <div
          className={`view${view === 'create' ? '' : ' is-hidden'}`}
          key="create" ref={createViewRef} aria-hidden={view !== 'create'}
        >
          <section className="hero">
            <button className="round-icon-button intro-help" onClick={() => openHelp('guide')} aria-label="How StickerForge works">
              <Info size={19} />
            </button>
            <HeroAnimation />
            <div className="format-pills" aria-label="Telegram limits">
              <span><strong>512²</strong> TGS canvas</span>
              <span><strong>64 KB</strong> max TGS</span>
              <span><strong>60 FPS</strong> loop</span>
              <span><strong>100²</strong> static emoji</span>
            </div>
          </section>

          <h2 className="group-title" ref={artworkRef}>Artwork</h2>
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
                  <small>PNG · SVG · XML · up to 10 MB</small>
                </button>
                <button className="list-row action-row" onClick={() => void choose(sampleArtworkFile())}>
                  <span className="row-icon tint-blue"><Sparkles size={19} /></span>
                  <span className="row-main"><strong>Try sample artwork</strong><small>See the full flow instantly</small></span>
                  <ChevronRight size={18} className="row-chevron" />
                </button>
              </>
            ) : (
              <div className="list-row selected-row">
                <span className="selected-thumb"><img src={sourceUrl} alt="Selected artwork" /></span>
                <span className="row-main">
                  <strong className="selected-name">{file.name}</strong>
                  <small>{formatBytes(file.size)} · {(file.type.split('/')[1] || file.name.split('.').pop() || 'FILE').toUpperCase()}</small>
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
              accept="image/png,image/svg+xml,application/xml,text/xml,.png,.svg,.xml"
              onChange={event => {
                const next = event.target.files?.[0]
                if (next) void choose(next)
                event.currentTarget.value = ''
              }}
            />
          </section>
          {error && <div className="message error-message" role="alert"><TriangleAlert size={17} />{error}</div>}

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

          <h2 className="group-title with-help">Tracing quality
            <button className="help-button" aria-label="About tracing quality" onClick={() => openHelp('quality')}><CircleHelp size={17} /></button>
          </h2>
          <section className="group padded-group">
            <Segmented
              options={qualityOptions}
              value={quality}
              columns={4}
              onChange={value => select(() => setQuality(value))()}
            />
            <p className="group-footnote">Flat-colour art is traced from exact ink contours. Gradients and detailed art use adaptive profiles until the TGS fits.</p>
          </section>

          <h2 className="group-title with-help">TGS motion
            <button className="help-button" aria-label="About tgs motion" onClick={() => openHelp('motion')}><CircleHelp size={17} /></button>
          </h2>
          <section className="group padded-group">
            <div className="chip-row motion-row" role="group" aria-label="TGS motion preset">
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
              tint="cyan"
              label="Padding"
              value={padding}
              display={`${padding}%`}
              min={0}
              max={10}
              onChange={setPadding}
            />
            <SliderRow
              icon={<SlidersHorizontal size={19} />}
              tint="amber"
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
              <span className="row-icon tint-teal"><Scissors size={19} /></span>
              <span className="row-main">
                <strong>Remove edge background</strong>
                <small>Only colours connected to the image edges</small>
              </span>
              <span className="toggle"><span /></span>
            </button>
          </section>

          {!insideTelegram && (
            <button
              className="primary-pill" disabled={!file || busy}
              onClick={() => resultIsCurrent ? setView('preview') : void convert()}
            >
              {busy
                ? <><LoaderCircle className="spin" size={19} /> Creating sticker…</>
                : resultIsCurrent
                  ? <><Eye size={19} /> View preview</>
                  : <><WandSparkles size={19} /> {result ? 'Create again' : target === 'emoji' ? 'Create custom emoji' : 'Create sticker'}</>}
            </button>
          )}
        </div>

        <div
          className={`view${view === 'preview' ? '' : ' is-hidden'}`}
          key="preview" ref={previewViewRef} aria-hidden={view !== 'preview'}
        >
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
<img className="image-preview" src={previewUrl} alt={`${previewFormat.toUpperCase()} output preview`} decoding="async" />
                  ) : (
                    <div className="preview-placeholder">This format is unavailable for the current artwork.</div>
                  )}
                </div>
                <div className="chip-row background-row" aria-label="Preview background">
                  {(['checker', 'dark', 'light'] as PreviewBackground[]).map(background => (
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
                    <span>Emoji size check</span>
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
                  <span className="row-icon tint-pink"><FileImage size={19} /></span>
                  <span className="row-main"><strong>TGS size</strong><small>{result.paths.toLocaleString()} paths · {result.vertices.toLocaleString()} vertices</small></span>
                  <span className="row-value">{formatBytes(result.tgsBytes)}</span>
                </div>
                <div className="list-row">
                  <span className="row-icon tint-orange"><Gauge size={19} /></span>
                  <span className="row-main"><strong>Profile</strong><small>{result.engine === 'contour' ? `Exact ink contours · ${result.paletteCoverage}% palette match` : 'Adaptive tracing profiles'}</small></span>
                  <span className="row-value">{result.profile}</span>
                </div>
                <div className="list-row">
                  <span className="row-icon tint-teal"><Sparkles size={19} /></span>
                  <span className="row-main"><strong>Motion</strong><small>{result.hasTransparency ? 'Transparency preserved' : 'No transparency detected'}</small></span>
                  <span className="row-value capitalize">{motion}</span>
                </div>
                {(result.backgroundRemoved || result.trimmed || result.attempts > 1 || result.sourceNote) && (
                  <div className="result-notes">
                    {result.backgroundRemoved && <span><Check size={14} /> Edge background removed</span>}
                    {result.trimmed && <span><Check size={14} /> Margins trimmed</span>}
                    {result.attempts > 1 && <span><Check size={14} /> {result.attempts} profiles checked</span>}
                    {result.sourceNote && <span><Check size={14} /> {result.sourceNote}</span>}
                  </div>
                )}
              </section>

              <h2 className="group-title with-help">Downloads
            <button className="help-button" aria-label="About downloads" onClick={() => openHelp('downloads')}><CircleHelp size={17} /></button>
          </h2>
              <section className="download-stack">
                <button
                  className="list-row download-row is-primary"
                  disabled={!result.tgsBlob || Boolean(downloading)}
                  onClick={() => void download(result.tgsBlob, `${baseName}.tgs`, 'application/x-tgsticker')}
                >
                  <span className="row-icon tint-blue"><Sparkles size={19} /></span>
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
                  <span className="row-icon tint-indigo"><FileImage size={19} /></span>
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
                  <span className="row-icon tint-rose"><ImageIcon size={19} /></span>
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
                  <span className="row-icon tint-amber"><FileCode2 size={19} /></span>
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
      </div>

      <nav className="tab-bar" aria-label="StickerForge sections">
        <span
          className="tab-indicator"
          style={{ transform: `translateX(${view === 'preview' ? 100 : 0}%)` }}
        />
        <button className={view === 'create' ? 'is-active' : ''} onClick={select(() => setView('create'))}>
          <WandSparkles size={21} /><span>Create</span>
        </button>
        <button className={view === 'preview' ? 'is-active' : ''} onClick={select(() => setView('preview'))}>
          <Eye size={21} /><span>Preview</span>
          {result && view !== 'preview' && <i className="tab-badge" />}
        </button>
      </nav>

      {infoOpen && (
        <div className="sheet-backdrop" role="presentation" onClick={() => setInfoOpen(false)}>
          <section
            className={`sheet${helpTopic === 'guide' ? '' : ' sheet-topic'}`} role="dialog" aria-modal="true" aria-labelledby="sheet-title"
            onClick={event => event.stopPropagation()}
            style={sheetDrag ? { transform: `translateY(${sheetDrag}px)`, animation: 'none' } : undefined}
          >
            <div
              className="sheet-top"
              onPointerDown={event => {
                sheetStart.current = event.clientY
                event.currentTarget.setPointerCapture(event.pointerId)
              }}
              onPointerMove={event => {
                if (sheetStart.current === null) return
                const delta = event.clientY - sheetStart.current
                if (delta > 0) setSheetDrag(delta)
              }}
              onPointerUp={() => {
                if (sheetDrag > 110) setInfoOpen(false)
                setSheetDrag(0)
                sheetStart.current = null
              }}
              onPointerCancel={() => { setSheetDrag(0); sheetStart.current = null }}
            >
              <div className="sheet-grabber" />
              <div className="sheet-header">
                <div>
                  <h2 id="sheet-title">{sheetTitle}</h2>
                  <p>{sheetSubtitle}</p>
                </div>
                <button className="round-icon-button" onClick={() => setInfoOpen(false)} aria-label="Close guide">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="sheet-body">
            {helpTopic === 'guide' && (<>
            <h3 className="group-title">Telegram limits</h3>
            <div className="group">
              <div className="list-row">
                <span className="row-icon tint-cyan"><Sparkles size={19} /></span>
                <span className="row-main"><strong>TGS animated sticker</strong><small>512 × 512 · 60 FPS · loops · max 3 s</small></span>
                <span className="row-value">64 KB</span>
              </div>
              <div className="list-row">
                <span className="row-icon tint-fuchsia"><Sticker size={19} /></span>
                <span className="row-main"><strong>Static sticker</strong><small>WebP/PNG · one side exactly 512 px</small></span>
                <span className="row-value">512 KB</span>
              </div>
              <div className="list-row">
                <span className="row-icon tint-emerald"><Smile size={19} /></span>
                <span className="row-main"><strong>Static custom emoji</strong><small>Exactly 100 × 100 px · Premium to use</small></span>
                <span className="row-value">100²</span>
              </div>
            </div>

            <h3 className="group-title">Conversion pipeline</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-sky"><WandSparkles size={19} /></span>
                <span className="row-main">
                  <strong>PNG → SVG → TGS</strong>
                  <small>Flat-colour art (including semi-transparent fills) is traced from its exact sub-pixel ink contours, so straight edges stay straight. Gradients and detailed art use adaptive tracing profiles until the TGS fits.</small>
                </span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-red"><FileCode2 size={19} /></span>
                <span className="row-main">
                  <strong>SVG/XML → TGS</strong>
                  <small>Groups, transforms, use references, CSS classes, strokes, opacity and gradients are flattened as vectors. SVGs with text, embedded images, clips, masks or filters are rendered first, then traced, so design-tool exports still convert.</small>
                </span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-lime"><FileImage size={19} /></span>
                <span className="row-main">
                  <strong>Static fallback</strong>
                  <small>WebP and PNG preserve the prepared pixels when detailed art cannot fit the 64 KB TGS limit without losing important detail.</small>
                </span>
              </div>
            </div>

            <h3 className="group-title">Add downloads to a pack</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-blue"><Sticker size={19} /></span>
                <span className="row-main">
                  <strong>Use the @Stickers bot</strong>
                  <small>Send /newanimated for stickers or /newemojipack for custom emoji, upload the downloaded .tgs file, choose an emoji, then /publish. Static WebP/PNG uses /newpack or /newemojipack.</small>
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

            </>)}
            {helpTopic === 'quality' && (<>
            <h3 className="group-title">Which one should I pick?</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-violet"><Gauge size={19} /></span>
                <span className="row-main"><strong>Auto — best for most artwork</strong><small>Flat-colour art is traced from its exact ink contours. Detailed art tries adaptive profiles until the TGS fits Telegram's 64 KB limit.</small></span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-pink"><Sparkles size={19} /></span>
                <span className="row-main"><strong>Detail — sharpest</strong><small>Keeps the most small detail and the tightest outlines. Use it for clean logos and icons.</small></span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-orange"><Check size={19} /></span>
                <span className="row-main"><strong>Balanced / Compact — cleaner, smaller</strong><small>Smooths noisy edges and drops tiny specks. Use these when Detail looks rough or the TGS is too big.</small></span>
              </div>
            </div>
            <h3 className="group-title">Good to know</h3>
            <div className="group sheet-tips">
              <p><Check size={15} /> Transparent, flat-colour artwork traces sharpest — including semi-transparent fills.</p>
              <p><Check size={15} /> Gradients and photos are simplified into colour bands; static WebP keeps them exact.</p>
              <p><Check size={15} /> Tracing reconstructs artwork as vectors, it does not copy pixels.</p>
            </div>
            </>)}
            {helpTopic === 'motion' && (<>
            <h3 className="group-title">Presets</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-teal"><Sticker size={19} /></span>
                <span className="row-main"><strong>Still</strong><small>No movement. The sharpest, smallest TGS — best for logos and custom emoji.</small></span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-indigo"><Sparkles size={19} /></span>
                <span className="row-main"><strong>Bounce / Pulse / Wiggle / Float</strong><small>Gentle looping movement of the whole artwork, 2 seconds at 60 FPS. Extra padding is added automatically so nothing leaves the 512 × 512 canvas.</small></span>
              </div>
            </div>
            <h3 className="group-title">Telegram limits</h3>
            <div className="group sheet-tips">
              <p><Check size={15} /> TGS canvas is always 512 × 512, even for custom emoji — Telegram scales it down.</p>
              <p><Check size={15} /> Maximum 3 seconds, 60 FPS, 64 KB, and it must loop.</p>
              <p><Check size={15} /> Motion only affects the TGS file, not WebP/PNG/SVG downloads.</p>
            </div>
            </>)}
            {helpTopic === 'downloads' && (<>
            <h3 className="group-title">Which file?</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-rose"><Sparkles size={19} /></span>
                <span className="row-main"><strong>TGS — animated sticker / emoji</strong><small>Vector animation, 512 × 512, max 64 KB. This is the main file for @Stickers.</small></span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-amber"><FileImage size={19} /></span>
                <span className="row-main"><strong>WebP / PNG — static</strong><small>Exact pixels with transparency. Stickers get one side at 512 px, custom emoji exactly 100 × 100.</small></span>
              </div>
              <div className="list-row align-start">
                <span className="row-icon tint-cyan"><FileCode2 size={19} /></span>
                <span className="row-main"><strong>SVG — editable vector</strong><small>Open it in Illustrator, Figma or Inkscape to tweak paths and colours.</small></span>
              </div>
            </div>
            <h3 className="group-title">Add to a pack</h3>
            <div className="group">
              <div className="list-row align-start">
                <span className="row-icon tint-fuchsia"><Sticker size={19} /></span>
                <span className="row-main"><strong>Use the @Stickers bot</strong><small>Send /newanimated for stickers or /newemojipack for custom emoji, upload the downloaded .tgs file, choose an emoji, then /publish. Static WebP/PNG uses /newpack or /newemojipack.</small></span>
              </div>
            </div>
            </>)}

            <p className="sheet-debug">
              {tg ? `viewport ${tg.viewportHeight ?? '-'} / stable ${tg.viewportStableHeight ?? '-'} · safe bottom ${tg.safeAreaInset?.bottom ?? '-'} · content bottom ${tg.contentSafeAreaInset?.bottom ?? '-'} · fullscreen ${String(tg.isFullscreen ?? '-')}` : 'browser mode'}
            </p>
            <button className="primary-pill sheet-done" onClick={() => setInfoOpen(false)}>Got it</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

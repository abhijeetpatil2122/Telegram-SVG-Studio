import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, FileCode2, FileImage, ImagePlus, Info,
  LoaderCircle, RefreshCw, X
} from 'lucide-react'

type TelegramWebApp = {
  version?: string
  platform?: string
  colorScheme?: 'light' | 'dark'
  themeParams?: Record<string, string>
  safeAreaInset?: { top?: number; right?: number; bottom?: number; left?: number }
  contentSafeAreaInset?: { top?: number; right?: number; bottom?: number; left?: number }
  ready?: () => void
  expand?: () => void
  isVersionAtLeast?: (version: string) => boolean
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  setBottomBarColor?: (color: string) => void
  downloadFile?: (params: { url: string; file_name: string }, callback?: (accepted: boolean) => void) => void
  showPopup?: (params: { title?: string; message: string; buttons?: { id: string; type?: 'default' | 'destructive' | 'ok'; text: string }[] }, callback?: (id?: string) => void) => void
  BackButton?: { show: () => void; hide: () => void; onClick: (callback: () => void) => void; offClick: (callback: () => void) => void }
  onEvent?: (event: string, callback: () => void) => void
  offEvent?: (event: string, callback: () => void) => void
}
declare global { interface Window { Telegram?: { WebApp?: TelegramWebApp } } }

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

function applyTelegramTheme(tg?: TelegramWebApp) {
  if (!tg) return
  const root = document.documentElement
  Object.entries(themeVars).forEach(([key, cssName]) => {
    const value = tg.themeParams?.[key]
    if (value) root.style.setProperty(cssName, value)
  })
  root.dataset.telegramTheme = tg.colorScheme || 'dark'
  root.style.colorScheme = tg.colorScheme || 'dark'
  setInsets('safe-area-inset', tg.safeAreaInset)
  setInsets('content-safe-area-inset', tg.contentSafeAreaInset)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tg.themeParams?.secondary_bg_color || tg.themeParams?.bg_color || '#18181b')
  tg.setHeaderColor?.('secondary_bg_color')
  tg.setBackgroundColor?.('secondary_bg_color')
  tg.setBottomBarColor?.('secondary_bg_color')
}

function isSvgDocument(file: File): boolean {
  return file.type === 'image/svg+xml' ||
    file.type === 'application/xml' ||
    file.type === 'text/xml' ||
    /\.(?:svg|xml)$/i.test(file.name)
}

function fileBaseName(file: File) {
  return (file.name.replace(/\.[^.]+$/, '') || 'telegram-sticker').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)
}

function bytes(value: number) {
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`
}

async function renderWebp(file: File): Promise<{ blob: Blob; hasTransparency: boolean; hasInteriorTransparency: boolean }> {
  let previewSource: Blob = file
  let sourceWidth = 0
  let sourceHeight = 0

  if (isSvgDocument(file)) {
    const source = await file.text()
    const root = source.match(/<svg\b([^>]*)>/i)
    const viewBox = root?.[1].match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().split(/[ ,]+/).map(Number)
    const width = Number(root?.[1].match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1])
    const height = Number(root?.[1].match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1])
    sourceWidth = Number.isFinite(width) && width > 0 ? width : viewBox?.length === 4 ? viewBox[2] : 512
    sourceHeight = Number.isFinite(height) && height > 0 ? height : viewBox?.length === 4 ? viewBox[3] : 512

    // Add intrinsic dimensions when an SVG has only a viewBox, so browser
    // image decoding uses the vector's actual ratio instead of 300×150.
    if (root && (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0)) {
      const attrs = root[1]
        .replace(/\swidth\s*=\s*["'][^"']*["']/i, '')
        .replace(/\sheight\s*=\s*["'][^"']*["']/i, '')
      const adjusted = '<svg' + attrs + ' width="' + sourceWidth + '" height="' + sourceHeight + '">'
      previewSource = new Blob([source.replace(root[0], adjusted)], { type: 'image/svg+xml' })
    }
  }

  const sourceUrl = URL.createObjectURL(previewSource)
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    if (!sourceWidth) sourceWidth = image.naturalWidth
    if (!sourceHeight) sourceHeight = image.naturalHeight
    const scale = Math.min(512 / sourceWidth, 512 / sourceHeight)
    const width = Math.max(1, Math.round(sourceWidth * scale))
    const height = Math.max(1, Math.round(sourceHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
    if (!context) throw new Error('WebP canvas is not available on this device.')
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)

    const pixels = context.getImageData(0, 0, width, height).data
    let hasTransparency = false
    let minX = width, minY = height, maxX = -1, maxY = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = pixels[(y * width + x) * 4 + 3]
        if (alpha < 255) hasTransparency = true
        if (alpha > 0) {
          minX = Math.min(minX, x); minY = Math.min(minY, y)
          maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
        }
      }
    }
    // Transparent pixels inside the visible-pixel bounds are retained too.
    // This catches accidental holes (for example, a black eye erased during
    // a previous background-removal step) without guessing their replacement.
    let hasInteriorTransparency = false
    if (maxX > minX && maxY > minY) {
      for (let y = minY + 1; y < maxY && !hasInteriorTransparency; y++) {
        for (let x = minX + 1; x < maxX; x++) {
          if (pixels[(y * width + x) * 4 + 3] === 0) {
            hasInteriorTransparency = true
            break
          }
        }
      }
    }

    for (const quality of [0.98, 0.96, 0.93, 0.90, 0.86]) {
      const output = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('This browser could not encode WebP.')), 'image/webp', quality)
      })
      if (output.size <= 512 * 1024) return { blob: output, hasTransparency, hasInteriorTransparency }
    }
    throw new Error('This image cannot fit Telegram’s 512 KB static-sticker limit.')
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}
async function uploadExport(blob: Blob, name: string, type: string): Promise<string> {
  const response = await fetch('/api/export', {
    method: 'POST',
    headers: { 'X-Export-Type': type, 'X-Export-Name': name },
    body: blob,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Could not prepare the download.')
  return result.url as string
}

function TgsPreview({ src }: { src: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    // Load the heavy Lottie renderer only when the user opens a TGS preview.
    // @ts-ignore The package exposes its TGS web component through this ESM file.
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
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [svg, setSvg] = useState('')
  const [tgsBlob, setTgsBlob] = useState<Blob | null>(null)
  const [webpBlob, setWebpBlob] = useState<Blob | null>(null)
  const [tgsUrl, setTgsUrl] = useState('')
  const [webpUrl, setWebpUrl] = useState('')
  const [svgUrl, setSvgUrl] = useState('')
  const [tgsSize, setTgsSize] = useState(0)
  const [pathCount, setPathCount] = useState(0)
  const [profileName, setProfileName] = useState('')
  const [tgsError, setTgsError] = useState('')
  const [webpHasTransparency, setWebpHasTransparency] = useState(false)
  const [hasInteriorTransparency, setHasInteriorTransparency] = useState(false)
  const [previewMode, setPreviewMode] = useState<'tgs' | 'webp' | 'svg'>('tgs')
  const [infoOpen, setInfoOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const tg = window.Telegram?.WebApp

  const svgPreviewUrl = useMemo(() => svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : '', [svg])
  const tgsPreviewUrl = useMemo(() => tgsBlob ? URL.createObjectURL(tgsBlob) : '', [tgsBlob])
  const webpPreviewUrl = useMemo(() => webpBlob ? URL.createObjectURL(webpBlob) : '', [webpBlob])
  const baseName = file ? fileBaseName(file) : 'telegram-sticker'

  useEffect(() => {
    applyTelegramTheme(tg)
    tg?.ready?.()
    tg?.expand?.()
    const update = () => applyTelegramTheme(tg)
    tg?.onEvent?.('themeChanged', update)
    tg?.onEvent?.('safeAreaChanged', update)
    tg?.onEvent?.('contentSafeAreaChanged', update)
    return () => {
      tg?.offEvent?.('themeChanged', update)
      tg?.offEvent?.('safeAreaChanged', update)
      tg?.offEvent?.('contentSafeAreaChanged', update)
    }
  }, [tg])

  useEffect(() => {
    if (!infoOpen) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInfoOpen(false)
    }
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

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl) }, [sourceUrl])
  useEffect(() => () => { if (svgPreviewUrl) URL.revokeObjectURL(svgPreviewUrl) }, [svgPreviewUrl])
  useEffect(() => () => { if (tgsPreviewUrl) URL.revokeObjectURL(tgsPreviewUrl) }, [tgsPreviewUrl])
  useEffect(() => () => { if (webpPreviewUrl) URL.revokeObjectURL(webpPreviewUrl) }, [webpPreviewUrl])

  function clearResult() {
    setSvg('')
    setTgsBlob(null)
    setWebpBlob(null)
    setTgsUrl('')
    setWebpUrl('')
    setSvgUrl('')
    setTgsSize(0)
    setPathCount(0)
    setProfileName('')
    setTgsError('')
    setWebpHasTransparency(false)
    setHasInteriorTransparency(false)
    setPreviewMode('tgs')
  }

  async function choose(next: File) {
    const extensionAllowed = /\.(?:png|jpe?g|svg|xml)$/i.test(next.name)
    if (!['image/png', 'image/jpeg', 'image/svg+xml', 'application/xml', 'text/xml'].includes(next.type) && !extensionAllowed) {
      setError('Choose a PNG, JPEG, SVG or SVG-based XML file.')
      return
    }
    if (!['image/png', 'image/jpeg'].includes(next.type) && !isSvgDocument(next)) {
      setError('XML files are accepted only when they contain an SVG document.')
      return
    }
    if (next.size > 4 * 1024 * 1024) {
      setError('Files are limited to 4 MB.')
      return
    }

    let previewFile: Blob = next
    if (isSvgDocument(next)) {
      try {
        const source = await next.text()
        if (!/<svg\b/i.test(source) || /<!DOCTYPE|<!ENTITY/i.test(source)) {
          setError('This XML file does not contain a supported SVG document.')
          return
        }
        previewFile = new Blob([source], { type: 'image/svg+xml' })
      } catch {
        setError('The SVG/XML file could not be read.')
        return
      }
    }

    setFile(next)
    setSourceUrl(URL.createObjectURL(previewFile))
    clearResult()
    setError('')
    setNotice('')
  }

  async function convert() {
    if (!file) return
    setBusy(true)
    setError('')
    setNotice('')
    clearResult()

    const messages: string[] = []
    let hasOutput = false
    let hasTgsOutput = false
    let hasWebpOutput = false
    let hasSvgOutput = false

    // Make the static export independently of vector tracing. A detailed image
    // can still produce a useful source-faithful WebP when TGS exceeds 64 KB.
    try {
      const webp = await renderWebp(file)
      setWebpBlob(webp.blob)
      setWebpHasTransparency(webp.hasTransparency)
      setHasInteriorTransparency(webp.hasInteriorTransparency)
      hasWebpOutput = true
      hasOutput = true
      try {
        const webpLink = await uploadExport(webp.blob, baseName + '.webp', 'image/webp')
        setWebpUrl(webpLink)
      } catch {
        messages.push('The WebP preview is ready, but its download could not be hosted.')
      }
    } catch (webpError) {
      messages.push(webpError instanceof Error ? webpError.message : 'Static WebP export is unavailable.')
    }

    // Vector tracing and TGS packaging are a separate pipeline. The API can
    // return an SVG even when every TGS profile exceeds the Telegram size cap.
    try {
      const response = await fetch('/api/vectorize', {
        method: 'POST',
        headers: { 'Content-Type': isSvgDocument(file) ? 'image/svg+xml' : file.type, 'X-Trace-Options': JSON.stringify({ removeBackground: true }) },
        body: file,
      })
      const result = await response.json()
      if (!response.ok) {
        messages.push(result.error || 'Vector tracing failed. The static WebP may still be available.')
        setTgsError(result.error || 'TGS conversion was unavailable.')
      } else if (typeof result.svg === 'string' && result.svg.length) {
        setSvg(result.svg)
        hasSvgOutput = true
        hasOutput = true
        setPathCount(result.paths || 0)
        setProfileName(result.profile || 'Detailed')

        if (typeof result.tgs === 'string' && result.tgs.length) {
          const binary = Uint8Array.from(atob(result.tgs), char => char.charCodeAt(0))
          const nextTgsBlob = new Blob([binary], { type: 'application/x-tgsticker' })
          setTgsBlob(nextTgsBlob)
          setTgsSize(result.tgsBytes || nextTgsBlob.size)
          hasTgsOutput = true

          try {
            const tgsLink = await uploadExport(nextTgsBlob, baseName + '.tgs', 'application/x-tgsticker')
            setTgsUrl(tgsLink)
          } catch {
            messages.push('The TGS preview is ready, but its download could not be hosted.')
          }
        } else {
          const reason = result.tgsError || 'This artwork did not fit Telegram’s 64 KB TGS limit.'
          setTgsError(reason)
          messages.push(reason)
        }

        try {
          const svgLink = await uploadExport(new Blob([result.svg], { type: 'image/svg+xml' }), baseName + '.svg', 'image/svg+xml')
          setSvgUrl(svgLink)
        } catch {
          messages.push('The editable SVG preview is ready, but its download could not be hosted.')
        }
      } else {
        const reason = result.error || 'No editable vector artwork was produced.'
        messages.push(reason)
        setTgsError(reason)
      }
    } catch (vectorError) {
      const reason = vectorError instanceof Error ? vectorError.message : 'Vector tracing failed.'
      messages.push(reason)
      setTgsError(reason)
    }

    if (!hasOutput && messages.length) setError(messages[0])
    setPreviewMode(hasTgsOutput ? 'tgs' : hasWebpOutput ? 'webp' : hasSvgOutput ? 'svg' : 'tgs')
    setNotice(messages.filter(message => message.includes('download could not be hosted')).join(' '))
    setBusy(false)
  }
  function download(url: string, fileName: string) {
    if (!url) return
    if (tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
      tg.downloadFile({ url, file_name: fileName }, accepted => {
        setNotice(accepted ? `${fileName} download accepted by Telegram.` : 'Download cancelled.')
      })
      return
    }
    window.location.assign(url)
    setNotice('Opening the prepared file download…')
  }

  function reset() {
    const run = () => {
      setFile(null)
      setSourceUrl('')
      clearResult()
      setError('')
      setNotice('')
    }
    if (tg?.showPopup) {
      tg.showPopup({
        title: 'Start a new sticker?',
        message: 'Your current image and previews will be cleared.',
        buttons: [{ id: 'cancel', text: 'Keep image' }, { id: 'reset', type: 'destructive', text: 'Start over' }],
      }, id => { if (id === 'reset') run() })
    } else if (window.confirm('Clear the current image and start over?')) run()
  }

  const hasResults = Boolean(tgsPreviewUrl || webpPreviewUrl || svgPreviewUrl)

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-icon"><FileImage size={21} /></span>
          <div><strong>Sticker Studio</strong><span>PNG · JPEG · SVG · TGS · WebP</span></div>
        </div>
        <button className="header-info-button" onClick={() => setInfoOpen(true)} aria-label="How it works and file limits">
          <Info size={17} /><span>How it works</span>
        </button>
      </header>

      <section className="surface upload-surface">
        <div className="section-title">
          <div><h1>Create a sticker</h1><p>Drop in artwork and prepare Telegram sticker files.</p></div>
          <span className="section-index">01</span>
        </div>

        {!file ? (
          <button
            className={`upload-zone${dragging ? ' is-dragging' : ''}`}
            onClick={() => picker.current?.click()}
            onDragOver={event => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => { event.preventDefault(); setDragging(false); const next = event.dataTransfer.files[0]; if (next) choose(next) }}
          >
            <span className="upload-symbol"><ImagePlus size={25} /></span>
            <strong>Choose image</strong>
            <span>Tap to browse your files</span>
            <small>PNG · JPG · SVG · XML · Up to 4 MB</small>
          </button>
        ) : (
          <div className="selected-file">
            <div className="selected-thumb"><img src={sourceUrl} alt="Selected artwork" /></div>
            <div className="selected-meta">
              <strong>{file.name}</strong>
              <span>{bytes(file.size)} · {(file.type.split('/')[1] || file.name.split('.').pop() || 'FILE').toUpperCase()}</span>
              <button className="inline-action" onClick={() => picker.current?.click()}>Replace image</button>
            </div>
            <button className="round-icon-button" aria-label="Remove image" onClick={() => { setFile(null); setSourceUrl(''); clearResult(); setError(''); setNotice('') }}><X size={18} /></button>
          </div>
        )}

        <input ref={picker} type="file" accept="image/png,image/jpeg,image/svg+xml,application/xml,text/xml,.png,.jpg,.jpeg,.svg,.xml" hidden onChange={event => { const next = event.target.files?.[0]; if (next) choose(next); event.currentTarget.value = '' }} />

        <button className="primary-pill" disabled={!file || busy} onClick={convert}>
          {busy ? <><LoaderCircle className="spin" size={19} /> Creating sticker…</> : <><ImagePlus size={19} /> Create sticker</>}
        </button>
        <p className="action-hint">Transparent artwork gives the cleanest vector sticker.</p>
        {error && <div className="message error-message">{error}</div>}
      </section>

      {hasResults && (
        <section className="surface result-surface">
          <div className="result-heading">
            <div><h2>Sticker preview</h2><p>Choose a format to inspect its output.</p></div>
            <span className={`result-status ${tgsPreviewUrl ? 'is-ready' : 'is-warning'}`}>{tgsPreviewUrl ? 'TGS ready' : 'Static / vector'}</span>
          </div>

          <div className="preview-tabs" role="tablist" aria-label="Preview format">
            <button className={previewMode === 'tgs' ? 'is-active' : ''} role="tab" aria-selected={previewMode === 'tgs'} onClick={() => setPreviewMode('tgs')}>
              <FileImage size={16} /><span>TGS</span>
            </button>
            <button className={previewMode === 'webp' ? 'is-active' : ''} role="tab" aria-selected={previewMode === 'webp'} onClick={() => setPreviewMode('webp')}>
              <ImagePlus size={16} /><span>WebP</span>
            </button>
            <button className={previewMode === 'svg' ? 'is-active' : ''} role="tab" aria-selected={previewMode === 'svg'} onClick={() => setPreviewMode('svg')}>
              <FileCode2 size={16} /><span>SVG</span>
            </button>
          </div>

          <div className="preview-stage">
            {previewMode === 'tgs' && (
              tgsPreviewUrl
                ? <TgsPreview src={tgsPreviewUrl} />
                : <div className="preview-placeholder">{tgsError || 'A TGS file could not be created for this artwork.'}</div>
            )}
            {previewMode === 'webp' && (
              webpPreviewUrl
                ? <img className="image-preview" src={webpPreviewUrl} alt="Static WebP output preview" decoding="async" />
                : <div className="preview-placeholder">The static WebP export could not be created.</div>
            )}
            {previewMode === 'svg' && (
              svgPreviewUrl
                ? <img className="image-preview" src={svgPreviewUrl} alt="Editable SVG output preview" decoding="async" />
                : <div className="preview-placeholder">The editable SVG source could not be created.</div>
            )}
          </div>

          <div className="preview-caption">
            {previewMode === 'tgs' && <>
              <strong>Animated sticker · TGS</strong>
              <span>{tgsPreviewUrl ? 'Telegram vector format · 512 × 512 · 60 FPS' : tgsError || 'This artwork could not be represented within Telegram’s TGS constraints.'}</span>
            </>}
            {previewMode === 'webp' && <>
              <strong>Static sticker · WebP</strong>
              <span>{!webpHasTransparency ? 'The original background is retained. Telegram static stickers require transparency.' : hasInteriorTransparency ? 'The source has transparent cutouts inside the artwork; those pixels remain transparent.' : 'Original artwork pixels and transparency are preserved.'}</span>
            </>}
            {previewMode === 'svg' && <>
              <strong>Editable vector · SVG</strong>
              <span>Scalable source artwork. SVG itself is not a Telegram sticker upload format.</span>
            </>}
          </div>

          {previewMode === 'tgs' && tgsPreviewUrl && (
            <div className="export-stats">
              <div><strong>{bytes(tgsSize)}</strong><span>TGS SIZE</span></div>
              <div><strong>{pathCount.toLocaleString()}</strong><span>PATHS</span></div>
              <div><strong>{profileName || 'Auto'}</strong><span>PROFILE</span></div>
            </div>
          )}

          <div className="download-section">
            <div className="download-heading">
              <div><strong>Downloads</strong><span>Each file is prepared separately.</span></div>
              <button className="new-file-pill" onClick={reset}><RefreshCw size={15} /> New</button>
            </div>
            <div className="download-list">
              <button className="download-pill is-primary" disabled={!tgsUrl} onClick={() => tgsUrl && download(tgsUrl, baseName + '.tgs')}>
                <span><strong>Download TGS</strong><small>{tgsUrl ? 'Telegram animated vector sticker' : tgsError || 'TGS export is unavailable'}</small></span>
                <ArrowDownToLine size={19} />
              </button>
              <button className="download-pill" disabled={!webpUrl} onClick={() => webpUrl && download(webpUrl, baseName + '.webp')}>
                <span><strong>Download WebP</strong><small>{webpUrl ? 'Static image · up to 512 KB' : 'Static WebP export is unavailable'}</small></span>
                <ArrowDownToLine size={19} />
              </button>
              <button className="download-pill" disabled={!svgUrl} onClick={() => svgUrl && download(svgUrl, baseName + '.svg')}>
                <span><strong>Download SVG</strong><small>{svgUrl ? 'Editable vector source' : 'SVG export is unavailable'}</small></span>
                <ArrowDownToLine size={19} />
              </button>
            </div>
          </div>

          {notice && <p className="status-note" role="status">{notice}</p>}
        </section>
      )}

      <footer className="app-footer"><span>Sticker Studio</span><button onClick={() => setInfoOpen(true)}>Formats & limits</button></footer>

      {infoOpen && (
        <div className="info-sheet-backdrop" role="presentation" onClick={() => setInfoOpen(false)}>
          <section className="info-sheet" role="dialog" aria-modal="true" aria-labelledby="info-sheet-title" onClick={event => event.stopPropagation()}>
            <div className="info-sheet-grabber" />
            <div className="info-sheet-header">
              <div>
                <h2 id="info-sheet-title">How Sticker Studio works</h2>
                <p>Formats, limits and tips for cleaner Telegram stickers.</p>
              </div>
              <button className="round-icon-button" onClick={() => setInfoOpen(false)} aria-label="Close information"><X size={18} /></button>
            </div>

            <div className="info-sheet-block">
              <h3>Telegram limits</h3>
              <div className="info-limit-grid">
                <div><strong>4 MB</strong><span>Input image</span></div>
                <div><strong>64 KB</strong><span>TGS file</span></div>
                <div><strong>512 KB</strong><span>Static WebP</span></div>
              </div>
              <p>TGS uses a 512 × 512 canvas at up to 60 FPS for no more than 3 seconds. This app exports a still loop. Static WebP needs transparency and one side exactly 512 px.</p>
            </div>
            <div className="info-sheet-block">
              <h3>Three output formats</h3>
              <div className="info-format-row"><span className="info-format-icon"><FileImage size={18} /></span><div><strong>TGS · Animated vector sticker</strong><p>For clean illustrations and logos. More tiny shapes mean a larger file, and Telegram enforces the 64 KB limit.</p></div></div>
              <div className="info-format-row"><span className="info-format-icon"><ImagePlus size={18} /></span><div><strong>WebP · Static sticker</strong><p>Rendered from the original image or SVG/XML source, preserving transparency. Best when the exact detail matters more than vector scaling.</p></div></div>
              <div className="info-format-row"><span className="info-format-icon"><FileCode2 size={18} /></span><div><strong>SVG/XML · Editable vector source</strong><p>Upload SVG or XML-formatted SVG directly. Groups and transforms are flattened; circles, ellipses, rectangles, polygons, polylines and filled paths become vectors. Hex, RGB and common named solid colours are normalized. Strokes, lines, text, embedded images, gradients, masks, filters and clipping effects are not yet supported.</p></div></div>
            </div>
            <div className="info-sheet-block">
              <h3>Better source artwork</h3>
              <ul>
                <li>Use PNG or SVG/XML with a real transparent background.</li>
                <li>Keep important marks, eyes and small details opaque in the source alpha channel.</li>
                <li>Prefer flat colours and clear edges. Photos, gradients and noisy textures can exceed the TGS limit.</li>
              </ul>
            </div>

            <button className="info-sheet-done" onClick={() => setInfoOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </main>
  )
}

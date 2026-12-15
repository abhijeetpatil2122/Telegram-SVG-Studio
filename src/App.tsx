import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, Check, FileCode2, FileImage, ImagePlus, Info,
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

function fileBaseName(file: File) {
  return (file.name.replace(/\.[^.]+$/, '') || 'telegram-sticker').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)
}

function bytes(value: number) {
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`
}

async function renderWebp(file: File): Promise<{ blob: Blob; hasTransparency: boolean }> {
  const sourceUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    const scale = Math.min(512 / image.naturalWidth, 512 / image.naturalHeight)
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
    if (!context) throw new Error('WebP canvas is not available on this device.')
    context.clearRect(0, 0, width, height)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)

    // Static WebP is a raster export, so use the original pixels rather than
    // rasterizing the traced SVG (which can lose detail and appear soft).
    const pixels = context.getImageData(0, 0, width, height).data
    let hasTransparency = false
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 255) { hasTransparency = true; break }
    }

    for (const quality of [0.98, 0.96, 0.93, 0.90, 0.86]) {
      const output = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('This browser could not encode WebP.')), 'image/webp', quality)
      })
      if (output.size <= 512 * 1024) return { blob: output, hasTransparency }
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
  const [infoOpen, setInfoOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const [previewMode, setPreviewMode] = useState<'tgs' | 'webp' | 'svg'>('tgs')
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
    setPreviewMode('tgs')
  }

  function choose(next: File) {
    if (!['image/png', 'image/jpeg'].includes(next.type)) {
      setError('Choose a PNG or JPEG image.')
      return
    }
    if (next.size > 4 * 1024 * 1024) {
      setError('Images are limited to 4 MB.')
      return
    }
    setFile(next)
    setSourceUrl(URL.createObjectURL(next))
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
    let hasTgs = false
    let hasWebp = false
    let hasSvg = false

    // Make the static export independently of vector tracing. A detailed image
    // can still produce a useful source-faithful WebP when TGS exceeds 64 KB.
    try {
      const webp = await renderWebp(file)
      setWebpBlob(webp.blob)
      setWebpHasTransparency(webp.hasTransparency)
      hasWebp = true
      try {
        const webpLink = await uploadExport(webp.blob, baseName + '.webp', 'image/webp')
        setWebpUrl(webpLink)
      } catch {
        messages.push('The WebP preview is ready, but its download could not be hosted.')
      }
      if (!webp.hasTransparency) {
        messages.push('This source has no transparent pixels. The WebP keeps the original background and may not be accepted as a Telegram static sticker; Telegram requires transparency.')
      }
    } catch (webpError) {
      messages.push(webpError instanceof Error ? webpError.message : 'Static WebP export is unavailable.')
    }

    // Vector tracing and TGS packaging are a separate pipeline. The API can
    // return an SVG even when every TGS profile exceeds the Telegram size cap.
    try {
      const response = await fetch('/api/vectorize', {
        method: 'POST',
        headers: { 'Content-Type': file.type, 'X-Trace-Options': JSON.stringify({ removeBackground: true }) },
        body: file,
      })
      const result = await response.json()
      if (!response.ok) {
        messages.push(result.error || 'Vector tracing failed. The static WebP may still be available.')
        setTgsError(result.error || 'TGS conversion was unavailable.')
      } else if (typeof result.svg === 'string' && result.svg.length) {
        setSvg(result.svg)
        hasSvg = true
        setPathCount(result.paths || 0)
        setProfileName(result.profile || 'Detailed')

        if (typeof result.tgs === 'string' && result.tgs.length) {
          const binary = Uint8Array.from(atob(result.tgs), char => char.charCodeAt(0))
          const nextTgsBlob = new Blob([binary], { type: 'application/x-tgsticker' })
          setTgsBlob(nextTgsBlob)
          setTgsSize(result.tgsBytes || nextTgsBlob.size)
          hasTgs = true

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

    setPreviewMode(hasTgs ? 'tgs' : hasWebp ? 'webp' : hasSvg ? 'svg' : 'tgs')
    setNotice(messages.length ? messages.join(' ') : hasTgs
      ? 'The TGS preview is rendered from the exact exported .tgs file.'
      : 'The available source exports are ready.')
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
          <div><strong>Sticker Studio</strong><span>PNG · JPEG · TGS · WebP</span></div>
        </div>
        <button className="header-info-button" onClick={() => setInfoOpen(true)} aria-label="How it works and file limits">
          <Info size={17} /><span>How it works</span>
        </button>
      </header>

      <section className="surface upload-surface">
        <div className="section-title">
          <div><h1>Create a sticker</h1><p>Choose an image. We’ll prepare Telegram formats automatically.</p></div>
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
            <small>PNG or JPG · Up to 4 MB</small>
          </button>
        ) : (
          <div className="selected-file">
            <div className="selected-thumb"><img src={sourceUrl} alt="Selected artwork" /></div>
            <div className="selected-meta">
              <strong>{file.name}</strong>
              <span>{bytes(file.size)} · {file.type.split('/')[1].toUpperCase()}</span>
              <button className="inline-action" onClick={() => picker.current?.click()}>Replace image</button>
            </div>
            <button className="round-icon-button" aria-label="Remove image" onClick={() => { setFile(null); setSourceUrl(''); clearResult(); setError(''); setNotice('') }}><X size={18} /></button>
          </div>
        )}

        <input ref={picker} type="file" accept="image/png,image/jpeg" hidden onChange={event => { const next = event.target.files?.[0]; if (next) choose(next); event.currentTarget.value = '' }} />

        <button className="primary-pill" disabled={!file || busy} onClick={convert}>
          {busy ? <><LoaderCircle className="spin" size={19} /> Creating sticker…</> : <><ImagePlus size={19} /> Create sticker</>}
        </button>
        <p className="action-hint">Automatic illustration profile · No sliders or manual tracing setup</p>
        {error && <div className="message error-message">{error}</div>}
      </section>

      {hasResults && (
        <section className="surface result-surface">
          <div className="section-title result-title">
            <div><h2>Your exports</h2><p>Each preview shows the file that will be downloaded.</p></div>
            <span className="valid-pill">{tgsPreviewUrl ? <><Check size={14} /> TGS ready</> : <><Info size={14} /> TGS unavailable</>}</span>
          </div>

          <div className="preview-tabs" role="tablist" aria-label="Sticker preview format">
            {tgsPreviewUrl && <button className={previewMode === 'tgs' ? 'active' : ''} onClick={() => setPreviewMode('tgs')}>TGS</button>}
            {webpPreviewUrl && <button className={previewMode === 'webp' ? 'active' : ''} onClick={() => setPreviewMode('webp')}>WebP</button>}
            {svgPreviewUrl && <button className={previewMode === 'svg' ? 'active' : ''} onClick={() => setPreviewMode('svg')}>SVG source</button>}
          </div>

          <div className="preview-stage">
            {previewMode === 'tgs' && tgsPreviewUrl && <TgsPreview src={tgsPreviewUrl} />}
            {previewMode === 'webp' && <img className="image-preview" src={webpPreviewUrl} alt="Generated static WebP sticker" decoding="async" />}
            {previewMode === 'svg' && <img className="image-preview" src={svgPreviewUrl} alt="Generated editable SVG vector source" decoding="async" />}
          </div>
          <div className="preview-caption">
            {previewMode === 'tgs' && <><strong>Animated sticker · .tgs</strong><span>Rendered from the exact .tgs bytes offered for download. Telegram uses its own renderer, so minor differences are possible.</span></>}
            {previewMode === 'webp' && <><strong>Static raster copy · .webp</strong><span>Encoded from your original image to keep fine details sharp. {webpHasTransparency ? 'The source transparency is preserved.' : 'The source is opaque, so its background is preserved; Telegram requires transparency for static stickers.'}</span></>}
            {previewMode === 'svg' && <><strong>Editable vector source · .svg</strong><span>For editing in vector software. Telegram sticker bots do not accept SVG uploads.</span></>}
          </div>

          <div className="export-stats">
            <div><strong>{tgsPreviewUrl ? bytes(tgsSize) : '—'}</strong><span>TGS FILE</span></div>
            <div><strong>{pathCount.toLocaleString()}</strong><span>VECTOR PATHS</span></div>
            <div><strong>{profileName || 'Auto'}</strong><span>TRACE PROFILE</span></div>
          </div>

          <div className="download-list">
            <button className="download-pill primary-download" disabled={!tgsUrl} onClick={() => tgsUrl && download(tgsUrl, baseName + '.tgs')}>
              <span><FileImage size={19} /><span><strong>{tgsUrl ? 'Download TGS' : 'TGS unavailable'}</strong><small>{tgsUrl ? 'Motionless animated Telegram sticker' : tgsError || 'This artwork exceeds Telegram’s 64 KB limit.'}</small></span></span>
              {tgsUrl && <ArrowDownToLine size={19} />}
            </button>
            <button className="download-pill" disabled={!webpUrl} onClick={() => download(webpUrl, baseName + '.webp')}>
              <span><FileImage size={19} /><span><strong>Download WebP</strong><small>{webpHasTransparency ? 'Static image · source transparency retained' : 'Original raster copy · opaque background retained'}</small></span></span><ArrowDownToLine size={19} />
            </button>
            <button className="download-pill" disabled={!svgUrl} onClick={() => download(svgUrl, baseName + '.svg')}>
              <span><FileCode2 size={19} /><span><strong>Download SVG source</strong><small>Editable vector · not a sticker format</small></span></span><ArrowDownToLine size={19} />
            </button>
          </div>
          <div className="info-note"><Info size={17} /><span>{tgsPreviewUrl ? <>Use <b>TGS</b> for the vector sticker, or transparent <b>WebP</b> for a static sticker.</> : <>This artwork was too complex for the TGS file-size limit. Its SVG and source WebP are still available.</>} SVG is the editable vector source, not a Telegram sticker format.</span></div>
          {notice && <p className="status-note">{notice}</p>}
          <button className="reset-pill" onClick={reset}><RefreshCw size={16} /> Create another sticker</button>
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
              <h3>File limits</h3>
              <div className="info-limit-grid">
                <div><strong>4 MB</strong><span>PNG/JPEG input</span></div>
                <div><strong>64 KB</strong><span>Animated TGS</span></div>
                <div><strong>512 KB</strong><span>Static WebP</span></div>
              </div>
              <p>TGS and WebP exports use a 512 px longest edge. Telegram TGS is limited to 60 FPS and 3 seconds. This app currently creates a still, motionless TGS loop.</p>
            </div>

            <div className="info-sheet-block">
              <h3>Choose the right format</h3>
              <div className="info-format-row">
                <span className="info-format-icon"><FileImage size={18} /></span>
                <div><strong>TGS · Animated sticker</strong><p>Vector artwork inside a gzipped Lottie file. Best for clean logos, icons and illustrations. Must stay below 64 KB.</p></div>
              </div>
              <div className="info-format-row">
                <span className="info-format-icon"><ImagePlus size={18} /></span>
                <div><strong>WebP · Static image</strong><p>Raster copy of the original artwork, with transparency preserved when present. Telegram requires a transparent background and a file no larger than 512 KB for static stickers.</p></div>
              </div>
              <div className="info-format-row">
                <span className="info-format-icon"><FileCode2 size={18} /></span>
                <div><strong>SVG · Editable source</strong><p>Scalable vector artwork for editing. Telegram sticker bots do not accept SVG as a sticker upload.</p></div>
              </div>
            </div>

            <div className="info-sheet-block">
              <h3>Tips for better TGS results</h3>
              <ul>
                <li>Use a clear illustration, logo or emoji with distinct colour regions.</li>
                <li>Prefer transparent PNG artwork or a single, flat full-canvas background.</li>
                <li>Photos, gradients, JPEG noise, tiny text and fine textures create too many vector points.</li>
                <li>The app tries several quality profiles automatically. It keeps the best profile that fits Telegram’s 64 KB limit.</li>
              </ul>
              <p>Vector tracing is not pixel-perfect: subtle colours and tiny details may be simplified. For photographic or highly detailed artwork, use the original-pixel WebP. When the source is opaque, its background is retained and Telegram may not accept it as a sticker until transparency is added.</p>
            </div>

            <button className="info-sheet-done" onClick={() => setInfoOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </main>
  )
}

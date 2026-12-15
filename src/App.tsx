import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, Check, FileCode2, FileImage, ImagePlus, Info,
  LoaderCircle, RefreshCw, ShieldCheck, X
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

    const frame = context.getImageData(0, 0, width, height)
    const pixels = frame.data
    let hasTransparency = false
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 255) { hasTransparency = true; break }
    }

    // If the source has no alpha, remove a single flat background only when all
    // four corners agree. Flood-fill is restricted to pixels connected to the
    // outside edge, so internal black eyes, outlines and details stay untouched.
    if (!hasTransparency && width > 2 && height > 2) {
      const cornerOffsets = [
        0,
        (width - 1) * 4,
        ((height - 1) * width) * 4,
        (height * width - 1) * 4,
      ]
      const corner = cornerOffsets.map(offset => [pixels[offset], pixels[offset + 1], pixels[offset + 2]])
      const mean = [0, 1, 2].map(channel => Math.round(corner.reduce((sum, color) => sum + color[channel], 0) / corner.length))
      const cornersAgree = corner.every(color =>
        Math.max(Math.abs(color[0] - mean[0]), Math.abs(color[1] - mean[1]), Math.abs(color[2] - mean[2])) <= 18
      )

      if (cornersAgree) {
        const pixelCount = width * height
        const visited = new Uint8Array(pixelCount)
        const queue = new Uint32Array(pixelCount)
        const maxDistance = 44 * 44
        let head = 0, tail = 0

        const enqueue = (pixelIndex: number) => {
          if (visited[pixelIndex]) return
          const offset = pixelIndex * 4
          const dr = pixels[offset] - mean[0]
          const dg = pixels[offset + 1] - mean[1]
          const db = pixels[offset + 2] - mean[2]
          if (dr * dr + dg * dg + db * db > maxDistance) return
          visited[pixelIndex] = 1
          queue[tail++] = pixelIndex
        }

        for (let x = 0; x < width; x++) {
          enqueue(x)
          enqueue((height - 1) * width + x)
        }
        for (let y = 0; y < height; y++) {
          enqueue(y * width)
          enqueue(y * width + width - 1)
        }

        while (head < tail) {
          const index = queue[head++]
          const x = index % width
          const y = Math.floor(index / width)
          const offset = index * 4
          pixels[offset + 3] = 0
          if (x > 0) enqueue(index - 1)
          if (x + 1 < width) enqueue(index + 1)
          if (y > 0) enqueue(index - width)
          if (y + 1 < height) enqueue(index + width)
        }

        hasTransparency = tail > 0
        context.putImageData(frame, 0, 0)
      }
    }

    for (const quality of [0.96, 0.92, 0.88, 0.84]) {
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
    try {
      const response = await fetch('/api/vectorize', {
        method: 'POST',
        headers: { 'Content-Type': file.type, 'X-Trace-Options': JSON.stringify({ removeBackground: true }) },
        body: file,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Sticker conversion failed.')

      const binary = Uint8Array.from(atob(result.tgs), char => char.charCodeAt(0))
      const nextTgsBlob = new Blob([binary], { type: 'application/x-tgsticker' })
      setSvg(result.svg)
      setTgsBlob(nextTgsBlob)
      setTgsSize(result.tgsBytes)
      setPathCount(result.paths)

      const messages: string[] = []

      try {
        const tgsLink = await uploadExport(nextTgsBlob, baseName + '.tgs', 'application/x-tgsticker')
        setTgsUrl(tgsLink)
      } catch {
        messages.push('The TGS preview is ready, but its download could not be hosted.')
      }

      try {
        const webp = await renderWebp(file)
        setWebpBlob(webp.blob)
        const webpLink = await uploadExport(webp.blob, baseName + '.webp', 'image/webp')
        setWebpUrl(webpLink)
        if (!webp.hasTransparency) {
          messages.push('This image did not have a safely detectable flat edge background, so the WebP may not have transparency. Telegram requires transparency for static stickers.')
        }
      } catch (webpError) {
        messages.push(webpError instanceof Error ? webpError.message : 'Static WebP export is unavailable.')
      }

      try {
        const svgLink = await uploadExport(new Blob([result.svg], { type: 'image/svg+xml' }), baseName + '.svg', 'image/svg+xml')
        setSvgUrl(svgLink)
      } catch {
        messages.push('The editable SVG is available in the preview but could not be hosted for download.')
      }

      setPreviewMode('tgs')
      setNotice(messages.length ? messages.join(' ') : 'The TGS preview is rendered from the exact exported .tgs file.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to convert this image.')
    } finally {
      setBusy(false)
    }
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

  const hasResults = Boolean(svg && tgsPreviewUrl)

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-icon"><FileImage size={21} /></span>
          <div><strong>Sticker Studio</strong><span>PNG · JPEG · TGS · WebP</span></div>
        </div>
        <span className="header-pill"><ShieldCheck size={14} /> Private</span>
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
            <div><h2>Your exports</h2><p>The previews below show the generated files, not just the source trace.</p></div>
            <span className="valid-pill"><Check size={14} /> TGS ready</span>
          </div>

          <div className="preview-tabs" role="tablist" aria-label="Sticker preview format">
            <button className={previewMode === 'tgs' ? 'active' : ''} onClick={() => setPreviewMode('tgs')}>TGS</button>
            {webpPreviewUrl && <button className={previewMode === 'webp' ? 'active' : ''} onClick={() => setPreviewMode('webp')}>WebP</button>}
            <button className={previewMode === 'svg' ? 'active' : ''} onClick={() => setPreviewMode('svg')}>SVG source</button>
          </div>

          <div className="preview-stage">
            {previewMode === 'tgs' && <TgsPreview src={tgsPreviewUrl} />}
            {previewMode === 'webp' && <img className="image-preview" src={webpPreviewUrl} alt="Generated static WebP sticker" />}
            {previewMode === 'svg' && <img className="image-preview" src={svgPreviewUrl} alt="Generated editable SVG vector source" />}
          </div>
          <div className="preview-caption">
            {previewMode === 'tgs' && <><strong>Animated sticker · .tgs</strong><span>Rendered from the exact .tgs bytes offered for download. Telegram uses its own renderer, so minor differences are possible.</span></>}
            {previewMode === 'webp' && <><strong>Static image · .webp</strong><span>Rendered from your original pixels. A flat background connected to all four image edges is removed; internal black details are kept.</span></>}
            {previewMode === 'svg' && <><strong>Editable vector source · .svg</strong><span>For editing in vector software. Telegram sticker bots do not accept SVG uploads.</span></>}
          </div>

          <div className="export-stats">
            <div><strong>{bytes(tgsSize)}</strong><span>TGS FILE</span></div>
            <div><strong>{pathCount.toLocaleString()}</strong><span>VECTOR PATHS</span></div>
            <div><strong>512 px</strong><span>LONGEST EDGE</span></div>
          </div>

          <div className="download-list">
            <button className="download-pill primary-download" disabled={!tgsUrl} onClick={() => download(tgsUrl, baseName + '.tgs')}>
              <span><FileImage size={19} /><span><strong>Download TGS</strong><small>Animated Telegram sticker</small></span></span><ArrowDownToLine size={19} />
            </button>
            <button className="download-pill" disabled={!webpUrl} onClick={() => download(webpUrl, baseName + '.webp')}>
              <span><FileImage size={19} /><span><strong>Download WebP</strong><small>Static, source-faithful image</small></span></span><ArrowDownToLine size={19} />
            </button>
            <button className="download-pill" disabled={!svgUrl} onClick={() => download(svgUrl, baseName + '.svg')}>
              <span><FileCode2 size={19} /><span><strong>Download SVG source</strong><small>Editable vector · not a sticker format</small></span></span><ArrowDownToLine size={19} />
            </button>
          </div>

          <div className="info-note"><Info size={17} /><span>Use <b>TGS</b> for animated sticker upload, or a transparent <b>WebP</b> for a static sticker. SVG is only the editable source file.</span></div>
          {notice && <p className="status-note">{notice}</p>}
          <button className="reset-pill" onClick={reset}><RefreshCw size={16} /> Create another sticker</button>
        </section>
      )}

      <footer className="app-footer"><span>Sticker Studio</span><span>Telegram Mini App</span></footer>
    </main>
  )
}

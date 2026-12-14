import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, Check, ChevronDown, FileImage, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, Upload, X } from 'lucide-react'

type Options = {
  preset: 'poster' | 'photo' | 'bw'
  mode: 'spline' | 'polygon' | 'pixel'
  clustering: 'watershed' | 'color-cluster'
  watershedDetail: number
  colorPrecision: number
  maxColors: number
  filterSpeckle: number
  pathPrecision: number
  removeBackground: boolean
}
type TelegramWebApp = {
  version?: string
  platform?: string
  colorScheme?: 'light' | 'dark'
  themeParams?: Record<string, string>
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

const defaults: Options = { preset: 'poster', mode: 'spline', clustering: 'watershed', watershedDetail: 176, colorPrecision: 8, maxColors: 64, filterSpeckle: 0, pathPrecision: 4, removeBackground: true }
const bytes = (n: number) => n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'
const themeVars: Record<string, string> = {
  bg_color: '--tg-theme-bg-color', text_color: '--tg-theme-text-color', hint_color: '--tg-theme-hint-color',
  link_color: '--tg-theme-link-color', button_color: '--tg-theme-button-color', button_text_color: '--tg-theme-button-text-color',
  secondary_bg_color: '--tg-theme-secondary-bg-color', header_bg_color: '--tg-theme-header-bg-color',
  bottom_bar_bg_color: '--tg-theme-bottom-bar-bg-color', accent_text_color: '--tg-theme-accent-text-color',
  section_bg_color: '--tg-theme-section-bg-color', section_header_text_color: '--tg-theme-section-header-text-color',
  section_separator_color: '--tg-theme-section-separator-color', subtitle_text_color: '--tg-theme-subtitle-text-color',
  destructive_text_color: '--tg-theme-destructive-text-color',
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
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tg.themeParams?.secondary_bg_color || '#191a20')
  tg.setHeaderColor?.('secondary_bg_color')
  tg.setBackgroundColor?.('secondary_bg_color')
  tg.setBottomBarColor?.('secondary_bg_color')
}

async function renderWebp(svg: string): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 512
    const context = canvas.getContext('2d')
    if (!context) throw new Error('WebP canvas is not available on this device.')
    context.clearRect(0, 0, 512, 512)
    context.drawImage(image, 0, 0, 512, 512)
    const output = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('This browser could not encode a WebP sticker.')), 'image/webp', 0.92)
    })
    return output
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

export default function App() {
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState('')
  const [svg, setSvg] = useState('')
  const [tgsUrl, setTgsUrl] = useState('')
  const [svgDownloadUrl, setSvgDownloadUrl] = useState('')
  const [webpUrl, setWebpUrl] = useState('')
  const [tgsSize, setTgsSize] = useState(0)
  const [pathCount, setPathCount] = useState(0)
  const [options, setOptions] = useState(defaults)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [notice, setNotice] = useState('')
  const tg = window.Telegram?.WebApp
  const svgUrl = useMemo(() => svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : '', [svg])
  const change = <K extends keyof Options>(key: K, value: Options[K]) => setOptions(old => ({ ...old, [key]: value }))

  useEffect(() => {
    applyTelegramTheme(tg)
    tg?.ready?.()
    tg?.expand?.()
    const update = () => applyTelegramTheme(tg)
    tg?.onEvent?.('themeChanged', update)
    return () => tg?.offEvent?.('themeChanged', update)
  }, [tg])

  useEffect(() => () => { if (source) URL.revokeObjectURL(source) }, [source])
  useEffect(() => () => { if (svgUrl) URL.revokeObjectURL(svgUrl) }, [svgUrl])

  function choose(next: File) {
    if (!['image/png', 'image/jpeg'].includes(next.type)) { setError('Please choose a PNG or JPEG image.'); return }
    if (next.size > 4 * 1024 * 1024) { setError('Images are limited to 4 MB.'); return }
    setFile(next)
    setSource(URL.createObjectURL(next))
    setSvg('')
    setTgsUrl('')
    setSvgDownloadUrl('')
    setWebpUrl('')
    setTgsSize(0)
    setPathCount(0)
    setError('')
    setNotice('')
  }

  async function convert() {
    if (!file) return
    setBusy(true); setError(''); setNotice('')
    setSvg(''); setTgsUrl(''); setSvgDownloadUrl(''); setWebpUrl('')
    try {
      const response = await fetch('/api/vectorize', {
        method: 'POST',
        headers: { 'Content-Type': file.type, 'X-Trace-Options': JSON.stringify(options) },
        body: file,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Sticker conversion failed.')
      setSvg(result.svg)
      setTgsSize(result.tgsBytes)
      setPathCount(result.paths)
      const binary = Uint8Array.from(atob(result.tgs), char => char.charCodeAt(0))
      const tgsBlob = new Blob([binary.buffer as ArrayBuffer], { type: 'application/x-tgsticker' })
      const baseName = (file.name.replace(/\.[^.]+$/, '') || 'telegram-sticker').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)
      const tgsLink = await uploadExport(tgsBlob, baseName + '.tgs', 'application/x-tgsticker')
      setTgsUrl(tgsLink)
      let message = 'Telegram-ready TGS prepared.'
      try {
        const svgLink = await uploadExport(new Blob([result.svg], { type: 'image/svg+xml' }), baseName + '.svg', 'image/svg+xml')
        setSvgDownloadUrl(svgLink)
      } catch { message += ' The editable SVG source is too large to host.' }
      try {
        const webpBlob = await renderWebp(result.svg)
        const webpLink = await uploadExport(webpBlob, baseName + '.webp', 'image/webp')
        setWebpUrl(webpLink)
      } catch { message += ' Static WebP export is unavailable in this browser.' }
      setNotice(message + ' SVG is the editable source; use TGS or WebP for Telegram stickers.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to convert this image.')
    } finally { setBusy(false) }
  }

  function download(url: string, fileName: string) {
    if (!url) return
    if (tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
      tg.downloadFile({ url, file_name: fileName }, accepted => {
        setNotice(accepted ? fileName + ' download accepted by Telegram.' : 'Download cancelled.')
      })
      return
    }
    window.location.assign(url)
    setNotice('Opening the prepared file download…')
  }

  function reset() {
    const run = () => {
      setSvg(''); setTgsUrl(''); setSvgDownloadUrl(''); setWebpUrl(''); setTgsSize(0); setPathCount(0)
      setOptions(defaults); setError(''); setNotice('')
    }
    if (tg?.showPopup) tg.showPopup({
      title: 'Start a new conversion?',
      message: 'Your current sticker preview will be cleared.',
      buttons: [{ id: 'cancel', text: 'Keep it' }, { id: 'reset', type: 'destructive', text: 'Start over' }],
    }, id => { if (id === 'reset') run() })
    else if (window.confirm('Clear the current sticker and start over?')) run()
  }

  const baseName = (file?.name.replace(/\.[^.]+$/, '') || 'telegram-sticker').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)

  return <main className="shell">
    <header className="topbar">
      <a className="brand" href="#"><span className="brand-mark"><Sparkles size={19}/></span><span>Telegram <b>Sticker Studio</b></span></a>
      <div className="top-meta"><i/> VECTOR WORKSPACE <span className="version">BETA</span></div>
    </header>

    <section className="intro">
      <div className="eyebrow"><i/> BUILT AROUND TELEGRAM STICKER SPECS</div>
      <h1>Artwork in.<br/><span>Sticker out.</span></h1>
      <p>Turn PNG and JPEG artwork into a real vector TGS file.<br className="desktop-break"/> Export a Telegram-ready sticker, not an SVG renamed as TGS.</p>
    </section>

    <section className="workspace">
      <div className="workspace-head">
        <div><span className="step">01</span><div><h2>Your artwork</h2><p>Choose a PNG or JPEG image to trace.</p></div></div>
        <span className="privacy"><ShieldCheck size={15}/> Processed on this app</span>
      </div>
      {!file ? (
        <button className={'dropzone' + (drag ? ' dragging' : '')} onClick={() => picker.current?.click()}
          onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) choose(f) }}>
          <span className="upload-icon"><Upload size={25}/></span>
          <strong>Choose your artwork</strong><span>or <u>browse files</u></span><small>PNG or JPG · Up to 4 MB</small>
        </button>
      ) : (
        <div className="loaded-file">
          <div className="source-preview"><img src={source} alt="Uploaded artwork"/></div>
          <div className="file-details"><span className="file-type"><FileImage size={14}/> SOURCE IMAGE</span><strong>{file.name}</strong><span>{bytes(file.size)} · {file.type.split('/')[1].toUpperCase()}</span><button className="text-button" onClick={() => picker.current?.click()}>Replace image</button></div>
          <button className="icon-button remove" aria-label="Remove image" onClick={() => { setFile(null); setSource(''); setSvg(''); setTgsUrl(''); setSvgDownloadUrl(''); setWebpUrl('') }}><X size={18}/></button>
        </div>
      )}
      <input ref={picker} type="file" accept="image/png,image/jpeg" hidden onChange={e => { const f = e.target.files?.[0]; if (f) choose(f); e.currentTarget.value = '' }}/>
    </section>

    <section className="workspace settings">
      <div className="workspace-head"><div><span className="step">02</span><div><h2>Sticker settings</h2><p>Balance artwork detail with Telegram’s file limit.</p></div></div><span className="engine-tag">VTRACER</span></div>
      <div className="setting-grid">
        <label className="field"><span>Artwork type</span><select value={options.preset} onChange={e => change('preset', e.target.value as Options['preset'])}><option value="poster">Illustration / sticker</option><option value="photo">Photograph</option><option value="bw">Black & white</option></select></label>
        <label className="field"><span>Curve style</span><select value={options.mode} onChange={e => change('mode', e.target.value as Options['mode'])}><option value="spline">Smooth curves</option><option value="polygon">Polygon edges</option><option value="pixel">Pixel accurate</option></select><small>Controls how traced boundaries are drawn.</small></label>
        <label className="field"><span>Tracing method</span><select value={options.clustering} onChange={e => change('clustering', e.target.value as Options['clustering'])}><option value="watershed">Boundary-aware (recommended)</option><option value="color-cluster">Group similar colours</option></select><small>Boundary-aware tracing is better at keeping small separate regions.</small></label>
      </div>
      <div className="slider-row"><div><label>Colour detail</label><strong>{options.colorPrecision}/8</strong></div><input type="range" min="1" max="8" value={options.colorPrecision} onChange={e => change('colorPrecision', Number(e.target.value))}/><p>Higher precision keeps subtle colour differences, including small eye details.</p></div>
      <div className="slider-row"><div><label>Maximum colours</label><strong>{options.maxColors}</strong></div><input type="range" min="4" max="64" step="4" value={options.maxColors} onChange={e => change('maxColors', Number(e.target.value))}/><p>More colours preserve separate shades, but increase the TGS file size.</p></div>
      {options.clustering === 'watershed' && <div className="slider-row"><div><label>Region detail</label><strong>{options.watershedDetail}/255</strong></div><input type="range" min="32" max="255" step="1" value={options.watershedDetail} onChange={e => change('watershedDetail', Number(e.target.value))}/><p>Higher values split the artwork into finer colour regions. This can recover tiny features but creates more paths.</p></div>}
      <label className="toggle-row"><input type="checkbox" checked={options.removeBackground} onChange={e => change('removeBackground', e.target.checked)}/><span><b>Remove solid background</b><small>Removes a full-canvas background shape and keeps the sticker transparent.</small></span></label>
      <button className="advanced-toggle" onClick={() => setAdvanced(v => !v)}>{advanced ? 'Hide' : 'Show'} advanced controls <ChevronDown size={16} className={advanced ? 'rotated' : ''}/></button>
      {advanced && <div className="advanced-grid">
        <label className="field"><span>Speckle filter</span><input type="number" min="0" max="32" value={options.filterSpeckle} onChange={e => change('filterSpeckle', Math.max(0, Math.min(32, Number(e.target.value))))}/><small>Removes tiny isolated regions. Use 0 to protect small eyes, highlights and line details.</small></label>
        <label className="field"><span>Path precision</span><input type="number" min="1" max="8" value={options.pathPrecision} onChange={e => change('pathPrecision', Math.max(1, Math.min(8, Number(e.target.value))))}/><small>Decimal precision used for SVG coordinates. Higher values preserve more geometry.</small></label>
      </div>}
      <button className="primary-button" disabled={!file || busy} onClick={convert}>{busy ? <><LoaderCircle className="spin" size={19}/> Building Telegram sticker…</> : <><Sparkles size={19}/> Create Telegram sticker</>}</button>
      <p className="button-note">High-detail trace · 512 × 512 · 60 FPS · 3-second loop · 64 KB TGS limit</p>
      {error && <div className="error-message">{error}</div>}
    </section>

    {svg && <section className="workspace result">
      <div className="workspace-head"><div><span className="step done"><Check size={16}/></span><div><h2>Your sticker is ready</h2><p>Send the TGS file to Telegram. SVG is only the editable source.</p></div></div><span className="ready-tag">TGS READY</span></div>
      <div className="compare-grid">
        <div className="compare-panel"><div className="panel-label">ORIGINAL</div><div className="checker"><img src={source} alt="Original artwork"/></div></div>
        <div className="compare-panel"><div className="panel-label">VECTOR PREVIEW</div><div className="checker"><img src={svgUrl} alt="Transparent vector artwork"/></div></div>
      </div>
      <div className="result-stats">
        <div><strong>{pathCount.toLocaleString()}</strong><span>VECTOR SHAPES</span></div>
        <div><strong>{bytes(tgsSize)}</strong><span>TGS FILE SIZE</span></div>
        <div><strong>512²</strong><span>STICKER CANVAS</span></div>
      </div>
      <button className="download-button" disabled={!tgsUrl} onClick={() => download(tgsUrl, baseName + '.tgs')}><ArrowDownToLine size={20}/> Download animated TGS</button>
      <button className="secondary-download" disabled={!webpUrl} onClick={() => download(webpUrl, baseName + '.webp')}><ArrowDownToLine size={18}/> Download static WebP sticker</button>
      <button className="secondary-download source-download" disabled={!svgDownloadUrl} onClick={() => download(svgDownloadUrl, baseName + '.svg')}><ArrowDownToLine size={17}/> Download editable SVG source</button>
      {notice && <p className="button-note download-note">{notice}</p>}
      <button className="reset-button" onClick={reset}><RefreshCw size={15}/> Start another conversion</button>
    </section>}

    <footer><span>TELEGRAM STICKER STUDIO</span><span>Real vector shapes · Native TGS export</span></footer>
  </main>
}

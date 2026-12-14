import { useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, Check, ChevronDown, FileImage, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, Upload, X } from 'lucide-react'

type Options = { preset: 'poster' | 'photo' | 'bw'; mode: 'spline' | 'polygon' | 'pixel'; colorPrecision: number; maxColors: number; filterSpeckle: number; pathPrecision: number }
const defaults: Options = { preset: 'poster', mode: 'spline', colorPrecision: 6, maxColors: 32, filterSpeckle: 2, pathPrecision: 3 }
const bytes = (n: number) => n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB'

export default function App() {
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState('')
  const [svg, setSvg] = useState('')
  const [options, setOptions] = useState(defaults)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const svgUrl = useMemo(() => svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : '', [svg])
  const paths = useMemo(() => (svg.match(/<path\b/g) || []).length, [svg])
  const change = <K extends keyof Options>(key: K, value: Options[K]) => setOptions(old => ({ ...old, [key]: value }))

  function choose(next: File) {
    if (!['image/png', 'image/jpeg'].includes(next.type)) return setError('Please choose a PNG or JPEG image.')
    if (next.size > 4 * 1024 * 1024) return setError('Images are limited to 4 MB in this first version.')
    if (source) URL.revokeObjectURL(source)
    setFile(next); setSource(URL.createObjectURL(next)); setSvg(''); setError('')
  }

  async function convert() {
    if (!file) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/vectorize', { method: 'POST', headers: { 'Content-Type': file.type, 'X-Trace-Options': JSON.stringify(options) }, body: file })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Vectorization failed.')
      setSvg(result.svg)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to convert this image.') }
    finally { setBusy(false) }
  }

  function download() {
    if (!svg) return

    const baseName = (file?.name.replace(/\.[^.]+$/, '') || 'vector-artwork')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim() || 'vector-artwork'
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = baseName + '.svg'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()

    // Keep the object URL alive long enough for mobile browsers/WebViews
    // to begin the download before releasing its memory.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return <main className="shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark"><Sparkles size={17}/></span><span>Telegram <b>SVG Studio</b></span></a><div className="top-meta"><i/> PNG TO VECTOR <span className="version">BETA</span></div></header>
    <section className="intro"><div className="eyebrow"><i/> MADE FOR TELEGRAM STICKER CREATORS</div><h1>Pixels in.<br/><span>Paths out.</span></h1><p>Turn raster artwork into genuine SVG vector shapes.<br className="desktop-break"/> Keep the details. Lose the embedded bitmap.</p></section>

    <section className="workspace">
      <div className="workspace-head"><div><span className="step">01</span><div><h2>Your artwork</h2><p>Start with a transparent PNG or a JPEG image.</p></div></div><span className="privacy"><ShieldCheck size={14}/> Conversion workspace</span></div>
      {!file ? <button className={'dropzone' + (drag ? ' dragging' : '')} onClick={() => picker.current?.click()} onDragOver={e => {e.preventDefault();setDrag(true)}} onDragLeave={() => setDrag(false)} onDrop={e => {e.preventDefault();setDrag(false);const f=e.dataTransfer.files[0];if(f)choose(f)}}><span className="upload-icon"><Upload size={22}/></span><strong>Drop your artwork here</strong><span>or <u>browse files</u> to upload</span><small>PNG or JPG · Up to 4 MB</small></button> :
      <div className="loaded-file"><div className="source-preview"><img src={source} alt="Uploaded artwork"/></div><div className="file-details"><span className="file-type"><FileImage size={14}/> SOURCE IMAGE</span><strong>{file.name}</strong><span>{bytes(file.size)} · {file.type.split('/')[1].toUpperCase()}</span><button className="text-button" onClick={() => picker.current?.click()}>Replace image</button></div><button className="icon-button remove" aria-label="Remove image" onClick={() => {setFile(null);setSvg('');URL.revokeObjectURL(source);setSource('')}}><X size={17}/></button></div>}
      <input ref={picker} type="file" accept="image/png,image/jpeg" hidden onChange={e => {const f=e.target.files?.[0];if(f)choose(f);e.currentTarget.value=''}}/>
    </section>

    <section className="workspace settings">
      <div className="workspace-head"><div><span className="step">02</span><div><h2>Vector settings</h2><p>Choose how closely the trace follows your image.</p></div></div><span className="engine-tag">VTRACER ENGINE</span></div>
      <div className="setting-grid">
        <label className="field"><span>Artwork type</span><select value={options.preset} onChange={e=>change('preset',e.target.value as Options['preset'])}><option value="poster">Illustration / sticker</option><option value="photo">Photograph</option><option value="bw">Black & white</option></select></label>
        <label className="field"><span>Curve style</span><select value={options.mode} onChange={e=>change('mode',e.target.value as Options['mode'])}><option value="spline">Smooth curves</option><option value="polygon">Polygon edges</option><option value="pixel">Pixel accurate</option></select></label>
      </div>
      <div className="slider-row"><div><label>Colour detail</label><strong>{options.colorPrecision}/8</strong></div><input type="range" min="1" max="8" value={options.colorPrecision} onChange={e=>change('colorPrecision',Number(e.target.value))}/><p>Higher values preserve more subtle colour differences.</p></div>
      <div className="slider-row"><div><label>Maximum colours</label><strong>{options.maxColors}</strong></div><input type="range" min="4" max="64" step="4" value={options.maxColors} onChange={e=>change('maxColors',Number(e.target.value))}/><p>More colours can retain shading, but create more paths.</p></div>
      <button className="advanced-toggle" onClick={()=>setAdvanced(v=>!v)}>{advanced?'Hide':'Show'} advanced controls <ChevronDown size={15} className={advanced?'rotated':''}/></button>
      {advanced && <div className="advanced-grid"><label className="field"><span>Speckle filter</span><input type="number" min="0" max="32" value={options.filterSpeckle} onChange={e=>change('filterSpeckle',Math.max(0,Math.min(32,Number(e.target.value))))}/></label><label className="field"><span>Path precision</span><input type="number" min="1" max="8" value={options.pathPrecision} onChange={e=>change('pathPrecision',Math.max(1,Math.min(8,Number(e.target.value))))}/></label></div>}
      <button className="primary-button" disabled={!file || busy} onClick={convert}>{busy?<><LoaderCircle className="spin" size={17}/> Tracing artwork…</>:<><Sparkles size={17}/> Convert to SVG</>}</button><p className="button-note">Creates real vector paths. No PNG is embedded in the result.</p>{error && <div className="error-message">{error}</div>}
    </section>

    {svg && <section className="workspace result"><div className="workspace-head"><div><span className="step done"><Check size={14}/></span><div><h2>Your vector is ready</h2><p>Inspect the result, then download your SVG.</p></div></div><span className="ready-tag">SVG GENERATED</span></div>
      <div className="compare-grid"><div className="compare-panel"><div className="panel-label">ORIGINAL</div><div className="checker"><img src={source} alt="Original artwork"/></div></div><div className="compare-panel"><div className="panel-label">VECTOR SVG</div><div className="checker"><img src={svgUrl} alt="Vectorized artwork"/></div></div></div>
      <div className="result-stats"><div><strong>{paths.toLocaleString()}</strong><span>VECTOR PATHS</span></div><div><strong>{bytes(new Blob([svg]).size)}</strong><span>SVG FILE SIZE</span></div><div><strong>{/<image\b/i.test(svg)?'Yes':'0'}</strong><span>EMBEDDED IMAGES</span></div></div>
      <button className="download-button" onClick={download}><ArrowDownToLine size={17}/> Download SVG</button><button className="reset-button" onClick={()=>{setSvg('');setOptions(defaults)}}><RefreshCw size={14}/> Start another conversion</button>
    </section>}
    <footer><span>TELEGRAM SVG STUDIO</span><span>Real paths. Ready for your next step.</span></footer>
  </main>
}

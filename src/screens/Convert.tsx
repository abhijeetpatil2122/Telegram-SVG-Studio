import { useMemo, useState } from 'react'
import { Shapes, Sparkles } from 'lucide-react'
import type { ConvertResult, Ctx, Motion } from '../app/types'
import { useCta } from '../app/useCta'
import { ResultCard } from '../components/ResultCard'
import { Segmented, SliderRow, Switch, UploadZone } from '../components/ui'
import { fileBaseName, formatBytes } from '../lib/format'
import type { ArtworkTarget } from '../lib/image'
import { haptic } from '../lib/telegram'

/* Convert tools. Motion controls live here (animating a static file),
   never in the preset editor. Uploads are downscaled in the pipeline,
   never rejected for size — only Telegram output limits apply. */

const MOTIONS: Array<{ value: Motion; label: string }> = [
  { value: 'pop', label: 'Pop' }, { value: 'wiggle', label: 'Wobble' },
  { value: 'float', label: 'Float' }, { value: 'spin', label: 'Spin' },
  { value: 'pulse', label: 'Pulse' }, { value: 'still', label: 'Still' },
]

export function SvgToTgsScreen({ ctx }: { ctx: Ctx }) {
  const [file, setFile] = useState<File | null>(null)
  const [motion, setMotion] = useState<Motion>('pop')
  const [target, setTarget] = useState<ArtworkTarget>('sticker')
  const [padding, setPadding] = useState(2)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ConvertResult | null>(null)
  const make = async () => {
    if (!file) return
    setBusy(true); setResult(null)
    try {
      const made = await ctx.convert(file, { motion, target, padding })
      setResult(made)
      await ctx.saveCreation(file.name, 'SVG to TGS', made.tgsBlob, `${fileBaseName(file)}.tgs`, made.pngBlob)
      haptic(ctx.tg, 'success')
    } catch (e) { ctx.setNotice(e instanceof Error ? e.message : 'Conversion failed.') }
    finally { setBusy(false) }
  }
  useCta(ctx, { label: busy ? 'Making…' : 'Make TGS', onClick: () => void make(), busy, disabled: !file })
  return (
    <section className="page">
      <div className="page-head"><h1>SVG to TGS</h1><p>Vector art in, animated Telegram sticker out.</p></div>
      <UploadZone accept=".svg,.xml,image/svg+xml" label="Choose SVG" hint="SVG or XML file" file={file} onFile={setFile} />
      <div className="card grouped-card">
        <p className="field-label">Motion</p>
        <div className="motion-grid">
          {MOTIONS.map(m => (
            <button key={m.value} className={`motion-card${motion === m.value ? ' is-active' : ''}`} onClick={() => setMotion(m.value)}>
              <span className={`motion-thumb motion-${m.value}`}><Sparkles size={22} /></span>
              <small>{m.label}</small>
            </button>
          ))}
        </div>
        <p className="field-label">Size</p>
        <Segmented columns={2} value={target} onChange={setTarget} options={[{ value: 'sticker', label: 'Sticker 512' }, { value: 'emoji', label: 'Emoji 100' }]} />
        <SliderRow icon={<Shapes size={17} />} tint="blue" label="Padding" value={padding} display={`${padding}%`} min={0} max={10} onChange={setPadding} />
      </div>
      {result && file && <ResultCard result={result} base={fileBaseName(file)} ctx={ctx} />}
    </section>
  )
}


export function SvgToolsScreen({ ctx }: { ctx: Ctx }) {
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
  useCta(ctx, { label: busy ? 'Working…' : mode === 'shrink' ? 'Download shrunk SVG' : 'Download PNG', onClick: () => void make(), busy, disabled: !file })
  return (
    <section className="page">
      <div className="page-head"><h1>SVG tools</h1><p>Shrink an SVG or export it as PNG.</p></div>
      <UploadZone accept=".svg,.xml,image/svg+xml" label="Choose SVG" hint="SVG or XML file" file={file} onFile={f => void pick(f)} />
      <div className="card grouped-card">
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
              <Switch checked={transparent} label="Transparent background" onChange={setTransparent} />
            </div>
          </>
        )}
      </div>
      {source && <div className="card grouped-card"><div className="svg-preview checker" dangerouslySetInnerHTML={{ __html: source.replace(/<script[\s\S]*?<\/script>/gi, '') }} /></div>}
    </section>
  )
}

export function ToSvgScreen({ ctx }: { ctx: Ctx }) {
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
  useCta(ctx, { label: busy ? 'Tracing…' : 'Make SVG', onClick: () => void make(), busy, disabled: !file })
  return (
    <section className="page">
      <div className="page-head"><h1>PNG to SVG</h1><p>Trace a picture into clean vector paths.</p></div>
      <UploadZone accept="image/png,image/jpeg,image/webp,image/gif" label="Choose picture" hint="PNG, JPG, WebP or GIF" file={file} onFile={setFile} />
      <div className="card grouped-card">
        <p className="field-label">Style</p>
        <Segmented columns={3} value={style} onChange={setStyle} options={[{ value: 'poster', label: 'Poster' }, { value: 'photo', label: 'Photo' }, { value: 'bw', label: 'B&W' }]} />
        <SliderRow icon={<Shapes size={17} />} tint="green" label="Detail" value={detail} display={`${detail}/10`} min={1} max={10} onChange={setDetail} />
        <p className="field-label">Edges</p>
        <Segmented columns={2} value={edges} onChange={setEdges} options={[{ value: 'smooth', label: 'Smooth' }, { value: 'straight', label: 'Straight' }]} />
      </div>
      {result && file && (
        <>
          <div className="card grouped-card"><div className="svg-preview checker" dangerouslySetInnerHTML={{ __html: result.svg }} /></div>
          <ResultCard result={result} base={fileBaseName(file)} ctx={ctx} />
        </>
      )}
    </section>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown, ImagePlus, LoaderCircle } from 'lucide-react'
import { formatBytes } from '../lib/format'

/* Shared controls. Every interactive element: 44px+ target, visible
   focus, solid busy state (never transparent), transform/opacity
   motion only, contained spring glide. */

/** Telegram paper-plane glyph only: the exact inner plane from the
    circular Telegram logo, circle removed, cropped to the plane's own
    bounds. 20px on primary pills, 16px in small icon buttons. */
export function TelegramPlane({ size = 20 }: { size?: number }) {
  return (
    <svg className="send-plane" width={size} height={size} viewBox="4.2 6.9 13.7 11.5" fill="currentColor" aria-hidden="true">
      <path d="M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  )
}

/** Telegram Stars mark (v8.13.1): exact path geometry from the
    owner-supplied real Telegram Star SVG (100x100 glyph), filled
    gold via currentColor so it reads on light and dark surfaces. */
export function TelegramStar({ size = 14 }: { size?: number }) {
  return (
    <svg className="telegram-star" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M68.12999725341797,83.24800109863281 C69.68073272705078,83.058349609375 71.02891540527344,82.08212280273438 71.69300079345703,80.66799926757812 C72.06437683105469,79.92686462402344 72.19982147216797,79.08941650390625 72.08100128173828,78.26899719238281 C72.08100128173828,78.26899719238281 69.73100280761719,62.077999114990234 69.73100280761719,62.077999114990234 C69.54779052734375,60.811161041259766 69.98339080810547,59.530433654785156 70.9010009765625,58.63800048828125 C70.9010009765625,58.63800048828125 83.74099731445312,46.13600158691406 83.74099731445312,46.13600158691406 C84.40798950195312,45.487449645996094 84.83305358886719,44.629554748535156 84.94499969482422,43.70600128173828 C85.21499633789062,41.46500015258789 83.60199737548828,39.43199920654297 81.34400177001953,39.16400146484375 C81.34400177001953,39.16400146484375 64.70600128173828,37.194000244140625 64.70600128173828,37.194000244140625 C63.25614929199219,37.024513244628906 61.985965728759766,36.13353729248047 61.33300018310547,34.827999114990234 C61.33300018310547,34.827999114990234 53.38999938964844,18.874000549316406 53.38999938964844,18.874000549316406 C53.01377868652344,18.12042999267578 52.40256881713867,17.509220123291016 51.64899826049805,17.132999420166016 C49.724998474121094,16.170000076293945 47.37900161743164,16.937000274658203 46.40800094604492,18.844999313354492 C46.40800094604492,18.844999313354492 37.994998931884766,35.38800048828125 37.994998931884766,35.38800048828125 C37.50599670410156,36.34588623046875 36.572120666503906,37.001102447509766 35.505001068115234,37.1349983215332 C35.505001068115234,37.1349983215332 18.80900001525879,39.25699996948242 18.80900001525879,39.25699996948242 C17.707162857055664,39.39606475830078 16.69954490661621,39.952510833740234 15.994999885559082,40.81100082397461 C14.506990432739258,42.62508773803711 14.811911582946777,45.37199020385742 16.625999450683594,46.86000061035156 C16.625999450683594,46.86000061035156 23.138999938964844,52.106998443603516 23.138999938964844,52.106998443603516 C25.487680435180664,53.9961051940918 28.517702102661133,54.82905960083008 31.50200080871582,54.40599822998047 C31.50200080871582,54.40599822998047 51.05500030517578,51.64099884033203 51.05500030517578,51.64099884033203 C51.42036056518555,51.58890914916992 51.780845642089844,51.774993896484375 51.95000076293945,52.10300064086914 C52.16368865966797,52.521766662597656 51.988765716552734,53.045310974121094 51.56999969482422,53.25899887084961 C51.56999969482422,53.25899887084961 35.582000732421875,61.31999969482422 35.582000732421875,61.31999969482422 C32.07179260253906,63.082088470458984 29.63643455505371,66.4538345336914 29.066999435424805,70.33999633789062 C29.066999435424805,70.33999633789062 27.91699981689453,78.2699966430664 27.91699981689453,78.2699966430664 C27.79612922668457,79.10562896728516 27.939149856567383,79.95851135253906 28.326000213623047,80.70899963378906 C29.360000610351562,82.71900177001953 31.840999603271484,83.51599884033203 33.86600112915039,82.48899841308594 C33.86600112915039,82.48899841308594 48.26100158691406,75.1989974975586 48.26100158691406,75.1989974975586 C49.27988052368164,74.68315887451172 50.489524841308594,74.69850158691406 51.494998931884766,75.23999786376953 C51.494998931884766,75.23999786376953 65.38800048828125,82.73500061035156 65.38800048828125,82.73500061035156 C66.2260971069336,83.18643188476562 67.18436431884766,83.36578369140625 68.12899780273438,83.24800109863281 C68.12899780273438,83.24800109863281 68.12999725341797,83.24800109863281 68.12999725341797,83.24800109863281z" />
    </svg>
  )
}

export function Spinner({ size = 17 }: { size?: number }) {
  return <LoaderCircle className="spin" size={size} aria-hidden="true" />
}

/** Our signature switch: 50x30, accent track with dark ringed thumb on,
    grey off — the Telegram Power Saving look the user picked. */
export function Switch({ checked, label, onChange }: {
  checked: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={`switch${checked ? ' is-on' : ''}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  )
}

export function SwitchRow({ icon, tint, title, hint, checked, onChange }: {
  icon?: ReactNode
  tint?: string
  title: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="switch-row">
      {icon && <span className={`row-icon${tint ? ` tint-${tint}` : ''}`} aria-hidden="true">{icon}</span>}
      <span className="row-text"><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
      <Switch checked={checked} label={title} onChange={onChange} />
    </div>
  )
}

/** Segmented picker with a contained spring-glide indicator. */
export function Segmented<T extends string>({ options, value, onChange, columns, label }: {
  options: Array<{ value: T; label: string; hint?: string }>
  value: T
  onChange: (value: T) => void
  columns: number
  label?: string
}) {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setSettled(true))
    return () => cancelAnimationFrame(raf)
  }, [])
  const index = Math.max(0, options.findIndex(o => o.value === value))
  const rows = Math.ceil(options.length / columns)
  const column = index % columns
  const row = Math.floor(index / columns)
  return (
    <div className={`segmented${settled ? ' is-settled' : ''}`} role="radiogroup" aria-label={label}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      <span className="segmented-indicator" aria-hidden="true" style={{
        width: `calc((100% - 10px) / ${columns})`,
        height: `calc((100% - 10px) / ${rows})`,
        transform: `translate(${column * 100}%, ${row * 100}%)`,
      }} />
      {options.map(option => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value}
          className={value === option.value ? 'is-active' : ''} onClick={() => onChange(option.value)}>
          <strong>{option.label}</strong>
          {option.hint && <small>{option.hint}</small>}
        </button>
      ))}
    </div>
  )
}

/** Pill tab track with a spring-gliding indicator — the same glide as
    the editor Sticker/Emoji segmented control, for category chips and
    inventory filters. Indicator is measured from the active button and
    transform-animated; the row scrolls horizontally inside its own
    container (never widening the page) and the active tab is scrolled
    into view. */
export function GlideTabs<T extends string>({ options, value, onChange, label }: {
  options: Array<{ value: T; label: ReactNode }>
  value: T
  onChange: (value: T) => void
  label: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState<{ x: number; w: number } | null>(null)
  const [settled, setSettled] = useState(false)
  const firstMeasure = useRef(true)
  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return
    const measure = (scroll: boolean) => {
      const active = track.querySelector<HTMLElement>('[data-active="1"]')
      if (!active) return
      setIndicator(prev => (prev && prev.x === active.offsetLeft && prev.w === active.offsetWidth
        ? prev : { x: active.offsetLeft, w: active.offsetWidth }))
      // Only scroll on an actual selection change, and only when the
      // active tab is out of view. Scrolling on first measure made the
      // indicator visibly drift after it appeared.
      if (scroll) {
        const left = active.offsetLeft - track.scrollLeft
        if (left < 0 || left + active.offsetWidth > track.clientWidth) {
          active.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' })
        }
      }
    }
    measure(!firstMeasure.current)
    firstMeasure.current = false
    // v8.14.2 (Inventory "All" pill wrong on first paint): the first
    // measure can run before fonts/layout settle, and the track
    // itself never resizes afterwards, so nothing corrected it.
    // Re-measure on the next frames, when fonts land, on window
    // resize, and whenever any tab button itself resizes.
    const raf = requestAnimationFrame(() => {
      measure(false)
      requestAnimationFrame(() => { measure(false); setSettled(true) })
    })
    document.fonts?.ready.then(() => measure(false)).catch(() => {})
    const onResize = () => measure(false)
    window.addEventListener('resize', onResize)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure(false)) : null
    ro?.observe(track)
    track.querySelectorAll('button').forEach(button => ro?.observe(button))
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      ro?.disconnect()
    }
  }, [value, options.length])
  return (
    <div ref={trackRef} className={`chip-row pill-tabs glide-tabs${settled ? ' is-settled' : ''}`} role="tablist" aria-label={label}>
      {indicator && (
        <span className="glide-indicator" aria-hidden="true"
          style={{ width: `${indicator.w}px`, transform: `translateX(${indicator.x}px)` }} />
      )}
      {options.map(option => (
        <button key={option.value} type="button" role="tab"
          aria-selected={value === option.value}
          data-active={value === option.value ? '1' : undefined}
          className={`chip${value === option.value ? ' is-active' : ''}`}
          onClick={e => {
            // Move the indicator in the same render as the active
            // class (batched), so the glide starts immediately —
            // no frame where the tapped label is marked active
            // while the pill still sits on the previous tab.
            const el = e.currentTarget
            setIndicator({ x: el.offsetLeft, w: el.offsetWidth })
            onChange(option.value)
          }}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Thin Telegram-style slider with filled track and live value. */
export function SliderRow({ icon, tint, label, value, display, min, max, disabled, onChange }: {
  icon: ReactNode
  tint: string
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
    <div className={`slider-row${disabled ? ' is-disabled' : ''}`}>
      <span className={`row-icon tint-${tint}`}>{icon}</span>
      <div className="row-main">
        <div className="row-head">
          <strong>{label}</strong>
          <span className="row-value">{display}</span>
        </div>
        <input type="range" aria-label={label} min={min} max={max} step={1} value={value}
          disabled={disabled} style={{ '--fill': `${fill}%` } as CSSProperties}
          onChange={e => onChange(Number(e.target.value))} />
      </div>
    </div>
  )
}

/** Collapsible editor section: header with summary chips, spring expand.
    Primary content stays open above these; the rest is one tap away. */
export function Accordion({ title, summary = [], summarySwatches, open, onToggle, children }: {
  title: string
  summary?: string[]
  /** Colour dots shown in the collapsed header (Colours section). */
  summarySwatches?: string[]
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className={`accordion${open ? ' is-open' : ''}`}>
      <button type="button" className="accordion-head" aria-expanded={open} onClick={onToggle}>
        <span className="accordion-title">{title}</span>
        <span className="accordion-summary">
          {summarySwatches && summarySwatches.length > 0 && (
            <span className="summary-swatches" aria-label={`Colours ${summarySwatches.join(', ')}`}>
              {summarySwatches.map((c, i) => (
                <span key={`${c}-${i}`} className="summary-swatch" style={{ background: c }} aria-hidden="true" />
              ))}
            </span>
          )}
          {summary.map(chip => <span key={chip} className="summary-chip">{chip}</span>)}
        </span>
        <ChevronDown size={19} className={`accordion-chevron${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>
      <div className="accordion-body" hidden={!open}>
        <div className="accordion-inner">{children}</div>
      </div>
    </section>
  )
}

/** File picker zone. Thumbnail decodes downscaled (256px) so showing a
    picked photo never materialises a full-size camera image. */
export function UploadZone({ accept, label, hint, file, onFile }: {
  accept: string
  label: string
  hint: string
  file: File | null
  onFile: (file: File) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setUrl(''); return }
    let alive = true
    let objectUrl = ''
    void (async () => {
      try {
        const bitmap = await createImageBitmap(file, { resizeWidth: 256, resizeQuality: 'medium' } as ImageBitmapOptions)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width; canvas.height = bitmap.height
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
        bitmap.close()
        if (alive) setUrl(canvas.toDataURL('image/webp', 0.8))
        canvas.width = 0; canvas.height = 0
      } catch {
        objectUrl = URL.createObjectURL(file)
        if (alive) setUrl(objectUrl)
      }
    })()
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [file])
  return (
    <button type="button" className="upload-zone" onClick={() => ref.current?.click()}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
      <input ref={ref} type="file" accept={accept} hidden
        onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      {url ? <img src={url} alt="" className="upload-thumb" /> : <span className="upload-icon"><ImagePlus size={26} /></span>}
      <strong>{file ? file.name : label}</strong>
      <span>{file ? `${formatBytes(file.size)} · tap to replace` : hint}</span>
    </button>
  )
}

/** Brand mark: a forge spark in a rounded tile. Pure SVG, no player,
    no glow — costs nothing on the home/gate screens. */
export function BrandMark({ size = 54 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="17" fill="var(--accent)" />
      <path d="M32 13l3.8 11.2L47 28l-11.2 3.8L32 43l-3.8-11.2L17 28l11.2-3.8z" fill="var(--on-accent)" />
      <circle cx="46" cy="45" r="3.2" fill="var(--on-accent)" opacity=".85" />
      <circle cx="19" cy="47" r="2.1" fill="var(--on-accent)" opacity=".6" />
    </svg>
  )
}

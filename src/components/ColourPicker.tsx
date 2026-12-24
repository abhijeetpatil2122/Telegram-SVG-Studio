import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'

/* In-app colour picker sheet — saturation/value square, hue bar, hex,
   RGB fields, preset + recent swatches. No native colour input anywhere. */

type Hsv = { h: number; s: number; v: number }

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return { r: 47, g: 123, b: 255 }
  const n = parseInt(m[1], 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}
function rgbToHsv(r: number, g: number, b: number): Hsv {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min
  let h = 0
  if (d) {
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60; if (h < 0) h += 360
  }
  return { h, s: max ? d / max : 0, v: max }
}
function hsvToRgb({ h, s, v }: Hsv): { r: number; g: number; b: number } {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c
  const [rn, gn, bn] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return { r: (rn + m) * 255, g: (gn + m) * 255, b: (bn + m) * 255 }
}
const PRESETS = [
  '#000000', '#3a3a42', '#8a8a96', '#ffffff', '#e5484d', '#e4572e', '#f5a623', '#f2c879',
  '#2fbf71', '#1e7a46', '#39ff88', '#0b6fa4', '#2f7bff', '#7dd3fc', '#6d28d9', '#e5488f',
  '#9d174d', '#ffe4ec', '#fff7ed', '#083344',
]

export function ColourPicker({ label, value, recent, onChange, onClose }: {
  label: string
  value: string
  recent: string[]
  onChange: (hex: string) => void
  onClose: (finalHex: string) => void
}) {
  const [hsv, setHsv] = useState<Hsv>(() => { const { r, g, b } = hexToRgb(value); return rgbToHsv(r, g, b) })
  const [hexText, setHexText] = useState(value)
  const squareRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const sheetDrag = useRef<number | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  // Sheet portals to <body>: rendered inside the animated accordion card
  // it inherited that card's transform, so position:fixed anchored to
  // the scrolled card (below dock/CTA, pre-scrolled) instead of viewport.
  useEffect(() => {
    sheetRef.current?.scrollTo(0, 0)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  const rgb = hsvToRgb(hsv)
  const hex = rgbToHex(rgb.r, rgb.g, rgb.b)

  useEffect(() => { onChange(hex); setHexText(hex) }, [hex]) // eslint-disable-line react-hooks/exhaustive-deps

  const setFromHex = (next: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(next)) return
    const { r, g, b } = hexToRgb(next)
    setHsv(rgbToHsv(r, g, b))
  }
  const pickSquare = (clientX: number, clientY: number) => {
    const rect = squareRef.current?.getBoundingClientRect()
    if (!rect) return
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const v = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    setHsv(prev => ({ ...prev, s, v }))
  }
  const rgbField = (key: 'r' | 'g' | 'b') => (
    <label className="rgb-field"><span>{key.toUpperCase()}</span>
      <input type="number" min={0} max={255} value={Math.round(rgb[key])} aria-label={`${key.toUpperCase()} value`}
        onChange={e => {
          const next = { ...rgb, [key]: Math.max(0, Math.min(255, Number(e.target.value) || 0)) }
          setHsv(rgbToHsv(next.r, next.g, next.b))
        }} />
    </label>
  )

  return createPortal(
    <div className="picker-overlay" role="dialog" aria-label={`${label} colour picker`} onClick={() => onClose(hex)}>
      <div ref={sheetRef} className="picker-sheet colour-sheet" onClick={e => e.stopPropagation()}
        onTouchStart={e => { sheetDrag.current = e.touches[0].clientY }}
        onTouchEnd={e => {
          if (sheetDrag.current !== null && e.changedTouches[0].clientY - sheetDrag.current > 90) onClose(hex)
          sheetDrag.current = null
        }}>
        <div className="sheet-grabber" />
        <div className="picker-head">
          <strong>{label} colour</strong>
          <span className="picker-current" style={{ background: hex }} />
          <button className="icon-btn" aria-label="Close picker" onClick={() => onClose(hex)}><X size={18} /></button>
        </div>
        <div
          ref={squareRef} className="picker-square" role="slider" aria-label="Saturation and brightness"
          aria-valuetext={hex}
          style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))` }}
          onPointerDown={e => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); pickSquare(e.clientX, e.clientY) }}
          onPointerMove={e => { if (dragging.current) pickSquare(e.clientX, e.clientY) }}
          onPointerUp={() => { dragging.current = false }}
          onPointerCancel={() => { dragging.current = false }}
        >
          <span className="picker-thumb" style={{ left: `clamp(15px, ${hsv.s * 100}%, calc(100% - 15px))`, top: `clamp(15px, ${(1 - hsv.v) * 100}%, calc(100% - 15px))`, background: hex }} />
        </div>
        <input className="picker-hue" type="range" min={0} max={360} value={Math.round(hsv.h)} aria-label="Hue"
          onChange={e => setHsv(prev => ({ ...prev, h: Number(e.target.value) }))} />
        <div className="picker-fields">
          <label className="hex-field"><span>HEX</span>
            <input value={hexText} aria-label="Hex colour" spellCheck={false}
              onChange={e => { setHexText(e.target.value); setFromHex(e.target.value) }} />
          </label>
          {rgbField('r')}{rgbField('g')}{rgbField('b')}
        </div>
        <p className="picker-hsv">H {Math.round(hsv.h)}° · S {Math.round(hsv.s * 100)}% · V {Math.round(hsv.v * 100)}%</p>
        {recent.length > 0 && (
          <>
            <p className="field-label">Recent</p>
            <div className="swatch-row">
              {recent.map(c => (
                <button key={c} className={`swatch${hex === c ? ' is-active' : ''}`} style={{ background: c }}
                  aria-label={`Use recent ${c}`} aria-pressed={hex === c} onClick={() => setFromHex(c)}>
                  {hex === c && <span className="swatch-check">✓</span>}
                </button>
              ))}
            </div>
          </>
        )}
        <p className="field-label">Presets</p>
        <div className="swatch-row">
          {PRESETS.map(c => (
            <button key={c} className={`swatch${hex === c ? ' is-active' : ''}`} style={{ background: c }}
              aria-label={`Use preset ${c}`} aria-pressed={hex === c} onClick={() => setFromHex(c)}>
              {hex === c && <span className="swatch-check">✓</span>}
            </button>
          ))}
        </div>
        <button className="cta-inline picker-done" onClick={() => onClose(hex)}><Check size={17} /> Done</button>
      </div>
    </div>, document.body)
}

/* StickerForge v5 preset TGS templates.
   Every preset is authored here as a Lottie generator: original shapes and
   motion keyframes written in code, with one designated editable "slot"
   layer whose shapes (text glyph outlines or traced logo paths) are
   injected at build time. No third-party template files are embedded.
   Canvas 512x512, 60fps, 120-frame base loop. Presets keep their own
   animation timing — no speed control in the editor. */

import duckTagTemplate from '../assets/duck-tag.json' with { type: 'json' }
import angryDuckTemplate from '../assets/angry-duck.json' with { type: 'json' }
import cubeTemplate from '../assets/cube-text.json' with { type: 'json' }
import notebookTemplate from '../assets/notebook.json' with { type: 'json' }
import flexButtonTemplate from '../assets/flexible-button.json' with { type: 'json' }

export type Pt = [number, number]
export type ShapePath = { v: Pt[]; i: Pt[]; o: Pt[]; c: boolean }
export type SlotGroup = {
  paths: ShapePath[]
  fill?: string
  fillOpacity?: number
  fillRule?: 1 | 2
  gradient?: { from: string; to: string; start: Pt; end: Pt }
  stroke?: string
  strokeWidth?: number
  strokeOpacity?: number
}
export type AnimMode = 'normal' | 'push'
export type PresetOptions = {
  accent: string
  /** Only Angry Duck has a real animation option ('push' = shake). */
  mode?: AnimMode
  /** Notebook: per-glyph groups for the pen-drawn second text. */
  secondaryGlyphs?: SlotGroup[]
  /** Cube: gradient face fill (accent -> gradientTo). */
  gradient?: boolean
  gradientTo?: string
}
export type PresetCategory = 'ours' | 'telegram-duck' | 'telegram-gifts'
export const PRESET_CATEGORIES: Array<{ id: PresetCategory; name: string; sub: string }> = [
  { id: 'ours', name: 'Our Presets', sub: 'Our own animated set — text or logo inside' },
  { id: 'telegram-duck', name: 'Telegram Duck', sub: 'The duck, holding your words' },
  { id: 'telegram-gifts', name: 'Telegram Gifts', sub: 'Gift-style animations for your words' },
]
export type PresetDef = {
  id: string
  category: PresetCategory
  name: string
  sub: string
  defaultText: string
  defaultColour: string
  defaultAccent: string
  multiline: boolean
  /** Duck templates: matched to TGS Creator editor limits/controls. */
  defaultFontId?: string
  maxCharsPerLine?: number
  maxLines?: number
  textSwatches?: string[]
  accentSwatches?: string[]
  accentLabel?: string
  hideAccent?: boolean
  /** Text-only slot, fixed fit/placement (no logo, layout sliders). */
  textOnly?: boolean
  pushOption?: boolean
  /** Template preset: fixed fit, swatch colours, size slider only. */
  fixedFit?: boolean
  /** Show our row-count picker (duck tag / flex button). */
  lineSelector?: boolean
  /** Slot content is tilted by this many degrees (notebook page). */
  slotRotation?: number
  /** Second editable text (notebook pen line). */
  secondary?: { label: string; hint: string; defaultText: string; maxChars: number; slot: { cx: number; cy: number; w: number; h: number } }
  slot: { cx: number; cy: number; w: number; h: number }
  build: (slot: SlotGroup[], opts: PresetOptions) => Record<string, unknown>
}

export const PRESET_BASE_FRAMES = 120

const r2 = (n: number) => Math.round(n * 100) / 100
export function hexRgb(hex: string): [number, number, number, number] {
  const m = hex.replace('#', '')
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m.padEnd(6, '0')
  return [0, 2, 4].map(i => r2(parseInt(full.slice(i, i + 2), 16) / 255)).concat(1) as [number, number, number, number]
}
export function shade(hex: string, f: number): string {
  const [r, g, b] = hexRgb(hex)
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255 * f))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}
export function mix(hex: string, other: string, t: number): string {
  const a = hexRgb(hex), b = hexRgb(other)
  const c = (i: number) => Math.round((a[i] + (b[i] - a[i]) * t) * 255).toString(16).padStart(2, '0')
  return `#${c(0)}${c(1)}${c(2)}`
}

/* ---------- shape path builders ---------- */
export function poly(points: Pt[], closed = true): ShapePath {
  return { v: points, i: points.map(() => [0, 0] as Pt), o: points.map(() => [0, 0] as Pt), c: closed }
}
export function roundedRect(cx: number, cy: number, w: number, h: number, r: number): ShapePath {
  const x = cx - w / 2, y = cy - h / 2, k = Math.min(r, w / 2, h / 2)
  const c = 0.5523 * k
  const v: Pt[] = [
    [x + k, y], [x + w - k, y], [x + w, y + k], [x + w, y + h - k],
    [x + w - k, y + h], [x + k, y + h], [x, y + h - k], [x, y + k],
  ]
  const i: Pt[] = [[-c, 0], [0, 0], [0, -c], [0, 0], [c, 0], [0, 0], [0, c], [0, 0]]
  const o: Pt[] = [[0, 0], [c, 0], [0, 0], [0, c], [0, 0], [-c, 0], [0, 0], [0, -c]]
  return { v, i, o, c: true }
}
export function ellipse(cx: number, cy: number, rx: number, ry: number): ShapePath {
  const k = 0.5523
  return {
    v: [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]],
    i: [[0, -k * ry], [k * rx, 0], [0, k * ry], [-k * rx, 0]],
    o: [[0, k * ry], [-k * rx, 0], [0, -k * ry], [k * rx, 0]],
    c: true,
  }
}
export function star(cx: number, cy: number, rOuter: number, rInner: number, points = 5, rot = -90): ShapePath {
  const pts: Pt[] = []
  for (let n = 0; n < points * 2; n++) {
    const r = n % 2 ? rInner : rOuter
    const a = (rot + n * 180 / points) * Math.PI / 180
    pts.push([r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))])
  }
  return poly(pts)
}
export function curve(points: Pt[]): ShapePath {
  // Smooth open curve through points (Catmull-Rom -> cubic tangents).
  const v = points
  const i: Pt[] = [], o: Pt[] = []
  for (let n = 0; n < v.length; n++) {
    const prev = v[Math.max(0, n - 1)], next = v[Math.min(v.length - 1, n + 1)]
    const tx = (next[0] - prev[0]) / 6, ty = (next[1] - prev[1]) / 6
    i.push([-tx, -ty]); o.push([tx, ty])
  }
  return { v, i, o, c: false }
}

/* ---------- lottie node builders ---------- */
type Frames = Array<[number, number[]]>
const anim = (frames: Frames) => ({
  a: 1,
  k: frames.map(([t, s], idx) => {
    const next = frames[idx + 1]
    return next ? { t, s, e: next[1], i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] } } : { t, s }
  }),
})
const stat = (k: number | number[]) => ({ a: 0, k })
type KsSpec = { p?: Frames | Pt; a?: Pt; s?: Frames | [number, number]; r?: Frames | number; o?: Frames | number }
function ks(spec: KsSpec = {}) {
  const p = spec.p ?? [256, 256]
  const a = spec.a ?? [256, 256]
  const s = spec.s ?? [100, 100]
  return {
    o: Array.isArray(spec.o) ? anim(spec.o as Frames) : stat(spec.o ?? 100),
    r: Array.isArray(spec.r) ? anim(spec.r as Frames) : stat(spec.r ?? 0),
    p: Array.isArray(p[0]) ? anim((p as Frames).map(([t, v]) => [t, [v[0], v[1], 0]])) : stat([p[0] as number, p[1] as number, 0]),
    a: stat([a[0], a[1], 0]),
    s: Array.isArray(s[0]) ? anim((s as Frames).map(([t, v]) => [t, [v[0], v[1], 100]])) : stat([s[0] as number, s[1] as number, 100]),
  }
}
const tr = (spec: KsSpec = {}) => {
  const p = spec.p ?? [0, 0]
  const s = spec.s ?? [100, 100]
  return {
    ty: 'tr',
    p: Array.isArray(p[0]) ? anim(p as Frames) : stat(p as Pt),
    a: stat(spec.a ?? [0, 0]),
    s: Array.isArray(s[0]) ? anim(s as Frames) : stat(s as [number, number]),
    r: Array.isArray(spec.r) ? anim(spec.r as Frames) : stat(spec.r ?? 0),
    o: Array.isArray(spec.o) ? anim(spec.o as Frames) : stat(spec.o ?? 100),
    nm: 'Transform',
  }
}
let groupIx = 0
function grp(paths: ShapePath[], paint: Partial<SlotGroup> & { trSpec?: KsSpec } = {}) {
  const items: Record<string, unknown>[] = paths.map(path => ({
    ty: 'sh', ks: { a: 0, k: path }, nm: 'Path', mn: 'ADBE Vector Shape - Group', hd: false,
  }))
  if (paint.gradient) {
    const { from, to, start, end } = paint.gradient
    const stops: number[] = []
    ;[[0, from], [1, to]].forEach(([off, col]) => {
      const [r, g, b] = hexRgb(col as string)
      stops.push(off as number, r, g, b)
    })
    items.push({
      ty: 'gf', o: stat((paint.fillOpacity ?? 1) * 100), r: paint.fillRule ?? 1, bm: 0,
      g: { p: 2, k: { a: 0, k: stops } }, s: stat(start), e: stat(end), t: 1, nm: 'Gradient Fill',
    })
  } else if (paint.fill) {
    items.push({
      ty: 'fl', c: stat(hexRgb(paint.fill)), o: stat((paint.fillOpacity ?? 1) * 100),
      r: paint.fillRule ?? 1, bm: 0, nm: 'Fill',
    })
  }
  if (paint.stroke && paint.strokeWidth) {
    items.push({
      ty: 'st', c: stat(hexRgb(paint.stroke)), o: stat((paint.strokeOpacity ?? 1) * 100),
      w: stat(paint.strokeWidth), lc: 2, lj: 2, ml: 4, bm: 0, nm: 'Stroke',
    })
  }
  items.push(tr(paint.trSpec))
  return {
    ty: 'gr', it: items, nm: 'Group', np: items.length, cix: 2, bm: 0,
    ix: ++groupIx, mn: 'ADBE Vector Group', hd: false,
  }
}
function layer(name: string, shapes: Record<string, unknown>[], spec: KsSpec = {}) {
  return {
    ddd: 0, ind: 0, ty: 4, nm: name, sr: 1, ks: ks(spec), ao: 0,
    shapes, ip: 0, op: PRESET_BASE_FRAMES, st: 0, bm: 0,
  }
}

function slotShapes(slot: SlotGroup[]) {
  return slot.map(g => grp(g.paths, { ...g }))
}

function doc(name: string, layers: Record<string, unknown>[]) {
  groupIx = 0
  const ordered = layers.map((l, i) => ({ ...l, ind: i + 1 }))
  const document: Record<string, unknown> = {
    tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: PRESET_BASE_FRAMES, w: 512, h: 512,
    nm: name, ddd: 0, assets: [], layers: ordered,
  }
  return document
}

/* ---------- the presets (layers front -> back) ---------- */

const jelly: PresetDef = {
  id: 'jelly', category: 'ours', name: 'Jelly Lettering', sub: 'Squashy pink-and-blue jelly text',
  defaultText: 'jelly', defaultColour: '#ffffff', defaultAccent: '#e5488f', multiline: true,
  slot: { cx: 256, cy: 256, w: 360, h: 200 },
  build(slot, { accent }) {
    const squash = (phase: number): KsSpec => ({
      a: [256, 330],
      s: [[0, [100, 100]], [phase, [114, 84]], [phase + 30, [92, 110]], [phase + 60, [108, 92]], [120, [100, 100]]]
        .filter(([t], i, arr) => i === 0 || (t as number) > (arr[i - 1][0] as number)) as Frames,
    })
    return doc('Jelly Lettering', [
      layer('Bubbles', [
        grp([ellipse(118, 196, 15, 15), ellipse(402, 226, 11, 11), ellipse(356, 316, 17, 17), ellipse(146, 322, 9, 9)],
          { fill: '#ffffff', fillOpacity: 0.5 }),
        grp([ellipse(150, 178, 52, 17)], { fill: '#ffffff', fillOpacity: 0.55 }),
      ], squash(20)),
      layer('Slot', slotShapes(slot), squash(18)),
      layer('Shine', [grp([ellipse(168, 196, 74, 26)], { fill: '#ffffff', fillOpacity: 0.4 })], squash(24)),
      layer('Jelly blue', [grp([roundedRect(256, 266, 400, 210, 96)], { fill: '#38bdf8', fillOpacity: 0.55 })],
        { ...squash(30), p: [[0, [266, 266]], [60, [246, 266]], [120, [266, 266]]] }),
      layer('Jelly pink', [grp([roundedRect(256, 252, 416, 226, 104)], {
        gradient: { from: mix(accent, '#ffffff', 0.25), to: accent, start: [256, 140], end: [256, 370] },
      })], squash(24)),
     ])
  },
}

const button: PresetDef = {
  id: 'button', category: 'ours', name: 'Press Button', sub: 'Logo or text on a 3D button',
  defaultText: 'PRESS', defaultColour: '#ffffff', defaultAccent: '#2f7bff', multiline: true,
  slot: { cx: 256, cy: 252, w: 300, h: 150 },
  build(slot, { accent }) {
    const press: KsSpec = {
      p: [[0, [256, 256]], [36, [256, 256]], [48, [256, 272]], [60, [256, 256]], [96, [256, 256]], [108, [256, 272]], [120, [256, 256]]],
      s: [[0, [100, 100]], [36, [100, 100]], [48, [97, 97]], [60, [100, 100]], [96, [100, 100]], [108, [97, 97]], [120, [100, 100]]],
    }
    return doc('Press Button', [
      layer('Ring', [
        grp([ellipse(256, 252, 168, 94)], { stroke: '#ffffff', strokeWidth: 4, strokeOpacity: 0.5 }),
        grp([star(118, 168, 17, 7), star(404, 150, 13, 5)], { fill: '#ffffff', fillOpacity: 0.8 }),
      ], press),
      layer('Slot', slotShapes(slot), press),
      layer('Button top', [
        grp([ellipse(196, 196, 92, 34)], { fill: '#ffffff', fillOpacity: 0.35 }),
        grp([ellipse(256, 252, 196, 118)], {
          gradient: { from: mix(accent, '#ffffff', 0.3), to: accent, start: [256, 134], end: [256, 370] },
          stroke: shade(accent, 0.72), strokeWidth: 5,
        }),
      ], press),
      layer('Button side', [grp([ellipse(256, 292, 196, 118)], { fill: shade(accent, 0.58) })]),
      layer('Shadow', [grp([ellipse(256, 428, 180, 24)], { fill: '#000000', fillOpacity: 0.18 })],
        { s: [[0, [100, 100]], [48, [90, 100]], [60, [100, 100]], [108, [90, 100]], [120, [100, 100]]], a: [256, 428], p: [256, 428] }),
     ])
  },
}

const tag: PresetDef = {
  id: 'tag', category: 'ours', name: 'Swing Tag', sub: 'Your text on a hanging tag',
  defaultText: 'HELLO!', defaultColour: '#3a2a12', defaultAccent: '#f2c879', multiline: true,
  slot: { cx: 256, cy: 330, w: 270, h: 170 },
  build(slot, { accent }) {
    const swing: KsSpec = { a: [256, 84], p: [256, 84], r: [[0, [-8]], [60, [8]], [120, [-8]]] }
    return doc('Swing Tag', [
      layer('Stitching', [
        grp([poly([[188, 186], [324, 186], [398, 258], [398, 420], [114, 420], [114, 258]])],
          { stroke: shade(accent, 0.62), strokeWidth: 3.5 }),
        grp([star(140, 398, 15, 6), star(376, 398, 15, 6)], { fill: shade(accent, 0.72) }),
      ], swing),
      layer('Slot', slotShapes(slot), swing),
      layer('Tag', [
        grp([ellipse(256, 196, 17, 17)], { fill: '#ffffff', stroke: shade(accent, 0.6), strokeWidth: 5 }),
        grp([poly([[176, 168], [336, 168], [416, 248], [96, 248]])], { fill: '#ffffff', fillOpacity: 0.22 }),
        grp([poly([[176, 168], [336, 168], [416, 248], [416, 438], [96, 438], [96, 248]])],
          { fill: accent, stroke: shade(accent, 0.68), strokeWidth: 6 }),
      ], swing),
      layer('String', [
        grp([curve([[256, 30], [232, 92], [244, 150], [256, 196]])], { stroke: '#8a6d3b', strokeWidth: 7 }),
        grp([curve([[256, 30], [282, 92], [268, 150], [256, 196]])], { stroke: '#a8854a', strokeWidth: 7 }),
        grp([ellipse(256, 34, 13, 13)], { fill: '#8a6d3b' }),
      ], swing),
     ])
  },
}

const bubble: PresetDef = {
  id: 'bubble', category: 'ours', name: 'Speech Bubble', sub: 'Pop-in chat bubble',
  defaultText: 'Hi there!', defaultColour: '#16202b', defaultAccent: '#ffffff', multiline: true,
  slot: { cx: 256, cy: 238, w: 320, h: 190 },
  build(slot, { accent }) {
    const pop: KsSpec = {
      a: [150, 392], p: [150, 392],
      s: [[0, [0, 0]], [16, [112, 112]], [28, [96, 96]], [40, [100, 100]], [104, [100, 100]], [120, [0, 0]]],
      r: [[0, [-6]], [16, [3]], [40, [0]], [104, [0]], [120, [-6]]],
    }
    const slotPop: KsSpec = {
      a: [256, 238], p: [256, 238],
      s: [[0, [0, 0]], [22, [110, 110]], [34, [97, 97]], [46, [100, 100]], [104, [100, 100]], [120, [0, 0]]],
      o: [[0, [0]], [14, [0]], [22, [100]], [104, [100]], [116, [0]], [120, [0]]],
    }
    return doc('Speech Bubble', [
      layer('Dots', [
        grp([ellipse(392, 142, 13, 13), ellipse(428, 142, 9, 9), ellipse(120, 322, 10, 10)],
          { fill: '#16202b', fillOpacity: 0.16 }),
        grp([ellipse(150, 148, 56, 18)], { fill: '#ffffff', fillOpacity: 0.65 }),
      ], pop),
      layer('Slot', slotShapes(slot), slotPop),
      layer('Bubble', [
        grp([ellipse(150, 160, 16, 16), ellipse(196, 150, 11, 11)], { fill: '#16202b', fillOpacity: 0.12 }),
        grp([
          roundedRect(256, 238, 404, 276, 64),
          poly([[150, 356], [118, 452], [238, 368]]),
        ], { fill: accent, stroke: '#16202b', strokeWidth: 7 }),
      ], pop),
     ])
  },
}

const neon: PresetDef = {
  id: 'neon', category: 'ours', name: 'Neon Sign', sub: 'Flickering neon glow sign',
  defaultText: 'OPEN', defaultColour: '#7df9ff', defaultAccent: '#ff5c9e', multiline: true,
  slot: { cx: 256, cy: 256, w: 340, h: 180 },
  build(slot, { accent }) {
    const flicker: Frames = [[0, [100]], [26, [100]], [30, [35]], [34, [100]], [72, [100]], [76, [45]], [80, [100]], [120, [100]]]
    const glowSlot = slot.map(g => ({ ...g, fill: undefined, gradient: undefined, stroke: accent, strokeWidth: 16, strokeOpacity: 0.35 }))
    return doc('Neon Sign', [
      layer('Slot', slotShapes(slot), { o: flicker }),
      layer('Slot glow', slotShapes(glowSlot), { o: flicker }),
      layer('Neon frame', [
        grp([roundedRect(256, 256, 430, 300, 48)], { stroke: accent, strokeWidth: 7 }),
        grp([roundedRect(256, 256, 430, 300, 48)], { stroke: accent, strokeWidth: 20, strokeOpacity: 0.22 }),
      ], { o: flicker }),
      layer('Mounts', [
        grp([ellipse(64, 116, 10, 10), ellipse(448, 116, 10, 10), ellipse(64, 396, 10, 10), ellipse(448, 396, 10, 10)],
          { fill: '#3d4a59' }),
        grp([curve([[256, 406], [256, 452], [226, 478]])], { stroke: '#3d4a59', strokeWidth: 7 }),
      ], { o: flicker }),
      layer('Panel', [grp([roundedRect(256, 256, 452, 322, 56)], { fill: '#101820' })],
        { r: [[0, [-1.5]], [60, [1.5]], [120, [-1.5]]] }),
     ])
  },
}

const stamp: PresetDef = {
  id: 'stamp', category: 'ours', name: 'Stamp Slam', sub: 'Rubber stamp slam',
  defaultText: 'APPROVED', defaultColour: '#d92b2b', defaultAccent: '#d92b2b', multiline: true,
  slot: { cx: 256, cy: 256, w: 300, h: 150 },
  build(slot, { accent }) {
    const slam: KsSpec = {
      a: [256, 256], p: [256, 256],
      s: [[0, [190, 190]], [18, [96, 96]], [26, [104, 104]], [36, [100, 100]], [104, [100, 100]], [120, [190, 190]]],
      r: [[0, [-24]], [18, [-8]], [104, [-8]], [120, [-24]]],
      o: [[0, [0]], [10, [0]], [18, [100]], [104, [100]], [114, [0]], [120, [0]]],
    }
    return doc('Stamp Slam', [
      layer('Slot', slotShapes(slot), slam),
      layer('Stamp rings', [
        grp([ellipse(256, 256, 196, 196), ellipse(256, 256, 168, 168)], { fill: accent, fillRule: 2 }),
        grp([ellipse(256, 256, 150, 150)], { stroke: accent, strokeWidth: 5 }),
        grp([star(256, 128, 20, 8), star(256, 384, 20, 8),
          ellipse(150, 190, 7, 7), ellipse(366, 322, 8, 8), ellipse(338, 168, 6, 6), ellipse(168, 338, 6, 6)],
          { fill: accent, fillOpacity: 0.8 }),
      ], slam),
      layer('Dust', [
        grp([star(84, 120, 26, 10), star(436, 150, 20, 8), star(110, 410, 18, 7), star(420, 396, 28, 11)],
          { fill: mix(accent, '#ffffff', 0.35) }),
      ], {
        a: [256, 256], p: [256, 256],
        s: [[0, [40, 40]], [18, [40, 40]], [34, [118, 118]], [60, [100, 100]], [104, [100, 100]], [120, [40, 40]]],
        o: [[0, [0]], [18, [0]], [26, [100]], [70, [0]], [120, [0]]],
      }),
     ])
  },
}

const balloon: PresetDef = {
  id: 'balloon', category: 'ours', name: 'Balloon Float', sub: 'Text on a floating balloon',
  defaultText: 'YAY!', defaultColour: '#ffffff', defaultAccent: '#e4572e', multiline: true,
  slot: { cx: 256, cy: 216, w: 260, h: 180 },
  build(slot, { accent }) {
    const float: KsSpec = {
      a: [256, 470], p: [[0, [256, 470]], [60, [256, 448]], [120, [256, 470]]],
      r: [[0, [-4]], [60, [4]], [120, [-4]]],
    }
    return doc('Balloon Float', [
      layer('Stripes', [
        grp([curve([[168, 76], [140, 216], [176, 356]]), curve([[344, 76], [372, 216], [336, 356]])],
          { stroke: '#ffffff', strokeWidth: 10, strokeOpacity: 0.35 }),
        grp([star(150, 120, 16, 7), star(368, 300, 13, 5)], { fill: '#ffffff', fillOpacity: 0.75 }),
      ], float),
      layer('Slot', slotShapes(slot), float),
      layer('Balloon', [
        grp([ellipse(192, 140, 44, 66)], { fill: '#ffffff', fillOpacity: 0.38 }),
        grp([ellipse(256, 216, 168, 190)], {
          gradient: { from: mix(accent, '#ffffff', 0.35), to: accent, start: [190, 60], end: [330, 400] },
        }),
        grp([poly([[238, 402], [274, 402], [256, 436]])], { fill: shade(accent, 0.7) }),
      ], float),
      layer('String', [
        grp([curve([[256, 436], [232, 466], [278, 486], [256, 508]])], { stroke: '#5b4a3a', strokeWidth: 5 }),
      ], float),
     ])
  },
}

const ribbon: PresetDef = {
  id: 'ribbon', category: 'ours', name: 'Ribbon Banner', sub: 'Waving ribbon banner',
  defaultText: "LET'S GO", defaultColour: '#ffffff', defaultAccent: '#1e7a46', multiline: false,
  slot: { cx: 256, cy: 256, w: 330, h: 120 },
  build(slot, { accent }) {
    const wave: KsSpec = {
      a: [256, 256], p: [[0, [256, 264]], [60, [256, 248]], [120, [256, 264]]],
      r: [[0, [-2.5]], [60, [2.5]], [120, [-2.5]]],
      s: [[0, [100, 96]], [60, [100, 105]], [120, [100, 96]]],
    }
    return doc('Ribbon Banner', [
      layer('Stitching', [
        grp([roundedRect(256, 256, 398, 128, 20)], { stroke: '#ffffff', strokeWidth: 3.5, strokeOpacity: 0.55 }),
        grp([poly([[118, 196], [150, 256], [118, 316]]), poly([[394, 196], [362, 256], [394, 316]])],
          { fill: shade(accent, 0.7), fillOpacity: 0.55 }),
      ], wave),
      layer('Slot', slotShapes(slot), wave),
      layer('Ribbon', [
        grp([star(92, 256, 17, 7), star(420, 256, 17, 7)], { fill: '#ffffff', fillOpacity: 0.85 }),
        grp([roundedRect(256, 256, 420, 150, 26)], {
          gradient: { from: mix(accent, '#ffffff', 0.22), to: shade(accent, 0.82), start: [256, 181], end: [256, 331] },
          stroke: shade(accent, 0.6), strokeWidth: 5,
        }),
        grp([poly([[52, 216], [118, 256], [52, 316], [88, 266]])], { fill: shade(accent, 0.66) }),
        grp([poly([[460, 216], [394, 256], [460, 316], [424, 266]])], { fill: shade(accent, 0.66) }),
      ], wave),
     ])
  },
}


/* ---------- Telegram Duck: real duck templates (user-provided) ----------
   Template documents extracted from the user-provided TGS Creator file
   (friend's mini app; Telegram Duck is a shared sticker character).
   Slot replacement follows that editor: clone the document, find the
   editable text layer inside asset comp_0, replace its shapes with our
   opentype glyph/logo slot groups fitted to the original text area,
   keep every original animation keyframe. */
type LottieDoc = Record<string, any>
const cloneDoc = (doc: unknown): LottieDoc =>
  (typeof structuredClone === 'function'
    ? structuredClone(doc)
    : JSON.parse(JSON.stringify(doc))) as LottieDoc

function compLayer(doc: LottieDoc, ind: number): LottieDoc {
  const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
  if (!comp) throw new Error('Duck template is invalid')
  const found = (comp.layers as LottieDoc[]).find(l => l.ind === ind)
  if (!found) throw new Error('Duck template text layer not found')
  return found
}

const duckTag: PresetDef = {
  id: 'duck-tag', category: 'telegram-duck', name: 'Duck Tag', sub: 'Duck holding a tag with your words',
  defaultText: 'HELLO!', defaultColour: '#000000', defaultAccent: '#ff0000', multiline: true,
  defaultFontId: 'russo-one', maxCharsPerLine: 15, maxLines: 3, textOnly: true, fixedFit: true, lineSelector: true,
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  accentSwatches: ['#ff0000', '#2aabee', '#8e5cf7', '#34c759', '#ff9f1c', '#ff5c9d'],
  accentLabel: 'Tag outline',
  // Tag text layer local space: fitted into an 80x30 box around origin,
  // then the layer transform below animates it onto the tag.
  slot: { cx: 0, cy: 0, w: 80, h: 30 },
  build(slot, { accent }) {
    const doc = cloneDoc(duckTagTemplate)
    const tagLayer = compLayer(doc, 4)
    const borderGrp = (tagLayer.shapes as LottieDoc[] | undefined)?.find(gr => gr.nm === 'Group 2')
    if (borderGrp) {
      const bc = hexRgb(accent)
      ;(borderGrp.it as LottieDoc[]).forEach(it => {
        if (it.ty === 'st' || it.ty === 'fl') it.c = { a: 0, k: bc }
      })
    }
    const textLayer = compLayer(doc, 3)
    textLayer.shapes = slot.map(g => grp(g.paths, { ...g }))
    const eIn = { x: [0.667, 0.667, 0.667], y: [1, 1, 1] }
    const eOut = { x: [0.333, 0.333, 0.333], y: [0, 0, 0] }
    const holdIn = { x: [0.667, 0.667, 0.667], y: [0.667, 0.667, 0.667] }
    const holdOut = { x: [0.333, 0.333, 0.333], y: [0.333, 0.333, 0.333] }
    textLayer.ks = {
      a: { a: 0, k: [0, 0, 0] },
      p: { a: 1, k: [
        { t: 132, s: [-0.18, 9.35, 0], e: [1.16, 9.0, 0], i: { x: 0.667, y: 1 }, o: { x: 0.333, y: 0 }, to: [0, 0, 0], ti: [0, 0, 0] },
        { t: 141, s: [1.16, 9.0, 0], e: [1.16, 9.0, 0], i: { x: 0.667, y: 0.667 }, o: { x: 0.333, y: 0.333 }, to: [0, 0, 0], ti: [0, 0, 0] },
        { t: 220, s: [1.16, 9.0, 0], e: [-0.18, 9.35, 0], i: { x: 0.667, y: 1 }, o: { x: 0.333, y: 0 }, to: [0, 0, 0], ti: [0, 0, 0] },
        { t: 224, s: [-0.18, 9.35, 0] }] },
      r: { a: 0, k: -5.5 },
      s: { a: 1, k: [
        { t: 132, s: [2, 100, 100], e: [100, 100, 100], i: eIn, o: eOut },
        { t: 141, s: [100, 100, 100], e: [100, 100, 100], i: holdIn, o: holdOut },
        { t: 220, s: [100, 100, 100], e: [2, 100, 100], i: eIn, o: eOut },
        { t: 224, s: [2, 100, 100] }] },
      o: { a: 1, k: [
        { t: 132, s: [0], e: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } },
        { t: 134, s: [0], e: [100], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } },
        { t: 136, s: [100], e: [100], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } },
        { t: 221, s: [100], e: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } },
        { t: 223, s: [0] }] },
    }
    return doc
  },
}

const angryDuck: PresetDef = {
  id: 'angry-duck', category: 'telegram-duck', name: 'Angry Duck', sub: 'Your headline over the angry duck',
  defaultText: "I'm angry!", defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: false,
  defaultFontId: 'russo-one', maxCharsPerLine: 30, maxLines: 1, textOnly: true, fixedFit: true, hideAccent: true, pushOption: true,
  textSwatches: ['#8d52c1', '#ffffff', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  // Original title area: centred (272.607, 42.178), 450x60 box at 0.9 fit.
  slot: { cx: 272.607, cy: 42.178, w: 405, h: 54 },
  build(slot, { mode }) {
    const doc = cloneDoc(angryDuckTemplate)
    const textLayer = compLayer(doc, 33)
    textLayer.shapes = slot.map(g => grp(g.paths, { ...g }))
    if (mode === 'push') {
      const p = textLayer.ks.p as LottieDoc
      const base = Array.isArray(p.k) ? [...(p.k as number[])] : [60, 60, 0]
      const x = base[0], y = base[1], z = base[2] || 0
      const keys: LottieDoc[] = []
      let frame = 14
      const step = 7
      let n = 0
      keys.push({ t: frame, s: [x, y, z], o: { x: 0.72, y: 0.15 }, i: { x: 0.28, y: 0.85 } })
      for (frame = 21; frame <= 140; frame += step) {
        n++
        const dx = n % 2 ? 14 : -14
        keys[keys.length - 1].e = [x + dx, y, z]
        keys.push({ t: frame, s: [x + dx, y, z], o: { x: 0.72, y: 0.15 }, i: { x: 0.28, y: 0.85 } })
      }
      keys[keys.length - 1].e = [x, y, z]
      keys.push({ t: 147, s: [x, y, z] })
      p.a = 1
      p.k = keys
    }
    return doc
  },
}


/* ---------- Cube / Notebook / Flex Button templates ----------
   Template documents from the user-provided TGS Creator (friend's mini
   app, user-directed). Slot replacement follows each editor:
   - Cube: asset "mylogo" layer shapes = slot; face fill on layer ind 3.
   - Notebook: top layer ind 6 shapes = static text + pen-drawn glyphs;
     pen null layer ind 1 position keys synced to glyph centres.
   - Flex Button: layer ind 11 shapes = slot mapped through the
     isometric face transform, group anchored at (275.91, 171.399). */

const cubeText: PresetDef = {
  id: 'cube-text', category: 'ours', name: 'Cube Words', sub: 'Your words or logo on a bouncing cube',
  defaultText: 'FORGE', defaultColour: '#ffffff', defaultAccent: '#3b87ff', multiline: true,
  defaultFontId: 'roboto', maxCharsPerLine: 30, maxLines: 5, fixedFit: true,
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#3b87ff', '#8e5cf7', '#ff5c9d', '#34c759', '#ff9f1c', '#16202b'],
  accentLabel: 'Cube colour',
  slot: { cx: 256, cy: 256, w: 280, h: 280 },
  build(slot, { accent, gradient, gradientTo }) {
    const doc = cloneDoc(cubeTemplate)
    const asset = (doc.assets as LottieDoc[])[0]
    asset.layers[0].shapes = slot.map(g => grp(g.paths, { ...g }))
    const face = (doc.layers as LottieDoc[]).find(l => l.ind === 3)
    const group = face?.shapes?.[0] as LottieDoc | undefined
    if (group) {
      const idx = (group.it as LottieDoc[]).findIndex(x => x.ty === 'fl' || x.ty === 'gf')
      const fill = gradient
        ? { ty: 'gf', o: { a: 0, k: 100 }, r: 1, bm: 0, hd: false, t: 1,
            g: { p: 2, k: { a: 0, k: [0, ...hexRgb(accent).slice(0, 3), 1, ...hexRgb(gradientTo || '#8e5cf7').slice(0, 3)] } },
            s: { a: 0, k: [-181, -181] }, e: { a: 0, k: [181, 181] } }
        : { ty: 'fl', c: { a: 0, k: hexRgb(accent) }, o: { a: 0, k: 100 }, r: 1, bm: 0, hd: false }
      if (idx >= 0) group.it[idx] = fill
    }
    return doc
  },
}

function penGlyphGroups(glyphs: SlotGroup[]): Record<string, unknown>[] {
  const n = glyphs.length
  if (!n) return []
  const tStart = 48, span = 40
  return glyphs.map((g, idx) => {
    const gStart = Math.round((tStart + (idx / n) * span) * 100) / 100
    const gEnd = Math.round((tStart + ((idx + 1) / n) * span) * 100) / 100
    const fStart = Math.max(gStart, gEnd - 3)
    const colour = hexRgb(g.fill || '#1467a3')
    const items: Record<string, unknown>[] = g.paths.map((path, i) => ({
      ind: i, ty: 'sh', ks: { a: 0, k: path }, hd: false,
    }))
    items.push({
      ty: 'tm', s: { a: 0, k: 0 },
      e: { a: 1, k: [
        { i: { x: [0.833], y: [0.833] }, o: { x: [0.167], y: [0.167] }, t: gStart, s: [0] },
        { t: gEnd, s: [100] }] },
      o: { a: 0, k: 0 }, m: 1, bm: 0, hd: false,
    })
    items.push({
      ty: 'st', c: { a: 0, k: colour },
      o: { a: 1, k: [
        { t: gStart, s: [0], h: 1 },
        { t: gStart + 0.5, s: [100], h: 1 },
        { i: { x: [0.833], y: [0.833] }, o: { x: [0.167], y: [0.167] }, t: fStart, s: [100] },
        { t: gEnd, s: [0] }] },
      w: { a: 0, k: 1.4 }, lc: 2, lj: 2, ml: 4, bm: 0, hd: false,
    })
    items.push({
      ty: 'fl', c: { a: 0, k: colour },
      o: { a: 1, k: [
        { i: { x: [0.833], y: [0.833] }, o: { x: [0.167], y: [0.167] }, t: fStart, s: [0] },
        { t: gEnd, s: [100] }] },
      r: 1, bm: 0, hd: false,
    })
    items.push({ ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] },
      s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 },
      sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } })
    return { ty: 'gr', it: items, bm: 0, hd: false }
  })
}

function syncNotebookPen(doc: LottieDoc, glyphs: SlotGroup[]) {
  if (!glyphs.length) return
  const pen = (doc.layers as LottieDoc[]).find(l => l.ind === 1)
  const keys = pen?.ks?.p?.k
  if (!pen || !Array.isArray(keys) || keys.length < 3) return
  const centres = glyphs.map(g => {
    let sx = 0, sy = 0, n = 0
    g.paths.forEach(path => path.v.forEach(([x, y]) => { sx += x; sy += y; n++ }))
    return n ? [sx / n, sy / n] : [315, 218]
  })
  const pt = (gx: number, gy: number, dy = 0) =>
    [Math.round((256 + gx - 315) * 10) / 10, Math.round((274 + gy - 218 + dy) * 10) / 10, 0]
  const steps = Math.min(centres.length, 10)
  const mid: LottieDoc[] = []
  for (let sIdx = 0; sIdx < steps; sIdx++) {
    const idx = steps === 1 ? 0 : Math.round((sIdx / (steps - 1)) * (centres.length - 1))
    const t = Math.round((49 + (sIdx / Math.max(1, steps - 1)) * 39) * 10) / 10
    mid.push({ i: { x: 0.5, y: 0.5 }, o: { x: 0.5, y: 0.5 }, t,
      s: pt(centres[idx][0], centres[idx][1], sIdx % 2 ? -3 : 3), to: [0, 0, 0], ti: [0, 0, 0] })
  }
  if (steps === 1) {
    mid.push({ i: { x: 0.5, y: 0.5 }, o: { x: 0.5, y: 0.5 }, t: 68, s: pt(centres[0][0], centres[0][1] - 12), to: [0, 0, 0], ti: [0, 0, 0] })
    mid.push({ i: { x: 0.5, y: 0.5 }, o: { x: 0.5, y: 0.5 }, t: 88, s: pt(centres[0][0], centres[0][1] + 4), to: [0, 0, 0], ti: [0, 0, 0] })
  }
  pen.ks.p.k = [keys[0], keys[1], ...mid, ...keys.slice(3)]
}

const giftNotebook: PresetDef = {
  id: 'gift-notebook', category: 'telegram-gifts', name: 'Gift Notebook', sub: 'A note written inside a gift notebook',
  defaultText: 'Dear diary', defaultColour: '#1467a3', defaultAccent: '#1467a3', multiline: false,
  defaultFontId: 'caveat', maxCharsPerLine: 15, maxLines: 1, textOnly: true, fixedFit: true,
  hideAccent: true, slotRotation: -17,
  textSwatches: ['#1467a3', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  secondary: {
    label: 'Pen line', hint: 'Drawn by the pen, letter by letter',
    defaultText: 'with love', maxChars: 15,
    slot: { cx: 250, cy: 295, w: 146, h: 73 },
  },
  slot: { cx: 240, cy: 190, w: 146, h: 80 },
  build(slot, { secondaryGlyphs }) {
    const doc = cloneDoc(notebookTemplate)
    const textLayer = (doc.layers as LottieDoc[]).find(l => l.ind === 6)
    if (!textLayer) throw new Error('Notebook text layer not found')
    textLayer.shapes = [
      ...slot.map(g => grp(g.paths, { ...g })),
      ...penGlyphGroups(secondaryGlyphs ?? []),
    ]
    syncNotebookPen(doc, secondaryGlyphs ?? [])
    return doc
  },
}

const iso = ([x, y]: Pt): Pt => [Math.round((x * 0.83 - y * 0.80) * 100) / 100, Math.round((x * 0.55 + y * 0.60) * 100) / 100]
const flexButton: PresetDef = {
  id: 'flex-button', category: 'telegram-gifts', name: 'Flex Button', sub: 'Your logo or words on a springy button',
  defaultText: 'PRESS ME', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 15, maxLines: 3, fixedFit: true, lineSelector: true,
  hideAccent: true,
  textSwatches: ['#ffffff', '#000000', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  slot: { cx: 0, cy: 0, w: 165, h: 140 },
  build(slot) {
    const doc = cloneDoc(flexButtonTemplate)
    const face = (doc.layers as LottieDoc[]).find(l => l.ind === 11)
    if (!face) throw new Error('Button face layer not found')
    face.shapes = slot.map(g => grp(
      g.paths.map(path => ({ v: path.v.map(iso), i: path.i.map(iso), o: path.o.map(iso), c: path.c })),
      { ...g, trSpec: { p: [275.91, 171.399] } },
    ))
    return doc
  },
}

export const PRESETS: PresetDef[] = [jelly, neon, ribbon, button, tag, stamp, balloon, bubble, cubeText, duckTag, angryDuck, giftNotebook, flexButton]

export function buildPreset(preset: PresetDef, slot: SlotGroup[], opts: PresetOptions): Record<string, unknown> {
  return preset.build(slot, opts)
}

/** Placeholder slot (rounded bar) used for library previews before typing. */
export function placeholderSlot(preset: PresetDef, colour: string): SlotGroup[] {
  const { cx, cy, w, h } = preset.slot
  const barH = Math.min(54, h * 0.42)
  return [{
    paths: [roundedRect(cx, cy - barH * 0.42, w * 0.72, barH, barH / 2),
      roundedRect(cx, cy + barH * 0.72, w * 0.46, barH * 0.72, barH * 0.36)],
    fill: colour, fillOpacity: 0.92,
  }]
}

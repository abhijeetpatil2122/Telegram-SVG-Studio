/* StickerForge v5 preset TGS templates.
   Every preset is authored here as a Lottie generator: original shapes and
   motion keyframes written in code, with one designated editable "slot"
   layer whose shapes (text glyph outlines or traced logo paths) are
   injected at build time. No third-party template files are embedded.
   Canvas 512x512, 60fps, 120-frame base loop (speed scales keyframe
   times, clamped to Telegram's 180-frame / 3s cap). */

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
export type AnimMode = 'normal' | 'bounce' | 'push'
export type PresetOptions = {
  accent: string
  mode: AnimMode
  /** 67..200 (percent). 100 = 120 frames / 2s loop. */
  speed: number
}
export type PresetCategory = 'telegram-duck' | 'text' | 'objects' | 'chat'
export const PRESET_CATEGORIES: Array<{ id: PresetCategory; name: string; sub: string }> = [
  { id: 'telegram-duck', name: 'Telegram Duck', sub: 'Our duck holding your words' },
  { id: 'text', name: 'Text & Lettering', sub: 'Words that move' },
  { id: 'objects', name: 'Objects', sub: 'Things with your text or logo' },
  { id: 'chat', name: 'Chat', sub: 'Say it in a bubble' },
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

/** Slot shapes with the animation-mode wrapper transform applied. */
function slotShapes(slot: SlotGroup[], mode: AnimMode, anchor: Pt) {
  const trSpec: KsSpec = mode === 'bounce'
    ? {
        a: anchor,
        p: [[0, [0, 0]], [20, [0, -26]], [40, [0, 0]], [60, [0, -16]], [80, [0, 0]], [120, [0, 0]]],
        s: [[0, [104, 94]], [20, [96, 106]], [40, [104, 94]], [60, [98, 103]], [80, [100, 100]], [120, [100, 100]]],
      }
    : mode === 'push'
      ? {
          a: anchor,
          p: [[0, [0, 0]], [15, [22, 0]], [30, [-18, 0]], [45, [14, 0]], [60, [-10, 0]], [75, [6, 0]], [90, [0, 0]], [120, [0, 0]]],
        }
      : {}
  return slot.map(g => grp(g.paths, { ...g, trSpec }))
}

function doc(name: string, layers: Record<string, unknown>[], speed: number) {
  groupIx = 0
  const ordered = layers.map((l, i) => ({ ...l, ind: i + 1 }))
  const document: Record<string, unknown> = {
    tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: PRESET_BASE_FRAMES, w: 512, h: 512,
    nm: name, ddd: 0, assets: [], layers: ordered,
  }
  return scaleTime(document, speed)
}

/** Scale every keyframe time + in/out points for the speed control. */
export function scaleTime<T>(document: T, speedPercent: number): T {
  const factor = PRESET_BASE_FRAMES / Math.max(60, Math.min(180, Math.round(PRESET_BASE_FRAMES * 100 / Math.max(20, speedPercent))))
  if (Math.abs(factor - 1) < 0.001) return document
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (!node || typeof node !== 'object') return
    const rec = node as Record<string, unknown>
    if (rec.a === 1 && Array.isArray(rec.k)) {
      let prev = -1
      for (const frame of rec.k as Array<Record<string, unknown>>) {
        if (typeof frame.t === 'number') {
          frame.t = Math.max(prev + 1, Math.round(frame.t / factor))
          prev = frame.t as number
        }
      }
    }
    for (const [key, value] of Object.entries(rec)) {
      if ((key === 'op' || key === 'ip') && typeof value === 'number' && value > 0) {
        rec[key] = Math.round(value / factor)
      } else walk(value)
    }
  }
  walk(document)
  return document
}

/* ---------- the presets (layers front -> back) ---------- */

const jelly: PresetDef = {
  id: 'jelly', category: 'text', name: 'Jelly Lettering', sub: 'Squashy pink-and-blue jelly text',
  defaultText: 'jelly', defaultColour: '#ffffff', defaultAccent: '#e5488f', multiline: true,
  slot: { cx: 256, cy: 256, w: 360, h: 200 },
  build(slot, { accent, mode, speed }) {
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
      layer('Slot', slotShapes(slot, mode, [256, 256]), squash(18)),
      layer('Shine', [grp([ellipse(168, 196, 74, 26)], { fill: '#ffffff', fillOpacity: 0.4 })], squash(24)),
      layer('Jelly blue', [grp([roundedRect(256, 266, 400, 210, 96)], { fill: '#38bdf8', fillOpacity: 0.55 })],
        { ...squash(30), p: [[0, [266, 266]], [60, [246, 266]], [120, [266, 266]]] }),
      layer('Jelly pink', [grp([roundedRect(256, 252, 416, 226, 104)], {
        gradient: { from: mix(accent, '#ffffff', 0.25), to: accent, start: [256, 140], end: [256, 370] },
      })], squash(24)),
    ], speed)
  },
}

const button: PresetDef = {
  id: 'button', category: 'objects', name: 'Press Button', sub: 'Logo or text on a 3D button',
  defaultText: 'PRESS', defaultColour: '#ffffff', defaultAccent: '#2f7bff', multiline: true,
  slot: { cx: 256, cy: 252, w: 300, h: 150 },
  build(slot, { accent, mode, speed }) {
    const press: KsSpec = {
      p: [[0, [256, 256]], [36, [256, 256]], [48, [256, 272]], [60, [256, 256]], [96, [256, 256]], [108, [256, 272]], [120, [256, 256]]],
      s: [[0, [100, 100]], [36, [100, 100]], [48, [97, 97]], [60, [100, 100]], [96, [100, 100]], [108, [97, 97]], [120, [100, 100]]],
    }
    return doc('Press Button', [
      layer('Ring', [
        grp([ellipse(256, 252, 168, 94)], { stroke: '#ffffff', strokeWidth: 4, strokeOpacity: 0.5 }),
        grp([star(118, 168, 17, 7), star(404, 150, 13, 5)], { fill: '#ffffff', fillOpacity: 0.8 }),
      ], press),
      layer('Slot', slotShapes(slot, mode, [256, 252]), press),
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
    ], speed)
  },
}

const tag: PresetDef = {
  id: 'tag', category: 'objects', name: 'Swing Tag', sub: 'Your text on a hanging tag',
  defaultText: 'HELLO!', defaultColour: '#3a2a12', defaultAccent: '#f2c879', multiline: true,
  slot: { cx: 256, cy: 330, w: 270, h: 170 },
  build(slot, { accent, mode, speed }) {
    const swing: KsSpec = { a: [256, 84], p: [256, 84], r: [[0, [-8]], [60, [8]], [120, [-8]]] }
    return doc('Swing Tag', [
      layer('Stitching', [
        grp([poly([[188, 186], [324, 186], [398, 258], [398, 420], [114, 420], [114, 258]])],
          { stroke: shade(accent, 0.62), strokeWidth: 3.5 }),
        grp([star(140, 398, 15, 6), star(376, 398, 15, 6)], { fill: shade(accent, 0.72) }),
      ], swing),
      layer('Slot', slotShapes(slot, mode, [256, 330]), swing),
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
    ], speed)
  },
}

const bubble: PresetDef = {
  id: 'bubble', category: 'chat', name: 'Speech Bubble', sub: 'Pop-in chat bubble',
  defaultText: 'Hi there!', defaultColour: '#16202b', defaultAccent: '#ffffff', multiline: true,
  slot: { cx: 256, cy: 238, w: 320, h: 190 },
  build(slot, { accent, mode, speed }) {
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
      layer('Slot', slotShapes(slot, mode, [256, 238]), slotPop),
      layer('Bubble', [
        grp([ellipse(150, 160, 16, 16), ellipse(196, 150, 11, 11)], { fill: '#16202b', fillOpacity: 0.12 }),
        grp([
          roundedRect(256, 238, 404, 276, 64),
          poly([[150, 356], [118, 452], [238, 368]]),
        ], { fill: accent, stroke: '#16202b', strokeWidth: 7 }),
      ], pop),
    ], speed)
  },
}

const neon: PresetDef = {
  id: 'neon', category: 'text', name: 'Neon Sign', sub: 'Flickering neon glow sign',
  defaultText: 'OPEN', defaultColour: '#7df9ff', defaultAccent: '#ff5c9e', multiline: true,
  slot: { cx: 256, cy: 256, w: 340, h: 180 },
  build(slot, { accent, mode, speed }) {
    const flicker: Frames = [[0, [100]], [26, [100]], [30, [35]], [34, [100]], [72, [100]], [76, [45]], [80, [100]], [120, [100]]]
    const glowSlot = slot.map(g => ({ ...g, fill: undefined, gradient: undefined, stroke: accent, strokeWidth: 16, strokeOpacity: 0.35 }))
    return doc('Neon Sign', [
      layer('Slot', slotShapes(slot, mode, [256, 256]), { o: flicker }),
      layer('Slot glow', slotShapes(glowSlot, 'normal', [256, 256]), { o: flicker }),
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
    ], speed)
  },
}

const stamp: PresetDef = {
  id: 'stamp', category: 'objects', name: 'Stamp Slam', sub: 'Rubber stamp slam',
  defaultText: 'APPROVED', defaultColour: '#d92b2b', defaultAccent: '#d92b2b', multiline: true,
  slot: { cx: 256, cy: 256, w: 300, h: 150 },
  build(slot, { accent, mode, speed }) {
    const slam: KsSpec = {
      a: [256, 256], p: [256, 256],
      s: [[0, [190, 190]], [18, [96, 96]], [26, [104, 104]], [36, [100, 100]], [104, [100, 100]], [120, [190, 190]]],
      r: [[0, [-24]], [18, [-8]], [104, [-8]], [120, [-24]]],
      o: [[0, [0]], [10, [0]], [18, [100]], [104, [100]], [114, [0]], [120, [0]]],
    }
    return doc('Stamp Slam', [
      layer('Slot', slotShapes(slot, mode, [256, 256]), slam),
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
    ], speed)
  },
}

const balloon: PresetDef = {
  id: 'balloon', category: 'objects', name: 'Balloon Float', sub: 'Text on a floating balloon',
  defaultText: 'YAY!', defaultColour: '#ffffff', defaultAccent: '#e4572e', multiline: true,
  slot: { cx: 256, cy: 216, w: 260, h: 180 },
  build(slot, { accent, mode, speed }) {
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
      layer('Slot', slotShapes(slot, mode, [256, 216]), float),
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
    ], speed)
  },
}

const ribbon: PresetDef = {
  id: 'ribbon', category: 'text', name: 'Ribbon Banner', sub: 'Waving ribbon banner',
  defaultText: "LET'S GO", defaultColour: '#ffffff', defaultAccent: '#1e7a46', multiline: false,
  slot: { cx: 256, cy: 256, w: 330, h: 120 },
  build(slot, { accent, mode, speed }) {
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
      layer('Slot', slotShapes(slot, mode, [256, 256]), wave),
      layer('Ribbon', [
        grp([star(92, 256, 17, 7), star(420, 256, 17, 7)], { fill: '#ffffff', fillOpacity: 0.85 }),
        grp([roundedRect(256, 256, 420, 150, 26)], {
          gradient: { from: mix(accent, '#ffffff', 0.22), to: shade(accent, 0.82), start: [256, 181], end: [256, 331] },
          stroke: shade(accent, 0.6), strokeWidth: 5,
        }),
        grp([poly([[52, 216], [118, 256], [52, 316], [88, 266]])], { fill: shade(accent, 0.66) }),
        grp([poly([[460, 216], [394, 256], [460, 316], [424, 266]])], { fill: shade(accent, 0.66) }),
      ], wave),
    ], speed)
  },
}


/* ---------- Telegram Duck: our original duck, drawn in code ---------- */
function duckShapes(cx: number, cy: number, s: number, accent: string) {
  const X = (x: number) => cx + (x - 256) * s
  const Y = (y: number) => cy + (y - 300) * s
  const R = (r: number) => r * s
  return [
    // eye shine + eye + cheek (front)
    grp([ellipse(X(356), Y(176), R(6), R(8))], { fill: '#ffffff' }),
    grp([ellipse(X(350), Y(184), R(13), R(17))], { fill: '#20242b' }),
    grp([ellipse(X(322), Y(222), R(24), R(14))], { fill: '#ffb3c1', fillOpacity: 0.85 }),
    // beak
    grp([curve([[X(382), Y(208)], [X(430), Y(206)], [X(438), Y(224)]])], { stroke: '#c46a12', strokeWidth: R(5) }),
    grp([ellipse(X(404), Y(214), R(42), R(24))], {
      gradient: { from: '#ffb03a', to: '#f08a1d', start: [X(370), Y(192)], end: [X(430), Y(238)] },
    }),
    // head tuft
    grp([curve([[X(318), Y(118)], [X(306), Y(84)], [X(330), Y(66)]]),
      curve([[X(342), Y(114)], [X(348), Y(78)], [X(374), Y(70)]])],
      { stroke: shade(accent, 0.82), strokeWidth: R(9) }),
    // head
    grp([ellipse(X(168), Y(158), R(30), R(16))], { fill: '#ffffff', fillOpacity: 0.45 }),
    grp([ellipse(X(326), Y(188), R(82), R(78))], {
      gradient: { from: mix(accent, '#ffffff', 0.32), to: accent, start: [X(270), Y(116)], end: [X(380), Y(262)] },
    }),
    // wing
    grp([curve([[X(196), Y(330)], [X(252), Y(300)], [X(306), Y(336)], [X(252), Y(384)], [X(196), Y(368)]])],
      { fill: shade(accent, 0.86) }),
    grp([curve([[X(214), Y(344)], [X(258), Y(326)], [X(292), Y(346)]])], { stroke: shade(accent, 0.68), strokeWidth: R(5) }),
    // tail
    grp([poly([[X(128), Y(318)], [X(74), Y(282)], [X(88), Y(348)], [X(132), Y(366)]])], { fill: shade(accent, 0.9) }),
    // body
    grp([ellipse(X(190), Y(306), R(52), R(24))], { fill: '#ffffff', fillOpacity: 0.35 }),
    grp([ellipse(X(252), Y(348), R(138), R(104))], {
      gradient: { from: mix(accent, '#ffffff', 0.24), to: shade(accent, 0.94), start: [X(150), Y(252)], end: [X(340), Y(448)] },
    }),
    // feet
    grp([ellipse(X(206), Y(458), R(40), R(15)), ellipse(X(306), Y(458), R(40), R(15))], { fill: '#f08a1d' }),
  ]
}

const duckTag: PresetDef = {
  id: 'duck-tag', category: 'telegram-duck', name: 'Duck Tag', sub: 'Our duck holding a tag with your text',
  defaultText: 'HELLO!', defaultColour: '#3a2a12', defaultAccent: '#ffd93b', multiline: true,
  slot: { cx: 256, cy: 428, w: 290, h: 84 },
  build(slot, { accent, mode, speed }) {
    const bob: KsSpec = {
      a: [256, 470], p: [[0, [256, 470]], [60, [256, 458]], [120, [256, 470]]],
      r: [[0, [-2]], [60, [2]], [120, [-2]]],
    }
    const tagSwing: KsSpec = { a: [256, 372], p: [256, 372], r: [[0, [-5]], [60, [5]], [120, [-5]]] }
    return doc('Duck Tag', [
      layer('Slot', slotShapes(slot, mode, [256, 428]), tagSwing),
      layer('Tag', [
        grp([ellipse(256, 384, 12, 12)], { fill: '#ffffff', stroke: '#b0894a', strokeWidth: 4 }),
        grp([roundedRect(256, 428, 344, 104, 26)], {
          gradient: { from: '#fff6e0', to: '#f2d492', start: [256, 376], end: [256, 480] },
          stroke: '#b0894a', strokeWidth: 5,
        }),
        grp([roundedRect(256, 428, 318, 80, 20)], { stroke: '#c9a35f', strokeWidth: 3 }),
      ], tagSwing),
      layer('Duck', duckShapes(246, 252, 0.82, accent), bob),
      layer('Shadow', [grp([ellipse(256, 486, 150, 16)], { fill: '#000000', fillOpacity: 0.14 })],
        { s: [[0, [100, 100]], [60, [88, 100]], [120, [100, 100]]], a: [256, 486], p: [256, 486] }),
    ], speed)
  },
}

const duckSign: PresetDef = {
  id: 'duck-sign', category: 'telegram-duck', name: 'Duck Sign', sub: 'Our duck holding up your sign',
  defaultText: 'HI!', defaultColour: '#16202b', defaultAccent: '#ffd93b', multiline: true,
  slot: { cx: 256, cy: 118, w: 320, h: 110 },
  build(slot, { accent, mode, speed }) {
    const bob: KsSpec = {
      a: [256, 478], p: [[0, [256, 478]], [30, [256, 462]], [60, [256, 478]], [90, [256, 462]], [120, [256, 478]]],
      s: [[0, [100, 100]], [30, [98, 103]], [60, [100, 100]], [90, [98, 103]], [120, [100, 100]]],
    }
    const signSway: KsSpec = { a: [256, 196], p: [256, 196], r: [[0, [-3.5]], [60, [3.5]], [120, [-3.5]]] }
    return doc('Duck Sign', [
      layer('Slot', slotShapes(slot, mode, [256, 118]), signSway),
      layer('Sign', [
        grp([ellipse(92, 66, 9, 9), ellipse(420, 66, 9, 9), ellipse(92, 170, 9, 9), ellipse(420, 170, 9, 9)], { fill: '#8a6d3b' }),
        grp([roundedRect(256, 118, 392, 148, 24)], {
          gradient: { from: '#ffffff', to: '#ffe9b8', start: [256, 44], end: [256, 192] },
          stroke: '#b0894a', strokeWidth: 6,
        }),
        grp([roundedRect(236, 224, 22, 76, 8), roundedRect(276, 224, 22, 76, 8)], { fill: '#a87f42' }),
      ], signSway),
      layer('Duck', duckShapes(256, 356, 0.78, accent), bob),
      layer('Shadow', [grp([ellipse(256, 488, 140, 15)], { fill: '#000000', fillOpacity: 0.14 })],
        { s: [[0, [100, 100]], [30, [86, 100]], [60, [100, 100]], [90, [86, 100]], [120, [100, 100]]], a: [256, 488], p: [256, 488] }),
    ], speed)
  },
}

export const PRESETS: PresetDef[] = [duckTag, duckSign, jelly, neon, ribbon, button, tag, stamp, balloon, bubble]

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

/* StickerForge preset TGS templates — SERVER ONLY.
   This file is the single preset endpoint + generator library so
   template JSONs (api/_assets) and generation never ship in the
   public client bundle. Preview documents are returned only to
   authenticated requests (Telegram initData or the dev key).
   Every preset is a supplied template document (api/_assets) with one
   designated editable "slot" layer whose shapes (text glyph outlines
   or traced logo paths) are injected at build time, clone-synced to
   the original layer's transform. Canvas 512x512, 60fps. Presets keep
   their own animation timing — no speed control in the editor.
   v8.8.0: our original generated presets (Jelly/Neon/Ribbon/Press
   Button/Swing Tag/Stamp Slam/Balloon Float/Speech Bubble) removed.
   v8.9.0: Announcement/Press/Store Duck added — 14 supplied/creator
   presets in 4 categories.
   v8.10.0: Developer Saying added — 15 presets; two-part saying
   text plus optional shirt branding (logo or short name).
   v8.10.1: Developer Saying custom text pops word-by-word staggered
   like the original (was one whole-block scale); longer saying
   capacity (part 1: 4 lines x 14, part 2: 3 lines x 14).
   v8.11.0: Bday/Flying/Mobile/News Paper/Operator Duck + Nokia
   Phone added — 21 presets.
   v8.11.1: fixes for those six — News Paper logo-only, Bday candle
   number only (original style), Flying/Mobile longer lines, Mobile
   alignment + no black outline, Operator two-step words + logo
   step placement/colour, Nokia pixel plane replaced by pixelated
   user logo/name through the dither morph.
   v8.13.0: Bday @DMJ_Stickers credit layer removed completely;
   owner admin panel (this endpoint, no new API function): catalog
   merges Blob pricing overrides over code defaults, admin actions
   are initData-verified against ADMIN_TELEGRAM_IDS (403 otherwise),
   payment stats read from Blob. No payment lock yet. */

import duckTagTemplate from './_assets/duck-tag.json' with { type: 'json' }
import angryDuckTemplate from './_assets/angry-duck.json' with { type: 'json' }
import cubeTemplate from './_assets/cube-text.json' with { type: 'json' }
import notebookTemplate from './_assets/notebook.json' with { type: 'json' }
import flexButtonTemplate from './_assets/flexible-button.json' with { type: 'json' }
import verifiedBadgeTemplate from './_assets/verified-badge.json' with { type: 'json' }
import pepeBannerTemplate from './_assets/pepe-banner.json' with { type: 'json' }
import faceCardTemplate from './_assets/face-card.json' with { type: 'json' }
import flagTemplate from './_assets/flag.json' with { type: 'json' }
import afterDarkTemplate from './_assets/after-dark.json' with { type: 'json' }
import helloDuckTemplate from './_assets/hello-duck.json' with { type: 'json' }
import announcementDuckTemplate from './_assets/announcement-duck.json' with { type: 'json' }
import pressDuckTemplate from './_assets/press-duck.json' with { type: 'json' }
import storeDuckTemplate from './_assets/store-duck.json' with { type: 'json' }
import developerSayingTemplate from './_assets/developer-saying.json' with { type: 'json' }
import bdayDuckTemplate from './_assets/bday-duck.json' with { type: 'json' }
import flyingDuckTemplate from './_assets/flying-duck.json' with { type: 'json' }
import mobileDuckTemplate from './_assets/mobile-duck.json' with { type: 'json' }
import newspaperDuckTemplate from './_assets/newspaper-duck.json' with { type: 'json' }
import operatorDuckTemplate from './_assets/operator-duck.json' with { type: 'json' }
import nokiaPhoneTemplate from './_assets/nokia-phone.json' with { type: 'json' }
import newYearDuckTemplate from './_assets/new-year-duck.json' with { type: 'json' }
import peachSlapTemplate from './_assets/peach-slap.json' with { type: 'json' }
import bottyTemplate from './_assets/botty.json' with { type: 'json' }
import peachWaistbandTemplate from './_assets/peach-waistband.json' with { type: 'json' }
import hahaDuckTemplate from './_assets/haha-duck.json' with { type: 'json' }
import identityCardTemplate from './_assets/identity-card.json' with { type: 'json' }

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
  /** Developer Saying: part-2 saying groups (whole block). */
  secondarySlot?: SlotGroup[]
  /** Developer Saying: shirt branding groups (logo or short name). */
  shirtSlot?: SlotGroup[]
  /** Cube: gradient face fill (accent -> gradientTo). */
  gradient?: boolean
  gradientTo?: string
  /** Face Card: gentle float/pulse motion (off = exact still). */
  gentleMotion?: boolean
  /** Primary editor mode ('both' = words and logo). This no longer
      makes text and logo mutually exclusive: every supplied part
      is applied (see logoSlot). */
  content?: 'text' | 'logo' | 'both'
  /** Operator Duck logo-step groups, kept separate from the step-1
      words in `slot` and step-2 words in `secondarySlot` so all three
      steps can be customised at once. An explicitly empty array means
      "no logo step" (the slot is words); undefined keeps the legacy
      direct-build meaning where content:'logo' puts the logo in `slot`.
      Other both-slot presets receive text+logo combined in `slot`. */
  logoSlot?: SlotGroup[]
  /** New Year Duck: the exact year digits, one slot group per digit. */
  digitText?: string
}
export type PresetCategory = 'characters' | 'badges-gifts' | 'text-lettering' | 'adult'
export const PRESET_CATEGORIES: Array<{ id: PresetCategory; name: string; sub: string }> = [
  { id: 'characters', name: 'Characters', sub: 'Duck and Pepe holding your words' },
  { id: 'badges-gifts', name: 'Badges & Gifts', sub: 'Seals, notebooks, buttons and face cards' },
  { id: 'text-lettering', name: 'Text & Lettering', sub: 'Your words as the artwork' },
  { id: 'adult', name: '18+', sub: 'Adults-only animations' },
]
export type SlotType = 'logo' | 'text' | 'both'
export type PresetDef = {
  /** What the slot accepts: logo-only, text-only, or either (editor shows only relevant inputs). */
  slotType: SlotType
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
  /** Slot content recoloured to chosen/default colour (logo mono). */
  monoSlot?: boolean
  /** Mono logo colour when it differs from the word colour
      (Peach Waistband: white band name, red slap-mark logo). */
  logoDefaultColour?: string
  logoSwatches?: string[]
  pushOption?: boolean
  /** Face Card: optional gentle float/pulse motion toggle. */
  motionOption?: boolean
  /** Editor label for the main text field. */
  textLabel?: string
  textHint?: string
  defaultContent?: 'text' | 'logo'
  /** Template preset: fixed fit, swatch colours, size slider only. */
  fixedFit?: boolean
  /** Both-slot template: user size/offset/tilt placement applies (per mode). */
  placement?: boolean
  /** 18+ card blur (client card behaviour; mirrored metadata). */
  blurred?: boolean
  /** Paid preset (v8.12.0, mirrored): Stars badge/tab tagging only,
      no payment lock yet. Server copy is where enforcement will live. */
  paid?: boolean
  priceStars?: number
  /** Slot content is tilted by this many degrees (notebook page). */
  slotRotation?: number
  /** Number-only slot (Bday candle): digits, locked typeface. */
  numeric?: boolean
  /** Year slot (New Year Duck): year digits locked to the
      original style; editor font/colour/placement customise
      only the secondary (tummy) text. */
  lockedStyle?: boolean
  /** Logo mode fits this area instead of slot (Operator logo step). */
  logoSlot?: { cx: number; cy: number; w: number; h: number }
  /** Second editable text (notebook pen line; Developer Saying part 2). */
  secondary?: { label: string; hint: string; defaultText: string; maxChars: number; slot: { cx: number; cy: number; w: number; h: number }
    multiline?: boolean; maxLines?: number; maxCharsPerLine?: number; placeholder?: string }
  /** Optional shirt branding slot (Developer Saying). */
  shirt?: { slot: { cx: number; cy: number; w: number; h: number }; maxChars: number; defaultColour: string }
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
  id: 'duck-tag', category: 'characters', slotType: 'text', name: 'Duck Tag', sub: 'Duck holding a tag with your words',
  defaultText: 'HELLO!', defaultColour: '#000000', defaultAccent: '#ff0000', multiline: true,
  defaultFontId: 'russo-one', maxCharsPerLine: 15, maxLines: 3, fixedFit: true,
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
  id: 'angry-duck', category: 'characters', slotType: 'text', name: 'Angry Duck', sub: 'Your headline over the angry duck',
  defaultText: "I'm angry!", defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: false,
  defaultFontId: 'russo-one', maxCharsPerLine: 30, maxLines: 1, fixedFit: true, hideAccent: true, pushOption: true,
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
  id: 'cube-text', category: 'text-lettering', slotType: 'both', name: 'Cube Words', sub: 'Your words or logo on a bouncing cube',
  defaultText: 'FORGE', defaultColour: '#ffffff', defaultAccent: '#3b87ff', multiline: true,
  defaultFontId: 'roboto', maxCharsPerLine: 30, maxLines: 5, fixedFit: true, placement: true,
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
  id: 'gift-notebook', category: 'badges-gifts', slotType: 'text', name: 'Gift Notebook', sub: 'A note written inside a gift notebook',
  defaultText: 'Dear diary', defaultColour: '#1467a3', defaultAccent: '#1467a3', multiline: false,
  defaultFontId: 'caveat', maxCharsPerLine: 15, maxLines: 1, fixedFit: true,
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
  id: 'flex-button', category: 'badges-gifts', slotType: 'both', name: 'Flex Button', sub: 'Your logo or words on a springy button',
  defaultText: 'PRESS ME', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 15, maxLines: 3, fixedFit: true, placement: true,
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


/* ---------- Verified Badge (user-provided TGS) ----------
   Structure: blue gradient seal (animated morph path x30-482, layers
   3/4 gradient + 6 white outline pulse) filling the canvas, big white
   check (layer 8) coin-flipping via nulls 7<-5<-3, root null 2 bounce/
   squash. 512x512, 60fps, 120f. Centre is occupied by the check, so
   customisation only on request: user logo/initials take the centre
   (original check hidden), badge colour recolours only when a
   non-default colour is picked. Default EXPORT is the exact original
   document; default PREVIEW shows a clean placeholder in the slot
   (preview-only, never exported). The content layer is a clone of the
   original check layer (ind 8) with only its shapes swapped, so it
   inherits the check's exact animated transform chain — parent null 7
   (coin-flip scale-x + position jumps) <- null 5 <- seal 3 <- root
   null 2 (bounce/squash) — with no invented timing. Slot shapes are
   authored in canvas coords centred on 256,256; in check-local space
   that centre is also 256,256 but the resting world scale is ~0.409,
   so each slot group carries the inverse scale (244.73% x 243.90%)
   about the centre to keep its intended size at rest while flipping,
   mirroring and bouncing exactly like the check. */
const verifiedBadge: PresetDef = {
  id: 'verified-badge', category: 'badges-gifts', slotType: 'both', name: 'Verified Badge', sub: 'Your logo or initials inside the seal',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#2499ff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 12, maxLines: 2, fixedFit: true, placement: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  textLabel: 'Initials / short name',
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  accentSwatches: ['#2499ff', '#8e5cf7', '#34c759', '#f5a623', '#ff5c9d', '#16202b'],
  accentLabel: 'Badge colour',
  slot: { cx: 256, cy: 256, w: 220, h: 220 },
  build(slot, { accent }) {
    const doc = cloneDoc(verifiedBadgeTemplate)
    const layers = doc.layers as LottieDoc[]
    const isDefaultColour = accent.toLowerCase() === verifiedBadge.defaultAccent
    // Default (no logo/name, original colour) = the exact original TGS:
    // same layers, gradients, check and keyframes, nothing added.
    if (!slot.length && isDefaultColour) return doc
    if (!isDefaultColour) {
      // Recolour the seal gradients from the chosen badge colour
      // (light -> accent -> dark), keeping animated gradient endpoints.
      const stops = [0, mix(accent, '#ffffff', 0.28), 0.55, accent, 1, shade(accent, 0.62)]
      const stopArr: number[] = []
      for (let i = 0; i < stops.length; i += 2) {
        const [r, g, b] = hexRgb(stops[i + 1] as string)
        stopArr.push(stops[i] as number, r, g, b)
      }
      stopArr.push(0, 1, 0.55, 1, 1, 1)
      for (const ind of [3, 4]) {
        const seal = layers.find(l => l.ind === ind)
        const group = seal?.shapes?.[0] as LottieDoc | undefined
        const grad = (group?.it as LottieDoc[] | undefined)?.find(x => x.ty === 'gf')
        if (grad) grad.g = { p: 3, k: { a: 0, k: stopArr } }
      }
    }
    const front: LottieDoc[] = []
    if (slot.length) {
      const check = layers.find(l => l.ind === 8)
      if (!check) throw new Error('Verified badge check layer not found')
      check.hd = true
      // Clone the check layer itself — same parent (null 7), same ks
      // keyframes, same ip/op/st — and swap only the shapes. The slot
      // therefore coin-flips, mirrors, jumps and bounces in perfect
      // sync with the original check instead of sitting static while
      // the seal spins behind it.
      const content = cloneDoc(check)
      content.ind = 11
      content.nm = 'Badge content'
      delete content.hd
      content.shapes = slot.map(g => grp(g.paths, {
        ...g,
        // Inverse of the check chain's resting world scale
        // (0.85 root x 1.18505/1.1891 null 5 x 0.841/0.84097 null 7
        // x 0.48235 check), about the shared centre 256,256.
        trSpec: { p: [256, 256], a: [256, 256], s: [244.729, 243.905] },
      }))
      front.push(content)
    }
    doc.layers = [...front, ...layers]
    return doc
  },
}


/* ---------- Pepe Banner (user-provided TGS) ----------
   Structure: 512x512, 60fps, 17f loop, no assets, 4 layers under
   root null ind 0 (static scale 97.04%, offset). Layer ind 3 (top,
   parent 0) holds BOTH the banner and the original name: banner is a
   cream rect (497x154, centre 262.5,88.6 in layer-local space, black
   7px stroke) and the name is black glyph outline shapes (bounds
   x56-470, y33-138 local) in a nested group. Layer 3 ks animates
   position-y 107.2 -> 170.2 (f9) -> 107.2 (f17) with scale-x
   90.828%, so banner+name bounce down/up together; frog layers
   ind 2 (arms/shirt, animated paths) and ind 1 (face/body) sit
   behind. Customisation: content layer is a clone of layer 3 (same
   parent 0, identical ks/ip/op/st) with only slot shapes, the
   original name group is removed from layer 3, so name/logo bounce
   in perfect sync with the banner - no invented timing. Banner fill
   recolours only on a non-default pick. Default EXPORT (no name/
   logo, original banner colour) is the exact original document;
   default PREVIEW shows the clean placeholder bars on the banner. */
const pepeBanner: PresetDef = {
  id: 'pepe-banner', category: 'characters', slotType: 'both', name: 'Pepe Banner', sub: 'Pepe holding a banner with your name or logo',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#eae2a7', multiline: true,
  defaultFontId: 'luckiest-guy', maxCharsPerLine: 16, maxLines: 3, fixedFit: true, placement: true, monoSlot: true,
  logoDefaultColour: '#000000',
  logoSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#1e7a46'],
  textLabel: 'Name on the banner',
  textSwatches: ['#000000', '#ffffff', '#ff4d4d', '#2aabee', '#8d52c1', '#1e7a46'],
  accentSwatches: ['#eae2a7', '#ffffff', '#ffd60a', '#ffb3c7', '#a7e8bd', '#a8d8ff'],
  accentLabel: 'Banner colour',
  slot: { cx: 262.5, cy: 88.6, w: 440, h: 118 },
  build(slot, { accent }) {
    const doc = cloneDoc(pepeBannerTemplate)
    const layers = doc.layers as LottieDoc[]
    const isDefaultColour = accent.toLowerCase() === pepeBanner.defaultAccent
    // Default (no name/logo, original banner colour) = exact original.
    if (!slot.length && isDefaultColour) return doc
    const bannerLayer = layers.find(l => l.ind === 3)
    if (!bannerLayer) throw new Error('Pepe banner layer not found')
    const groups = bannerLayer.shapes as LottieDoc[]
    const bannerGroup = groups.find(gr => (gr.it as LottieDoc[] | undefined)?.some(x => x.ty === 'rc'))
    if (!bannerGroup) throw new Error('Pepe banner shape not found')
    if (!isDefaultColour) {
      const fill = (bannerGroup.it as LottieDoc[]).find(x => x.ty === 'fl')
      if (fill) fill.c = { a: 0, k: hexRgb(accent) }
    }
    if (!slot.length) return doc
    // Drop the original name glyphs, keep only the banner rect group.
    bannerLayer.shapes = [bannerGroup]
    // Clone the banner layer itself - same parent (null 0), identical
    // ks keyframes (the f0-9-17 bounce), same ip/op/st - shapes
    // swapped for the slot, authored in the same layer-local space.
    const content = cloneDoc(bannerLayer)
    content.ind = 4
    content.nm = 'Banner content'
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    doc.layers = [content, ...layers]
    return doc
  },
}

/* ---------- Face Card (user-provided TGS) ----------
   Structure: 512x512, 60fps, 1 frame (still), 3.1 KB, 4 layers.
   Layer 1 is a white ellipse track matte (td=1, centre ~(257,249),
   diameter ~483) clipping layer 2 (tt=1, black face silhouette);
   layer 3 is a black face detail; layer 4 is the white circle card
   behind. Logo-only preset: the user logo replaces the face layers
   (2+3 hidden) on a new tt=1 layer directly under the same matte,
   so it is clipped to the round card exactly like the face was.
   Preview/card show the artwork AS-IS (Durov face) so users see
   what it is; export untouched + motion off is the exact original.
   Logo is fitted to the full 483px matte diameter (was 400, which
   left it floating small inside the card); the matte clips the
   corners like a profile photo, size slider can shrink it. Optional
   'Gentle motion': a parent null at the circle centre carries a
   float/pulse (position-y -7, scale x1.00->1.02) over 120 frames,
   loop-seamless, so matte/logo/card move as one rigid unit. */
/* ---------- Hello Duck (user-provided TGS) ----------
   Structure: 512x512, 60fps, 180f loop. Top level is one precomp
   (comp_0, 30 layers) played in two offset windows (st -156 ip
   0-84, st 24 ip 84-180) for a seamless loop. The duck writes on
   paper; the handwritten "hello" is three stroke layers ind 7/8/9
   (dark blue #3a4772, width 8) parented to NULL CONTROL ind 2,
   which flips scale-x -100..100 as the paper turns (comp
   120-145), holds, flips back (220-240); hello opacity fades in
   at 134 and out 165-210. Each stroke layer also carries its own
   trim-path erase (ind 7: comp 158-178.2, ind 8: 168-185.3,
   ind 9: 180-204.6), so the word is wiped left-to-right before
   the paper flips back. No credit text anywhere.
   Customisation (slotType text, v8.8.0): user words only
   replace the hello strokes (logo requests are rejected) — content layer lives in comp_0
   parented to ind 2 (inherits flip/move/rotation exactly), ks
   opacity cloned from ind 9 (same fade), originals hidden, slot
   authored in parent space at the settled hello bounds
   (x-4..185, y16..107, centre 91,62). Slot groups arrive one per
   LINE (textToLineSlotGroups). Erase (v8.14.7): the original
   trim-paths wipe OPEN strokes along the writing path, but custom
   words are closed filled glyph outlines — trimming those chases
   each letter's contour (letters dissolve piecemeal, and lottie-web
   vs rlottie disagree on a trim placed after the fill). So each
   line is its own layer under an alpha-matte rect (td/tt, the
   Store Duck in-comp pattern) anchored at the line's right edge;
   the matte scale-x 100->0 sweeps the erase front left-to-right
   across the line bbox on the original stroke timings/easing — a
   single line over the full 158-204.6 window, two lines take the
   first stroke's exact window (158-178.2) and the last stroke's
   (180-204.6), more groups interpolate across the three extracted
   timings. Card/preview AS-IS with the original hello; empty slot
   exports the exact supplied original. */
const helloDuck: PresetDef = {
  id: 'hello-duck', category: 'characters', slotType: 'text', name: 'Hello Duck', sub: 'Duck writing your words on paper',
  defaultText: '', defaultColour: '#3a4772', defaultAccent: '#3a4772', multiline: true,
  defaultFontId: 'caveat', maxCharsPerLine: 16, maxLines: 2, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Words on the paper',
  textSwatches: ['#3a4772', '#000000', '#ff4d4d', '#2aabee', '#8d52c1', '#34c759'],
  slot: { cx: 91, cy: 62, w: 190, h: 95 },
  build(slot) {
    const doc = cloneDoc(helloDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Hello Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const hello = [7, 8, 9].map(ind => layers.find(l => l.ind === ind))
    if (hello.some(l => !l)) throw new Error('Hello Duck hello layers not found')
    // Extract the original per-stroke trim-path erases BEFORE hiding
    // the hello layers: ind 7 wipes 158-178.2, ind 8 168-185.3,
    // ind 9 180-204.6 (comp time). Only their windows/easing are
    // reused (see the matte note above) — never the trim itself.
    const trims = hello.map(l =>
      (l!.shapes as LottieDoc[]).find(s => s.ty === 'tm') as LottieDoc | undefined)
    if (trims.some(t => !t)) throw new Error('Hello Duck trim paths not found')
    // Erase window for a line: { t0, t1, ease } where ease is the
    // original stroke's start-keyframe i/o. The matte scale-x runs
    // 100->0 with that same easing, so the front's progress curve
    // is exactly the original trim's (renderer interpolates
    // 100 + (0-100) * easedProgress).
    const windowFor = (index: number, count: number) => {
      const first = trims[0]!, last = trims[trims.length - 1]!
      const win = (tm: LottieDoc) => ({
        t0: tm.s.k[0].t as number,
        t1: tm.s.k[tm.s.k.length - 1].t as number,
        i: cloneDoc(tm.s.k[0].i), o: cloneDoc(tm.s.k[0].o),
      })
      if (count <= 1) {
        // One line wipes across the whole original erase window.
        return { ...win(first), t1: win(last).t1 }
      }
      // Spread lines across the extracted stroke timings: first line
      // = first stroke, last line = last stroke, in between exact
      // windows (3 groups) or interpolated start/end (4+ groups).
      const pos = index * (trims.length - 1) / (count - 1)
      const lo = Math.floor(pos), hi = Math.ceil(pos)
      if (lo === hi) return win(trims[lo]!)
      const a = win(trims[lo]!), b = win(trims[hi]!), f = pos - lo
      return { ...a, t0: r2(a.t0 + (b.t0 - a.t0) * f), t1: r2(a.t1 + (b.t1 - a.t1) * f) }
    }
    for (const l of hello) l!.hd = true
    // Clone-method sync: same parent (paper flip) and the hello
    // layers' own opacity keyframes (fade in/out), shapes swapped.
    // One content layer per line, each directly under its own
    // alpha-matte rect (td=1 above tt=1) that sweeps the erase
    // front left-to-right across that line's bbox.
    const built: LottieDoc[] = []
    slot.forEach((g, i) => {
      const b = boundsOf(g.paths)
      // Pad past outline stroke + antialiasing so nothing is
      // clipped before its erase window starts.
      const pad = (g.strokeWidth ?? 0) / 2 + 3
      const left = r2(b.minX - pad), right = r2(b.maxX + pad)
      const top = r2(b.minY - pad), bottom = r2(b.maxY + pad)
      const cy = r2((top + bottom) / 2)
      const w = windowFor(i, slot.length)
      const rect: ShapePath = {
        v: [[left, top], [right, top], [right, bottom], [left, bottom]],
        i: [[0, 0], [0, 0], [0, 0], [0, 0]],
        o: [[0, 0], [0, 0], [0, 0], [0, 0]],
        c: true,
      }
      const matteGroup = grp([rect], { fill: '#000000' })
      matteGroup.nm = `Hello Duck erase ${i + 1}`
      // Anchor at the right edge: scale-x 100->0 pulls the left
      // (erase-front) edge across to the right edge.
      matteGroup.it[matteGroup.it.length - 1] = {
        ty: 'tr',
        p: stat([right, cy]), a: stat([right, cy]),
        s: { a: 1, k: [
          { i: w.i, o: w.o, t: w.t0, s: [100, 100] },
          { t: w.t1, s: [0, 100] },
        ] },
        r: stat(0), o: stat(100), nm: 'Transform',
      }
      built.push({
        ddd: 0, ind: 31 + i * 2, ty: 4, nm: `Hello Duck erase matte ${i + 1}`,
        parent: 2, td: 1, sr: 1,
        ks: {
          o: stat(100), r: stat(0),
          p: stat([0, 0, 0]), a: stat([0, 0, 0]), s: stat([100, 100, 100]),
        },
        ao: 0, shapes: [matteGroup], ip: 0, op: 300, st: 0, bm: 0,
      })
      const group = grp(g.paths, { ...g })
      group.nm = `Hello Duck line ${i + 1}`
      built.push({
        ddd: 0, ind: 32 + i * 2, ty: 4, nm: i === 0 ? 'Hello Duck content' : `Hello Duck content ${i + 1}`,
        parent: 2, tt: 1, sr: 1,
        ks: {
          o: cloneDoc(hello[2]!.ks.o), r: stat(0),
          p: stat([0, 0, 0]), a: stat([0, 0, 0]), s: stat([100, 100, 100]),
        },
        ao: 0, shapes: [group], ip: 0, op: 300, st: 0, bm: 0,
      })
    })
    layers.splice(layers.indexOf(hello[0]!), 0, ...built)
    return doc
  },
}

/* ---------- Announcement / Press / Store Duck (user-provided TGS set) ----------
   All three: 512x512, 60fps, single precomp comp_0, no credit text
   anywhere, no animated layer-opacity + group-opacity combo (the
   flag flicker pattern) — layer-opacity animations (Press flash/
   head, Store shutter glow) all sit on groups at opacity 100.
   Card/preview AS-IS; empty slot exports the exact supplied
   original. Customisation is clone-method in each case:
   - Announcement (150f, comp st -60): duck at a podium with a
     megaphone swinging across its face. The podium emblem is a
     brown circle (ind 2 Group 3, centre world ~(250,387), Ø121)
     with a paper plane on it (ind 1, static, scale 97%). User
     logo/name replaces the plane: content clones ind 1 exactly,
     original hidden, circle/highlights kept; slot is the circle's
     inner area in ind 1 local space (centre -5.5,127.4, 104x104).
   - Press (180f, comp st -60, top matte ind 1 td=1 clips comp):
     duck at a press conference, microphones in front, blue
     backdrop with a 4x3 grid of white paper planes (ind 18,
     static, layer opacity 80, planes 77x63 at x centres
     63.5/192.5/321.5/450.5, y 68.5/197.5/326.5). User logo/name
     replaces the planes press-wall style: content clones ind 18
     exactly (same 80% opacity, behind the duck), original hidden,
     slot fitted into one 80x64 tile and repeated at all 12 plane
     centres. Text capped 2 lines x 7 chars so each tile reads.
   - Store (ip 60 op 240, two offset comp windows): duck in a
     phone-shaped shop, "APPS" sign on top (ind 3 parent phone
     ind 17; letters Group 1 x-87..89 y-233..-180, board Group 2
     x-113..115 y-254..-159; ks pop scale 0->104->100 at comp
     60-98, slide at 195-220). User logo/name replaces the APPS
     letters: content clones ind 3 exactly (pop/slide sync),
     letters removed from the original, board kept; slot is the
     board's inner area (centre 1,-206.5, 196x72). */
const announcementDuck: PresetDef = {
  id: 'announcement-duck', category: 'characters', slotType: 'both', name: 'Announcement Duck', sub: 'Your logo or name on the podium emblem',
  defaultText: '', defaultColour: '#fdb563', defaultAccent: '#fdb563', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 8, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the podium',
  textSwatches: ['#fdb563', '#ffffff', '#ffd60a', '#000000', '#2aabee', '#ff4d4d'],
  slot: { cx: -5.5, cy: 127.4, w: 104, h: 104 },
  build(slot) {
    const doc = cloneDoc(announcementDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Announcement Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const plane = layers.find(l => l.ind === 1)
    if (!plane) throw new Error('Announcement Duck emblem layer not found')
    plane.hd = true
    // Clone the emblem plane layer itself — identical static ks
    // (scale 97% on the podium circle), same ip/op/st — shapes
    // swapped for the slot, authored in the same local space.
    const content = cloneDoc(plane)
    content.ind = 27
    content.nm = 'Announcement Duck content'
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(plane), 0, content)
    return doc
  },
}

const pressDuck: PresetDef = {
  id: 'press-duck', category: 'characters', slotType: 'both', name: 'Press Duck', sub: 'Your logo or name on the press backdrop',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 7, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  textLabel: 'Name on the backdrop',
  textHint: 'Repeated across the backdrop like a press wall — a short name reads best.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  slot: { cx: 0, cy: 0, w: 80, h: 64 },
  build(slot) {
    const doc = cloneDoc(pressDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Press Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const backdrop = layers.find(l => l.ind === 18)
    if (!backdrop) throw new Error('Press Duck backdrop layer not found')
    backdrop.hd = true
    // Clone the backdrop plane-pattern layer itself — identical ks
    // (static, layer opacity 80, behind the duck) — and tile the
    // slot at every original plane centre, press-wall style.
    const content = cloneDoc(backdrop)
    content.ind = 21
    content.nm = 'Press Duck content'
    delete content.hd
    const centres: Pt[] = []
    for (const y of [68.5, 197.5, 326.5]) for (const x of [63.5, 192.5, 321.5, 450.5]) centres.push([x, y])
    content.shapes = centres.flatMap(([tx, ty]) => slot.map(g => grp(
      g.paths.map(path => ({
        v: path.v.map(([x, y]) => [r2(x + tx), r2(y + ty)] as Pt),
        i: path.i, o: path.o, c: path.c,
      })),
      { ...g },
    )))
    layers.splice(layers.indexOf(backdrop), 0, content)
    return doc
  },
}

const storeDuck: PresetDef = {
  id: 'store-duck', category: 'characters', slotType: 'both', name: 'Store Duck', sub: 'Your logo or name on the shop sign',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#ffffff',
  logoSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  textLabel: 'Name on the sign',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Settled APPS bounds incl. stroke (see client metadata).
  slot: { cx: 5.5, cy: -195.6, w: 183, h: 72 },
  build(slot) {
    const doc = cloneDoc(storeDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Store Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const sign = layers.find(l => l.ind === 3)
    if (!sign) throw new Error('Store Duck sign layer not found')
    // Drop the original APPS letters, keep only the sign board.
    sign.shapes = (sign.shapes as LottieDoc[]).slice(1)
    // Clone the sign layer itself — same parent (phone), identical
    // pop/slide keyframes, same ip/op/st — shapes swapped for the
    // slot, authored in the same local space.
    const content = cloneDoc(sign)
    content.ind = 24
    content.nm = 'Store Duck content'
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(sign), 0, content)
    return doc
  },
}

const faceCard: PresetDef = {
  id: 'face-card', category: 'badges-gifts', slotType: 'logo', name: 'Face Card', sub: 'Your logo in the round face card',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#ffffff', multiline: false,
  fixedFit: true, hideAccent: true, motionOption: true,
  slot: { cx: 257, cy: 249, w: 483, h: 483 },
  build(slot, { gentleMotion }) {
    const doc = cloneDoc(faceCardTemplate)
    if (!slot.length && !gentleMotion) return doc
    const layers = doc.layers as LottieDoc[]
    if (slot.length) {
      for (const ind of [2, 3]) {
        const face = layers.find(l => l.ind === ind)
        if (face) face.hd = true
      }
      const matteAt = layers.findIndex(l => l.ind === 1)
      const logo = {
        ddd: 0, ind: 5, ty: 4, nm: 'Logo content', tt: 1, sr: 1,
        // Complete ks anchored at the circle centre: slot shapes are
        // authored in canvas coords, so a=p=centre is identity here,
        // and Telegram/rlottie never has to default a missing
        // anchor/rotation/opacity (the old ks had only p/s at 0,0).
        ks: ks({ a: [257, 249], p: [257, 249] }),
        ao: 0, shapes: slot.map(g => grp(g.paths, { ...g })),
        ip: 0, op: 1, st: 0, bm: 0,
      }
      layers.splice(matteAt + 1, 0, logo)
    }
    if (gentleMotion) {
      doc.op = PRESET_BASE_FRAMES
      // One parent null anchored at the circle centre carries the
      // float/pulse, so matte, logo/face and card move as a single
      // rigid unit. (Per-layer keyframes scaled each layer about its
      // own anchor — the logo's was canvas origin, so it drifted
      // against the matte while pulsing.)
      const ease = { o: { x: [0.45], y: [0] }, i: { x: [0.55], y: [1] } }
      const parent = {
        ddd: 0, ind: 6, ty: 3, nm: 'Gentle motion', sr: 1,
        ks: {
          o: stat(100), r: stat(0),
          p: { a: 1, k: [
            { t: 0, s: [257, 249, 0], ...ease },
            { t: 60, s: [257, 242, 0], ...ease },
            { t: PRESET_BASE_FRAMES, s: [257, 249, 0] },
          ] },
          a: stat([257, 249, 0]),
          s: { a: 1, k: [
            { t: 0, s: [100, 100, 100], ...ease },
            { t: 60, s: [102, 102, 100], ...ease },
            { t: PRESET_BASE_FRAMES, s: [100, 100, 100] },
          ] },
        },
        ao: 0, ip: 0, op: PRESET_BASE_FRAMES, st: 0, bm: 0,
      }
      for (const l of layers) { l.parent = 6; l.op = PRESET_BASE_FRAMES }
      layers.unshift(parent)
    }
    return doc
  },
}

/* ---------- Flag (user-provided TGS) ----------
   Structure: 512x512, 60fps, 180f loop. Waving blue-gradient flag:
   animated morph path (39 keyframes, bounds x-227..235 y-202..248
   local) on matte layer ind 33 (td=1, p253,265 a0,10 s95% r0.5)
   clipping the gradient fill comp ind 34 (tt=1); flag outline
   ind 17 (parent 33, td=1) clipping gradient stroke comp ind 18
   (tt=1); sparkles ind 23-28 (parent 33). The Telegram logo is
   precomp comp_1 on layer ind 32, whose ks carries the wave:
   rotation -3..1.6deg, position-y 23..50, scale-x/y ~59-68%
   squash, anchor (264,-69) — logo centre lands ~(240,248) world
   at ~258x215. Credit "@kotletovv" was a static white 20%-opacity
   glyph layer ind 14 at p(251,95), bounds 142x21 centred (252,88);
   the template asset bakes in "@TgsForgeBot" glyph outlines at the
   same height/centre/opacity (164x21) and drops a dead scale-0
   copy of the old credit nested in the matte, so the default doc
   differs from the supplied original only in the credit text.
   Customisation (slotType both): user logo OR name text replaces
   the TG logo — content layer is a clone of ind 32 (identical ks
   wave keyframes/ip/op/st) converted to a shape layer, original
   hidden, slot shapes authored in comp-local space centred
   (240,242) — the TG logo's measured vertex-bounds centre
   (bounds x43..437 y80..403, 393x324) in comp space. Card/preview show the artwork
   AS-IS (TG logo) like Face Card; empty slot exports the default.
   Shine streaks ind 23-28: template bakes their animated layer
   opacity into the shape-group opacities (15 x layerO/100, layer
   opacity pinned 100) — lottie-web canvas ignores layer opacity
   when group opacity <100, so streaks popped in/out full-strength
   at ip/op in preview (top-left flick frames 21/101, v8.5.1);
   Telegram rlottie fades them either way, product unchanged. */
const flag: PresetDef = {
  id: 'flag', category: 'badges-gifts', slotType: 'both', paid: true, priceStars: 50, name: 'Flag', sub: 'Your logo or name waving on a flag',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  defaultFontId: 'inter', maxCharsPerLine: 16, maxLines: 2, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Name on the flag',
  textSwatches: ['#ffffff', '#000000', '#ffd60a', '#ff4d4d', '#34c759', '#2aabee'],
  slot: { cx: 240, cy: 242, w: 393, h: 324 },
  build(slot) {
    const doc = cloneDoc(flagTemplate)
    if (!slot.length) return doc
    const layers = doc.layers as LottieDoc[]
    const logoLayer = layers.find(l => l.ind === 32)
    if (!logoLayer) throw new Error('Flag logo layer not found')
    logoLayer.hd = true
    // Clone the TG logo comp layer itself — identical animated ks
    // (wave rotation/position/squash), same ip/op/st — converted to
    // a shape layer with only the slot shapes swapped in, so the
    // user logo/name waves in perfect sync with the flag.
    const content = cloneDoc(logoLayer)
    content.ind = 35
    content.ty = 4
    content.nm = 'Flag content'
    delete content.refId
    delete content.w
    delete content.h
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(logoLayer), 0, content)
    return doc
  },
}

/* ---------- Club Dancer (user-provided TGS, 18+ category) ----------
   Structure: 512x512, 60fps, 120f loop, 19 layers + 1 precomp.
   Layer ind 10 "Replace Logo" (parent ind 11, whose animated ks
   carries the motion) is the designated logo slot: precomp comp_0
   scaled ~11% at rotation -6.2deg. No credit text anywhere, so
   nothing to rebrand. Logo-only: user logo replaces it via a clone
   of ind 10 (identical parent/ks/ip/op/st) converted to a shape
   layer, original hidden, slot shapes authored in comp space at
   the original logo's measured bounds centre (251.2,256.4),
   486x440. v8.7.0: the original logo is removed from the template
   asset itself — comp_0 now holds a clean "Your logo" placeholder
   (dashed ring + two-line glyph text, centred on the slot, same
   black) so card, preview and untouched/default export all show
   where user branding goes, synced by the same parent motion; a
   user logo hides ind 10 and replaces it. No animated
   layer-opacity + group-opacity combo (flag flicker) present.
   v8.8.1 text support (slotType both): the slot is only ~54x50px
   in world space (486x440 comp at 11.2% layer scale), so words
   are capped at 2 lines x 5 chars, Anton default — cap height
   stays ~14px+ world at full fit instead of shrinking to mush.
   Editor opens in logo mode (placeholder); empty words keep the
   placeholder default. */
const afterDark: PresetDef = {
  id: 'after-dark', category: 'adult', slotType: 'both', paid: true, priceStars: 50, name: 'Club Dancer', sub: 'Your logo or short name on the club animation',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#000000', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 5, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true,
  textLabel: 'Short name', defaultContent: 'logo',
  textHint: 'Small spot — a short name reads best: up to 5 characters a line, 2 lines max. Leave empty to keep the placeholder.',
  textSwatches: ['#ffffff', '#000000', '#ff5c9d', '#ffd60a', '#2aabee', '#ff4d4d'],
  slot: { cx: 251.2, cy: 256.4, w: 486, h: 440 },
  build(slot) {
    const doc = cloneDoc(afterDarkTemplate)
    if (!slot.length) return doc
    const layers = doc.layers as LottieDoc[]
    const logoLayer = layers.find(l => l.ind === 10)
    if (!logoLayer) throw new Error('Club Dancer logo layer not found')
    logoLayer.hd = true
    const content = cloneDoc(logoLayer)
    content.ind = 20
    content.ty = 4
    content.nm = 'Club Dancer content'
    delete content.refId
    delete content.w
    delete content.h
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(logoLayer), 0, content)
    return doc
  },
}

/* ---------- Developer Saying (user-provided TGS) ----------
   Structure: 512x512, 60fps, ip 1 op 181 (180f), no precomp, no
   credit text anywhere, no animated layer-opacity (no flag flicker
   pattern). A developer in a pink hoodie says "IT'S NOT A BUG"
   (word layers ind 15-18 blue #0071bc stroke, ind 19-22 white
   halo stroke behind; words pop in staggered 21-76, shrink out
   86-103, ip 21 op 106; lettering bounds x34..274 y67..229 incl.
   halo), then "FEATURE" (letter layers ind 1-7 blue, ind 8-14
   white halo; pop staggered 104-150, shrink 158-176, ip 104
   op 177; bounds x14..274 y129..207 incl. halo + layer offset).
   Head ind 23 / hand ind 24 parented to body ind 25 (rotation
   sway 0..-8deg, squash scale, anchor 379,482); the hoodie print
   "{FIX}" is the "fix" group inside body (fill #ff57bb, bounds
   x340..454 y389..456).
   Customisation: two-part saying text — part 1 and/or part 2
   replace their original lettering (empty keeps that part exact).
   v8.10.1: one layer per WORD cloning the original pop/hold/shrink
   scale keyframes+easing, staggered across the original windows
   (part 1 starts 21..54 settled 76, shrink 86..89+14; part 2 starts
   104..120 settled 150, shrink 158..164+12), anchored at each
   word's centre — capacity part 1 4x14, part 2 3x14 in widened
   slots (262 wide, clear of the developer on the right),
   anchored at the lettering centre, white halo behind the glyph
   fill like the original stroke lettering. Optional shirt
   branding: logo or short name replaces the "{FIX}" print —
   content parented to body ind 25 (rides sway/squash exactly),
   authored in body local (canvas) space at the print bounds,
   inserted above the body, below hand/head. Card/preview AS-IS;
   untouched (both parts empty, shirt kept) is the exact original. */
const developerSaying: PresetDef = {
  id: 'developer-saying', category: 'characters', slotType: 'text', name: 'Developer Saying', sub: 'Your two-part saying, optional shirt branding',
  defaultText: '', defaultColour: '#0071bc', defaultAccent: '#0071bc', multiline: true,
  defaultFontId: 'anton', maxCharsPerLine: 14, maxLines: 4, fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Saying — part 1',
  textHint: 'Leave empty to keep “IT’S NOT A BUG”. Part 2 below replaces “FEATURE”.',
  textSwatches: ['#0071bc', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  slot: { cx: 150, cy: 148, w: 262, h: 178 },
  secondary: {
    label: 'Saying — part 2', hint: 'Leave empty to keep “FEATURE”',
    defaultText: '', maxChars: 44, multiline: true, maxLines: 3, maxCharsPerLine: 14,
    placeholder: 'e.g. FEATURE',
    slot: { cx: 148, cy: 168, w: 262, h: 124 },
  },
  shirt: {
    slot: { cx: 397, cy: 422, w: 110, h: 62 },
    maxChars: 8, defaultColour: '#ff57bb',
  },
  build(slot, { secondarySlot, shirtSlot }) {
    const doc = cloneDoc(developerSayingTemplate)
    if (!slot.length && !secondarySlot?.length && !shirtSlot?.length) return doc
    const layers = doc.layers as LottieDoc[]
    // Glyph fill in front, white halo (fill + thick stroke) behind —
    // matches the original blue-stroke/white-halo lettering.
    const sayingShapes = (groups: SlotGroup[]) => groups.flatMap(g => [
      grp(g.paths, { ...g }),
      grp(g.paths, { fill: '#ffffff', stroke: '#ffffff', strokeWidth: 13, fillRule: g.fillRule }),
    ])
    // v8.10.1: per-WORD pop layers, like the original (words pop in
    // staggered, each scaling 0->100 with the overshoot easing around
    // its own centre, then shrink out in the same order). The v8.10.0
    // single whole-block layer read as "shows directly" in the editor.
    // slot groups arrive one per word (textToWordSlotGroups).
    let nextInd = 27
    const wordCentre = (g: SlotGroup): Pt => {
      const pts = g.paths.flatMap(p => p.v)
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    }
    const sayingLayers = (
      groups: SlotGroup[], name: string, fromInd: number,
      start0: number, lastStart: number, settleBy: number, popDur: number,
      shrink0: number, shrinkLast: number, shrinkDur: number,
    ) => {
      const from = layers.find(l => l.ind === fromInd)
      if (!from) throw new Error('Developer Saying text layer not found')
      const n = groups.length
      return groups.map((g, i) => {
        const f = n > 1 ? i / (n - 1) : 0
        const start = Math.round(start0 + (lastStart - start0) * f)
        // More words -> shorter pop so everything is settled (readable
        // hold) by the original settle frame.
        const dur = Math.max(12, Math.min(popDur, settleBy - start))
        const shrink = Math.round(shrink0 + (shrinkLast - shrink0) * f)
        const centre = wordCentre(g)
        const content = cloneDoc(from)
        content.ind = nextInd++
        content.nm = `${name} word ${i + 1}`
        delete content.hd
        content.ip = start; content.op = shrink + shrinkDur + 3; content.st = start
        content.ks.p = { a: 0, k: [centre[0], centre[1], 0] }
        content.ks.a = { a: 0, k: [centre[0], centre[1], 0] }
        // Clone the original pop/hold/shrink scale keyframes (same
        // easing/overshoot), retimed to this word's stagger slot.
        const times = [start, start + dur, shrink, shrink + shrinkDur]
        const kfs = content.ks.s.k as LottieDoc[]
        kfs.forEach((kf, j) => { kf.t = times[Math.min(j, times.length - 1)] })
        content.shapes = sayingShapes([g])
        return content
      })
    }
    if (slot.length) {
      for (const ind of [15, 16, 17, 18, 19, 20, 21, 22]) {
        const l = layers.find(x => x.ind === ind)
        if (l) l.hd = true
      }
      // Original: starts 21/34/44/54, pop 22f (settled 76), shrink
      // 86..89 +14f. Extra words compress into the same window.
      const lastStart = Math.min(54, 21 + (slot.length - 1) * 11)
      const at = layers.findIndex(l => l.ind === 15)
      layers.splice(at, 0, ...sayingLayers(slot, 'Saying part 1', 18,
        21, lastStart, 76, 22, 86, 89, 14))
    }
    if (secondarySlot?.length) {
      for (let ind = 1; ind <= 14; ind++) {
        const l = layers.find(x => x.ind === ind)
        if (l) l.hd = true
      }
      // Original FEATURE letters: starts 104..110, pop 40f (settled
      // 150), shrink 158..164 +12f. Words stagger a little wider so
      // the pop reads word-by-word; settled/hold frames unchanged.
      const lastStart = Math.min(120, 104 + (secondarySlot.length - 1) * 5)
      layers.splice(0, 0, ...sayingLayers(secondarySlot, 'Saying part 2', 7,
        104, lastStart, 150, 40, 158, 164, 12))
    }
    if (shirtSlot?.length) {
      const body = layers.find(l => l.ind === 25)
      if (!body) throw new Error('Developer Saying body layer not found')
      body.shapes = (body.shapes as LottieDoc[]).filter(g => g.nm !== 'fix')
      // Parent body ind 25: inherits sway rotation + squash exactly.
      // Shapes authored in canvas coords with identity ks, the same
      // space the "{FIX}" print lived in.
      const content = {
        ddd: 0, ind: nextInd++, ty: 4, nm: 'Shirt branding', parent: 25, sr: 1,
        ks: ks({ a: [0, 0], p: [0, 0] }),
        ao: 0, shapes: shirtSlot.map(g => grp(g.paths, { ...g })),
        ip: 0, op: 181, st: 0, bm: 0,
      }
      layers.splice(layers.indexOf(body), 0, content)
    }
    return doc
  },
}

/* ---------- Duck set 2 + Nokia Phone (user-provided TGS, v8.11.0) ----------
   Indexed from the zip: Bday / Flying / Mobile / News Paper /
   Operator Duck + Nokia Phone. All 512x512 60fps, no flag-style
   animated layer-opacity + group-opacity flicker pattern. Card/
   preview AS-IS; empty slot exports the template exact. Clone-method
   slots:
   - Bday (ip61 op241): "40" candle lettering ind 18 (parent cake
     ind 16), bounds x-139..115 y84..227 local. Content clones ind 18.
     Faint @DMJ_Stickers credit layer ind 17 removed completely v8.13.0.
   - Flying (120f): white star "sign" ind 43 (parent body ind 44),
     bounds x-30..28 y-25..29, layer scale ~200%. Content clones it;
     mono white like the star.
   - Mobile (180f): three devices (ind 2/3/4) cycle, each with a
     white plane as shapes[0]. Slot replaces that group inside each
     device layer (translated/scaled to each plane centre), so it
     rides every device's slide/scale exactly; mono white.
   - News Paper (ip60 op240): white plane ind 11 (parent paper
     ind 12), bounds 65x45. Content clones ind 11; mono white.
   - Operator (180f): board lettering Big Update ind 31 / Coming
     Soon ind 32 / TG logo ind 33 rotate in windows (comp time;
     root st -60). v8.11.1 two-step words + logo step, Fredoka
     blue #30a3e6 like the original lettering.
   - Nokia Phone (144f): orange Nokia screen, dithered plane morph
     (comp_0..6 windows), Menu/Back + signal/battery layer ind 27.
     Junk/credit link layers removed and numbers rounded (62.8KB ->
     ~56.9KB gzip). v8.11.1: pixel plane replaced by pixelated
     user logo/name per morph stage, mono black. */
const translateSlot = (slot: SlotGroup[], tx: number, ty: number, sx = 1, sy = sx) =>
  slot.map(g => grp(g.paths.map(path => ({
    v: path.v.map(([x, y]) => [r2(x * sx + tx), r2(y * sy + ty)] as Pt),
    i: path.i.map(([x, y]) => [r2(x * sx), r2(y * sy)] as Pt),
    o: path.o.map(([x, y]) => [r2(x * sx), r2(y * sy)] as Pt),
    c: path.c,
  })), { ...g }))

const bdayDuck: PresetDef = {
  // v8.11.1: candle number only — no logo, no words. Digits keep the
  // original "40" style: blue fill, white outline, white halo copy
  // offset behind (front bounds x-134.8..114.5 y87.9..227, halo
  // centre 4.3px up-left, strokes 4/8 pre-scale = ~7/15 local).
  id: 'bday-duck', category: 'characters', slotType: 'text', name: 'Bday Duck', sub: 'Change the candle number on the birthday cake',
  defaultText: '', defaultColour: '#0090ce', defaultAccent: '#0090ce', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 3, maxLines: 1, fixedFit: true, hideAccent: true, numeric: true,
  textLabel: 'Candle number',
  textHint: 'Up to 3 digits, in the same candle style as the original 40.',
  textSwatches: ['#0090ce', '#ffffff', '#ff5c9d', '#ffd60a', '#8d52c1', '#34c759'],
  slot: { cx: -10, cy: 157, w: 236, h: 132 },
  build(slot) {
    const doc = cloneDoc(bdayDuckTemplate)
    if (!slot.length) return doc
    const layers = doc.layers as LottieDoc[]
    const forty = layers.find(l => l.ind === 18)
    if (!forty) throw new Error('Bday Duck candle layer not found')
    forty.hd = true
    const content = cloneDoc(forty)
    content.ind = 26
    content.nm = 'Bday Duck content'
    delete content.hd
    const front = slot.map(g => grp(g.paths, {
      fill: g.fill ?? '#0090ce', stroke: '#ffffff', strokeWidth: 7, fillRule: g.fillRule,
    }))
    const halo = translateSlot(
      slot.map(g => ({ ...g, fill: '#ffffff', stroke: '#ffffff', strokeWidth: 15, gradient: undefined })),
      -4.3, -4.3)
    content.shapes = [...front, ...halo]
    layers.splice(layers.indexOf(forty), 0, content)
    return doc
  },
}

const flyingDuck: PresetDef = {
  id: 'flying-duck', category: 'characters', slotType: 'both', name: 'Flying Duck', sub: 'Your logo or name on the flying cape',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  // v8.11.1: 8 -> 11 chars/line (slot widened a touch past the star;
  // cape chest has the room, cap height stays ~10px world).
  defaultFontId: 'fredoka', maxCharsPerLine: 11, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the cape',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Star bounds in sign layer local space (layer scale ~200%):
  slot: { cx: -1, cy: 2, w: 62, h: 54 },
  build(slot) {
    const doc = cloneDoc(flyingDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Flying Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const sign = layers.find(l => l.ind === 43)
    if (!sign) throw new Error('Flying Duck sign layer not found')
    sign.hd = true
    const content = cloneDoc(sign)
    content.ind = 48
    content.nm = 'Flying Duck content'
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(sign), 0, content)
    return doc
  },
}

const mobileDuck: PresetDef = {
  id: 'mobile-duck', category: 'characters', slotType: 'both', name: 'Mobile Duck', sub: 'Your logo or name on every device screen',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: true,
  // v8.11.1: 7 -> 10 chars/line; alignment centred on each plane;
  // black outline removed — a soft offset shadow keeps white content
  // readable over the screens' gloss instead.
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Name on the screens',
  textHint: 'Shown on the phone, computer and laptop as they cycle.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Slot = phone/computer plane size; laptop scales down to its plane.
  slot: { cx: 0, cy: 0, w: 112, h: 93 },
  build(slot) {
    const doc = cloneDoc(mobileDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Mobile Duck comp not found')
    // Plane (shapes[0] group transform) centre + plane size per
    // device layer local space, measured from the animated path
    // bounds at rest (phone x-56..56 y-46..47 around its centre).
    const devices: Array<[number, number, number, number, number]> = [
      [2, 116.85, 244.9, 112, 93],
      [3, 335.9, 268.83, 112, 93],
      [4, 40.66, 268.83, 85, 72],
    ]
    for (const [ind, cx, cy, w, h] of devices) {
      const device = (comp.layers as LottieDoc[]).find(l => l.ind === ind)
      if (!device) throw new Error('Mobile Duck device layer not found')
      const sx = w / 112, sy = h / 93
      const clean = slot.map(g => ({ ...g, stroke: undefined, strokeWidth: undefined }))
      const shadow = clean.map(g => ({
        ...g, fill: '#003f5b', fillOpacity: 0.35, gradient: undefined,
      }))
      device.shapes = [
        ...translateSlot(clean, cx, cy, sx, sy),
        ...translateSlot(shadow, cx + 2.5 * sx, cy + 2.5 * sy, sx, sy),
        ...(device.shapes as LottieDoc[]).slice(1),
      ]
    }
    return doc
  },
}

const newspaperDuck: PresetDef = {
  // v8.11.1: logo only — text editing removed (spot too small).
  id: 'newspaper-duck', category: 'characters', slotType: 'logo', name: 'News Paper Duck', sub: 'Your logo on the newspaper',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: false,
  fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#fdb563', '#ff5c9d', '#34c759'],
  // Plane bounds in ind 11 local space (parent paper):
  slot: { cx: 0, cy: 2, w: 62, h: 42 },
  build(slot) {
    const doc = cloneDoc(newspaperDuckTemplate)
    if (!slot.length) return doc
    const layers = doc.layers as LottieDoc[]
    const plane = layers.find(l => l.ind === 11)
    if (!plane) throw new Error('News Paper Duck plane layer not found')
    plane.hd = true
    const content = cloneDoc(plane)
    content.ind = 15
    content.nm = 'News Paper Duck content'
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(plane), 0, content)
    return doc
  },
}

const operatorDuck: PresetDef = {
  // v8.11.1: two-step words following the original rotation —
  // step 1 replaces Big Update (comp ip0-99 and again 220-240),
  // step 2 replaces Coming Soon (99-160), logo replaces the TG logo
  // step (160-220, drift keyframes kept). Empty step keeps that
  // original. Lettering fill is #30a3e6; logo mono-takes it too.
  // The three steps are independent: step-1 words (`slot`), step-2
  // words (`secondarySlot`) and the logo (`logoSlot`) all apply
  // together when supplied — supplying a logo no longer discards
  // the step words (or vice versa).
  id: 'operator-duck', category: 'characters', slotType: 'both', paid: true, priceStars: 50, name: 'Operator Duck', sub: 'Two-step words or your logo on the operator board',
  defaultText: '', defaultColour: '#30a3e6', defaultAccent: '#30a3e6', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 12, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Board words — step 1',
  textHint: 'Leave empty to keep “Big Update”. Step 2 below replaces “Coming Soon”, then your logo step follows.',
  textSwatches: ['#30a3e6', '#000000', '#ff4d4d', '#8d52c1', '#34c759', '#ff9f1c'],
  // Step lettering world bounds x120..487 y28..100 (board top).
  slot: { cx: 304, cy: 65, w: 350, h: 76 },
  secondary: {
    label: 'Board words — step 2', hint: 'Leave empty to keep “Coming Soon”',
    defaultText: '', maxChars: 26, multiline: true, maxLines: 2, maxCharsPerLine: 12,
    placeholder: 'e.g. Coming Soon',
    slot: { cx: 304, cy: 65, w: 350, h: 76 },
  },
  // TG logo step world bounds x152..409 y84..293.
  logoSlot: { cx: 280, cy: 188, w: 250, h: 205 },
  build(slot, { secondarySlot, content, logoSlot }) {
    const doc = cloneDoc(operatorDuckTemplate)
    // logoSlot explicitly supplied (even empty) => `slot` is the
    // step-1 words. Legacy direct builds without logoSlot keep the
    // old meaning: content:'logo' puts the logo groups in `slot`.
    const logoGroups = logoSlot !== undefined ? logoSlot
      : content === 'logo' ? slot : []
    const step1 = logoSlot !== undefined || content !== 'logo' ? slot : []
    if (!step1.length && !secondarySlot?.length && !logoGroups.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Operator Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const hide = (ind: number) => {
      const l = layers.find(x => x.ind === ind)
      if (l) l.hd = true
      return l
    }
    const at = layers.findIndex(l => l.ind === 30)
    const stepLayer = (groups: SlotGroup[], name: string, ind: number, ip: number, op: number) => ({
      ddd: 0, ind, ty: 4, nm: name, sr: 1,
      ks: ks({ a: [0, 0], p: [0, 0] }),
      ao: 0, shapes: groups.map(g => grp(g.paths, { ...g })),
      ip, op, st: 0, bm: 0,
    })
    const made: LottieDoc[] = []
    if (step1.length) {
      hide(30); hide(31)
      made.push(stepLayer(step1, 'Operator Duck step 1', 35, 0, 99))
      made.push(stepLayer(step1, 'Operator Duck step 1', 36, 220, 240))
    }
    if (secondarySlot?.length) {
      hide(32)
      made.push(stepLayer(secondarySlot, 'Operator Duck step 2', 37, 99, 160))
    }
    if (logoGroups.length) {
      const logo = hide(33)
      if (!logo) throw new Error('Operator Duck logo layer not found')
      // Keep the original drift: logo position keyframes shifted so
      // the content (authored in comp coords at the logo bounds)
      // rides the same few-px float.
      const drift = cloneDoc(logo.ks.p) as LottieDoc
      if (drift.a === 1) {
        for (const kf of drift.k as LottieDoc[]) {
          if (Array.isArray(kf.s)) kf.s = [r2(kf.s[0] - 301), r2(kf.s[1] - 168), 0]
          if (Array.isArray(kf.e)) kf.e = [r2(kf.e[0] - 301), r2(kf.e[1] - 168), 0]
        }
      }
      const layer = stepLayer(logoGroups, 'Operator Duck content', 38, 160, 220)
      layer.ks = { ...ks({ a: [0, 0], p: [0, 0] }), p: drift } as typeof layer.ks
      made.push(layer)
    }
    layers.splice(at, 0, ...made)
    return doc
  },
}

/* Nokia pixelation: flatten slot shapes, sample coverage on a grid,
   merge horizontal runs into rect paths. Each morph stage gets a
   coarser/finer pitch + inset so the user logo/name dithers into a
   solid silhouette (comp_2) and back, on the original windows. */
function flattenShapePath(path: ShapePath): Pt[] {
  const pts: Pt[] = []
  const n = path.v.length
  for (let i = 0; i < n; i++) {
    const p0 = path.v[i]
    pts.push(p0)
    const next = path.c ? path.v[(i + 1) % n] : path.v[i + 1]
    if (!next) break
    const c1: Pt = [p0[0] + path.o[i][0], p0[1] + path.o[i][1]]
    const ni = path.c ? (i + 1) % n : i + 1
    const c2: Pt = [next[0] + path.i[ni][0], next[1] + path.i[ni][1]]
    if (Math.abs(c1[0] - p0[0]) + Math.abs(c1[1] - p0[1]) + Math.abs(c2[0] - next[0]) + Math.abs(c2[1] - next[1]) < 0.01) continue
    for (let t = 1; t < 8; t++) {
      const u = t / 8, w = 1 - u
      pts.push([
        w * w * w * p0[0] + 3 * w * w * u * c1[0] + 3 * w * u * u * c2[0] + u * u * u * next[0],
        w * w * w * p0[1] + 3 * w * w * u * c1[1] + 3 * w * u * u * c2[1] + u * u * u * next[1],
      ])
    }
  }
  return pts
}
function pixelateSlot(slot: SlotGroup[], pitch: number, inset: number, threshold: number): SlotGroup[] {
  const groups = slot.map(g => ({
    polys: g.paths.map(flattenShapePath),
    strokeWidth: g.stroke && !g.fill ? (g.strokeWidth ?? 2) : 0,
  }))
  const all = groups.flatMap(g => g.polys.flat())
  if (!all.length) return []
  const minX = Math.min(...all.map(p => p[0])), maxX = Math.max(...all.map(p => p[0]))
  const minY = Math.min(...all.map(p => p[1])), maxY = Math.max(...all.map(p => p[1]))
  const covers = (x: number, y: number): boolean => {
    for (const g of groups) {
      if (g.strokeWidth) {
        const half = g.strokeWidth / 2
        for (const polyPts of g.polys) {
          for (let i = 0; i + 1 < polyPts.length; i++) {
            const [ax, ay] = polyPts[i], [bx, by] = polyPts[i + 1]
            const dx = bx - ax, dy = by - ay
            const len2 = dx * dx + dy * dy || 1
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2))
            if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= half) return true
          }
        }
        continue
      }
      let crossings = 0
      for (const polyPts of g.polys) {
        for (let i = 0, j = polyPts.length - 1; i < polyPts.length; j = i++) {
          const [xi, yi] = polyPts[i], [xj, yj] = polyPts[j]
          if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) crossings++
        }
      }
      if (crossings % 2 === 1) return true
    }
    return false
  }
  const cell = pitch * inset
  const paths: ShapePath[] = []
  const x0 = Math.floor(minX / pitch) * pitch, y0 = Math.floor(minY / pitch) * pitch
  for (let gy = y0; gy < maxY; gy += pitch) {
    let runStart: number | null = null
    const flush = (endX: number) => {
      if (runStart === null) return
      const rx = runStart + (pitch - cell) / 2, ry = gy + (pitch - cell) / 2
      const rw = (endX - runStart) - (pitch - cell)
      paths.push(poly([[r2(rx), r2(ry)], [r2(rx + rw), r2(ry)], [r2(rx + rw), r2(ry + cell)], [r2(rx), r2(ry + cell)]]))
      runStart = null
    }
    for (let gx = x0; gx < maxX + pitch; gx += pitch) {
      let hit = 0
      if (gx < maxX) {
        for (const fy of [0.25, 0.5, 0.75]) for (const fx of [0.25, 0.5, 0.75]) {
          if (covers(gx + pitch * fx, gy + pitch * fy)) hit++
        }
      }
      const on = hit / 9 >= threshold
      if (on && runStart === null) runStart = gx
      if (!on) flush(gx)
    }
    flush(maxX + pitch)
  }
  const fill = slot.find(g => g.fill)?.fill ?? '#000000'
  return paths.length ? [{ paths, fill, fillRule: 1 }] : []
}

const nokiaPhone: PresetDef = {
  // v8.11.1: the pixel plane is the slot. Morph stages comp_3/0
  // (dithered) -> comp_4/5 -> comp_6/1 (near solid) -> comp_2
  // (solid) play in 12f windows; each stage's artwork is replaced
  // with the user logo/name pixelated at that stage's coarseness,
  // mono black like the screen, windows/placement untouched.
  id: 'nokia-phone', category: 'characters', slotType: 'both', paid: true, priceStars: 50, name: 'Nokia Phone', sub: 'Your logo or name as the pixel plane',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#000000', multiline: true,
  defaultFontId: 'jetbrains-mono', maxCharsPerLine: 8, maxLines: 2, fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  textLabel: 'Pixel name',
  textHint: 'Replaces the pixel plane — a short name reads best in pixels.',
  textSwatches: ['#000000', '#ffffff', '#7d0909', '#004ba5', '#1e7a46', '#8d52c1'],
  slot: { cx: 240, cy: 270, w: 300, h: 258 },
  build(slot) {
    const doc = cloneDoc(nokiaPhoneTemplate)
    if (!slot.length) return doc
    const stages: Record<string, [number, number, number] | null> = {
      comp_3: [14, 0.62, 0.4],
      comp_0: [12, 0.7, 0.38],
      comp_4: [11, 0.74, 0.36],
      comp_5: [9, 0.82, 0.34],
      comp_6: [7, 0.9, 0.32],
      comp_1: [6, 0.96, 0.3],
      comp_2: null, // solid stage: clean silhouette
    }
    for (const [id, stage] of Object.entries(stages)) {
      const comp = (doc.assets as LottieDoc[]).find(a => a.id === id)
      if (!comp) throw new Error('Nokia Phone morph comp not found')
      const layer = (comp.layers as LottieDoc[])[0]
      const groups = stage ? pixelateSlot(slot, stage[0], stage[1], stage[2]) : slot
      layer.shapes = groups.map(g => grp(g.paths, { ...g }))
      layer.nm = 'Nokia Phone pixel content'
    }
    return doc
  },
}


/* ---------- New Year Duck (user-provided TGS, v8.14.8) ----------
   Inspected: 512x512, 60fps, ip60 op240 (180f/3s), 50 layers,
   no assets. Year "2025" is four separate digit layers ind
   12/14/16/18 under null ind 20 (parent ind 21), each bouncing
   (p y +44) and tilting (-3..3deg) staggered 5f apart, each with
   a dark extrude child ind 13/15/17/19 (fill+stroke #008fca w16)
   behind the front digit (fill #00c3ff, stroke #008fca w4).
   Duck/fireworks below. Only credit is the document name
   "2025 - @DMJ_Stickers" (no rendered credit layer found).
   Year-only customisation: digits 2/0/5 reuse the ORIGINAL glyph
   shapes transplanted between positions, other digits are set in
   Fredoka Bold (closest bundled match — digit width/height ratios
   2:.78 0:.74 5:.66 vs original .78/.78/.66; not the exact font)
   at the same height/centre/style. Each digit keeps its own
   layer transform exactly, so bounce/tilt stagger is untouched.
   Untouched/2025/empty exports the exact original.
   v8.14.9 fit: the original extrude already touches the canvas
   (sampled x max 511.1, y min 0.0 across frames 60-239), so a
   wider Fredoka digit (7) at the last position cut off. Any
   custom year is therefore fitted uniformly — every digit shape
   scaled 0.91 about its centre and shifted (-4,+10) — so all
   digits/years stay inside 512 through bounce+tilt, while
   untouched 2025 stays exact.
   v8.14.10: original digit paths are snapshotted before any
   layer is replaced (the second 2 previously re-read the
   already-fitted first 2 and shrank twice — visibly small).
   Every digit is matched to its position's original bezier
   height/centre (same-position glyphs scale 1, transplants and
   Fredoka digits scale to that height, width capped 120), then
   the uniform fit applies to the whole year alike.
   Tummy text (secondary): body layer ind 22 is the clean yellow
   tummy (world x157..453 y309..510); wing pocket right
   (x380..438), highlight left (x175..205). Optional words are
   parented to ind 22 in its local space (centre -25,28,
   168x72 => world ~201..369 x 401..473), inserted in front of
   the body and behind wing/head, so they sway/squash with it.
   Tummy text is normal text (v8.14.10): no outline/gradient,
   user font (bundled/uploaded), colour and size/move/tilt from
   the editor style — those controls affect ONLY the tummy, the
   year stays locked to the original digit style.
   Empty tummy + 2025/empty year = exact original. */
const newYearDuck: PresetDef = {
  id: 'new-year-duck', category: 'characters', slotType: 'text', name: 'New Year Duck', sub: 'Change the year, add tummy text',
  // defaultColour is the TUMMY text colour (normal dark on the
  // yellow tummy); the year digits always keep original blue.
  defaultText: '2025', defaultColour: '#16202b', defaultAccent: '#008fca', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 4, maxLines: 1, fixedFit: true, placement: true, hideAccent: true, numeric: true, lockedStyle: true,
  textLabel: 'Year',
  textHint: 'Up to 4 digits, in the same style as the original 2025.',
  secondary: {
    label: 'Tummy text', hint: 'Optional words on the duck’s tummy — leave empty to skip it',
    defaultText: '', maxChars: 24, multiline: true, maxLines: 2, maxCharsPerLine: 12,
    placeholder: 'Your name',
    slot: { cx: -25, cy: 28, w: 168, h: 72 },
  },
  textSwatches: ['#16202b', '#ffffff', '#008fca', '#e5484d', '#7d3c98', '#1e7a46'],
  slot: { cx: 60, cy: 45, w: 480, h: 170 },
  build(slot, opts) {
    const doc = cloneDoc(newYearDuckTemplate)
    const digits = (opts.digitText ?? '').replace(/\D/g, '').slice(0, 4)
    const customYear = Boolean(slot.length && digits && digits !== '2025')
    const tummy = opts.secondarySlot?.length ? opts.secondarySlot : undefined
    if (!customYear && !tummy) return doc
    const layers = doc.layers as LottieDoc[]
    if (customYear) {
      const frontInds = [12, 14, 16, 18]
      const extrudeInds = [13, 15, 17, 19]
      const original = '2025'
      const layerByInd = (ind: number) => {
        const layer = layers.find(l => l.ind === ind)
        if (!layer) throw new Error('New Year Duck digit layer not found')
        return layer
      }
      // Snapshot every original digit's paths BEFORE replacing any
      // layer: reading a source layer mid-loop returned the
      // already-fitted glyph, so a repeated digit (the second 2
      // in 2027) shrank twice and came out visibly small.
      const snapshot: ShapePath[][] = frontInds.map(ind => {
        const paths: ShapePath[] = []
        for (const group of layerByInd(ind).shapes as LottieDoc[]) {
          for (const item of group.it as LottieDoc[]) {
            if (item.ty === 'sh') paths.push(cloneDoc(item.ks.k) as ShapePath)
          }
        }
        return paths
      })
      const sourcePos: Record<string, number> = { '2': 0, '0': 1, '5': 3 }
      // True bezier bounds (control-point bounds overstate, e.g.
      // the 0 is two big stroke curves).
      const bezierBounds = (paths: ShapePath[]) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const path of paths) {
          const n = path.v.length
          for (let seg = 0; seg < n; seg++) {
            if (!path.c && seg === n - 1) break
            const a = path.v[seg], b = path.v[(seg + 1) % n]
            const c1: Pt = [a[0] + path.o[seg][0], a[1] + path.o[seg][1]]
            const c2: Pt = [b[0] + path.i[(seg + 1) % n][0], b[1] + path.i[(seg + 1) % n][1]]
            for (let step = 0; step <= 24; step++) {
              const t = step / 24, u = 1 - t
              const x = u ** 3 * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * b[0]
              const y = u ** 3 * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * b[1]
              minX = Math.min(minX, x); maxX = Math.max(maxX, x)
              minY = Math.min(minY, y); maxY = Math.max(maxY, y)
            }
          }
        }
        return { minX, minY, maxX, maxY,
          cx: (minX + maxX) / 2, cy: (minY + maxY) / 2,
          w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) }
      }
      // Each position's original digit height/centre is the target
      // every digit there must match, so the year keeps the
      // original sizes/baseline relationships exactly.
      const targets = snapshot.map(paths => bezierBounds(paths))
      // Uniform fit for every custom year (see header): the
      // original already touches x=511/y=0, so the whole year
      // shrinks a touch about each digit centre and shifts
      // in/down — the same scale for every digit, never one digit
      // shrunk on its own. Layer transforms (bounce/tilt/stagger)
      // stay exactly original.
      const FIT_SCALE = 0.91, FIT_DX = -4, FIT_DY = 10
      const offset = Math.floor((4 - digits.length) / 2)
      for (let pos = 0; pos < 4; pos++) {
        const front = layerByInd(frontInds[pos])
        const extrude = layerByInd(extrudeInds[pos])
        const digitIndex = pos - offset
        if (digitIndex < 0 || digitIndex >= digits.length) {
          front.hd = true
          extrude.hd = true
          continue
        }
        const ch = digits[digitIndex]
        const target = targets[pos]
        let raw: ShapePath[]
        let samePosition = false
        if (digits.length === 4 && ch === original[pos]) {
          // Same digit in its own position: the exact original
          // glyph at its exact original size (scale 1 below).
          raw = snapshot[pos]
          samePosition = true
        } else if (sourcePos[ch] !== undefined) {
          raw = snapshot[sourcePos[ch]]
        } else {
          const group = slot[digitIndex] ?? slot[slot.length - 1]
          if (!group) continue
          raw = group.paths
        }
        // Match the position's original height and centre. Width
        // cap 120 (except same-position originals, which keep
        // their exact size) keeps a wide digit inside the canvas
        // at the edge positions through bounce+tilt.
        const b = bezierBounds(raw)
        const scale = samePosition ? 1
          : Math.min(target.h / b.h, 120 / b.w)
        const paths = raw.map(path => ({
          v: path.v.map(([x, y]) => [
            r2(target.cx + FIT_DX + (x - b.cx) * scale * FIT_SCALE),
            r2(target.cy + FIT_DY + (y - b.cy) * scale * FIT_SCALE)] as Pt),
          i: path.i.map(([x, y]) => [r2(x * scale * FIT_SCALE), r2(y * scale * FIT_SCALE)] as Pt),
          o: path.o.map(([x, y]) => [r2(x * scale * FIT_SCALE), r2(y * scale * FIT_SCALE)] as Pt),
          c: path.c,
        }))
        front.shapes = [grp(paths, {
          fill: '#00c3ff', stroke: '#008fca', strokeWidth: 4, fillRule: 2,
        })]
        extrude.shapes = [grp(paths, {
          fill: '#008fca', stroke: '#008fca', strokeWidth: 16, fillRule: 2,
        })]
        front.nm = 'New Year Duck digit'
        extrude.nm = 'New Year Duck digit extrude'
      }
    }
    if (tummy) {
      // Parented to the body (ind 22) so the words sway/squash
      // with the tummy; inserted just in front of the body layer
      // (behind wing pocket/highlight/head in render order).
      const bodyIndex = layers.findIndex(l => l.ind === 22)
      if (bodyIndex < 0) throw new Error('New Year Duck body layer not found')
      const maxInd = Math.max(...layers.map(l => Number(l.ind) || 0))
      layers.splice(bodyIndex, 0, {
        ddd: 0, ind: maxInd + 1, ty: 4, nm: 'New Year Duck tummy text',
        parent: 22, sr: 1,
        ks: {
          o: { a: 0, k: 100 }, r: { a: 0, k: 0 },
          p: { a: 0, k: [0, 0, 0] }, a: { a: 0, k: [0, 0, 0] },
          s: { a: 0, k: [100, 100, 100] },
        },
        ao: 0,
        // Normal text: plain fill in the user's colour, no
        // outline, no gradient.
        shapes: tummy.map(g => grp(g.paths, {
          fill: g.fill ?? '#16202b', fillRule: 2,
        })),
        ip: 0, op: 300, st: 0, bm: 0,
      })
    }
    doc.nm = 'New Year Duck'
    return doc
  },
}

/* ---------- Peach Slap (user-provided TGS, 18+ category) ----------
   Replaced completely 2027-01-01 with the new supplied emoji
   animation (old template/implementation removed). Structure:
   512x512 canvas (Telegram scales emoji down; our Output target
   handles sticker 512 / emoji 100 the same way), 60fps, ip 0
   op 120 (120f / 2s), 11 layers, no assets, no rendered credit
   (doc name "peachy_mark" only), tgs:1 marker already present.
   Hand (ind 4, parent nulls ind 2/3) flies in and slaps at
   frame 30, leaves by 55. The red hand mark is ind 5 "mark"
   (parent peachmaster ind 6, which squashes/rotates 30-62):
   its shade group opacity is 0 -> 35 at frame 31, holds to 51,
   fades to 0 by 82, and its path morphs with the squash
   (bounds x-158..64, y-98..118, centre -47,10 in mark local
   space). Customisation: logo upper + name below, both
   together, in the mark's area. Content is a clone of the mark
   layer itself (identical parent/ks/ip/op/st) with shapes
   swapped, replacing the mark in its exact z-order (behind the
   hand, in front of the peach), so it squashes with the peach
   and is covered by the hand at impact. Layer opacity clones
   the mark shade keyframe times/easing (appear 30-31, hold to
   51, fade to 82) with peak raised 35 -> 100 so the logo/name
   reads clearly as the stamp; the handprint itself is replaced
   when customised. Preview is as-is (no placeholder/star);
   untouched export is the exact supplied original. */
const peachSlap: PresetDef = {
  id: 'peach-slap', category: 'adult', slotType: 'both', name: 'Peach Slap', sub: 'Logo and name stamped by the slap',
  defaultText: '', defaultColour: '#e10000', defaultAccent: '#e10000', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  textLabel: 'Name in the slap mark', defaultContent: 'logo',
  textHint: 'Shows with the slap like the hand mark, then fades — logo and name can be used together.',
  textSwatches: ['#e10000', '#ffffff', '#000000', '#7d0026', '#ffd60a', '#2aabee'],
  slot: { cx: -47, cy: 62, w: 200, h: 64 },
  logoSlot: { cx: -47, cy: -38, w: 170, h: 120 },
  build(slot) {
    const doc = cloneDoc(peachSlapTemplate)
    if (!slot.length) return doc
    const layers = doc.layers as LottieDoc[]
    const mark = layers.find(l => l.ind === 5 && l.nm === 'mark')
    if (!mark) throw new Error('Peach Slap mark layer not found')
    const content = cloneDoc(mark)
    content.ind = Math.max(...layers.map(l => l.ind as number)) + 1
    content.ty = 4
    content.nm = 'Peach Slap content'
    delete content.hd
    // Same appear/hold/fade timing as the hand mark shade
    // (0 at 30, peak at 31, hold to 51, gone by 82), peak at
    // full opacity so the stamp reads.
    const shadeTr = (mark.shapes as LottieDoc[])[0].it.find((i: LottieDoc) => i.ty === 'tr')
    const markOpacity = cloneDoc(shadeTr.o)
    for (const kf of markOpacity.k) if (kf.s?.[0] > 0) kf.s = [100]
    content.ks = { ...content.ks, o: markOpacity }
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(mark), 1, content)
    return doc
  },
}

/* ---------- Botty (user-provided TGS, 18+ category) ----------
   Rendered/inspected 2027-01-01: 512x512, 60fps, 180f/3s,
   one precomp layer (scale 114%) over comp_0 with 9 layers:
   tail ind 1 (wag), panties ind 2, heart-and-arrow tattoo
   ind 3 (parent left cheek ind 6, whose rotation wiggles
   0/-3/-5deg through the loop), waist ind 4, cheeks ind 5/6/8,
   legs ind 7/9. No rendered credit. The tattoo is the natural
   branding spot on the clean left cheek, so customisation is
   BOTH: logo upper cheek + name below it, together, replacing
   the tattoo. Content clones the tattoo layer itself (identical
   parent/ks/ip/op/st, opacity 95) in its exact z-order (behind
   panties, in front of cheek), so it wiggles with the cheek.
   Slot coords are comp space: heart centre ~(160,306), cheek
   clean area x70..250 y230..410. Preview as-is (heart tattoo
   shows), untouched export exact supplied original. */
const botty: PresetDef = {
  id: 'botty', category: 'adult', slotType: 'both', name: 'Botty Tattoo', sub: 'Logo and name as the cheek tattoo',
  defaultText: '', defaultColour: '#ff3c40', defaultAccent: '#ff3c40', multiline: true,
  defaultFontId: 'fredoka', maxCharsPerLine: 10, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  logoDefaultColour: '#ff3c40',
  logoSwatches: ['#ff3c40', '#ffffff', '#000000', '#2362aa', '#ffd60a', '#ff5c9d'],
  textLabel: 'Name under the logo', defaultContent: 'logo',
  textHint: 'Replaces the heart tattoo — logo and name can be used together.',
  textSwatches: ['#ff3c40', '#ffffff', '#000000', '#2362aa', '#ffd60a', '#ff5c9d'],
  slot: { cx: 170, cy: 345, w: 130, h: 48 },
  logoSlot: { cx: 160, cy: 270, w: 115, h: 90 },
  build(slot) {
    const doc = cloneDoc(bottyTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Botty comp not found')
    const layers = comp.layers as LottieDoc[]
    const tattoo = layers.find(l => l.ind === 3)
    if (!tattoo) throw new Error('Botty tattoo layer not found')
    const content = cloneDoc(tattoo)
    content.ind = Math.max(...layers.map(l => l.ind as number)) + 1
    content.nm = 'Botty content'
    delete content.hd
    content.shapes = slot.map(g => grp(g.paths, { ...g }))
    layers.splice(layers.indexOf(tattoo), 1, content)
    return doc
  },
}

/* ---------- Peach Waistband (user-provided TGS, 18+) ----------
   Rendered/inspected 2027-01-01: supplied 512x512, 30fps,
   40f/1.33s, 9 layers, no assets. A hand slaps the left cheek
   (arm ind 1 in by frame 30-32 at 60fps, red hand-print
   "shadow" ind 3 on the cheek, parent cheek ind 5 which
   squashes/rotates 28-74; shadow opacity 56 -> 0 by frame 20,
   back to 56 at the slap frame 32, holds to the end), cheeks
   squash ind 5/6. The waistband carries white credit
   lettering "PornRocket" (ind 2, layer opacity 57, rotation
   -2): per-letter groups following the band arc — local letter
   centres x36..197 rising to the right (baseline quadratic
   y=-0.002644x^2+0.4669x-10.925), letter rotations +8deg at
   the left falling to -25deg at the right, cap height ~25,
   x-height ~19.5, rounded bold lettering. Its first group
   (Porn) squashes/rotates at the slap (28-60).
   Customisation is BOTH, together or separately:
   (1) Name on the waistband — replaces the credit along the
   same arc (textToArcSlotGroups: original cap height, baseline
   curve and per-letter rotation, white at 75% opacity — the
   original 57% raised so the name reads), wrapped in the
   credit's animated squash group re-anchored to the arc
   centre, in a clone of the credit layer (identical
   ks/ip/op/st and z-order).
   (2) Logo in the slap mark — replaces the hand-print shadow
   in a clone of the shadow layer itself (identical parent,
   ks, ip/op/st and z-order, behind the arm, in front of the
   cheek), so it appears at the slap, squashes with the cheek
   and holds like the mark; opacity keyframe timing/easing is
   the shadow's exact, peak raised 56 -> 80 so the logo stamp
   reads. Mono: logo takes the mark red #e83d2c by default
   (logoDefaultColour), band name stays white; each has its
   own colour picker and placement.
   Template asset is the supplied document time-scaled x2 to
   60fps/80f (TGS requires 60fps; same duration/animation,
   gradient types untouched); untouched export is that exact
   normalised original. Preview as-is, no placeholder. */
const peachWaistband: PresetDef = {
  id: 'peach-waistband', category: 'adult', slotType: 'both', name: 'Peach Waistband', sub: 'Name on the waistband, logo in the slap mark',
  defaultText: '', defaultColour: '#ffffff', defaultAccent: '#ffffff', multiline: false,
  defaultFontId: 'fredoka', maxCharsPerLine: 12, maxLines: 1,
  fixedFit: true, placement: true, hideAccent: true, blurred: true, monoSlot: true,
  logoDefaultColour: '#e83d2c',
  logoSwatches: ['#e83d2c', '#ffffff', '#000000', '#7d0026', '#ffd60a', '#2aabee'],
  textLabel: 'Name on the waistband', defaultContent: 'text',
  textHint: 'Follows the waistband curve like the original lettering. Add a logo too — it stamps on the cheek when the slap lands.',
  textSwatches: ['#ffffff', '#ffd60a', '#000000', '#ff5c9d', '#2aabee', '#ff3c40'],
  slot: { cx: 117, cy: -18, w: 182, h: 56 },
  logoSlot: { cx: -70, cy: 38, w: 140, h: 160 },
  build(slot, { logoSlot }) {
    const doc = cloneDoc(peachWaistbandTemplate)
    const logoGroups = logoSlot ?? []
    if (!slot.length && !logoGroups.length) return doc
    const layers = doc.layers as LottieDoc[]
    // Remove the peach fruit printed on the cheek (ass1 ind 5,
    // shapes[0].it[0] — render-verified) in customised builds so
    // the slap logo / band name sit cleanly; untouched export
    // above returns the exact original with the peach.
    const ass1 = layers.find(l => l.ind === 5 && l.nm === 'ass1')
    const assGroup = (ass1?.shapes as LottieDoc[] | undefined)?.[0]
    if (assGroup && Array.isArray(assGroup.it) && assGroup.it.length > 1) assGroup.it.splice(0, 1)
    if (slot.length) {
      const credit = layers.find(l => l.ind === 2)
      if (!credit) throw new Error('Peach Waistband credit layer not found')
      const content = cloneDoc(credit)
      content.ind = Math.max(...layers.map(l => l.ind as number)) + 1
      content.nm = 'Peach Waistband content'
      delete content.hd
      // Glyph groups carry the band opacity (75%); the layer
      // itself is full so a picked colour is not double-faded.
      content.ks = { ...content.ks, o: { a: 0, k: 100 } }
      // Original first-group squash/rotation keyframes, re-anchored
      // from the "Porn" centre (63,-6) to the whole arc centre
      // (117,-12) so the full name squashes with the slap.
      const squashTr = cloneDoc((credit.shapes as LottieDoc[])[0].it.find((i: LottieDoc) => i.ty === 'tr'))
      squashTr.a = { a: 0, k: [117, -12] }
      for (const kf of squashTr.p.k) kf.s = [117, -12 + (kf.s[1] + 6.16)]
      content.shapes = [{
        ty: 'gr', nm: 'Waistband name', np: slot.length + 1, cix: 2, bm: 0, hd: false,
        it: [...slot.map(g => grp(g.paths, { ...g })), squashTr],
      }]
      layers.splice(layers.indexOf(credit), 1, content)
    }
    if (!slot.length) {
      // Logo-only creation: blank the original credit lettering so
      // a third-party name never ships in a paid/free export.
      const credit = layers.find(l => l.ind === 2)
      if (credit) layers.splice(layers.indexOf(credit), 1)
    }
    if (logoGroups.length) {
      const shadow = layers.find(l => l.ind === 3 && l.nm === 'shadow')
      if (!shadow) throw new Error('Peach Waistband shadow layer not found')
      const stamp = cloneDoc(shadow)
      stamp.ind = Math.max(...layers.map(l => l.ind as number)) + 1
      stamp.ty = 4
      stamp.nm = 'Peach Waistband slap logo'
      delete stamp.hd
      // Same appear/hold timing as the hand-print (gone before
      // the slap, back at frame 32, holds), peak raised so the
      // logo stamp reads instead of a faint shadow.
      const markOpacity = cloneDoc(stamp.ks.o)
      for (const kf of markOpacity.k) if (kf.s?.[0] > 0) kf.s = [80]
      stamp.ks = { ...stamp.ks, o: markOpacity }
      stamp.shapes = logoGroups.map(g => grp(g.paths, { ...g }))
      layers.splice(layers.indexOf(shadow), 1, stamp)
    }
    return doc
  },
}

/* ---------- HaHa Duck (user-provided TGS, text only) ----------
   Rendered/inspected 2027-01-01: 512x512, 60fps, 180f/3s, one
   precomp over comp_0 (60 layers). Purple hand lettering
   "HAHA, CLASSIC" across the top (stroke #8d52c1 width ~10):
   ind 2 "HA", ind 3 "HA,", ind 4-10 "CLASSIC" one layer per
   letter, all parented to text null ind 1, each bouncing -10px
   staggered through the loop. Duck below smokes, eyes blink.
   Text only: custom words replace the lettering in the same
   purple hand style (Comic Neue closest bundled), one cloned
   letter layer per character reusing the original letters'
   bounce keyframes (relative offsets) so the wave timing is
   the original's. Slot coords are text-null local space
   (null offset +162,-3; lettering world x~10..500 y~15..115).
   Preview as-is, untouched export exact supplied original. */
const hahaDuck: PresetDef = {
  id: 'haha-duck', category: 'characters', slotType: 'text', name: 'HaHa Duck', sub: 'Your words in the duck’s purple lettering',
  defaultText: '', defaultColour: '#8d52c1', defaultAccent: '#8d52c1', multiline: true,
  defaultFontId: 'comic-neue', maxCharsPerLine: 16, maxLines: 2,
  fixedFit: true, placement: true, hideAccent: true,
  textLabel: 'Words above the duck',
  textHint: 'Replaces HAHA, CLASSIC in the same purple style — letters bounce like the original.',
  textSwatches: ['#8d52c1', '#000000', '#ff4d4d', '#2aabee', '#1e7a46', '#ff8a00'],
  slot: { cx: 94, cy: 68, w: 470, h: 105 },
  build(slot) {
    const doc = cloneDoc(hahaDuckTemplate)
    if (!slot.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('HaHa Duck comp not found')
    const layers = comp.layers as LottieDoc[]
    const letters = layers.filter(l => (l.ind as number) >= 2 && (l.ind as number) <= 10)
    if (letters.length !== 9) throw new Error('HaHa Duck letter layers not found')
    const firstIndex = Math.min(...letters.map(l => layers.indexOf(l)))
    const maxInd = Math.max(...layers.map(l => l.ind as number))
    const content = slot.map((g, i) => {
      const src = letters[i % letters.length]
      const layer = cloneDoc(src)
      layer.ind = maxInd + 1 + i
      layer.nm = 'HaHa Duck letter'
      delete layer.hd
      // Keep the original bounce timing/easing as a relative
      // offset: shapes already sit at their final slot position.
      const pos = cloneDoc(layer.ks.p)
      if (pos.a === 1 && Array.isArray(pos.k) && pos.k.length) {
        const base = pos.k[0].s as number[]
        for (const kf of pos.k) kf.s = [0, (kf.s[1] as number) - base[1], 0]
        layer.ks = { ...layer.ks, p: pos }
      } else {
        layer.ks = { ...layer.ks, p: { a: 0, k: [0, 0, 0] } }
      }
      layer.ks = { ...layer.ks, a: { a: 0, k: [0, 0, 0] } }
      layer.shapes = [grp(g.paths, { ...g })]
      return layer
    })
    comp.layers = layers.filter(l => !letters.includes(l))
    ;(comp.layers as LottieDoc[]).splice(firstIndex, 0, ...content)
    return doc
  },
}


/* ---------- Identity Card (user-provided native emoji TGS) ----------
   Rendered/inspected 2027-01-02: 512x512, 60fps, ip60-op240
   (180f/3s), one precomp comp_0 (75 layers), tgs:1 present,
   no rendered credit (doc name 25_ID_OUT). Silver ID card:
   photo box left (ind 17 frame 148x148, head layers ind 6-16
   parented to null ind 13 popping 0->125%->100%), bold name
   "Jo Appleseed" + phone "408-123-4567" + address lines
   "125 Main St." / "City Name, CA 95054" right — 49 per-letter
   layers ind 19-67 parented to TEXT null ind 18, each popping
   0->125%->100% staggered 1.54f in reading order (name ind
   67->57, phone 56->45, address 44->35, 34->19), black fill.
   Signature ind 5, globe ind 4, card flip/shrink out at
   192-240. Customisation fits the fields: logo in the photo
   box (clone of head null ind 13, same pop), name + details
   (username/address lines) as per-letter clones of the
   original letter layers in TEXT-null local space, left
   aligned at the original x/cap heights. Sample data never
   ships: empty fields in a customised/preview build show
   "Your name" / "@username" placeholders and a logo mark.
   Untouched export exact supplied original. */
const identityCard: PresetDef = {
  id: 'identity-card', category: 'badges-gifts', slotType: 'both', name: 'Identity Card', sub: 'Your logo, name and details on an ID card',
  defaultText: '', defaultColour: '#000000', defaultAccent: '#000000', multiline: false,
  defaultFontId: 'inter', maxCharsPerLine: 18, maxLines: 1,
  fixedFit: true, placement: true, hideAccent: true, monoSlot: true,
  logoDefaultColour: '#000000',
  logoSwatches: ['#000000', '#ffffff', '#2aabee', '#ff4d4d', '#8d52c1', '#1e7a46'],
  textLabel: 'Name on the card', defaultContent: 'text',
  textHint: 'Logo goes in the photo box, details below the name — logo, name and details can all be used together.',
  textSwatches: ['#000000', '#ffffff', '#2aabee', '#ff4d4d', '#8d52c1', '#1e7a46'],
  slot: { cx: 62, cy: 24, w: 190, h: 30 },
  logoSlot: { cx: 0, cy: 0, w: 132, h: 132 },
  secondary: {
    label: 'Details — username / address',
    hint: 'One detail a line, like the phone and address lines',
    defaultText: '', maxChars: 66, multiline: true, maxLines: 3, maxCharsPerLine: 22,
    placeholder: '@username',
    slot: { cx: 62, cy: 73, w: 190, h: 56 },
  },
  build(slot, { logoSlot, secondarySlot }) {
    const doc = cloneDoc(identityCardTemplate)
    const logoGroups = logoSlot ?? []
    const detailGroups = secondarySlot ?? []
    if (!slot.length && !logoGroups.length && !detailGroups.length) return doc
    const comp = (doc.assets as LottieDoc[]).find(a => a.id === 'comp_0')
    if (!comp) throw new Error('Identity Card comp not found')
    const layers = comp.layers as LottieDoc[]
    let nextInd = Math.max(...layers.map(l => l.ind as number)) + 1
    // Per-letter content: clone each original letter layer (same
    // parent TEXT null, ip/op/st and pop scale keyframes), paths
    // already in TEXT-null local space; anchor at the glyph
    // centre so the pop shrinks in place like the original.
    // Reading-order stagger: name letters start at comp 60 and
    // detail letters at 76.923 (the original phone line), each
    // next letter +1.538f like the original. Custom fields can
    // hold more letters than the originals (name 18 > 11, details
    // 66 > 38) — reusing original layers modulo wrapped the
    // timing back to the first letters, so the last line popped
    // FIRST. Instead the stagger is extended in sequence and,
    // past the original count, compressed so the field still
    // finishes inside its original window (name last start
    // 75.385, details last start 133.846, pop done by 150).
    const charLayers = (groups: SlotGroup[], originals: LottieDoc[], nm: string) => {
      const startOf = (l: LottieDoc) => (l.ks.s.k[0].t as number)
      const firstStart = startOf(originals[0])
      const lastStart = startOf(originals[originals.length - 1])
      const step = groups.length <= originals.length
        ? (lastStart - firstStart) / (originals.length - 1)
        : (lastStart - firstStart) / (groups.length - 1)
      return groups.map((g, i) => {
        const layer = cloneDoc(originals[Math.min(i, originals.length - 1)])
        const b = boundsOf(g.paths)
        const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2
        layer.ind = nextInd++
        layer.nm = nm
        delete layer.hd
        // Shift only the three pop keyframes (0 -> 125% -> 100%)
        // to this letter's reading-order start, keeping their
        // relative offsets/easing; the card flip-out keyframes
        // (192.441 / 225.588) stay exact for every letter.
        const pop = cloneDoc(layer.ks.s)
        if (pop.a === 1 && Array.isArray(pop.k) && pop.k.length >= 3) {
          const base = pop.k[0].t as number
          const start = firstStart + i * step
          for (let j = 0; j < 3; j++) {
            pop.k[j].t = Math.round((start + (pop.k[j].t - base)) * 1000) / 1000
          }
        }
        layer.ks = {
          ...layer.ks,
          s: pop,
          p: { a: 0, k: [r2(cx), r2(cy), 0] },
          a: { a: 0, k: [r2(cx), r2(cy), 0] },
        }
        layer.shapes = [grp(g.paths, { ...g })]
        return layer
      })
    }
    const byInd = (ind: number) => layers.find(l => l.ind === ind)
    const nameOriginals = Array.from({ length: 11 }, (_, i) => byInd(67 - i))
    const detailOriginals = Array.from({ length: 38 }, (_, i) => byInd(56 - i))
    if (nameOriginals.some(l => !l) || detailOriginals.some(l => !l)) {
      throw new Error('Identity Card letter layers not found')
    }
    const letters = layers.filter(l => (l.ind as number) >= 19 && (l.ind as number) <= 67)
    const letterIndex = Math.min(...letters.map(l => layers.indexOf(l)))
    const content = [
      ...charLayers(slot, nameOriginals as LottieDoc[], 'Identity Card name'),
      ...charLayers(detailGroups, detailOriginals as LottieDoc[], 'Identity Card details'),
    ]
    comp.layers = layers.filter(l => !letters.includes(l))
    ;(comp.layers as LottieDoc[]).splice(letterIndex, 0, ...content)
    // Logo in the photo box: clone the head null (ind 13) so the
    // logo pops with the exact head timing, in the head layers'
    // z-order (in front of the photo frame, behind the text).
    // No logo supplied: neutral placeholder mark, sample head
    // removed either way so it never ships in a creation.
    const headNull = (comp.layers as LottieDoc[]).find(l => l.ind === 13)
    if (!headNull) throw new Error('Identity Card head null not found')
    const headLayers = (comp.layers as LottieDoc[])
      .filter(l => (l.ind as number) >= 6 && (l.ind as number) <= 16)
    const headIndex = Math.min(...headLayers.map(l => (comp.layers as LottieDoc[]).indexOf(l)))
    const logoLayer = cloneDoc(headNull)
    logoLayer.ind = nextInd++
    logoLayer.ty = 4
    logoLayer.nm = 'Identity Card logo'
    delete logoLayer.hd
    // Head null anchor is (60,60) with head layers compensating;
    // logo shapes are photo-box centred, so anchor at the photo
    // centre (the null position) for the pop to scale in place.
    logoLayer.ks = { ...logoLayer.ks, a: { a: 0, k: [0, 0, 0] }, o: { a: 0, k: 100 } }
    logoLayer.shapes = logoGroups.length
      ? logoGroups.map(g => grp(g.paths, { ...g }))
      : [
          grp([roundedRect(0, 0, 96, 96, 48)], {
            fill: '#000000', fillOpacity: 0.08, stroke: '#000000', strokeWidth: 4, strokeOpacity: 0.55,
          }),
          grp([roundedRect(-18, -18, 22, 22, 11),
            poly([[-34, 30], [-6, -2], [10, 16], [24, 4], [36, 30]])],
            { fill: '#000000', fillOpacity: 0.55 }),
        ]
    comp.layers = (comp.layers as LottieDoc[]).filter(l => !headLayers.includes(l))
    ;(comp.layers as LottieDoc[]).splice(headIndex, 0, logoLayer)
    return doc
  },
}


export const PRESETS: PresetDef[] = [duckTag, angryDuck, pepeBanner, helloDuck, announcementDuck, pressDuck, storeDuck, developerSaying, bdayDuck, flyingDuck, mobileDuck, newspaperDuck, operatorDuck, nokiaPhone, newYearDuck, hahaDuck, verifiedBadge, giftNotebook, flexButton, faceCard, flag, identityCard, cubeText, afterDark, peachSlap, botty, peachWaistband]

export function buildPreset(preset: PresetDef, slot: SlotGroup[], opts: PresetOptions): Record<string, unknown> {
  return preset.build(slot, opts)
}

/** Placeholder slot (rounded bar) used for library previews before typing. */
export function placeholderSlot(preset: PresetDef, colour: string): SlotGroup[] {
  const { cx, cy, w, h } = preset.slot
  if (preset.id === 'verified-badge') {
    // Clean default like other presets: neutral logo placeholder in the
    // seal centre (ring + image mark), original check hidden. Preview
    // only — export with no customisation stays the exact original.
    const r = Math.min(w, h) * 0.42
    const ring = roundedRect(cx, cy, r * 2, r * 2, r)
    const sun = roundedRect(cx - r * 0.38, cy - r * 0.38, r * 0.34, r * 0.34, r * 0.17)
    const hill: ShapePath = {
      v: [[cx - r * 0.62, cy + r * 0.52], [cx - r * 0.12, cy - r * 0.02], [cx + r * 0.18, cy + r * 0.3], [cx + r * 0.42, cy + r * 0.08], [cx + r * 0.62, cy + r * 0.52]],
      i: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], c: true,
    }
    return [
      { paths: [ring], fill: colour, fillOpacity: 0.16, stroke: colour, strokeWidth: 7, strokeOpacity: 0.85 },
      { paths: [sun, hill], fill: colour, fillOpacity: 0.9 },
    ]
  }
  const barH = Math.min(54, h * 0.42)
  return [{
    paths: [roundedRect(cx, cy - barH * 0.42, w * 0.72, barH, barH / 2),
      roundedRect(cx, cy + barH * 0.72, w * 0.46, barH * 0.72, barH * 0.36)],
    fill: colour, fillOpacity: 0.92,
  }]
}

import { parse as parseFont, type Font, type PathCommand } from 'opentype.js'

export type SlotStyle = {
  colour: string
  gradient: boolean
  gradientTo: string
  outline: boolean
  outlineWidth: number
  outlineColour: string
  /** 50..160 percent of the slot fit */
  size: number
  dx: number
  dy: number
  rotation: number
}
export type SlotArea = { cx: number; cy: number; w: number; h: number }


/* ---------- font loading ---------- */
export const SLOT_FONTS = [
  { name: 'Inter', family: 'Inter', id: 'inter', stack: '"Inter", system-ui, sans-serif' },
  { name: 'Roboto', family: 'Roboto', id: 'roboto', stack: '"Roboto", system-ui, sans-serif' },
  { name: 'Open Sans', family: 'Open Sans', id: 'open-sans', stack: '"Open Sans", system-ui, sans-serif' },
  { name: 'Montserrat', family: 'Montserrat', id: 'montserrat', stack: '"Montserrat", system-ui, sans-serif' },
  { name: 'Poppins', family: 'Poppins', id: 'poppins', stack: '"Poppins", system-ui, sans-serif' },
  { name: 'Baloo', family: 'Baloo 2', id: 'baloo-2', stack: '"Baloo 2", system-ui, sans-serif' },
  { name: 'Fredoka', family: 'Fredoka', id: 'fredoka', stack: '"Fredoka", system-ui, sans-serif' },
  { name: 'Pacifico', family: 'Pacifico', id: 'pacifico', stack: '"Pacifico", cursive' },
  { name: 'Playfair', family: 'Playfair Display', id: 'playfair-display', stack: '"Playfair Display", Georgia, serif' },
  { name: 'Mono', family: 'JetBrains Mono', id: 'jetbrains-mono', stack: '"JetBrains Mono", ui-monospace, monospace' },
  { name: 'Anton', family: 'Anton', id: 'anton', stack: '"Anton", Impact, sans-serif' },
  { name: 'Comic', family: 'Comic Neue', id: 'comic-neue', stack: '"Comic Neue", cursive' },
  { name: 'Luckiest', family: 'Luckiest Guy', id: 'luckiest-guy', stack: '"Luckiest Guy", "Baloo 2", system-ui, sans-serif' },
  { name: 'Russo', family: 'Russo One', id: 'russo-one', stack: '"Russo One", system-ui, sans-serif' },
  { name: 'Lobster', family: 'Lobster', id: 'lobster', stack: '"Lobster", cursive' },
  { name: 'Caveat', family: 'Caveat', id: 'caveat', stack: '"Caveat", cursive' },
  { name: 'Grotesk', family: 'Space Grotesk', id: 'space-grotesk', stack: '"Space Grotesk", system-ui, sans-serif' },
  { name: 'Stencil', family: 'Saira Stencil One', id: 'saira-stencil-one', stack: '"Saira Stencil One", Impact, sans-serif' },
  { name: 'Shoulders', family: 'Big Shoulders Display', id: 'big-shoulders-display', stack: '"Big Shoulders Display", sans-serif' },
]

const fontCache = new Map<string, Promise<Font>>()
export function loadSlotFont(id: string): Promise<Font> {
  const cached = fontCache.get(id)
  if (cached) return cached
  const promise = (async () => {
    let lastError: unknown = null
    for (const weight of [700, 800, 600, 500, 400]) {
      try {
        const url = `https://cdn.jsdelivr.net/npm/@fontsource/${id}/files/${id}-latin-${weight}-normal.woff`
        const response = await fetch(url)
        if (!response.ok) continue
        return parseFont(await response.arrayBuffer())
      } catch (error) { lastError = error }
    }
    throw lastError instanceof Error ? lastError : new Error(`Font ${id} could not be loaded.`)
  })()
  fontCache.set(id, promise)
  promise.catch(() => fontCache.delete(id))
  return promise
}


/* ---------- path command conversion ---------- */
function commandsToShapes(commands: PathCommand[]): ShapePath[] {
  const shapes: ShapePath[] = []
  let v: Pt[] = [], inn: Pt[] = [], out: Pt[] = []
  let x = 0, y = 0, sx = 0, sy = 0
  const flush = (closed: boolean) => {
    if (v.length > 1) {
      if (closed && Math.hypot(v[0][0] - v[v.length - 1][0], v[0][1] - v[v.length - 1][1]) < 0.01) {
        inn[0] = inn[inn.length - 1]
        v.pop(); inn.pop(); out.pop()
      }
      if (v.length > 1) shapes.push({ v, i: inn, o: out, c: closed })
    }
    v = []; inn = []; out = []
  }
  const move = (px: number, py: number) => { v.push([px, py]); inn.push([0, 0]); out.push([0, 0]); x = px; y = py }
  const cubic = (c1: Pt, c2: Pt, end: Pt) => {
    if (!v.length) move(x, y)
    out[out.length - 1] = [c1[0] - x, c1[1] - y]
    v.push(end); inn.push([c2[0] - end[0], c2[1] - end[1]]); out.push([0, 0])
    x = end[0]; y = end[1]
  }
  for (const cmd of commands) {
    if (cmd.type === 'M') { flush(false); sx = cmd.x ?? 0; sy = cmd.y ?? 0; move(sx, sy) }
    else if (cmd.type === 'L') move(cmd.x ?? 0, cmd.y ?? 0)
    else if (cmd.type === 'C') cubic([cmd.x1 ?? 0, cmd.y1 ?? 0], [cmd.x2 ?? 0, cmd.y2 ?? 0], [cmd.x ?? 0, cmd.y ?? 0])
    else if (cmd.type === 'Q') {
      const q: Pt = [cmd.x1 ?? 0, cmd.y1 ?? 0], end: Pt = [cmd.x ?? 0, cmd.y ?? 0]
      cubic([x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y)],
        [end[0] + 2 / 3 * (q[0] - end[0]), end[1] + 2 / 3 * (q[1] - end[1])], end)
    } else if (cmd.type === 'Z') { x = sx; y = sy; flush(true) }
  }
  flush(false)
  return shapes
}

function boundsOf(shapes: ShapePath[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  // Include bezier control points so curved glyphs/logos never overflow
  // the slot (vertex-only bounds let script fonts spill outside).
  for (const s of shapes) s.v.forEach(([x, y], idx) => {
    for (const [px, py] of [[x, y], [x + s.i[idx][0], y + s.i[idx][1]], [x + s.o[idx][0], y + s.o[idx][1]]]) {
      minX = Math.min(minX, px); minY = Math.min(minY, py)
      maxX = Math.max(maxX, px); maxY = Math.max(maxY, py)
    }
  })
  return { minX, minY, maxX, maxY }
}

/** Fit raw shapes (any coordinate space) into the slot with user transform. */
export function fitShapesToSlot(
  groups: Array<{ shapes: ShapePath[]; fill?: string; fillOpacity?: number; fillNone?: boolean;
    fillRule?: 1 | 2; stroke?: string; strokeWidth?: number; strokeOpacity?: number }>,
  slot: SlotArea,
  style: SlotStyle,
  paintSlot: boolean,
  cover = false,
): SlotGroup[] {
  const all = groups.flatMap(g => g.shapes)
  if (!all.length) return []
  const b = boundsOf(all)
  const bw = Math.max(1, b.maxX - b.minX), bh = Math.max(1, b.maxY - b.minY)
  const scale = (cover ? Math.max(slot.w / bw, slot.h / bh) : Math.min(slot.w / bw, slot.h / bh)) * (style.size / 100)
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2
  const rad = style.rotation * Math.PI / 180
  const cos = Math.cos(rad), sin = Math.sin(rad)
  const map = ([x, y]: Pt): Pt => {
    const lx = (x - cx) * scale, ly = (y - cy) * scale
    return [r2(slot.cx + style.dx + lx * cos - ly * sin), r2(slot.cy + style.dy + lx * sin + ly * cos)]
  }
  const mapTangent = ([x, y]: Pt): Pt => {
    const lx = x * scale, ly = y * scale
    return [r2(lx * cos - ly * sin), r2(lx * sin + ly * cos)]
  }
  return groups.map(group => {
    const paths = group.shapes.map(s => ({
      v: s.v.map(map), i: s.i.map(mapTangent), o: s.o.map(mapTangent), c: s.c,
    }))
    const base: SlotGroup = { paths, fillRule: group.fillRule ?? 2 }
    if (paintSlot) {
      if (style.gradient) {
        base.gradient = {
          from: style.colour, to: style.gradientTo,
          start: [slot.cx, slot.cy - slot.h / 2], end: [slot.cx, slot.cy + slot.h / 2],
        }
      } else base.fill = style.colour
      if (style.outline) { base.stroke = style.outlineColour; base.strokeWidth = style.outlineWidth }
    } else {
      if (!group.fillNone) base.fill = group.fill || style.colour
      base.fillOpacity = group.fillOpacity
      if (group.stroke && group.strokeWidth) {
        base.stroke = group.stroke
        base.strokeWidth = Math.max(0.5, group.strokeWidth * scale)
        base.strokeOpacity = group.strokeOpacity
      }
      if (style.outline) { base.stroke = style.outlineColour; base.strokeWidth = style.outlineWidth }
    }
    return base
  })
}

export function textToSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle, multiline: boolean,
  maxLines = 4,
): SlotGroup[] {
  const lines = (multiline ? text.split('\n') : [text.replace(/\n/g, ' ')])
    .map(l => l.trim()).filter(Boolean).slice(0, Math.max(1, maxLines))
  const shown = lines.length ? lines : ['Sticker']
  const SZ = 100, LH = 112
  const shapes: ShapePath[] = []
  shown.forEach((line, row) => {
    // Measure first so each line can be centred.
    let width = 0
    for (const ch of line) width += (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    let x = -width / 2
    for (const ch of line) {
      const glyph = font.charToGlyph(ch)
      if (ch !== ' ') shapes.push(...commandsToShapes(glyph.getPath(x, row * LH, SZ).commands))
      x += (glyph.advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    }
  })
  return fitShapesToSlot([{ shapes }], slot, style, true)
}

/** Per-line slot groups (Hello Duck): same collective fit and line
    layout as textToSlotGroups, but each line stays its own group
    (top line first) so the preset can trim-erase line by line like
    the original handwritten strokes. */
export function textToLineSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle,
  maxLines = 4,
): SlotGroup[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
    .slice(0, Math.max(1, maxLines))
  const shown = lines.length ? lines : ['Sticker']
  const SZ = 100, LH = 112
  const groups: Array<{ shapes: ShapePath[] }> = []
  shown.forEach((line, row) => {
    let width = 0
    for (const ch of line) width += (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    let x = -width / 2
    const shapes: ShapePath[] = []
    for (const ch of line) {
      const glyph = font.charToGlyph(ch)
      if (ch !== ' ') shapes.push(...commandsToShapes(glyph.getPath(x, row * LH, SZ).commands))
      x += (glyph.advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    }
    if (shapes.length) groups.push({ shapes })
  })
  return fitShapesToSlot(groups, slot, style, true)
}

/** Per-glyph slot groups (notebook pen line): same collective fit as
    textToSlotGroups, but each character stays its own group so the
    preset can animate letters one by one. */
export function textToGlyphSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle,
): SlotGroup[] {
  const line = text.replace(/\s+/g, ' ').trim()
  if (!line) return []
  const SZ = 100
  let width = 0
  for (const ch of line) width += (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
  let x = -width / 2
  const groups: Array<{ shapes: ShapePath[] }> = []
  for (const ch of line) {
    const glyph = font.charToGlyph(ch)
    if (ch !== ' ') {
      const shapes = commandsToShapes(glyph.getPath(x, 0, SZ).commands)
      if (shapes.length) groups.push({ shapes })
    }
    x += (glyph.advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
  }
  return fitShapesToSlot(groups, slot, style, true)
}

/** Waistband arc text (Peach Waistband): per-glyph groups laid
    along the original credit lettering's arc in credit-layer
    local space. Measured from the supplied artwork: letter
    centres x36..197, baseline quadratic
    y=-0.002644x^2+0.4669x-10.925 (residual <1px on all ten
    letters), per-letter rotation +8deg (left) falling to
    -25deg (right), cap height ~25, white at 57% layer opacity.
    Custom names keep that cap height (shrinking only when the
    name is wider than the arc), sit centred on the arc, rotate
    letter by letter like the original, and render white at
    75% so the name reads on the band. Placement size/offset/
    tilt apply around the arc centre (117,-12). */
export function textToArcSlotGroups(
  text: string, font: Font, style: SlotStyle,
): SlotGroup[] {
  const line = text.replace(/\s+/g, ' ').trim()
  if (!line) return []
  const capBounds = boundsOf(commandsToShapes(
    font.charToGlyph('P').getPath(0, 0, 100).commands))
  const capAt100 = Math.max(1, capBounds.maxY - capBounds.minY)
  let fontSize = 24.5 * 100 / capAt100
  const advance = (ch: string, size: number) =>
    (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * size / font.unitsPerEm
  let width = [...line].reduce((sum, ch) => sum + advance(ch, fontSize), 0)
  const ARC_WIDTH = 190
  if (width > ARC_WIDTH) {
    fontSize *= ARC_WIDTH / width
    width = ARC_WIDTH
  }
  fontSize *= style.size / 100
  width *= style.size / 100
  const baselineY = (x: number) => -0.002644 * x * x + 0.4669 * x - 10.925
  const ROT: Array<[number, number]> = [
    [35, 8], [55, 6.6], [74, 6], [92, -2], [114, -11.2],
    [133, -11.2], [152, -15.4], [167, -16.9], [184, -23.1], [197, -25.5],
  ]
  const rotationAt = (x: number) => {
    if (x <= ROT[0][0]) return ROT[0][1]
    for (let i = 1; i < ROT.length; i++) {
      if (x <= ROT[i][0]) {
        const [x0, r0] = ROT[i - 1], [x1, r1] = ROT[i]
        return r0 + (r1 - r0) * (x - x0) / (x1 - x0)
      }
    }
    return ROT[ROT.length - 1][1]
  }
  const centre: Pt = [117, -12]
  const tilt = style.rotation * Math.PI / 180
  const groups: SlotGroup[] = []
  let cursor = centre[0] - width / 2
  for (const ch of line) {
    const adv = advance(ch, fontSize)
    const cx = cursor + adv / 2
    cursor += adv
    if (ch === ' ') continue
    const shapes = commandsToShapes(font.charToGlyph(ch).getPath(0, 0, fontSize).commands)
    if (!shapes.length) continue
    const theta = (rotationAt(cx) + style.rotation) * Math.PI / 180
    const cos = Math.cos(theta), sin = Math.sin(theta)
    const baseY = baselineY(cx)
    const map = ([x, y]: Pt): Pt => {
      // Glyph local (baseline origin) -> rotate about the glyph's
      // baseline centre -> place on the arc -> user offset, with
      // the user's tilt also swinging the position on the arc.
      const lx = x - adv / 2, ly = y
      let px = cx + lx * cos - ly * sin
      let py = baseY + lx * sin + ly * cos
      if (style.rotation) {
        const ox = px - centre[0], oy = py - centre[1]
        px = centre[0] + ox * Math.cos(tilt) - oy * Math.sin(tilt)
        py = centre[1] + ox * Math.sin(tilt) + oy * Math.cos(tilt)
      }
      return [r2(px + style.dx), r2(py + style.dy)]
    }
    const mapTangent = ([x, y]: Pt): Pt =>
      [r2(x * cos - y * sin), r2(x * sin + y * cos)]
    groups.push({
      paths: shapes.map(s => ({ v: s.v.map(map), i: s.i.map(mapTangent), o: s.o.map(mapTangent), c: s.c })),
      fill: style.colour, fillOpacity: 0.75, fillRule: 2,
    })
  }
  return groups
}

/** Per-word slot groups (Developer Saying): same collective fit and
    line layout as textToSlotGroups, but each word stays its own group
    (reading order) so the preset can pop words in staggered like the
    original lettering. */
export function textToWordSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle, maxLines = 4,
): SlotGroup[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
    .slice(0, Math.max(1, maxLines))
  const shown = lines.length ? lines : ['Sticker']
  const SZ = 100, LH = 112
  const groups: Array<{ shapes: ShapePath[] }> = []
  shown.forEach((line, row) => {
    let width = 0
    for (const ch of line) width += (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    let x = -width / 2
    let word: ShapePath[] = []
    const flush = () => { if (word.length) groups.push({ shapes: word }); word = [] }
    for (const ch of line) {
      const glyph = font.charToGlyph(ch)
      if (ch === ' ') flush()
      else word.push(...commandsToShapes(glyph.getPath(x, row * LH, SZ).commands))
      x += (glyph.advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    }
    flush()
  })
  return fitShapesToSlot(groups, slot, style, true)
}

/** Per-character slot groups (HaHa Duck): each character its own
    group so the preset can bounce letters staggered like the
    original hand lettering. */
export function textToCharSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle, maxLines = 2,
): SlotGroup[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
    .slice(0, Math.max(1, maxLines))
  const shown = lines.length ? lines : ['Sticker']
  const SZ = 100, LH = 112
  const groups: Array<{ shapes: ShapePath[] }> = []
  shown.forEach((line, row) => {
    let width = 0
    for (const ch of line) width += (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    let x = -width / 2
    for (const ch of line) {
      const glyph = font.charToGlyph(ch)
      if (ch !== ' ') {
        const shapes = commandsToShapes(glyph.getPath(x, row * LH, SZ).commands)
        if (shapes.length) groups.push({ shapes })
      }
      x += (glyph.advanceWidth ?? font.unitsPerEm / 2) * SZ / font.unitsPerEm
    }
  })
  return fitShapesToSlot(groups, slot, style, true)
}

/** Identity Card field text: per-character groups, left aligned
    at the original field x, original cap height (shrinking only
    when wider than the field), one group per character so the
    preset can pop letters staggered like the original card.
    Coordinates are TEXT-null local space. Placement size/offset/
    tilt apply around the field centre. */
export function textToCardCharGroups(
  text: string, font: Font, style: SlotStyle,
  field: { left: number; baseline: number; capHeight: number; maxWidth: number; linePitch: number; maxLines: number },
): SlotGroup[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
    .slice(0, Math.max(1, field.maxLines))
  if (!lines.length) return []
  const capBounds = boundsOf(commandsToShapes(
    font.charToGlyph('H').getPath(0, 0, 100).commands))
  const capAt100 = Math.max(1, capBounds.maxY - capBounds.minY)
  let fontSize = field.capHeight * 100 / capAt100
  const advance = (ch: string, size: number) =>
    (font.charToGlyph(ch).advanceWidth ?? font.unitsPerEm / 2) * size / font.unitsPerEm
  const widest = Math.max(...lines.map(line =>
    [...line].reduce((sum, ch) => sum + advance(ch, fontSize), 0)))
  if (widest > field.maxWidth) fontSize *= field.maxWidth / widest
  fontSize *= style.size / 100
  const centre: Pt = [field.left + field.maxWidth / 2,
    field.baseline - field.capHeight / 2 + field.linePitch * (lines.length - 1) / 2]
  const tilt = style.rotation * Math.PI / 180
  const groups: SlotGroup[] = []
  lines.forEach((line, row) => {
    let cursor = field.left
    const baseline = field.baseline + row * field.linePitch
    for (const ch of line) {
      const adv = advance(ch, fontSize)
      const x = cursor
      cursor += adv
      if (ch === ' ') continue
      const shapes = commandsToShapes(font.charToGlyph(ch).getPath(x, baseline, fontSize).commands)
      if (!shapes.length) continue
      const map = ([px, py]: Pt): Pt => {
        let ox = px - centre[0], oy = py - centre[1]
        if (style.rotation) {
          const rx = ox * Math.cos(tilt) - oy * Math.sin(tilt)
          const ry = ox * Math.sin(tilt) + oy * Math.cos(tilt)
          ox = rx; oy = ry
        }
        return [r2(centre[0] + ox + style.dx), r2(centre[1] + oy + style.dy)]
      }
      const mapTangent = ([px, py]: Pt): Pt => style.rotation
        ? [r2(px * Math.cos(tilt) - py * Math.sin(tilt)),
           r2(px * Math.sin(tilt) + py * Math.cos(tilt))]
        : [r2(px), r2(py)]
      groups.push({
        paths: shapes.map(s => ({ v: s.v.map(map), i: s.i.map(mapTangent), o: s.o.map(mapTangent), c: s.c })),
        fill: style.colour, fillRule: 2,
      })
    }
  })
  return groups
}

/* ---------- SVG logo parsing ---------- */
function parseSvgPathData(d: string): ShapePath[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) || []
  const commands: PathCommand[] = []
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0
  let prevCubic: Pt | null = null, prevQuad: Pt | null = null
  const isCmd = () => i < tokens.length && /^[a-z]$/i.test(tokens[i])
  const num = () => Number(tokens[i++])
  const has = (n: number) => i + n <= tokens.length && !tokens.slice(i, i + n).some(t => /^[a-z]$/i.test(t))
  while (i < tokens.length) {
    if (isCmd()) cmd = tokens[i++]
    if (!cmd) break
    const rel = cmd === cmd.toLowerCase()
    const op = cmd.toUpperCase()
    if (op === 'Z') { commands.push({ type: 'Z' }); x = sx; y = sy; cmd = ''; prevCubic = prevQuad = null; continue }
    if (op === 'M' && has(2)) {
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); sx = x; sy = y
      commands.push({ type: 'M', x, y }); cmd = rel ? 'l' : 'L'; prevCubic = prevQuad = null; continue
    }
    if (op === 'L' && has(2)) { x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); commands.push({ type: 'L', x, y }) }
    else if (op === 'H' && has(1)) { x = num() + (rel ? x : 0); commands.push({ type: 'L', x, y }) }
    else if (op === 'V' && has(1)) { y = num() + (rel ? y : 0); commands.push({ type: 'L', x, y }) }
    else if (op === 'C' && has(6)) {
      const c1: Pt = [num() + (rel ? x : 0), num() + (rel ? y : 0)]
      const c2: Pt = [num() + (rel ? x : 0), num() + (rel ? y : 0)]
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0)
      commands.push({ type: 'C', x1: c1[0], y1: c1[1], x2: c2[0], y2: c2[1], x, y })
      prevCubic = c2; prevQuad = null; continue
    } else if (op === 'S' && has(4)) {
      const c1: Pt = prevCubic ? [2 * x - prevCubic[0], 2 * y - prevCubic[1]] : [x, y]
      const c2: Pt = [num() + (rel ? x : 0), num() + (rel ? y : 0)]
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0)
      commands.push({ type: 'C', x1: c1[0], y1: c1[1], x2: c2[0], y2: c2[1], x, y })
      prevCubic = c2; prevQuad = null; continue
    } else if (op === 'Q' && has(4)) {
      const q: Pt = [num() + (rel ? x : 0), num() + (rel ? y : 0)]
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0)
      commands.push({ type: 'Q', x1: q[0], y1: q[1], x, y })
      prevQuad = q; prevCubic = null; continue
    } else if (op === 'T' && has(2)) {
      const q: Pt = prevQuad ? [2 * x - prevQuad[0], 2 * y - prevQuad[1]] : [x, y]
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0)
      commands.push({ type: 'Q', x1: q[0], y1: q[1], x, y })
      prevQuad = q; prevCubic = null; continue
    } else if (op === 'A' && has(7)) {
      // Arc approximated by a line to its end point (traced logos rarely
      // carry arcs; our own converter emits cubics).
      num(); num(); num(); num(); num()
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0)
      commands.push({ type: 'L', x, y })
    } else break
    prevCubic = prevQuad = null
  }
  return commandsToShapes(commands)
}

type SvgMatrix = [number, number, number, number, number, number]
const SVG_IDENTITY: SvgMatrix = [1, 0, 0, 1, 0, 0]
function svgMultiply(m: SvgMatrix, n: SvgMatrix): SvgMatrix {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}
function svgParseTransform(text: string): SvgMatrix {
  let out = SVG_IDENTITY
  const re = /(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^)]*)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const v = m[2].trim().split(/[\s,]+/).map(Number)
    let t: SvgMatrix = SVG_IDENTITY
    if (m[1] === 'translate') t = [1, 0, 0, 1, v[0] || 0, v[1] || 0]
    else if (m[1] === 'scale') t = [v[0] || 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]
    else if (m[1] === 'rotate') {
      const r = (v[0] || 0) * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r)
      t = [c, sn, -sn, c, 0, 0]
      if (v.length >= 3) t = svgMultiply(svgMultiply([1, 0, 0, 1, v[1], v[2]], t), [1, 0, 0, 1, -v[1], -v[2]])
    } else if (m[1] === 'matrix' && v.length >= 6) t = [v[0], v[1], v[2], v[3], v[4], v[5]]
    else if (m[1] === 'skewX') t = [1, 0, Math.tan((v[0] || 0) * Math.PI / 180), 1, 0, 0]
    else if (m[1] === 'skewY') t = [1, Math.tan((v[0] || 0) * Math.PI / 180), 0, 1, 0, 0]
    out = svgMultiply(out, t)
  }
  return out
}
const SVG_NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff',
  yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080',
  grey: '#808080', cyan: '#00ffff', magenta: '#ff00ff', lime: '#00ff00', navy: '#000080',
  teal: '#008080', maroon: '#800000', olive: '#808000', silver: '#c0c0c0', gold: '#ffd700',
  brown: '#a52a2a', coral: '#ff7f50', salmon: '#fa8072', khaki: '#f0e68c', indigo: '#4b0082',
  violet: '#ee82ee', turquoise: '#40e0d0', crimson: '#dc143c', tomato: '#ff6347',
  royalblue: '#4169e1', skyblue: '#87ceeb', forestgreen: '#228b22', darkblue: '#00008b',
  darkgreen: '#006400', lightblue: '#add8e6', lightgreen: '#90ee90', hotpink: '#ff69b4',
  deeppink: '#ff1493', mediumblue: '#0000cd', springgreen: '#00ff7f', dodgerblue: '#1e90ff',
}
function svgColour(value: string | undefined, fallback: string): string | undefined {
  if (!value) return undefined
  const v = value.trim().toLowerCase()
  if (v === 'none' || v === 'transparent') return undefined
  if (v === 'currentcolor') return fallback
  if (/^#[0-9a-f]{3}$/.test(v) || /^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{8}$/.test(v)) return v.slice(0, 7)
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  if (rgb) return '#' + rgb.slice(1).map(n => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0')).join('')
  return SVG_NAMED[v]
}
function svgAttrs(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? ''
  return out
}
function svgStyleProps(attrs: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (attrs.style || '').split(';')) {
    const i = part.indexOf(':')
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim()
  }
  return out
}
function svgEllipseShape(cx: number, cy: number, rx: number, ry: number): ShapePath {
  const k = 0.5523
  const v: Pt[] = [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]]
  const i: Pt[] = [[0, -k * ry], [k * rx, 0], [0, k * ry], [-k * rx, 0]]
  const o: Pt[] = [[0, k * ry], [-k * rx, 0], [0, -k * ry], [k * rx, 0]]
  return { v, i, o, c: true }
}
function svgBasicShape(name: string, a: Record<string, string>): ShapePath[] {
  const n = (key: string, dflt = 0) => { const v = Number(a[key]); return Number.isFinite(v) ? v : dflt }
  if (name === 'circle') return [svgEllipseShape(n('cx'), n('cy'), n('r'), n('r'))]
  if (name === 'ellipse') return [svgEllipseShape(n('cx'), n('cy'), n('rx'), n('ry'))]
  if (name === 'rect') {
    const x = n('x'), y = n('y'), w = n('width'), h = n('height')
    if (w <= 0 || h <= 0) return []
    const rx = Math.min(n('rx', n('ry')), w / 2), ry = Math.min(n('ry', n('rx')), h / 2)
    if (!rx || !ry) return [poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])]
    return [roundedRect(x + w / 2, y + h / 2, w, h, Math.min(rx, ry))]
  }
  if (name === 'polygon' || name === 'polyline') {
    const nums = (a.points || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite)
    const pts: Pt[] = []
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]])
    return pts.length > 1 ? [poly(pts, name === 'polygon')] : []
  }
  if (name === 'line') return [poly([[n('x1'), n('y1')], [n('x2'), n('y2')]], false)]
  return []
}

/** Parse an uploaded SVG logo into slot groups. Handles what real
    logo exports actually contain — <g>/element transforms, basic
    shapes (circle/rect/polygon…), inherited + style= fills, named/
    rgb()/currentColor colours, gradient first-stop colour, fill-rule
    and opacity — instead of only bare <path fill="#…">, which left
    transformed/shape-based logos offset, black or unreadable. */
export function svgToSlotGroups(svg: string, slot: SlotArea, style: SlotStyle, cover = false): SlotGroup[] {
  type Ctx = { m: SvgMatrix; fill?: string; fillNone?: boolean; fillOpacity: number; opacity: number;
    fillRule: 1 | 2; stroke?: string; strokeWidth?: number; strokeOpacity: number; hidden: boolean }
  const groups: Array<{ shapes: ShapePath[]; fill?: string; fillOpacity?: number; fillNone?: boolean;
    fillRule?: 1 | 2; stroke?: string; strokeWidth?: number; strokeOpacity?: number }> = []
  // Gradient fills -> first stop colour (flat approximation).
  const gradientColour = new Map<string, string>()
  for (const g of svg.matchAll(/<(?:linear|radial)Gradient\b[^>]*\bid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:linear|radial)Gradient>/gi)) {
    const stop = g[2].match(/stop-color\s*[:=]\s*["']?\s*([^;"']+)/i)?.[1]
    const colour = svgColour(stop, style.colour)
    if (colour) gradientColour.set(g[1], colour)
  }
  // Simple .class { fill: … } rules from <style>.
  const classFill = new Map<string, string>()
  for (const block of svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const rule of block[1].matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
      const fill = rule[2].match(/fill\s*:\s*([^;]+)/)?.[1]
      if (fill) classFill.set(rule[1], fill.trim())
    }
  }
  const root: Ctx = { m: SVG_IDENTITY, fillOpacity: 1, opacity: 1, fillRule: 1, strokeOpacity: 1, hidden: false }
  const stack: Ctx[] = [root]
  let skipDepth = 0
  const tagRe = /<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  let match: RegExpExecArray | null
  while ((match = tagRe.exec(svg))) {
    const closing = match[1] === '/', name = match[2].toLowerCase(), selfClose = match[4] === '/'
    if (skipDepth > 0) {
      if (!closing && !selfClose) skipDepth++
      else if (closing) skipDepth--
      continue
    }
    if (closing) { if (stack.length > 1) stack.pop(); continue }
    if (['defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker', 'style', 'title', 'desc', 'metadata'].includes(name)) {
      if (!selfClose) skipDepth = 1
      continue
    }
    const attrs = svgAttrs(match[3])
    const props = svgStyleProps(attrs)
    const pick = (key: string) => props[key] ?? attrs[key]
    const parent = stack[stack.length - 1]
    const ctx: Ctx = { ...parent }
    if (attrs.transform) ctx.m = svgMultiply(parent.m, svgParseTransform(attrs.transform))
    const className = (attrs.class || '').split(/\s+/).find(c => classFill.has(c))
    const fillRaw = pick('fill') ?? (className ? classFill.get(className) : undefined)
    if (fillRaw !== undefined) {
      const url = fillRaw.match(/url\(#([^)]+)\)/)?.[1]
      ctx.fill = url ? gradientColour.get(url) : svgColour(fillRaw, style.colour)
      ctx.fillNone = fillRaw.trim().toLowerCase() === 'none'
    }
    const strokeRaw = pick('stroke')
    if (strokeRaw !== undefined) ctx.stroke = svgColour(strokeRaw, style.colour)
    const sw = Number(pick('stroke-width'))
    if (Number.isFinite(sw) && sw > 0) ctx.strokeWidth = sw
    const fo = Number(pick('fill-opacity')); if (Number.isFinite(fo)) ctx.fillOpacity = Math.max(0, Math.min(1, fo))
    const so = Number(pick('stroke-opacity')); if (Number.isFinite(so)) ctx.strokeOpacity = Math.max(0, Math.min(1, so))
    const op = Number(pick('opacity')); if (Number.isFinite(op)) ctx.opacity = parent.opacity * Math.max(0, Math.min(1, op))
    const rule = pick('fill-rule')
    if (rule) ctx.fillRule = rule.trim().toLowerCase() === 'evenodd' ? 2 : 1
    if (pick('display') === 'none' || pick('visibility') === 'hidden') ctx.hidden = true

    if (!ctx.hidden && (name === 'path' || ['circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line'].includes(name))) {
      const raw = name === 'path' ? (attrs.d ? parseSvgPathData(attrs.d) : []) : svgBasicShape(name, attrs)
      if (raw.length) {
        const [a, b, c, d, e, f] = ctx.m
        const shapes = raw.map(s => ({
          v: s.v.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f] as Pt),
          i: s.i.map(([x, y]) => [a * x + c * y, b * x + d * y] as Pt),
          o: s.o.map(([x, y]) => [a * x + c * y, b * x + d * y] as Pt),
          c: s.c,
        }))
        const det = Math.sqrt(Math.abs(a * d - b * c)) || 1
        groups.push({
          shapes,
          fill: ctx.fill,
          fillNone: ctx.fillNone,
          fillOpacity: ctx.fillOpacity * ctx.opacity,
          fillRule: ctx.fillRule,
          stroke: ctx.stroke,
          strokeWidth: ctx.strokeWidth ? ctx.strokeWidth * det : undefined,
          strokeOpacity: ctx.strokeOpacity * ctx.opacity,
        })
        if (groups.length > 220) break
      }
    }
    if (!selfClose && !['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line', 'use', 'image'].includes(name)) {
      stack.push(ctx)
    }
  }
  if (!groups.length) throw new Error('No vector paths were found in that SVG/logo.')
  // Lottie groups render front-to-back; SVG paints back-to-front.
  return fitShapesToSlot(groups.reverse(), slot, style, false, cover)
}


/* ---------- /api/preset endpoint ----------
   POST { action: 'card'|'preview'|'export'|'catalog'|'admin-get'|
          'admin-update', presetId, text,
          secondaryText, content: 'text'|'logo'|'both', logoSvg,
          includeText/includeLogo/textStyle/logoStyle (both), fontId,
          uploadedFontBase64, accent, mode, style: {...} }
   Auth: X-Telegram-Init-Data (HMAC-validated) or X-Dev-Key
   (SHA-256 checked, parent testing only). Unauthenticated: 401,
   no template data. Export returns the gzipped TGS (<=64 KB)
   built server-side; preview returns the document to animate. */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { gzipSync } from 'node:zlib'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  buildRefundReply, callTelegramBotApi, creationHash, listOrders, loadOrder, newOrderId,
  saveOrder, starsInvoiceParams, unlockTokenForOrder, validateTelegramInitData,
  verifyUnlockToken, type PaymentOrder, type ValidatedInitData,
} from './lib/telegram.js'
import { get as blobGet, put as blobPut } from '@vercel/blob'
import { validateGeneralTelegramTgs } from './lib/sticker.js'

const DEV_KEY_HASH = '0e2129614134a7c23f12f22d488445ed8dbcb1e1dfb21a315c3bb15b0a42fdee'

/** Empty words keep the exact supplied original (no default text). */
const EMPTY_EXACT = new Set(['verified-badge', 'pepe-banner', 'flag', 'hello-duck', 'after-dark',
  'announcement-duck', 'press-duck', 'store-duck', 'developer-saying',
  'bday-duck', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone', 'new-year-duck', 'haha-duck', 'peach-slap', 'botty', 'peach-waistband', 'identity-card'])
/** Card/preview show the artwork as-is, no placeholder slot. */
const AS_IS_PREVIEW = new Set(['face-card', 'flag', 'after-dark', 'hello-duck',
  'announcement-duck', 'press-duck', 'store-duck', 'developer-saying',
  'bday-duck', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone', 'new-year-duck', 'haha-duck', 'peach-slap', 'botty', 'peach-waistband'])

export type PresetParams = {
  presetId: string
  text?: string
  secondaryText?: string
  /** 'both' = words AND logo are in the design. Single-content
      designs keep the legacy 'text'/'logo' shape. */
  content?: 'text' | 'logo' | 'both'
  logoSvg?: string
  /** Explicit inclusion (sent with content:'both'): words/logo are
      independent parts, each applied when included. Without these,
      inclusion is derived — untouched default words do not ride
      along with a supplied logo. */
  includeText?: boolean
  includeLogo?: boolean
  fontId?: string
  uploadedFontBase64?: string
  accent?: string
  mode?: AnimMode
  gentleMotion?: boolean
  style?: Partial<SlotStyle>
  /** Per-part styles for both-content designs (placement differs;
      colour/gradient/outline are shared). Fall back to `style`. */
  textStyle?: Partial<SlotStyle>
  logoStyle?: Partial<SlotStyle>
  /** Developer Saying shirt branding (optional second slot). */
  shirtContent?: 'keep' | 'logo' | 'text'
  shirtText?: string
  shirtLogoSvg?: string
  shirtStyle?: Partial<SlotStyle>
  /** Preview/card builds may show a clean placeholder slot; export never does. */
  preview?: boolean
  unlockToken?: string
}

const hexOr = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback
const numOr = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback

export async function buildPresetFromParams(params: PresetParams): Promise<Record<string, unknown>> {
  const preset = PRESETS.find(p => p.id === params.presetId)
  if (!preset) throw new Error('Unknown preset.')
  const parseStyle = (raw: Partial<SlotStyle> | undefined): SlotStyle => {
    const st = raw ?? {}
    return {
      colour: hexOr(st.colour, preset.defaultColour),
      gradient: Boolean(st.gradient),
      gradientTo: hexOr(st.gradientTo, '#38bdf8'),
      outline: Boolean(st.outline),
      outlineWidth: numOr(st.outlineWidth, 6, 1, 20),
      outlineColour: hexOr(st.outlineColour, '#16202b'),
      size: numOr(st.size, 100, 50, 160),
      dx: numOr(st.dx, 0, -90, 90),
      dy: numOr(st.dy, 0, -90, 90),
      rotation: numOr(st.rotation, 0, -45, 45),
    }
  }
  const style = parseStyle(params.style)
  // Locked-style year slot (New Year Duck): the editor style
  // (font/colour/size/move/tilt) customises ONLY the tummy text.
  // The year digits ignore it entirely — neutral glyph style
  // below, original digit style in the build — so tweaking tummy
  // controls can never restyle or move the year.
  // Both-content designs carry a style per part so words and logo
  // keep their own size/offset/tilt; single-content uses `style`.
  const textStyle = parseStyle(params.textStyle ?? params.style)
  const logoStyle = parseStyle(params.logoStyle ?? params.style)
  const fixed = Boolean(preset.fixedFit)
  // Placement (size is always live; offset/tilt too on both-slot
  // templates that opt in — flag/cube/flex/badge/pepe) so logos of
  // any style/angle can be centred exactly; text-only fixed presets
  // (ducks/notebook) stay locked to their artwork.
  const placed = !fixed || Boolean(preset.placement)
  const slotStyleFor = (part: SlotStyle): SlotStyle => ({
    ...part,
    gradient: fixed ? false : part.gradient,
    outline: fixed ? false : part.outline,
    dx: placed ? part.dx : 0,
    dy: placed ? part.dy : 0,
    rotation: (placed ? part.rotation : 0) + (preset.slotRotation ?? 0),
  })
  const textSlotStyle = slotStyleFor(textStyle)
  const logoSlotStyle = slotStyleFor(logoStyle)
  const wrapNote = (value: string) => {
    const clean = value.trim().replace(/\s+/g, ' ').slice(0, 15)
    if (!clean.includes(' ')) return clean
    const mid = Math.floor(clean.length / 2)
    let best = -1, bestDist = 99
    for (let i = 1; i < clean.length - 1; i++) {
      if (clean[i] === ' ' && Math.abs(i - mid) < bestDist) { bestDist = Math.abs(i - mid); best = i }
    }
    return best > 0 ? `${clean.slice(0, best).trim()}\n${clean.slice(best + 1).trim()}` : clean
  }
  if (preset.slotType === 'text' && (params.content === 'logo' || params.content === 'both' || params.logoSvg)) {
    throw new Error(`${preset.name} takes words only — no logo.`)
  }
  const accent = hexOr(params.accent, preset.defaultAccent)
  let secondaryGlyphs: SlotGroup[] | undefined
  const loadFont = async (): Promise<Font> => {
    if (params.uploadedFontBase64) {
      const raw = String(params.uploadedFontBase64)
      let bytes = Buffer.from(raw.startsWith('gz:') ? raw.slice(3) : raw, 'base64')
      if (raw.startsWith('gz:')) bytes = gunzipSync(bytes, { maxOutputLength: 8 * 1024 * 1024 })
      return parseFont(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    }
    const fontId = SLOT_FONTS.some(f => f.id === params.fontId) ? String(params.fontId) : (preset.defaultFontId ?? 'baloo-2')
    return loadSlotFont(fontId)
  }
  // Text, logo and secondary text are built independently and every
  // included part is applied — `content` is only the editor's
  // editing focus, not an either/or switch. (Previously logo mode
  // discarded the words and text mode discarded the logo.)
  const logoSvg = preset.slotType === 'text' ? '' : String(params.logoSvg || '')
  const includeLogo = Boolean(logoSvg.trim()) && params.includeLogo !== false
  let secondaryText = String(params.secondaryText || '').slice(0, 80) // Identity Card details: 3 lines x 22 + newlines
  let explicitText = typeof params.text === 'string' ? params.text : undefined
  // Identity Card: sample data (Jo Appleseed / phone / address /
  // photo head) never ships. A customised or preview build fills
  // empty fields with neutral placeholders; a fully untouched
  // export stays the exact original (default gate also refuses
  // creating it).
  const identityFilled = preset.id === 'identity-card' && (Boolean(params.preview)
    || includeLogo || (explicitText ?? '').trim() !== '' || secondaryText.trim() !== '')
  if (identityFilled) {
    if (!(explicitText ?? '').trim()) explicitText = 'Your name'
    if (!secondaryText.trim()) secondaryText = '@username\nYour address'
  }
  // Words count as set only when they differ from the preset
  // default (mirrors the editor's inclusion rule): untouched
  // default words — which the editor still sends in logo-only
  // designs — must not ride along and overlay the logo, unless the
  // caller explicitly includes the text side (content:'both' /
  // includeText, e.g. default word with tuned font/placement).
  const normWords = (value: string) =>
    value.split('\n').map(line => line.trim()).filter(Boolean).join('\n')
  const wordsSet = (value: string, defaultValue: string) =>
    normWords(value) !== '' && normWords(value) !== normWords(defaultValue)
  const fontTuned = Boolean(params.uploadedFontBase64)
    || (typeof params.fontId === 'string'
      && params.fontId !== (preset.defaultFontId ?? 'baloo-2'))
  const includeText = identityFilled ? true
    : preset.slotType === 'logo' ? false
    : params.includeText !== undefined ? params.includeText
    : params.content === 'both' ? true
    : !includeLogo ? true
    : wordsSet(explicitText ?? '', preset.defaultText)
      || wordsSet(secondaryText, preset.secondary?.defaultText ?? '')
      || ((normWords(explicitText ?? '') !== '' || normWords(secondaryText) !== '') && fontTuned)
  const content = preset.slotType === 'logo' ? 'logo'
    : preset.slotType === 'text' ? 'text'
    : includeText && includeLogo ? 'both'
    : includeLogo ? 'logo' : 'text'
  let textSlot: SlotGroup[] = []
  if (includeText) {
    // Bday candle number: digits only, locked original-style font.
    const text = preset.numeric
      ? String(explicitText ?? '').replace(/\D/g, '').slice(0, preset.maxCharsPerLine ?? 3)
      : String(explicitText ?? preset.defaultText).slice(0, 200)
    if (!(EMPTY_EXACT.has(preset.id) && !text.trim())
      && !(preset.id === 'new-year-duck' && text === preset.defaultText)) {
      const font = preset.numeric
        ? await loadSlotFont(preset.defaultFontId ?? 'fredoka')
        : await loadFont()
      const shown = preset.id === 'gift-notebook' ? wrapNote(text || preset.defaultText) : (text || preset.defaultText)
      const limited = preset.maxCharsPerLine
        ? shown.split('\n').slice(0, preset.maxLines ?? 4)
            .map(l => l.slice(0, preset.maxCharsPerLine)).join('\n')
        : shown
      // Developer Saying pops word-by-word, Hello Duck erases
      // line-by-line — both like their originals.
      textSlot = preset.id === 'new-year-duck'
        ? textToGlyphSlotGroups(limited, font, preset.slot, {
            ...textSlotStyle, colour: '#00c3ff', gradient: false, outline: false,
            size: 100, dx: 0, dy: 0, rotation: 0,
          })
        : preset.id === 'peach-waistband'
        ? textToArcSlotGroups(limited, font, textSlotStyle)
        : preset.id === 'haha-duck'
        ? textToCharSlotGroups(limited, font, preset.slot, textSlotStyle, preset.maxLines)
        : preset.id === 'identity-card'
        ? textToCardCharGroups(limited, font, textSlotStyle,
            { left: -26, baseline: 33, capHeight: 18.5, maxWidth: 192, linePitch: 0, maxLines: 1 })
        : preset.id === 'developer-saying'
        ? textToWordSlotGroups(limited, font, preset.slot, textSlotStyle, preset.maxLines)
        : preset.id === 'hello-duck'
          ? textToLineSlotGroups(limited, font, preset.slot, textSlotStyle, preset.maxLines)
          : textToSlotGroups(limited, font, preset.slot, textSlotStyle, preset.multiline, preset.maxLines)
    }
  }
  let logoGroups: SlotGroup[] = []
  if (includeLogo) {
    if (logoSvg.length > 4_000_000) throw new Error('That logo could not be read.')
    logoGroups = svgToSlotGroups(logoSvg, preset.logoSlot ?? preset.slot, logoSlotStyle)
  }
  if (preset.monoSlot) {
    // Announcement emblem: logo/text takes the emblem's default
    // colour (#fdb563, the original plane) like Press takes its
    // backdrop colour — a logo's own colours must not recolour the
    // emblem. User can still pick another swatch deliberately.
    // Words take the word colour and the logo its own logo colour
    // (Peach Waistband: white band name, mark-red slap logo;
    // presets with one colour send the same colour in both).
    const mono = (groups: SlotGroup[], colour: string) => groups.map(g => ({
      ...g,
      fill: g.fill ? colour : g.fill,
      stroke: g.stroke ? colour : g.stroke,
      gradient: undefined,
    }))
    textSlot = mono(textSlot, textStyle.colour)
    const logoColour = params.logoStyle?.colour || params.style?.colour
      ? logoStyle.colour
      : preset.logoDefaultColour ?? logoStyle.colour
    logoGroups = mono(logoGroups, logoColour)
  }
  let secondarySlot: SlotGroup[] | undefined
  // Secondary words apply whenever the text side is included,
  // logo or not (Operator step 2 must survive a supplied logo;
  // Notebook/Developer have no logo mode).
  if (preset.secondary && includeText && secondaryText.trim()) {
    // Tummy text takes the user's chosen/uploaded font like any
    // other text preset (the year keeps its locked digit style).
    const font = await loadFont()
    if (preset.secondary.multiline) {
      // Developer Saying part 2: whole-block line stack, same
      // font/colour/placement as part 1; empty keeps "FEATURE".
      const limited = secondaryText.split('\n')
        .slice(0, preset.secondary.maxLines ?? 2)
        .map(l => l.slice(0, preset.secondary!.maxCharsPerLine ?? 10)).join('\n')
      secondarySlot = preset.id === 'developer-saying'
        ? textToWordSlotGroups(limited, font, preset.secondary.slot, textSlotStyle, preset.secondary.maxLines)
        : preset.id === 'identity-card'
        ? textToCardCharGroups(limited, font, textSlotStyle,
            { left: -25, baseline: 59, capHeight: 10.5, maxWidth: 196, linePitch: 19, maxLines: 3 })
        : textToSlotGroups(limited, font, preset.secondary.slot, textSlotStyle, true, preset.secondary.maxLines)
    } else {
      secondaryGlyphs = textToGlyphSlotGroups(
        wrapNote(secondaryText).replace('\n', ' '),
        font, preset.secondary.slot, textSlotStyle)
    }
  }
  let shirtSlot: SlotGroup[] | undefined
  if (preset.shirt && (params.shirtContent === 'logo' || params.shirtContent === 'text')) {
    const ss = params.shirtStyle ?? {}
    const shirtStyle: SlotStyle = {
      colour: hexOr(ss.colour, preset.shirt.defaultColour),
      gradient: false, gradientTo: '#38bdf8',
      outline: false, outlineWidth: 6, outlineColour: '#16202b',
      size: numOr(ss.size, 100, 50, 160),
      dx: numOr(ss.dx, 0, -60, 60),
      dy: numOr(ss.dy, 0, -60, 60),
      rotation: numOr(ss.rotation, 0, -45, 45),
    }
    if (params.shirtContent === 'logo') {
      const svg = String(params.shirtLogoSvg || '')
      if (svg) {
        if (svg.length > 4_000_000) throw new Error('That logo could not be read.')
        shirtSlot = svgToSlotGroups(svg, preset.shirt.slot, shirtStyle)
      }
    } else {
      const shirtText = String(params.shirtText || '').replace(/\n/g, ' ').trim()
        .slice(0, preset.shirt.maxChars)
      if (shirtText) {
        const font = await loadFont()
        shirtSlot = textToSlotGroups(shirtText, font, preset.shirt.slot, shirtStyle, false, 1)
      }
    }
  }
  // Combine the independent parts. Operator's words/logo live on
  // different board steps, so they stay separate (logoSlot option).
  // Every other both-slot preset (Cube, Flex, Badge, Pepe,
  // Announcement/Press/Store/Flying/Mobile, Flag, Club, Nokia) has
  // one slot area and its build maps over every slot group, so the
  // words and logo are combined into that slot — words first, i.e.
  // in front (Lottie groups render front-to-back), logo behind.
  // Peach Waistband likewise: band name (slot, credit layer) and
  // slap logo (logoSlot option, shadow layer) are different
  // artwork layers, so they stay separate like Operator's steps.
  let slot = preset.id === 'operator-duck' || preset.id === 'peach-waistband' || preset.id === 'identity-card'
    ? textSlot : [...textSlot, ...logoGroups]
  // Clean default preview (like duck/other presets): empty slot shows
  // the placeholder so the user sees where content goes. Export with
  // no customisation keeps the exact original (badge) / default text.
  // Face Card preview stays as-is (Durov face) so users recognise it.
  if (params.preview && preset.id === 'peach-waistband' && !slot.length && !logoGroups.length) {
    // Preview shows "Your name" on the band arc instead of the
    // original credit; export untouched stays exact.
    const font = await loadSlotFont(preset.defaultFontId ?? 'fredoka')
    slot = textToArcSlotGroups('Your name', font, { ...textSlotStyle, colour: '#ffffff' })
  } else if (params.preview && !slot.length && !logoGroups.length &&
      !secondarySlot?.length && !secondaryGlyphs?.length && !shirtSlot?.length &&
      !AS_IS_PREVIEW.has(preset.id)) slot = placeholderSlot(preset, style.colour)
  return buildPreset(preset, slot, {
    accent,
    content,
    // Explicit (possibly empty) for Operator so its build knows the
    // slot is step-1 words, not the legacy logo-in-slot meaning.
    logoSlot: preset.id === 'operator-duck' || preset.id === 'peach-waistband' || preset.id === 'identity-card'
      ? logoGroups : undefined,
    mode: params.mode === 'push' ? 'push' : 'normal',
    gentleMotion: Boolean(params.gentleMotion),
    secondaryGlyphs,
    secondarySlot,
    shirtSlot,
    digitText: preset.id === 'new-year-duck'
      ? String(explicitText ?? '').replace(/\D/g, '').slice(0, 4) : undefined,
    gradient: preset.id === 'cube-text' ? style.gradient : undefined,
    gradientTo: style.gradientTo,
  })
}

function isDevAuthed(req: VercelRequest): boolean {
  const devKey = req.headers['x-dev-key']
  if (typeof devKey !== 'string' || !devKey) return false
  const hash = createHash('sha256').update(devKey).digest('hex')
  const a = Buffer.from(hash), b = Buffer.from(DEV_KEY_HASH)
  return a.length === b.length && timingSafeEqual(a, b)
}

function authenticatedUser(req: VercelRequest): ValidatedInitData | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const initData = req.headers['x-telegram-init-data']
  if (!token || typeof initData !== 'string' || !initData) return null
  try { return validateTelegramInitData(initData, token) } catch { return null }
}

function isAuthed(req: VercelRequest): boolean {
  return isDevAuthed(req) || authenticatedUser(req) !== null
}

/* ---------- Owner admin + pricing overrides (v8.13.0) ----------
   Consolidated into this endpoint so the API function count stays
   at the Vercel Hobby limit of 12. Pricing overrides and payment
   stats live as JSON in the existing Vercel Blob store
   (BLOB_READ_WRITE_TOKEN); code defaults apply when Blob is empty
   or unreachable. Admin identity is ONLY a server-verified
   initData user id listed in ADMIN_TELEGRAM_IDS (comma-separated);
   the dev key and client claims never grant admin. No payment
   lock yet: overrides control Free/Paid tagging + badge price. */

export const PRESET_OVERRIDES_BLOB = 'stickerforge/admin/preset-overrides.json'
export const PAYMENT_STATS_BLOB = 'stickerforge/admin/payment-stats.json'
export const ADMIN_SETTINGS_BLOB = 'stickerforge/admin/settings.json'
/* v8.14.1: pricing applies live — no server-side stale window.
   Catalog/pricing reads always go to Blob (useCache:false); the
   in-memory copy is only a stale-if-error fallback. */
const OVERRIDES_CACHE_MS = 0

export type PresetPricingOverride = { paid: boolean; priceStars: number }
export type PresetPricing = { id: string; paid: boolean; priceStars: number }

export function parseAdminIds(value: string | undefined): Set<number> {
  const ids = new Set<number>()
  for (const part of String(value ?? '').split(',')) {
    const id = Number(part.trim())
    if (Number.isSafeInteger(id) && id > 0) ids.add(id)
  }
  return ids
}

export function isAdminUserId(
  userId: number | undefined,
  adminIds: Set<number> = parseAdminIds(process.env.ADMIN_TELEGRAM_IDS),
): boolean {
  return typeof userId === 'number' && adminIds.has(userId)
}

const validPrice = (value: unknown): number | null => {
  const price = typeof value === 'number' ? value : Number(value)
  return Number.isSafeInteger(price) && price >= 1 && price <= 100_000 ? price : null
}

export function normalizePresetOverrides(value: unknown): Record<string, PresetPricingOverride> {
  const out: Record<string, PresetPricingOverride> = {}
  if (!value || typeof value !== 'object') return out
  const source = (value as { presets?: unknown }).presets ?? value
  if (!source || typeof source !== 'object') return out
  const known = new Set(PRESETS.map(p => p.id))
  for (const [id, raw] of Object.entries(source as Record<string, unknown>)) {
    if (!known.has(id) || !raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    const priceStars = validPrice(record.priceStars)
    if (typeof record.paid !== 'boolean' || priceStars === null) continue
    out[id] = { paid: record.paid, priceStars }
  }
  return out
}

export function mergedPresetPricing(
  overrides: Record<string, PresetPricingOverride> = {},
): PresetPricing[] {
  return PRESETS.map(preset => {
    const override = overrides[preset.id]
    return {
      id: preset.id,
      paid: override ? override.paid : Boolean(preset.paid),
      priceStars: override?.priceStars ?? preset.priceStars ?? 50,
    }
  })
}

export type AdminPaymentStats = {
  sales: number
  totalStars: number
  unlocks: number
  unlocksByPreset: Record<string, number>
  /** Transaction-history pagination (v8.14.2). Order records are
      kept indefinitely in Blob (append-only ledger, nothing is
      auto-deleted); the admin page lists them 20 per page. */
  totalTransactions?: number
  paymentPage?: number
  paymentPageSize?: number
  paymentTotalPages?: number
  recentPayments: Array<{
    id?: string; presetId?: string; presetName?: string
    stars?: number; username?: string; createdAt?: string
  }>
}

export function normalizePaymentStats(value: unknown): AdminPaymentStats {
  const empty: AdminPaymentStats = {
    sales: 0, totalStars: 0, unlocks: 0, unlocksByPreset: {}, recentPayments: [],
  }
  if (!value || typeof value !== 'object') return empty
  const record = value as Record<string, unknown>
  const recentRaw = Array.isArray(record.recentPayments) ? record.recentPayments
    : Array.isArray(record.payments) ? record.payments : []
  const recentPayments = recentRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 50)
    .map(item => ({
      presetId: typeof item.presetId === 'string' ? item.presetId : undefined,
      presetName: typeof item.presetName === 'string' ? item.presetName : undefined,
      stars: validPrice(item.stars) ?? undefined,
      username: typeof item.username === 'string' ? item.username.replace(/^@/, '') : undefined,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
    }))
  const unlocksByPreset: Record<string, number> = {}
  if (record.unlocksByPreset && typeof record.unlocksByPreset === 'object') {
    for (const [id, count] of Object.entries(record.unlocksByPreset as Record<string, unknown>)) {
      const n = Number(count)
      if (Number.isSafeInteger(n) && n > 0) unlocksByPreset[id] = n
    }
  }
  const nonNegativeInt = (raw: unknown): number | null => {
    const n = Number(raw)
    return Number.isSafeInteger(n) && n >= 0 ? n : null
  }
  const derivedStars = recentPayments.reduce((sum, payment) => sum + (payment.stars ?? 0), 0)
  const derivedUnlocks = Object.values(unlocksByPreset).reduce((sum, n) => sum + n, 0)
  return {
    sales: nonNegativeInt(record.sales) ?? recentPayments.length,
    totalStars: nonNegativeInt(record.totalStars) ?? derivedStars,
    unlocks: nonNegativeInt(record.unlocks) ?? (derivedUnlocks || recentPayments.length),
    unlocksByPreset,
    recentPayments,
  }
}

/* Blob hardening (v8.13.1 audit):
   - The store is public-access (exports need public URLs), so admin
     JSON lives at an unguessable pathname derived by HMAC from the
     bot token; the predictable legacy path is read as a migration
     fallback only. Pricing is public anyway; stats (usernames,
     amounts) are not guessable by pathname alone.
   - Reads distinguish missing vs error and time out at 5s. Catalog
     falls back to last-good cached overrides, then code defaults,
     so Blob being down never breaks browsing/creation.
   - Admin writes never overwrite on a failed read (that would wipe
     other presets' overrides) and use ETag ifMatch with retry, so
     concurrent admin edits cannot silently lose each other. */
export function adminBlobPath(pathname: string): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token) return pathname
  const digest = createHmac('sha256', token).update(pathname).digest('hex').slice(0, 32)
  return pathname.replace(/\.json$/, `-${digest}.json`)
}

type BlobRead =
  | { status: 'ok'; value: unknown; etag?: string }
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'unconfigured' }

async function readBlobJsonState(pathname: string): Promise<BlobRead> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { status: 'unconfigured' }
  try {
    const result = await blobGet(pathname, {
      access: 'public', useCache: false,
      abortSignal: AbortSignal.timeout(5000),
    })
    if (!result) return { status: 'missing' }
    if (result.statusCode !== 200 || !result.stream) return { status: 'error' }
    const text = await new Response(result.stream).text()
    return {
      status: 'ok',
      value: text ? JSON.parse(text) as unknown : null,
      etag: result.blob?.etag,
    }
  } catch {
    return { status: 'error' }
  }
}

async function readAdminBlob(pathname: string): Promise<BlobRead> {
  const primary = adminBlobPath(pathname)
  const read = await readBlobJsonState(primary)
  if (read.status !== 'missing' || primary === pathname) return read
  const legacy = await readBlobJsonState(pathname)
  // Legacy etag must not guard a write to the new primary path.
  return legacy.status === 'ok' ? { status: 'ok', value: legacy.value } : legacy
}

async function readBlobJson(pathname: string): Promise<unknown | null> {
  const read = await readAdminBlob(pathname)
  return read.status === 'ok' ? read.value : null
}

let overridesCache: { expires: number; value: Record<string, PresetPricingOverride> } | null = null

async function loadPresetOverrides(fresh = false): Promise<Record<string, PresetPricingOverride>> {
  if (!fresh && overridesCache && overridesCache.expires > Date.now()) return overridesCache.value
  const read = await readAdminBlob(PRESET_OVERRIDES_BLOB)
  if (read.status === 'error') {
    // Stale-if-error: keep last good; never cache the failure.
    return overridesCache?.value ?? {}
  }
  const value = normalizePresetOverrides(read.status === 'ok' ? read.value : null)
  overridesCache = { expires: Date.now() + OVERRIDES_CACHE_MS, value }
  return value
}

/** Read-modify-write one preset's pricing with ETag guard + retry.
    Throws (no write) when the current state cannot be read. */
async function updatePresetOverride(
  presetId: string,
  override: PresetPricingOverride,
): Promise<Record<string, PresetPricingOverride>> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error('Blob storage is not configured yet.')
  }
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const read = await readAdminBlob(PRESET_OVERRIDES_BLOB)
    if (read.status === 'error' || read.status === 'unconfigured') {
      throw new Error('Admin storage could not be read — nothing was changed. Try again.')
    }
    const overrides = normalizePresetOverrides(read.status === 'ok' ? read.value : null)
    overrides[presetId] = override
    try {
      await blobPut(adminBlobPath(PRESET_OVERRIDES_BLOB), JSON.stringify({ presets: overrides }, null, 2), {
        access: 'public',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 0,
        ...(read.status === 'ok' && read.etag ? { ifMatch: read.etag } : {}),
        abortSignal: AbortSignal.timeout(8000),
      })
      overridesCache = { expires: Date.now() + OVERRIDES_CACHE_MS, value: overrides }
      return overrides
    } catch (error) {
      lastError = error // likely ETag conflict: re-read and retry
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Admin storage could not be reached.')
}

function requireAdmin(req: VercelRequest, res: VercelResponse): ValidatedInitData | null {
  const user = authenticatedUser(req)
  if (!user || !isAdminUserId(user.user.id)) {
    res.status(403).json({ error: 'Admin access is owner only.' })
    return null
  }
  return user
}

/* Owner free-creation toggle (v8.14.1): persisted per owner in Blob
   admin settings, default ON (owner creates free). Turning it OFF
   makes the owner pay the real Stars price like any user, so the
   full invoice -> pre-checkout -> successful_payment path can be
   tested from the owner's own account (refund from Recent payments). */
export type AdminSettings = { ownerFreeCreation: Record<string, boolean> }
export function normalizeAdminSettings(value: unknown): AdminSettings {
  const out: AdminSettings = { ownerFreeCreation: {} }
  if (!value || typeof value !== 'object') return out
  const raw = (value as { ownerFreeCreation?: unknown }).ownerFreeCreation
  if (!raw || typeof raw !== 'object') return out
  for (const [id, flag] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d+$/.test(id) && typeof flag === 'boolean') out.ownerFreeCreation[id] = flag
  }
  return out
}
export function ownerFreeCreationFor(settings: AdminSettings, userId: number | undefined): boolean {
  if (typeof userId !== 'number' || !isAdminUserId(userId)) return false
  return settings.ownerFreeCreation[String(userId)] ?? true
}
async function loadAdminSettings(): Promise<AdminSettings> {
  const read = await readAdminBlob(ADMIN_SETTINGS_BLOB)
  return normalizeAdminSettings(read.status === 'ok' ? read.value : null)
}
/** True when this user bypasses the paid lock: owner AND their
    free-creation toggle is on. Read failure defaults to free for
    the owner (never locks the owner out by accident). */
export async function ownerCreatesFree(userId: number | undefined): Promise<boolean> {
  if (typeof userId !== 'number' || !isAdminUserId(userId)) return false
  try { return ownerFreeCreationFor(await loadAdminSettings(), userId) } catch { return true }
}
async function updateOwnerFreeCreation(userId: number, free: boolean): Promise<AdminSettings> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('Blob storage is not configured yet.')
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const read = await readAdminBlob(ADMIN_SETTINGS_BLOB)
    if (read.status === 'error' || read.status === 'unconfigured') {
      throw new Error('Admin storage could not be read — nothing was changed. Try again.')
    }
    const settings = normalizeAdminSettings(read.status === 'ok' ? read.value : null)
    settings.ownerFreeCreation[String(userId)] = free
    try {
      await blobPut(adminBlobPath(ADMIN_SETTINGS_BLOB), JSON.stringify(settings, null, 2), {
        access: 'public', contentType: 'application/json', addRandomSuffix: false,
        allowOverwrite: true, cacheControlMaxAge: 0,
        ...(read.status === 'ok' && read.etag ? { ifMatch: read.etag } : {}),
        abortSignal: AbortSignal.timeout(8000),
      })
      return settings
    } catch (error) { lastError = error }
  }
  throw lastError instanceof Error ? lastError : new Error('Admin storage could not be reached.')
}



/* ---------- Paid lock + Stars checkout (v8.14.0) ----------
   Preview stays free (watermarked for paid presets until paid);
   creation (export) is per-creation paid: the invoice order is
   bound to the hash of the exact params, and export re-verifies
   a signed unlock token AND the paid order record server-side.
   The dev key has no Telegram user, so it cannot unlock paid
   presets; the owner admin creates free. Pricing read failure
   with Blob configured fails closed on export. */
export function canonicalCreationParams(body: PresetParams): Record<string, unknown> {
  return {
    presetId: body.presetId, text: body.text ?? '', secondaryText: body.secondaryText ?? '',
    content: body.content ?? '', logoSvg: body.logoSvg ?? '', fontId: body.fontId ?? '',
    uploadedFontBase64: body.uploadedFontBase64 ?? '', accent: body.accent ?? '',
    mode: body.mode ?? '', gentleMotion: Boolean(body.gentleMotion), style: body.style ?? {},
    shirtContent: body.shirtContent ?? '', shirtText: body.shirtText ?? '',
    shirtLogoSvg: body.shirtLogoSvg ?? '', shirtStyle: body.shirtStyle ?? {},
    // Both-content fields bind into the hash only when present, so
    // single-content designs keep their exact legacy hash (in-flight
    // paid orders/unlock tokens stay valid).
    ...(body.includeText !== undefined ? { includeText: Boolean(body.includeText) } : {}),
    ...(body.includeLogo !== undefined ? { includeLogo: Boolean(body.includeLogo) } : {}),
    ...(body.textStyle !== undefined ? { textStyle: body.textStyle } : {}),
    ...(body.logoStyle !== undefined ? { logoStyle: body.logoStyle } : {}),
  }
}
export const creationHashFor = (body: PresetParams) => creationHash(canonicalCreationParams(body))

/** Server mirror of the editor default gate: style-only tweaks on
    empty content build the exact original, so pay-create/export of
    a default-equivalent design is refused (already-paid orders are
    honoured by the caller). Content, a restyled non-empty default,
    artwork accent, mode/motion all count as real customisation. */
export function isDefaultDesign(preset: PresetDef, body: PresetParams): boolean {
  const norm = (v: string) => v.split('\n').map(l => l.trim()).filter(Boolean).join('\n')
  const wordsSet = (v: string, d: string) => norm(v) !== '' && norm(v) !== norm(d)
  if (wordsSet(body.text ?? '', preset.defaultText)) return false
  if (wordsSet(body.secondaryText ?? '', preset.secondary?.defaultText ?? '')) return false
  if ((body.logoSvg ?? '').trim()) return false
  if (body.shirtContent === 'text' && (body.shirtText ?? '').trim()) return false
  if (body.shirtContent === 'logo' && (body.shirtLogoSvg ?? '').trim()) return false
  if (body.mode === 'push' || body.gentleMotion) return false
  if (!preset.hideAccent && body.accent
    && body.accent.toLowerCase() !== preset.defaultAccent.toLowerCase()) return false
  // Non-empty default lettering restyled by font/colour/placement
  // is a real change; empty-default style tweaks change nothing.
  if (norm(preset.defaultText) !== '' || norm(preset.secondary?.defaultText ?? '') !== '') {
    const st = body.style ?? {}
    if (body.uploadedFontBase64) return false
    if (body.fontId && body.fontId !== (preset.defaultFontId ?? 'baloo-2')) return false
    if (st.colour && st.colour.toLowerCase() !== preset.defaultColour.toLowerCase()) return false
    if (st.gradient || st.outline) return false
    if ((st.size ?? 100) !== 100 || (st.dx ?? 0) !== 0 || (st.dy ?? 0) !== 0 || (st.rotation ?? 0) !== 0) return false
  }
  return true
}

let pricingReliable = true
async function loadPricing(): Promise<Map<string, PresetPricing>> {
  const read = await readAdminBlob(PRESET_OVERRIDES_BLOB)
  if (read.status === 'error' && !overridesCache) {
    pricingReliable = false
    return new Map(mergedPresetPricing({}).map(item => [item.id, item]))
  }
  pricingReliable = true
  const overrides = read.status === 'error'
    ? (overridesCache?.value ?? {})
    : normalizePresetOverrides(read.status === 'ok' ? read.value : null)
  if (read.status !== 'error') {
    overridesCache = { expires: Date.now() + OVERRIDES_CACHE_MS, value: overrides }
  }
  return new Map(mergedPresetPricing(overrides).map(item => [item.id, item]))
}

/** Diagonal preview watermark so the free preview document cannot
    be lifted as a clean creation. Removed once paid / for owner. */
export function addPreviewWatermark(doc: Record<string, unknown>): Record<string, unknown> {
  const layers = Array.isArray(doc.layers) ? doc.layers as Array<Record<string, unknown>> : []
  const maxInd = layers.reduce((m, l) => Math.max(m, Number(l.ind) || 0), 0)
  // v8.14.1: subtle protection only — thin diagonal lines, no big
  // star blockages over the artwork (user feedback).
  const bars = [-80, 80, 240, 400].map(y =>
    poly([[-80, y + 70], [592, y - 70], [592, y - 58], [-80, y + 82]]))
  const layer = {
    ddd: 0, ind: maxInd + 1, ty: 4, nm: 'StickerForge preview', sr: 1,
    ks: ks({ a: [256, 256], p: [256, 256], o: 100 }),
    ao: 0,
    shapes: [
      grp(bars, { fill: '#ffffff', fillOpacity: 0.10 }),
      grp(bars, { fill: '#000000', fillOpacity: 0.07, trSpec: { p: [0, 12] } }),
    ],
    ip: 0, op: Number(doc.op) || 180, st: 0, bm: 0,
  }
  return { ...doc, layers: [layer, ...layers] }
}

export async function paidUnlockOrder(
  body: PresetParams, user: ValidatedInitData | null, presetId: string,
): Promise<PaymentOrder | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!token || !user) return null
  const claims = verifyUnlockToken(body.unlockToken, token)
  if (!claims || claims.uid !== user.user.id || claims.pid !== presetId
    || claims.hash !== creationHashFor(body)) return null
  const order = await loadOrder(claims.oid, token).catch(() => null)
  return order && order.status === 'paid' && order.userId === user.user.id
    && order.presetId === presetId && order.creationHash === claims.hash
    ? order : null
}

export async function paidUnlockValid(
  body: PresetParams, user: ValidatedInitData | null, presetId: string,
): Promise<boolean> {
  return Boolean(await paidUnlockOrder(body, user, presetId))
}

/** Inventory regeneration entitlement (v8.14.17): a stored recipe
    may rebuild a paid creation only for the buyer of that exact
    design — paid order, same user, same preset, same creation
    hash, and the creation was actually exported once (a paid but
    never-created order belongs to the editor unlock flow, and a
    refunded order buys nothing). Recipe alone unlocks nothing. */
export function inventoryEntitled(
  order: PaymentOrder | null, userId: number | undefined,
  presetId: string, hash: string,
): boolean {
  return Boolean(order && userId && order.status === 'paid'
    && order.userId === userId && order.presetId === presetId
    && order.creationHash === hash && order.exportedAt)
}

/* One payment = one creation (v8.14.2). Before this, pay-status
   re-issued an unlock token forever, so one payment re-exported
   the same design indefinitely. Now the first successful export
   stamps exportedAt; re-export / token re-issue are allowed only
   inside a 15-minute grace window (lost response, Send retry),
   then the creation is consumed and a new payment is required.
   Sending the already-made file to chat stays allowed with the
   token the editor holds (paidUnlockValid, no grace check). */
export const PAID_EXPORT_GRACE_MS = 15 * 60 * 1000
export function paidExportGraceExpired(
  order: Pick<PaymentOrder, 'exportedAt'>, now = Date.now(),
): boolean {
  if (!order.exportedAt) return false
  const exported = Date.parse(order.exportedAt)
  return Number.isFinite(exported) && now - exported > PAID_EXPORT_GRACE_MS
}

export const PAYMENT_PAGE_SIZE = 20
export function statsFromOrders(
  orders: PaymentOrder[], page = 1, pageSize = PAYMENT_PAGE_SIZE,
): AdminPaymentStats & {
  recentPayments: Array<{ orderId: string; presetId: string; presetName: string; stars: number; username?: string; createdAt: string; status: string; chargeId?: string }>
} {
  const paid = orders.filter(o => o.status === 'paid')
  const unlocksByPreset: Record<string, number> = {}
  for (const order of paid) unlocksByPreset[order.presetId] = (unlocksByPreset[order.presetId] ?? 0) + 1
  const history = [...orders]
    .filter(o => o.status !== 'pending')
    .sort((a, b) => String(b.paidAt ?? b.createdAt).localeCompare(String(a.paidAt ?? a.createdAt)))
  const safePageSize = Math.min(50, Math.max(1, Math.floor(pageSize) || PAYMENT_PAGE_SIZE))
  const totalPages = Math.max(1, Math.ceil(history.length / safePageSize))
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(page) || 1))
  const recent = history
    .slice((safePage - 1) * safePageSize, safePage * safePageSize)
    .map(o => ({
      orderId: o.id, presetId: o.presetId, presetName: o.presetName, stars: o.stars,
      username: o.username, createdAt: o.paidAt ?? o.createdAt, status: o.status,
      chargeId: o.chargeId,
    }))
  return {
    sales: paid.length,
    totalStars: paid.reduce((sum, o) => sum + o.stars, 0),
    unlocks: paid.length,
    unlocksByPreset,
    recentPayments: recent,
    totalTransactions: history.length,
    paymentPage: safePage,
    paymentPageSize: safePageSize,
    paymentTotalPages: totalPages,
  }
}

/** Card previews only need geometry/animation — strip names and editor
    metadata to shrink the payload phones must download + parse.
    EXCEPTION: stroke dash entries ({n:'d'|'g'|'o', nm:'dash'|'gap'|
    'offset', v}) must keep `nm`. lottie-web's expression interface
    does Object.defineProperty(dashOb, entry.nm, …); with nm stripped
    that throws during load and the whole canvas stays blank — this
    blanked the Duck Tag card (its "bl" layer has a dashed stroke)
    while the other 15 presets rendered. Verified headless: original
    doc 64,945 opaque px at the settled frame, nm-stripped 0,
    dash-nm-preserved 64,945. */
export function stripCardDoc(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripCardDoc)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const isDashEntry = (record.n === 'd' || record.n === 'g' || record.n === 'o') && 'v' in record
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(record)) {
      if (k === 'mn' || k === 'meta' || k === 'ddd') continue
      if (k === 'nm' && !isDashEntry) continue
      out[k] = stripCardDoc(v)
    }
    return out
  }
  return value
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' })
  let body: PresetParams & { action?: string; paid?: unknown; priceStars?: unknown }
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as typeof body
  } catch {
    return res.status(400).json({ error: 'Invalid request.' })
  }
  // Admin actions check identity themselves and answer 403 for
  // everyone else (including dev-key and unauthenticated calls).
  if (body?.action === 'admin-get' || body?.action === 'admin-update' || body?.action === 'admin-refund' || body?.action === 'admin-owner-free') {
    const admin = requireAdmin(req, res)
    if (!admin) return
    try {
      if (body.action === 'admin-refund') {
        const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
        const orderId = String((body as { orderId?: unknown }).orderId || '')
        // Manual refund (v8.14.2): by Telegram transaction/charge id.
        // The order is looked up by charge id in the ledger; a charge
        // with no local order can still be refunded when the owner
        // also supplies the buyer's Telegram user id (refundStarPayment
        // requires both).
        const chargeId = String((body as { chargeId?: unknown }).chargeId || '').trim()
        const manualUserId = Number((body as { userId?: unknown }).userId)
        if (!token || !process.env.BLOB_READ_WRITE_TOKEN) {
          return res.status(503).json({ error: 'Payments are not configured yet.' })
        }
        let order = orderId ? await loadOrder(orderId, token).catch(() => null) : null
        if (!order && chargeId) {
          if (chargeId.length < 4 || chargeId.length > 256) {
            return res.status(400).json({ error: 'That transaction id does not look right.' })
          }
          const orders = await listOrders().catch(() => [] as PaymentOrder[])
          order = orders.find(o => o.chargeId === chargeId) ?? null
          if (!order) {
            if (!Number.isSafeInteger(manualUserId) || manualUserId <= 0) {
              return res.status(404).json({
                error: 'No StickerForge order has that transaction id. Add the buyer Telegram user id to refund it directly.',
              })
            }
            await callTelegramBotApi(token, 'refundStarPayment', {
              user_id: manualUserId, telegram_payment_charge_id: chargeId,
            })
            // Notify the buyer's chat; a failed notice never undoes
            // a completed refund.
            await callTelegramBotApi(token, 'sendMessage',
              buildRefundReply({ userId: manualUserId, chargeId })).catch(() => undefined)
            return res.status(200).json({ ok: true, manual: true })
          }
        }
        if (!order || order.status !== 'paid' || !order.chargeId) {
          return res.status(404).json({ error: 'That paid order was not found.' })
        }
        await callTelegramBotApi(token, 'refundStarPayment', {
          user_id: order.userId, telegram_payment_charge_id: order.chargeId,
        })
        const refunded = { ...order, status: 'refunded' as const, refundedAt: new Date().toISOString() }
        await saveOrder(refunded, token)
        await callTelegramBotApi(token, 'sendMessage', buildRefundReply({
          userId: order.userId, presetName: order.presetName,
          stars: order.stars, chargeId: order.chargeId,
        })).catch(() => undefined)
        return res.status(200).json({ ok: true, order: { id: refunded.id, status: refunded.status } })
      }
      if (body.action === 'admin-owner-free') {
        const free = (body as { free?: unknown }).free
        if (typeof free !== 'boolean') return res.status(400).json({ error: 'Set free on or off.' })
        const settings = await updateOwnerFreeCreation(admin.user.id, free)
        return res.status(200).json({ ok: true, ownerFreeCreation: ownerFreeCreationFor(settings, admin.user.id) })
      }
      if (body.action === 'admin-get') {
        const [overrides, statsRaw, orders, settings] = await Promise.all([
          loadPresetOverrides(true),
          readBlobJson(PAYMENT_STATS_BLOB),
          process.env.BLOB_READ_WRITE_TOKEN
            ? listOrders().catch(() => [] as PaymentOrder[]) : Promise.resolve([] as PaymentOrder[]),
          loadAdminSettings(),
        ])
        const pricing = new Map(mergedPresetPricing(overrides).map(item => [item.id, item]))
        return res.status(200).json({
          presets: PRESETS.map(preset => ({
            id: preset.id, name: preset.name, category: preset.category,
            paid: pricing.get(preset.id)!.paid,
            priceStars: pricing.get(preset.id)!.priceStars,
          })),
          // Append-only order records are the ledger; legacy stats
          // file only fills in before the first real order exists.
          stats: orders.length
            ? statsFromOrders(orders, Number((body as { paymentPage?: unknown }).paymentPage) || 1)
            : normalizePaymentStats(statsRaw),
          ownerFreeCreation: ownerFreeCreationFor(settings, admin.user.id),
        })
      }
      const preset = PRESETS.find(item => item.id === body.presetId)
      if (!preset) return res.status(404).json({ error: 'Unknown preset.' })
      const priceStars = validPrice(body.priceStars)
      if (typeof body.paid !== 'boolean' || priceStars === null) {
        return res.status(400).json({ error: 'Set paid on/off and a Stars price from 1 to 100000.' })
      }
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(503).json({ error: 'Blob storage is not configured yet.' })
      }
      const overrides = await updatePresetOverride(preset.id, { paid: body.paid, priceStars })
      const presets = mergedPresetPricing(overrides)
      return res.status(200).json({
        preset: presets.find(item => item.id === preset.id),
        presets,
      })
    } catch (error) {
      return res.status(503).json({
        error: error instanceof Error ? error.message : 'Admin storage could not be reached.',
      })
    }
  }
  if (!isAuthed(req)) return res.status(401).json({ error: 'Open StickerForge inside Telegram.' })
  try {
    const user = authenticatedUser(req)
    const isOwner = Boolean(user && isAdminUserId(user.user.id))
    const ownerFree = isOwner ? await ownerCreatesFree(user!.user.id) : false
    if (body?.action === 'catalog') {
      return res.status(200).json({
        presets: [...(await loadPricing()).values()],
        isAdmin: isOwner,
        ownerFreeCreation: ownerFree,
      })
    }
    if (!body || typeof body.presetId !== 'string') return res.status(400).json({ error: 'Missing preset.' })
    const preset = PRESETS.find(p => p.id === body.presetId)
    if (!preset) return res.status(404).json({ error: 'Unknown preset.' })
    const pricing = (await loadPricing()).get(preset.id)!
    const locked = pricing.paid && !ownerFree

    if (body.action === 'pay-create') {
      if (!locked) return res.status(400).json({ error: 'This preset is free to create.' })
      if (isDefaultDesign(preset, body)) {
        return res.status(400).json({ error: 'Customise the design first — the untouched default cannot be bought.' })
      }
      const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
      if (!user) return res.status(401).json({ error: 'Open StickerForge inside Telegram to pay with Stars.' })
      if (!token || !process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(503).json({ error: 'Stars payments are not configured yet.' })
      }
      const order: PaymentOrder = {
        id: newOrderId(), userId: user.user.id, username: user.user.username,
        presetId: preset.id, presetName: preset.name, stars: pricing.priceStars,
        creationHash: creationHashFor(body), status: 'pending',
        createdAt: new Date().toISOString(),
      }
      await saveOrder(order, token)
      const invoiceLink = await callTelegramBotApi<string>(token, 'createInvoiceLink', starsInvoiceParams(order))
      return res.status(200).json({ orderId: order.id, invoiceLink, stars: order.stars })
    }
    if (body.action === 'pay-status') {
      const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
      const orderId = String((body as { orderId?: unknown }).orderId || '')
      if (!user || !token) return res.status(401).json({ error: 'Open StickerForge inside Telegram.' })
      const order = await loadOrder(orderId, token).catch(() => null)
      if (!order || order.userId !== user.user.id) return res.status(404).json({ error: 'Order not found.' })
      // No token re-issue after the creation was exported and the
      // grace window passed — one payment, one creation.
      const consumed = order.status === 'paid' && paidExportGraceExpired(order)
      return res.status(200).json({
        status: order.status,
        consumed,
        ...(order.status === 'paid' && !consumed
          ? { unlockToken: unlockTokenForOrder(order, token) } : {}),
      })
    }

    if (body.action === 'card') {
      const doc = preset.id === 'peach-waistband' || preset.id === 'identity-card'
        ? await buildPresetFromParams({ presetId: preset.id, preview: true })
        : AS_IS_PREVIEW.has(preset.id)
        ? buildPreset(preset, [], { accent: preset.defaultAccent })
        : buildPreset(preset, placeholderSlot(preset, preset.defaultColour), { accent: preset.defaultAccent })
      return res.status(200).json({ doc: stripCardDoc(locked ? addPreviewWatermark(doc) : doc) })
    }
    if (body.action === 'inventory-export') {
      // Regenerate a creation the user already made (recipe in
      // CloudStorage Inventory). Free presets rebuild freely; paid
      // ones only for the verified buyer of this exact design.
      if (process.env.BLOB_READ_WRITE_TOKEN && !pricingReliable) {
        return res.status(503).json({ error: 'Pricing could not be verified — try again in a moment.' })
      }
      let entitled = false
      if (locked) {
        const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
        const orderId = String((body as { orderId?: unknown }).orderId || '')
        const order = token && orderId
          ? await loadOrder(orderId, token).catch(() => null) : null
        entitled = inventoryEntitled(order, user?.user.id, preset.id, creationHashFor(body))
        if (!entitled) {
          return res.status(402).json({
            error: 'This paid creation can only be remade by the account that bought it.',
            paid: true, priceStars: pricing.priceStars,
          })
        }
      }
      if (!entitled && isDefaultDesign(preset, body)) {
        return res.status(400).json({ error: 'Customise the design first — the untouched default cannot be created.' })
      }
      const doc = await buildPresetFromParams({ ...body, preview: false })
      validateGeneralTelegramTgs(doc)
      const tgs = gzipSync(Buffer.from(JSON.stringify(doc)))
      if (tgs.byteLength > 64 * 1024) {
        return res.status(422).json({ error: 'This design is over Telegram\'s 64 KB TGS limit.' })
      }
      return res.status(200).json({ doc, tgsBase64: tgs.toString('base64'), tgsBytes: tgs.byteLength })
    }
    if (body.action === 'export') {
      if (process.env.BLOB_READ_WRITE_TOKEN && !pricingReliable) {
        return res.status(503).json({ error: 'Pricing could not be verified — try again in a moment.' })
      }
      let paidOrder: PaymentOrder | null = null
      if (locked) {
        paidOrder = await paidUnlockOrder(body, user, preset.id)
        if (!paidOrder) {
          return res.status(402).json({
            error: `This is a paid preset. Pay ${pricing.priceStars} Stars for this creation to unlock Make, Send and Download.`,
            paid: true, priceStars: pricing.priceStars,
          })
        }
        if (paidExportGraceExpired(paidOrder)) {
          return res.status(402).json({
            error: 'This payment already created its sticker. A new creation needs a new payment.',
            paid: true, priceStars: pricing.priceStars, consumed: true,
          })
        }
      }
      if (!paidOrder && isDefaultDesign(preset, body)) {
        return res.status(400).json({ error: 'Customise the design first — the untouched default cannot be created.' })
      }
      const doc = await buildPresetFromParams({ ...body, preview: false })
      validateGeneralTelegramTgs(doc)
      const tgs = gzipSync(Buffer.from(JSON.stringify(doc)))
      if (tgs.byteLength > 64 * 1024) {
        return res.status(422).json({
          error: `This design is ${Math.ceil(tgs.byteLength / 1024)} KB, over Telegram's 64 KB TGS limit. Shorten the text or use a simpler logo.`,
        })
      }
      if (paidOrder && !paidOrder.exportedAt) {
        const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
        if (token) {
          await saveOrder(
            { ...paidOrder, exportedAt: new Date().toISOString() }, token,
          ).catch(() => undefined)
        }
      }
      return res.status(200).json({ doc, tgsBase64: tgs.toString('base64'), tgsBytes: tgs.byteLength })
    }
    // Preview: free with branding, watermarked while a paid preset
    // is unpaid so the preview document is not a clean creation.
    const doc = await buildPresetFromParams({ ...body, preview: true })
    const clean = !locked || (await paidUnlockValid(body, user, preset.id))
    return res.status(200).json({ doc: clean ? doc : addPreviewWatermark(doc), paid: pricing.paid, priceStars: pricing.priceStars, locked: locked && !clean })
  } catch (error) {
    return res.status(422).json({ error: error instanceof Error ? error.message : 'Preset could not be built.' })
  }
}

/** For /api/bot?action=send: is this preset currently paid-locked
    for a non-owner? Pricing read failure fails closed. */
export async function presetPaidLocked(presetId: string): Promise<boolean> {
  const pricing = (await loadPricing()).get(presetId)
  if (!pricing) return true
  if (process.env.BLOB_READ_WRITE_TOKEN && !pricingReliable) return true
  return pricing.paid
}

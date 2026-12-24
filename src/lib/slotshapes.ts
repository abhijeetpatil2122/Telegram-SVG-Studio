/* Slot content builders: turn typed text (real glyph outlines via
   opentype.js) or a traced logo SVG into Lottie shape groups fitted
   into a preset's slot area. */
import { parse as parseFont, type Font, type PathCommand } from 'opentype.js'
import type { Pt, ShapePath, SlotGroup } from './presets'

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

const r2 = (n: number) => Math.round(n * 100) / 100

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

export async function parseUploadedFont(file: File): Promise<{ font: Font; name: string }> {
  if (file.size > 8 * 1024 * 1024) throw new Error('That font file is over 8 MB.')
  const font = parseFont(await file.arrayBuffer())
  const name = font.names?.fontFamily?.en || font.names?.fullName?.en || file.name.replace(/\.[^.]+$/, '')
  return { font, name }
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
  groups: Array<{ shapes: ShapePath[]; fill?: string; fillOpacity?: number }>,
  slot: SlotArea,
  style: SlotStyle,
  paintSlot: boolean,
): SlotGroup[] {
  const all = groups.flatMap(g => g.shapes)
  if (!all.length) return []
  const b = boundsOf(all)
  const bw = Math.max(1, b.maxX - b.minX), bh = Math.max(1, b.maxY - b.minY)
  const scale = Math.min(slot.w / bw, slot.h / bh) * (style.size / 100)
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
    const base: SlotGroup = { paths, fillRule: 2 }
    if (paintSlot) {
      if (style.gradient) {
        base.gradient = {
          from: style.colour, to: style.gradientTo,
          start: [slot.cx, slot.cy - slot.h / 2], end: [slot.cx, slot.cy + slot.h / 2],
        }
      } else base.fill = style.colour
      if (style.outline) { base.stroke = style.outlineColour; base.strokeWidth = style.outlineWidth }
    } else {
      base.fill = group.fill || style.colour
      base.fillOpacity = group.fillOpacity
      if (style.outline) { base.stroke = style.outlineColour; base.strokeWidth = style.outlineWidth }
    }
    return base
  })
}

export function textToSlotGroups(
  text: string, font: Font, slot: SlotArea, style: SlotStyle, multiline: boolean,
): SlotGroup[] {
  const lines = (multiline ? text.split('\n') : [text.replace(/\n/g, ' ')])
    .map(l => l.trim()).filter(Boolean).slice(0, 4)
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

export function svgToSlotGroups(svg: string, slot: SlotArea, style: SlotStyle): SlotGroup[] {
  const groups: Array<{ shapes: ShapePath[]; fill?: string; fillOpacity?: number }> = []
  const pathRe = /<path\b([^>]*)>/gi
  let match: RegExpExecArray | null
  while ((match = pathRe.exec(svg))) {
    const attrs = match[1]
    const d = attrs.match(/\bd=["']([^"']+)["']/)?.[1]
    if (!d) continue
    const fill = attrs.match(/\bfill=["']([^"']+)["']/)?.[1]
    const opacity = Number(attrs.match(/\bfill-opacity=["']([\d.]+)["']/)?.[1] ?? 1)
    const shapes = parseSvgPathData(d)
    if (shapes.length) {
      groups.push({
        shapes,
        fill: fill && fill !== 'none' && /^#/.test(fill) ? fill : undefined,
        fillOpacity: Number.isFinite(opacity) ? opacity : 1,
      })
    }
    if (groups.length > 220) break
  }
  if (!groups.length) throw new Error('No vector paths were found in that SVG/logo.')
  // Lottie groups render front-to-back; SVG paints back-to-front.
  return fitShapesToSlot(groups.reverse(), slot, style, false)
}

/* ---------- TGS packing ---------- */
export async function gzipTgs(document: Record<string, unknown>): Promise<Blob> {
  const json = JSON.stringify(document)
  if (typeof CompressionStream === 'undefined') {
    throw new Error('This WebView cannot gzip TGS files. Update Telegram and try again.')
  }
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
  const blob = await new Response(stream).blob()
  if (blob.size > 64 * 1024) {
    throw new Error(`This design is ${Math.ceil(blob.size / 1024)} KB, over Telegram's 64 KB TGS limit. Shorten the text or use a simpler logo.`)
  }
  return new Blob([blob], { type: 'application/x-tgsticker' })
}

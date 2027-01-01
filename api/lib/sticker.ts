import { gunzipSync, gzipSync } from 'node:zlib'

type Point = [number, number]
type ShapePath = { v: Point[]; i: Point[]; o: Point[]; c: boolean }
export type MotionPreset = 'still' | 'bounce' | 'pulse' | 'wiggle' | 'float' | 'pop' | 'spin'
export type TgsOptions = {
  removeBackground?: boolean
  padding?: number
  motion?: MotionPreset
}
type GradientStop = { offset: number; color: string; opacity: number }
type GradientPaint = {
  id: string
  type: 'linear' | 'radial'
  units: 'objectBoundingBox' | 'userSpaceOnUse'
  x1: number; y1: number; x2: number; y2: number
  cx: number; cy: number; r: number
  transform?: string
  stops: GradientStop[]
}
type VectorPath = {
  d: string
  fill: string | null
  fillOpacity: number
  fillRule: 1 | 2
  stroke: string | null
  strokeOpacity: number
  strokeWidth: number
  strokeLinecap: number
  strokeLinejoin: number
  strokeMiterlimit: number
  strokeDasharray: number[]
  gradient?: GradientPaint
}

const zero = (): Point => [0, 0]
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const reflect = (control: Point, around: Point): Point => [2 * around[0] - control[0], 2 * around[1] - control[1]]

function arcCubics(start: Point, rx0: number, ry0: number, rotation: number, large: number, sweep: number, end: Point): Array<[Point, Point, Point]> {
  let rx = Math.abs(rx0), ry = Math.abs(ry0)
  if (!rx || !ry || (start[0] === end[0] && start[1] === end[1])) return [[start, end, end]]
  const phi = rotation * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi)
  const dx = (start[0] - end[0]) / 2, dy = (start[1] - end[1]) / 2
  const xp = cos * dx + sin * dy, yp = -sin * dx + cos * dy
  const lambda = xp * xp / (rx * rx) + yp * yp / (ry * ry)
  if (lambda > 1) { const scale = Math.sqrt(lambda); rx *= scale; ry *= scale }
  const numerator = Math.max(0, rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp)
  const denominator = rx * rx * yp * yp + ry * ry * xp * xp
  const factor = (large === sweep ? -1 : 1) * (denominator ? Math.sqrt(numerator / denominator) : 0)
  const cxp = factor * rx * yp / ry, cyp = factor * -ry * xp / rx
  const cx = cos * cxp - sin * cyp + (start[0] + end[0]) / 2
  const cy = sin * cxp + cos * cyp + (start[1] + end[1]) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
  const ux = (xp - cxp) / rx, uy = (yp - cyp) / ry
  const vx = (-xp - cxp) / rx, vy = (-yp - cyp) / ry
  let theta = angle(1, 0, ux, uy)
  let delta = angle(ux, uy, vx, vy)
  if (!sweep && delta > 0) delta -= Math.PI * 2
  if (sweep && delta < 0) delta += Math.PI * 2
  const count = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)))
  const step = delta / count
  const pointAt = (t: number): Point => [cx + rx * cos * Math.cos(t) - ry * sin * Math.sin(t), cy + rx * sin * Math.cos(t) + ry * cos * Math.sin(t)]
  const derivativeAt = (t: number): Point => [-rx * cos * Math.sin(t) - ry * sin * Math.cos(t), -rx * sin * Math.sin(t) + ry * cos * Math.cos(t)]
  const curves: Array<[Point, Point, Point]> = []
  for (let n = 0; n < count; n++) {
    const next = theta + step
    const alpha = 4 / 3 * Math.tan((next - theta) / 4)
    const p0 = n === 0 ? start : pointAt(theta)
    const p3 = n === count - 1 ? end : pointAt(next)
    const p1 = add(p0, derivativeAt(theta).map(v => v * alpha) as Point)
    const p2 = sub(p3, derivativeAt(next).map(v => v * alpha) as Point)
    curves.push([p1, p2, p3])
    theta = next
  }
  return curves
}

function parsePath(d: string): ShapePath[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) || []
  const output: ShapePath[] = []
  let path: ShapePath = { v: [], i: [], o: [], c: false }
  let x = 0, y = 0, sx = 0, sy = 0
  let command = '', previous = ''
  let cubicControl: Point | null = null, quadraticControl: Point | null = null
  let index = 0

  const isCommand = () => index < tokens.length && /^[a-z]$/i.test(tokens[index])
  const has = (count: number) => index + count <= tokens.length && !tokens.slice(index, index + count).some(t => /^[a-z]$/i.test(t))
  const num = () => {
    const value = Number(tokens[index++])
    if (!Number.isFinite(value)) throw new Error('The SVG contains invalid path coordinates.')
    return value
  }
  const readPoint = (relative: boolean): Point => {
    const px = num(), py = num()
    return relative ? [x + px, y + py] : [px, py]
  }
  const flush = (closed = false) => {
    if (closed && path.v.length > 1 && Math.hypot(path.v[0][0] - path.v[path.v.length - 1][0], path.v[0][1] - path.v[path.v.length - 1][1]) < 0.0001) {
      const last = path.v.length - 1
      path.i[0] = path.i[last]
      path.v.pop(); path.i.pop(); path.o.pop()
    }
    path.c = closed
    if (path.v.length >= 2) output.push(path)
    path = { v: [], i: [], o: [], c: false }
  }
  const moveTo = (p: Point) => { path.v.push(p); path.i.push(zero()); path.o.push(zero()) }
  const lineTo = (p: Point) => { moveTo(p); x = p[0]; y = p[1] }
  const cubicTo = (c1: Point, c2: Point, end: Point) => {
    if (!path.v.length) moveTo([x, y])
    path.o[path.o.length - 1] = sub(c1, [x, y])
    path.v.push(end); path.i.push(sub(c2, end)); path.o.push(zero())
    x = end[0]; y = end[1]
  }

  while (index < tokens.length) {
    if (isCommand()) {
      command = tokens[index++]
      if (command.toLowerCase() === 'z') {
        x = sx; y = sy; flush(true)
        previous = command; cubicControl = quadraticControl = null; command = ''
        continue
      }
    }
    if (!command) throw new Error('The SVG path data is incomplete.')
    const lower = command.toLowerCase(), relative = command === lower
    const before: Point = [x, y]
    switch (lower) {
      case 'm': {
        if (!has(2)) throw new Error('The SVG contains an incomplete move command.')
        const p = readPoint(relative)
        if (path.v.length) flush(false)
        x = p[0]; y = p[1]; sx = x; sy = y; moveTo(p)
        command = relative ? 'l' : 'L'
        cubicControl = quadraticControl = null
        break
      }
      case 'l': {
        if (!has(2)) throw new Error('The SVG contains an incomplete line command.')
        lineTo(readPoint(relative)); cubicControl = quadraticControl = null
        break
      }
      case 'h': {
        if (!has(1)) throw new Error('The SVG contains an incomplete horizontal line command.')
        const nx = num(); lineTo([relative ? x + nx : nx, y]); cubicControl = quadraticControl = null
        break
      }
      case 'v': {
        if (!has(1)) throw new Error('The SVG contains an incomplete vertical line command.')
        const ny = num(); lineTo([x, relative ? y + ny : ny]); cubicControl = quadraticControl = null
        break
      }
      case 'c': {
        if (!has(6)) throw new Error('The SVG contains an incomplete cubic curve command.')
        const c1 = readPoint(relative), c2 = readPoint(relative), end = readPoint(relative)
        cubicTo(c1, c2, end); cubicControl = c2; quadraticControl = null
        break
      }
      case 's': {
        if (!has(4)) throw new Error('The SVG contains an incomplete smooth curve command.')
        const c1 = ['c', 's'].includes(previous.toLowerCase()) && cubicControl ? reflect(cubicControl, before) : before
        const c2 = readPoint(relative), end = readPoint(relative)
        cubicTo(c1, c2, end); cubicControl = c2; quadraticControl = null
        break
      }
      case 'q': {
        if (!has(4)) throw new Error('The SVG contains an incomplete quadratic curve command.')
        const q = readPoint(relative), end = readPoint(relative)
        cubicTo(add(before, [(q[0] - before[0]) * 2 / 3, (q[1] - before[1]) * 2 / 3]), add(end, [(q[0] - end[0]) * 2 / 3, (q[1] - end[1]) * 2 / 3]), end)
        quadraticControl = q; cubicControl = null
        break
      }
      case 't': {
        if (!has(2)) throw new Error('The SVG contains an incomplete smooth quadratic command.')
        const q: Point = ['q', 't'].includes(previous.toLowerCase()) && quadraticControl ? reflect(quadraticControl, before) : before
        const end = readPoint(relative)
        cubicTo(add(before, [(q[0] - before[0]) * 2 / 3, (q[1] - before[1]) * 2 / 3]), add(end, [(q[0] - end[0]) * 2 / 3, (q[1] - end[1]) * 2 / 3]), end)
        quadraticControl = q; cubicControl = null
        break
      }
      case 'a': {
        if (!has(7)) throw new Error('The SVG contains an incomplete elliptical arc command.')
        const rx = num(), ry = num(), rotation = num(), large = num(), sweep = num(), end = readPoint(relative)
        if (Math.hypot(end[0] - before[0], end[1] - before[1]) < 0.000001) { /* SVG arc to the current point is a no-op. */ }
        else if (rx === 0 || ry === 0) lineTo(end)
        else for (const [c1, c2, p] of arcCubics(before, rx, ry, rotation, large, sweep, end)) cubicTo(c1, c2, p)
        cubicControl = quadraticControl = null
        break
      }
      default: throw new Error('Unsupported SVG path command: ' + command + '.')
    }
    previous = command
  }
  if (path.v.length) flush(false)
  return output
}

function parseColor(color: string): number[] {
  const value = color.trim().toLowerCase()
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1]
  if (!hex) return [0, 0, 0, 1]
  const expanded = hex.length === 3 ? hex.split('').map(part => part + part).join('') : hex
  return [0, 2, 4].map(index => Number.parseInt(expanded.slice(index, index + 2), 16) / 255).concat(1)
}

function readSvgAttribute(attrs: string, name: string): string | undefined {
  // Require whitespace/start before the name so `opacity` does not match the
  // tail of `fill-opacity`/`stroke-opacity`, and `width` does not match
  // the tail of `stroke-width`.
  return attrs.match(new RegExp("(?:^|\\s)" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i"))?.[1]
}

function readStyleValue(style: string, name: string): string | undefined {
  return style.match(new RegExp("(?:^|;)\\s*" + name + "\\s*:\\s*([^;]+)", "i"))?.[1]?.trim()
}

function parseGradientStops(body: string): GradientStop[] {
  const stops: GradientStop[] = []
  for (const match of body.matchAll(/<stop\b([^>]*)\/?\s*>/gi)) {
    const attrs = match[1]
    const style = readSvgAttribute(attrs, 'style') || ''
    const offsetText = readSvgAttribute(attrs, 'offset') || '0'
    const offset = Math.max(0, Math.min(1, offsetText.trim().endsWith('%')
      ? Number.parseFloat(offsetText) / 100
      : Number.parseFloat(offsetText) || 0))
    const color = readSvgAttribute(attrs, 'stop-color') || readStyleValue(style, 'stop-color') || '#000000'
    const opacityText = readSvgAttribute(attrs, 'stop-opacity') || readStyleValue(style, 'stop-opacity') || '1'
    const opacity = Math.max(0, Math.min(1, opacityText.trim().endsWith('%')
      ? Number.parseFloat(opacityText) / 100
      : Number.parseFloat(opacityText) || 0))
    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim())) stops.push({ offset, color: color.trim(), opacity })
  }
  return stops.sort((a, b) => a.offset - b.offset)
}

function extractGradients(svg: string): Map<string, GradientPaint> {
  const gradients = new Map<string, GradientPaint>()
  const pattern = /<(linearGradient|radialGradient)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<(linearGradient|radialGradient)\b([^>]*)\/>/gi
  for (const match of svg.matchAll(pattern)) {
    const tag = (match[1] || match[4]).toLowerCase()
    const attrs = match[2] || match[5] || ''
    const id = readSvgAttribute(attrs, 'id')
    if (!id) continue
    const number = (name: string, fallback: number) => {
      const raw = readSvgAttribute(attrs, name)
      if (raw === undefined) return fallback
      const value = Number.parseFloat(raw)
      if (!Number.isFinite(value)) return fallback
      return raw.trim().endsWith('%') ? value / 100 : value
    }
    let stops = parseGradientStops(match[3] || '')
    if (stops.length < 2) continue
    // Lottie gradients only pad. Expand reflect/repeat spreads into extra
    // stops over a longer gradient vector so the grading still tiles.
    const spread = (readSvgAttribute(attrs, 'spreadMethod') || 'pad').toLowerCase()
    let periods = 1
    if (spread === 'reflect') {
      periods = 2
      const mirrored = [...stops].reverse().map(stop => ({ ...stop, offset: (2 - stop.offset) / 2 }))
      stops = [...stops.map(stop => ({ ...stop, offset: stop.offset / 2 })), ...mirrored]
    } else if (spread === 'repeat') {
      periods = 3
      stops = [0, 1, 2].flatMap(period =>
        stops.map(stop => ({ ...stop, offset: (period + stop.offset) / 3 })))
    }
    const x1 = number('x1', 0), y1 = number('y1', 0)
    // Focal point: Lottie has no focal offset, centre on it as the
    // closest approximation of the grading.
    const cx = number('fx', number('cx', 0.5))
    const cy = number('fy', number('cy', 0.5))
    gradients.set(id, {
      id,
      type: tag === 'lineargradient' ? 'linear' : 'radial',
      units: readSvgAttribute(attrs, 'gradientUnits') === 'userSpaceOnUse' ? 'userSpaceOnUse' : 'objectBoundingBox',
      x1, y1,
      x2: x1 + (number('x2', 1) - x1) * periods,
      y2: y1 + (number('y2', 0) - y1) * periods,
      cx, cy, r: Math.abs(number('r', 0.5)) * periods,
      transform: readSvgAttribute(attrs, 'gradientTransform'),
      stops,
    })
  }
  return gradients
}

function paintOpacity(value: string | undefined, fallback = 1): number {
  if (value === undefined) return fallback
  const text = value.trim()
  const parsed = Number.parseFloat(text)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(0, Math.min(1, text.endsWith('%') ? parsed / 100 : parsed))
}

function extractSvg(svg: string) {
  const root = svg.match(/<svg\b([^>]*)>/i)?.[1] || ''
  if (!root) throw new Error('The vectorizer output does not contain an SVG root element.')
  const viewBoxText = readSvgAttribute(root, 'viewBox')
  const viewBox = viewBoxText?.trim().split(/[ ,]+/).map(Number)
  const minX = Number(viewBox?.[0] ?? 0), minY = Number(viewBox?.[1] ?? 0)
  const width = Number(viewBox?.[2] ?? readSvgAttribute(root, 'width') ?? 512)
  const height = Number(viewBox?.[3] ?? readSvgAttribute(root, 'height') ?? 512)
  if (![minX, minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('The SVG canvas dimensions are invalid.')

  const gradients = extractGradients(svg)
  type PaintStyle = {
    fill: string; fillOpacity: number; fillRule: string; opacity: number
    stroke: string; strokeOpacity: number; strokeWidth: number
    strokeLinecap: string; strokeLinejoin: string; strokeMiterlimit: number; strokeDasharray: string
  }
  const rootStyle = readSvgAttribute(root, 'style') || ''
  const initial: PaintStyle = {
    fill: readSvgAttribute(root, 'fill') || readStyleValue(rootStyle, 'fill') || '#000000',
    fillOpacity: paintOpacity(readSvgAttribute(root, 'fill-opacity') || readStyleValue(rootStyle, 'fill-opacity')),
    fillRule: readSvgAttribute(root, 'fill-rule') || readStyleValue(rootStyle, 'fill-rule') || 'nonzero',
    opacity: paintOpacity(readSvgAttribute(root, 'opacity') || readStyleValue(rootStyle, 'opacity')),
    stroke: readSvgAttribute(root, 'stroke') || readStyleValue(rootStyle, 'stroke') || 'none',
    strokeOpacity: paintOpacity(readSvgAttribute(root, 'stroke-opacity') || readStyleValue(rootStyle, 'stroke-opacity')),
    strokeWidth: Number.parseFloat(readSvgAttribute(root, 'stroke-width') || readStyleValue(rootStyle, 'stroke-width') || '1') || 1,
    strokeLinecap: readSvgAttribute(root, 'stroke-linecap') || readStyleValue(rootStyle, 'stroke-linecap') || 'butt',
    strokeLinejoin: readSvgAttribute(root, 'stroke-linejoin') || readStyleValue(rootStyle, 'stroke-linejoin') || 'miter',
    strokeMiterlimit: Number.parseFloat(readSvgAttribute(root, 'stroke-miterlimit') || readStyleValue(rootStyle, 'stroke-miterlimit') || '4') || 4,
    strokeDasharray: readSvgAttribute(root, 'stroke-dasharray') || readStyleValue(rootStyle, 'stroke-dasharray') || 'none',
  }
  const stack: PaintStyle[] = [initial]
  const paths: VectorPath[] = []

  for (const token of svg.matchAll(/<\/g\s*>|<g\b[^>]*>|<path\b[^>]*>/gi)) {
    const tag = token[0]
    if (/^<\/g/i.test(tag)) {
      if (stack.length > 1) stack.pop()
      continue
    }
    const attrs = tag.replace(/^<\/?(?:g|path)\b/i, '').replace(/\/?>$/, '')
    const style = readSvgAttribute(attrs, 'style') || ''
    const parent = stack[stack.length - 1]
    const value = (name: string) => readStyleValue(style, name) || readSvgAttribute(attrs, name)
    const current: PaintStyle = {
      fill: value('fill') || parent.fill,
      fillOpacity: paintOpacity(value('fill-opacity'), parent.fillOpacity),
      fillRule: value('fill-rule') || parent.fillRule,
      opacity: parent.opacity * paintOpacity(value('opacity')),
      stroke: value('stroke') || parent.stroke,
      strokeOpacity: paintOpacity(value('stroke-opacity'), parent.strokeOpacity),
      strokeWidth: Number.parseFloat(value('stroke-width') || '') || parent.strokeWidth,
      strokeLinecap: value('stroke-linecap') || parent.strokeLinecap,
      strokeLinejoin: value('stroke-linejoin') || parent.strokeLinejoin,
      strokeMiterlimit: Number.parseFloat(value('stroke-miterlimit') || '') || parent.strokeMiterlimit,
      strokeDasharray: value('stroke-dasharray') || parent.strokeDasharray,
    }
    if (/^<g\b/i.test(tag)) {
      if (!/\/\s*>$/.test(tag)) stack.push(current)
      continue
    }

    const d = readSvgAttribute(attrs, 'd')
    if (!d) continue
    const gradientId = current.fill.trim().match(/^url\(\s*#([^)\s]+)\s*\)$/i)?.[1]
    const gradient = gradientId ? gradients.get(gradientId) : undefined
    if (gradientId && !gradient) throw new Error('The SVG references a missing gradient: #' + gradientId + '.')
    const fill = gradient || ['none', 'transparent'].includes(current.fill.trim().toLowerCase()) ? null : current.fill.trim()
    const stroke = ['none', 'transparent'].includes(current.stroke.trim().toLowerCase()) ? null : current.stroke.trim()
    if (fill && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(fill)) {
      throw new Error('Only solid hexadecimal SVG fills and supported gradients can be exported to TGS.')
    }
    if (stroke && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(stroke)) {
      throw new Error('Only solid hexadecimal SVG strokes can be exported to TGS.')
    }
    if (!fill && !gradient && !stroke) continue
    const dash = current.strokeDasharray.trim().toLowerCase() === 'none'
      ? []
      : current.strokeDasharray.split(/[\s,]+/).map(Number).filter(value => Number.isFinite(value) && value >= 0)
    paths.push({
      d,
      fill,
      fillOpacity: current.opacity * current.fillOpacity,
      fillRule: current.fillRule.trim().toLowerCase() === 'evenodd' ? 2 : 1,
      stroke,
      strokeOpacity: current.opacity * current.strokeOpacity,
      strokeWidth: Math.max(0, current.strokeWidth),
      strokeLinecap: current.strokeLinecap === 'round' ? 2 : current.strokeLinecap === 'square' ? 3 : 1,
      strokeLinejoin: current.strokeLinejoin === 'round' ? 2 : current.strokeLinejoin === 'bevel' ? 3 : 1,
      strokeMiterlimit: Math.max(1, current.strokeMiterlimit),
      strokeDasharray: dash,
      gradient,
    })
  }
  if (!paths.length) throw new Error('The SVG contains no filled or stroked path elements.')
  return { minX, minY, width, height, paths }
}

function isFullCanvasRectangle(shape: ShapePath, minX: number, minY: number, width: number, height: number): boolean {
  if (!shape.c || shape.v.length !== 4) return false
  const corners: Point[] = [
    [minX, minY],
    [minX + width, minY],
    [minX + width, minY + height],
    [minX, minY + height],
  ]
  const matches = new Set<number>()
  for (const point of shape.v) {
    const index = corners.findIndex(corner => Math.abs(point[0] - corner[0]) <= 1 && Math.abs(point[1] - corner[1]) <= 1)
    if (index < 0 || matches.has(index)) return false
    matches.add(index)
  }
  return matches.size === 4
}

/** True only when the supplied SVG path is exactly one closed full-canvas rectangle. */
export function isFullCanvasSvgPath(d: string, minX: number, minY: number, width: number, height: number): boolean {
  try {
    const shapes = parsePath(d)
    return shapes.length === 1 && isFullCanvasRectangle(shapes[0], minX, minY, width, height)
  } catch {
    return false
  }
}

function hasCurvedSegments(path: ShapePath): boolean {
  const nonZero = (point: Point) => Math.abs(point[0]) > 0.0001 || Math.abs(point[1]) > 0.0001
  return path.i.some(nonZero) || path.o.some(nonZero)
}

// Conservative Ramer–Douglas–Peucker reduction for straight-edged vector paths.
// The tolerance is measured after mapping to Telegram's 512px canvas, not in
// the source image's coordinate system.
function simplifyPolygon(path: ShapePath, tolerance: number): ShapePath {
  const count = path.v.length
  if (tolerance <= 0 || count <= 12 || hasCurvedSegments(path)) return path

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of path.v) {
    minX = Math.min(minX, x); minY = Math.min(minY, y)
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
  }
  const width = maxX - minX, height = maxY - minY

  // Keep little regions and narrow strokes intact. They often represent eyes,
  // highlights, whiskers, blush marks, or fine outlines.
  if (Math.min(width, height) < 4 || width * height < 36) return path

  const keep = new Uint8Array(count)
  keep[0] = 1
  keep[count - 1] = 1
  const stack: Array<[number, number]> = [[0, count - 1]]
  const threshold = tolerance * tolerance

  while (stack.length) {
    const [first, last] = stack.pop()!
    const a = path.v[first], b = path.v[last]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const lengthSquared = dx * dx + dy * dy
    let greatest = threshold
    let selected = -1

    for (let index = first + 1; index < last; index++) {
      const point = path.v[index]
      const projection = lengthSquared
        ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared))
        : 0
      const nearestX = a[0] + projection * dx
      const nearestY = a[1] + projection * dy
      const distance = (point[0] - nearestX) ** 2 + (point[1] - nearestY) ** 2
      if (distance > greatest) { greatest = distance; selected = index }
    }

    if (selected >= 0) {
      keep[selected] = 1
      stack.push([first, selected], [selected, last])
    }
  }

  const vertices = path.v.filter((_, index) => keep[index] === 1)
  if (vertices.length < 3 || vertices.length === count) return path
  const zeros = vertices.map(() => [0, 0] as Point)
  return { v: vertices, i: zeros, o: zeros, c: path.c }
}

type LottieGroup = {
  paths: ShapePath[]
  fill: string | null
  fillOpacity: number
  fillRule: 1 | 2
  stroke: string | null
  strokeOpacity: number
  strokeWidth: number
  strokeLinecap: number
  strokeLinejoin: number
  strokeMiterlimit: number
  strokeDasharray: number[]
  gradient?: {
    type: 'linear' | 'radial'
    start: Point
    end: Point
    stops: GradientStop[]
  }
}

function keyframes(frames: Array<[number, number[]]>): { a: 1; k: Array<Record<string, unknown>> } {
  return {
    a: 1,
    k: frames.map(([t, value], index) => {
      const next = frames[index + 1]
      return next
        ? { t, s: value, e: next[1], i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] } }
        : { t, s: value }
    }),
  }
}

function layerTransform(motion: MotionPreset) {
  const base = {
    o: { a: 0, k: 100 },
    r: { a: 0, k: 0 } as unknown,
    p: { a: 0, k: [256, 256, 0] } as unknown,
    a: { a: 0, k: [256, 256, 0] },
    s: { a: 0, k: [100, 100, 100] } as unknown,
  }
  if (motion === 'bounce') {
    base.p = keyframes([[0, [256, 266, 0]], [30, [256, 232, 0]], [60, [256, 266, 0]], [90, [256, 238, 0]], [120, [256, 266, 0]]])
    base.s = keyframes([[0, [104, 94, 100]], [30, [96, 104, 100]], [60, [104, 94, 100]], [90, [98, 102, 100]], [120, [104, 94, 100]]])
  } else if (motion === 'pulse') {
    base.s = keyframes([[0, [94, 94, 100]], [30, [104, 104, 100]], [60, [94, 94, 100]], [90, [104, 104, 100]], [120, [94, 94, 100]]])
  } else if (motion === 'wiggle') {
    base.r = keyframes([[0, [-4]], [20, [4]], [40, [-4]], [60, [4]], [80, [-4]], [100, [4]], [120, [-4]]])
  } else if (motion === 'pop') {
    base.s = keyframes([[0, [70, 70, 100]], [18, [108, 108, 100]], [36, [96, 96, 100]], [54, [102, 102, 100]], [72, [100, 100, 100]], [120, [100, 100, 100]]])
  } else if (motion === 'spin') {
    base.r = keyframes([[0, [0]], [120, [360]]])
    base.s = keyframes([[0, [88, 88, 100]], [60, [88, 88, 100]], [120, [88, 88, 100]]])
  } else if (motion === 'float') {
    base.p = keyframes([[0, [256, 266, 0]], [60, [256, 246, 0]], [120, [256, 266, 0]]])
    base.r = keyframes([[0, [-1.5]], [60, [1.5]], [120, [-1.5]]])
  }
  return base
}

function makeLottie(groups: LottieGroup[], motion: MotionPreset) {
  // Lottie/After Effects shape groups render front-to-back, while SVG paints
  // back-to-front. Reverse the groups so details stay above background shapes.
  const shapes = [...groups].reverse().map((group, index) => {
    const paint: Array<Record<string, unknown>> = []
    if (group.gradient) {
      const gradientValues: number[] = []
      for (const stop of group.gradient.stops) {
        const [r, g, b] = parseColor(stop.color)
        gradientValues.push(
          Math.round(stop.offset * 1000) / 1000,
          Math.round(r * 1000) / 1000,
          Math.round(g * 1000) / 1000,
          Math.round(b * 1000) / 1000,
        )
      }
      if (group.gradient.stops.some(stop => stop.opacity < 1)) {
        for (const stop of group.gradient.stops) {
          gradientValues.push(
            Math.round(stop.offset * 1000) / 1000,
            Math.round(stop.opacity * 1000) / 1000,
          )
        }
      }
      paint.push({
        ty: 'gf',
        o: { a: 0, k: Math.round(group.fillOpacity * 1000) / 10 },
        r: group.fillRule,
        bm: 0,
        g: { p: group.gradient.stops.length, k: { a: 0, k: gradientValues } },
        s: { a: 0, k: group.gradient.start },
        e: { a: 0, k: group.gradient.end },
        t: group.gradient.type === 'linear' ? 1 : 2,
        nm: 'Gradient Fill',
      })
    } else if (group.fill) {
      paint.push({
        ty: 'fl', c: { a: 0, k: parseColor(group.fill) },
        o: { a: 0, k: Math.round(group.fillOpacity * 1000) / 10 },
        r: group.fillRule, bm: 0, nm: 'Fill',
      })
    }
    if (group.stroke && group.strokeWidth > 0) {
      const dash = group.strokeDasharray.length
        ? group.strokeDasharray.map((value, dashIndex) => ({
            n: dashIndex % 2 === 0 ? 'd' : 'g',
            nm: dashIndex % 2 === 0 ? 'dash' : 'gap',
            v: { a: 0, k: Math.round(value * 100) / 100 },
          })).concat([{ n: 'o', nm: 'offset', v: { a: 0, k: 0 } }])
        : undefined
      paint.push({
        ty: 'st', c: { a: 0, k: parseColor(group.stroke) },
        o: { a: 0, k: Math.round(group.strokeOpacity * 1000) / 10 },
        w: { a: 0, k: Math.round(group.strokeWidth * 100) / 100 },
        lc: group.strokeLinecap, lj: group.strokeLinejoin, ml: group.strokeMiterlimit,
        ...(dash ? { d: dash } : {}),
        bm: 0, nm: 'Stroke',
      })
    }
    return {
      ty: 'gr',
      it: [
        ...[...group.paths].reverse().map(path => ({ ty: 'sh', ks: { a: 0, k: path }, nm: 'Vector path', mn: 'ADBE Vector Shape - Group', hd: false })),
        ...paint,
        { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, nm: 'Transform' },
      ],
      nm: group.gradient ? 'Gradient artwork' : group.fill || group.stroke || 'Artwork',
      np: group.paths.length + paint.length + 1,
      cix: 2, bm: 0, ix: index + 1, mn: 'ADBE Vector Group', hd: false,
    }
  })
  const duration = motion === 'still' ? 180 : 120
  return {
    tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: duration, w: 512, h: 512,
    nm: 'Telegram Sticker', ddd: 0, assets: [],
    layers: [{
      ddd: 0, ind: 1, ty: 4, nm: 'Sticker Artwork', sr: 1,
      ks: layerTransform(motion),
      ao: 0, shapes, ip: 0, op: duration, st: 0, bm: 0,
    }],
  }
}

type JsonRecord = Record<string, any>

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function validateStaticValue(prop: unknown, where: string, arrayLength?: number) {
  if (!isRecord(prop) || !('k' in prop) || 'x' in prop) {
    throw new Error('Invalid TGS property at ' + where + '.')
  }
  const check = (value: unknown) => arrayLength === undefined
    ? isFiniteNumber(value) || (Array.isArray(value) && value.length === 1 && value.every(isFiniteNumber))
    : Array.isArray(value) && value.length === arrayLength && value.every(isFiniteNumber)
  if (prop.a === 0) {
    if (!check(prop.k)) throw new Error('Invalid TGS value at ' + where + '.')
    return
  }
  if (prop.a !== 1 || !Array.isArray(prop.k) || prop.k.length < 2) {
    throw new Error('Invalid animated TGS property at ' + where + '.')
  }
  let previousTime = -1
  for (const frame of prop.k) {
    if (!isRecord(frame) || !isFiniteNumber(frame.t) || frame.t <= previousTime || frame.t > 180 || !check(frame.s)) {
      throw new Error('Invalid TGS keyframe at ' + where + '.')
    }
    if ('e' in frame && !check(frame.e)) throw new Error('Invalid TGS keyframe end value at ' + where + '.')
    previousTime = frame.t
  }
}

function validateTgsTransform(transform: unknown, where: string) {
  if (!isRecord(transform)) throw new Error('Missing TGS transform at ' + where + '.')
  validateStaticValue(transform.a, where + '.a', where.endsWith('.layer') ? 3 : 2)
  validateStaticValue(transform.p, where + '.p', where.endsWith('.layer') ? 3 : 2)
  validateStaticValue(transform.s, where + '.s', where.endsWith('.layer') ? 3 : 2)
  validateStaticValue(transform.r, where + '.r')
  validateStaticValue(transform.o, where + '.o')
}

function validateTgsShape(item: unknown, where: string) {
  if (!isRecord(item) || typeof item.ty !== 'string') throw new Error('Invalid TGS shape at ' + where + '.')
  if (!['gr', 'sh', 'fl', 'gf', 'st', 'tr'].includes(item.ty)) {
    throw new Error('Unsupported TGS shape type "' + item.ty + '" at ' + where + '.')
  }

  if (item.ty === 'gr') {
    if (!Array.isArray(item.it) || item.it.length < 3 || item.it[item.it.length - 1]?.ty !== 'tr') {
      throw new Error('Invalid TGS shape group at ' + where + '.')
    }
    item.it.forEach((child: unknown, index: number) => validateTgsShape(child, where + '.it[' + index + ']'))
    return
  }

  if (item.ty === 'sh') {
    const path = item.ks?.k
    if (item.ks?.a !== 0 || !isRecord(path) || typeof path.c !== 'boolean') {
      throw new Error('Invalid TGS path data at ' + where + '.')
    }
    for (const key of ['v', 'i', 'o']) {
      if (!Array.isArray(path[key]) || !path[key].every((point: unknown) =>
        Array.isArray(point) && point.length === 2 && point.every(isFiniteNumber)
      )) throw new Error('Invalid TGS path coordinates at ' + where + '.' + key + '.')
    }
    if (path.v.length < 2 || path.i.length !== path.v.length || path.o.length !== path.v.length) {
      throw new Error('Mismatched TGS path vertex and tangent arrays at ' + where + '.')
    }
    return
  }

  if (item.ty === 'fl') {
    const color = item.c?.k
    if (item.c?.a !== 0 || !Array.isArray(color) || color.length !== 4 ||
        !color.every((value: unknown) => isFiniteNumber(value) && value >= 0 && value <= 1)) {
      throw new Error('Invalid TGS fill colour at ' + where + '.')
    }
    if (item.r !== 1 && item.r !== 2) throw new Error('Invalid TGS fill rule at ' + where + '.')
    validateStaticValue(item.o, where + '.o')
    if (item.o.k < 0 || item.o.k > 100) throw new Error('Invalid TGS fill opacity at ' + where + '.')
    return
  }

  if (item.ty === 'gf') {
    if (item.t !== 1 && item.t !== 2) throw new Error('Invalid TGS gradient type at ' + where + '.')
    if (item.r !== 1 && item.r !== 2) throw new Error('Invalid TGS gradient fill rule at ' + where + '.')
    validateStaticValue(item.o, where + '.o')
    validateStaticValue(item.s, where + '.s', 2)
    validateStaticValue(item.e, where + '.e', 2)
    const stops = item.g?.k?.k
    if (!Number.isInteger(item.g?.p) || item.g.p < 2 || !Array.isArray(stops) || ![item.g.p * 4, item.g.p * 6].includes(stops.length) || !stops.every(isFiniteNumber)) {
      throw new Error('Invalid TGS gradient stops at ' + where + '.')
    }
    return
  }

  if (item.ty === 'st') {
    const color = item.c?.k
    if (item.c?.a !== 0 || !Array.isArray(color) || color.length !== 4 || !color.every((value: unknown) => isFiniteNumber(value) && value >= 0 && value <= 1)) {
      throw new Error('Invalid TGS stroke colour at ' + where + '.')
    }
    validateStaticValue(item.o, where + '.o')
    validateStaticValue(item.w, where + '.w')
    if (![1, 2, 3].includes(item.lc) || ![1, 2, 3].includes(item.lj)) throw new Error('Invalid TGS stroke cap or join at ' + where + '.')
    return
  }

  validateTgsTransform(item, where)
}

/**
 * Strict validator for our own conversion output (createTelegramTgs):
 * one shape layer, no assets at all, only the shape types the
 * converter emits. Preset templates are real supplied TGS documents
 * with precomps/nulls/trim paths/mattes, so they cannot pass this —
 * downloads/publishing use validateGeneralTelegramTgs below instead.
 */
export function validateTelegramTgs(document: unknown) {
  if (!isRecord(document)) throw new Error('TGS document must be a JSON object.')
  if (document.tgs !== 1) throw new Error('TGS marker is missing.')
  if (document.ddd !== 0) throw new Error('TGS must not use 3D layers.')
  if (document.fr !== 60) throw new Error('Telegram TGS must use 60 FPS.')
  if (document.w !== 512 || document.h !== 512) throw new Error('Telegram TGS canvas must be 512 × 512.')
  if (!isFiniteNumber(document.ip) || document.ip < 0 || !isFiniteNumber(document.op) || document.op <= document.ip || document.op - document.ip > 180) {
    throw new Error('Telegram TGS duration must be between 1 and 180 frames.')
  }
  if (!Array.isArray(document.assets) || document.assets.length !== 0) {
    throw new Error('Telegram TGS output must not contain external or embedded assets.')
  }
  if (!Array.isArray(document.layers) || document.layers.length === 0) {
    throw new Error('TGS output must contain at least one shape layer.')
  }
  if ('markers' in document) throw new Error('TGS output must not contain markers.')

  document.layers.forEach((layer: unknown, index: number) => {
    const where = 'layers[' + index + ']'
    if (!isRecord(layer) || layer.ty !== 4 || layer.ddd !== 0 || layer.ao !== 0) {
      throw new Error('TGS output contains an unsupported layer at ' + where + '.')
    }
    if (layer.hasMask || Array.isArray(layer.masksProperties) || (Array.isArray(layer.ef) && layer.ef.length)) {
      throw new Error('TGS layers cannot contain masks or effects.')
    }
    validateTgsTransform(layer.ks, where + '.layer')
    if (!Array.isArray(layer.shapes) || layer.shapes.length === 0) {
      throw new Error('TGS shape layer is empty at ' + where + '.')
    }
    layer.shapes.forEach((shape: unknown, shapeIndex: number) => validateTgsShape(shape, where + '.shapes[' + shapeIndex + ']'))
  })
}

/* ---------- General TGS validator (preset download / publish) ----------
   Real preset templates carry precomp assets, null layers, trim
   paths, ellipses/rects, merge paths, gradient strokes and track
   mattes, none of which the strict conversion validator allows —
   so preset creations were rejected at download/publish time.
   This validator checks the Telegram headline specs plus the
   safety properties that matter for a file leaving the server:
   precomp assets only (no image/font assets, no external refs),
   no image/text/solid layers, no fonts/chars/markers, no
   expressions, every precomp reference resolves and is acyclic,
   and every number in the document is finite. */

const GENERAL_SHAPE_TYPES = new Set([
  'gr', 'sh', 'fl', 'gf', 'st', 'gs', 'tr', 'tm', 'el', 'rc', 'sr', 'mm', 'rp',
])

function validateGeneralNumbers(value: unknown, where: string, depth = 0) {
  if (depth > 64) throw new Error('TGS document is nested too deeply at ' + where + '.')
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('TGS contains a non-finite number at ' + where + '.')
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateGeneralNumbers(item, where + '[' + index + ']', depth + 1))
    return
  }
  if (isRecord(value)) {
    // An animated/static property carrying an expression string.
    if ('a' in value && 'k' in value && typeof value.x === 'string') {
      throw new Error('TGS expressions are not supported at ' + where + '.')
    }
    for (const [key, item] of Object.entries(value)) {
      validateGeneralNumbers(item, where + '.' + key, depth + 1)
    }
  }
}

function validateGeneralShape(item: unknown, where: string) {
  if (!isRecord(item) || typeof item.ty !== 'string' || !GENERAL_SHAPE_TYPES.has(item.ty)) {
    throw new Error('Unsupported TGS shape type "' + String(isRecord(item) ? item.ty : item) + '" at ' + where + '.')
  }
  if (item.ty === 'gr') {
    if (!Array.isArray(item.it)) throw new Error('Invalid TGS shape group at ' + where + '.')
    item.it.forEach((child: unknown, index: number) =>
      validateGeneralShape(child, where + '.it[' + index + ']'))
  }
}

function validateGeneralLayer(layer: unknown, where: string, refs: string[]) {
  if (!isRecord(layer)) throw new Error('Invalid TGS layer at ' + where + '.')
  if (layer.ty === 2) throw new Error('TGS image layers are not supported at ' + where + '.')
  if (layer.ty === 5 || 't' in layer) throw new Error('TGS text layers are not supported at ' + where + '.')
  // 0 = precomp, 3 = null, 4 = shape. Solids (1) and anything else
  // are not part of Telegram's animated-sticker format.
  if (layer.ty !== 0 && layer.ty !== 3 && layer.ty !== 4) {
    throw new Error('Unsupported TGS layer type "' + String(layer.ty) + '" at ' + where + '.')
  }
  if (layer.ddd !== undefined && layer.ddd !== 0) {
    throw new Error('TGS must not use 3D layers at ' + where + '.')
  }
  if (layer.ao !== undefined && layer.ao !== 0) {
    throw new Error('TGS auto-orient is not supported at ' + where + '.')
  }
  for (const key of ['ip', 'op', 'st', 'sr', 'ind', 'parent']) {
    if (layer[key] !== undefined && !isFiniteNumber(layer[key])) {
      throw new Error('Invalid TGS layer ' + key + ' at ' + where + '.')
    }
  }
  if (layer.ks !== undefined && !isRecord(layer.ks)) {
    throw new Error('Invalid TGS layer transform at ' + where + '.')
  }
  if (layer.ty === 0) {
    if (typeof layer.refId !== 'string' || !layer.refId) {
      throw new Error('TGS precomp layer has no asset reference at ' + where + '.')
    }
    refs.push(layer.refId)
  }
  if (layer.ty === 4) {
    if (!Array.isArray(layer.shapes)) {
      throw new Error('TGS shape layer has no shapes at ' + where + '.')
    }
    layer.shapes.forEach((shape: unknown, index: number) =>
      validateGeneralShape(shape, where + '.shapes[' + index + ']'))
  }
}

export function validateGeneralTelegramTgs(document: unknown) {
  if (!isRecord(document)) throw new Error('TGS document must be a JSON object.')
  if (document.tgs !== 1) throw new Error('TGS marker is missing.')
  if (document.ddd !== undefined && document.ddd !== 0) throw new Error('TGS must not use 3D layers.')
  if (document.fr !== 60) throw new Error('Telegram TGS must use 60 FPS.')
  if (document.w !== 512 || document.h !== 512) throw new Error('Telegram TGS canvas must be 512 × 512.')
  if (!isFiniteNumber(document.ip) || document.ip < 0 || !isFiniteNumber(document.op) || document.op <= document.ip || document.op - document.ip > 180) {
    throw new Error('Telegram TGS duration must be between 1 and 180 frames.')
  }
  if ('markers' in document) throw new Error('TGS must not contain markers.')
  if (document.fonts !== undefined || document.chars !== undefined) {
    throw new Error('TGS must not contain font assets.')
  }
  if (!Array.isArray(document.layers) || document.layers.length === 0) {
    throw new Error('TGS must contain at least one layer.')
  }
  const assets = document.assets === undefined ? [] : document.assets
  if (!Array.isArray(assets)) throw new Error('TGS assets must be a list.')

  // Precomp assets only: an asset with image fields (u/p/e) or
  // without layers is an image/font asset and is rejected. w/h/fr
  // alongside layers are fine (some exporters stamp them).
  const assetIds = new Set<string>()
  for (const [index, asset] of assets.entries()) {
    const where = 'assets[' + index + ']'
    if (!isRecord(asset) || typeof asset.id !== 'string' || !asset.id) {
      throw new Error('Invalid TGS asset at ' + where + '.')
    }
    if (assetIds.has(asset.id)) throw new Error('Duplicate TGS asset id "' + asset.id + '".')
    assetIds.add(asset.id)
    if ('u' in asset || 'p' in asset || 'e' in asset || !Array.isArray(asset.layers) || asset.layers.length === 0) {
      throw new Error('TGS image/font assets are not supported at ' + where + ' ("' + asset.id + '").')
    }
  }

  // Every layer everywhere is checked for forbidden types/shapes,
  // including inside unused assets. Reference resolution and cycle
  // checks apply to comps reachable from the top level: supplied
  // templates can carry a dead unused asset whose inner reference
  // dangles (Verified Badge's exact original does), and it never
  // renders, so it must not block the download.
  const refsByAsset = new Map<string, string[]>()
  for (const asset of assets as JsonRecord[]) {
    const refs: string[] = []
    ;(asset.layers as unknown[]).forEach((layer, index) =>
      validateGeneralLayer(layer, 'assets.' + asset.id + '.layers[' + index + ']', refs))
    refsByAsset.set(asset.id, refs)
  }
  const topRefs: string[] = []
  document.layers.forEach((layer: unknown, index: number) =>
    validateGeneralLayer(layer, 'layers[' + index + ']', topRefs))

  const reachable = new Set<string>()
  const queue = [...topRefs]
  while (queue.length) {
    const id = queue.pop()!
    if (!assetIds.has(id)) {
      throw new Error('TGS precomp layer references a missing asset ("' + id + '").')
    }
    if (reachable.has(id)) continue
    reachable.add(id)
    queue.push(...(refsByAsset.get(id) ?? []))
  }

  // Reachable precomp references must not cycle (a comp containing
  // itself would hang Telegram's renderer).
  const state = new Map<string, 'visiting' | 'done'>()
  const visit = (id: string) => {
    if (state.get(id) === 'done') return
    if (state.get(id) === 'visiting') throw new Error('TGS precomp assets reference each other in a cycle ("' + id + '").')
    state.set(id, 'visiting')
    for (const ref of refsByAsset.get(id) ?? []) visit(ref)
    state.set(id, 'done')
  }
  for (const id of reachable) visit(id)

  validateGeneralNumbers(document, 'document')
}

function applyGradientTransform(point: Point, transform?: string): Point {
  if (!transform) return point
  let [x, y] = point
  const operations = [...transform.matchAll(/(matrix|translate|scale|rotate)\s*\(([^)]*)\)/gi)].reverse()
  for (const operation of operations) {
    const values = operation[2].split(/[\s,]+/).filter(Boolean).map(Number)
    const name = operation[1].toLowerCase()
    if (name === 'matrix' && values.length >= 6) {
      const [a, b, c, d, e, f] = values
      ;[x, y] = [a * x + c * y + e, b * x + d * y + f]
    } else if (name === 'translate') {
      x += values[0] || 0; y += values[1] || 0
    } else if (name === 'scale') {
      x *= values[0] || 1; y *= values[1] ?? values[0] ?? 1
    } else if (name === 'rotate') {
      const angle = (values[0] || 0) * Math.PI / 180
      const cx = values[1] || 0, cy = values[2] || 0
      const dx = x - cx, dy = y - cy
      x = cx + dx * Math.cos(angle) - dy * Math.sin(angle)
      y = cy + dx * Math.sin(angle) + dy * Math.cos(angle)
    }
  }
  return [x, y]
}

const MOTION_MIN_PADDING: Record<MotionPreset, number> = {
  still: 0, bounce: 0.05, pulse: 0.025, wiggle: 0.035, float: 0.035, pop: 0.06, spin: 0.09,
}

/**
 * Parses SVG artwork and fits it onto the 512x512 Telegram canvas with the
 * requested padding. Shared by the TGS exporter and the Telegram-ready SVG
 * exporter so both files show the artwork at exactly the same size.
 */
function fitArtwork(svg: string, options: boolean | TgsOptions = true) {
  const settings: TgsOptions = typeof options === 'boolean' ? { removeBackground: options } : options
  const removeBackground = settings.removeBackground !== false
  const motion = settings.motion || 'still'
  const requestedPadding = Number.isFinite(settings.padding) ? settings.padding! : 0.02
  const padding = Math.max(MOTION_MIN_PADDING[motion], Math.min(0.12, requestedPadding))
  const parsed = extractSvg(svg)

  type ParsedSource = { source: VectorPath; shapes: ShapePath[] }
  const parsedSources: ParsedSource[] = []
  // Bounds from path vertices only: including Bezier control points
  // overestimates the artwork and shrinks it inside the canvas.
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  let sourceVertexCount = 0

  parsed.paths.forEach((source, sourceIndex) => {
    const shapes: ShapePath[] = []
    for (const shape of parsePath(source.d)) {
      if (removeBackground && sourceIndex === 0 && isFullCanvasRectangle(shape, parsed.minX, parsed.minY, parsed.width, parsed.height)) continue
      if (shape.v.length < 2) continue
      if (!source.fill && !source.gradient && shape.v.length < 2) continue
      sourceVertexCount += shape.v.length
      if (sourceVertexCount > 150000) {
        throw new Error('This image contains too much vector geometry for a Telegram sticker. Try a smaller source image or use the static WebP export.')
      }
      shapes.push(shape)
      for (const [x, y] of shape.v) {
        bounds.minX = Math.min(bounds.minX, x); bounds.minY = Math.min(bounds.minY, y)
        bounds.maxX = Math.max(bounds.maxX, x); bounds.maxY = Math.max(bounds.maxY, y)
      }
    }
    if (shapes.length) parsedSources.push({ source, shapes })
  })

  if (!parsedSources.length || !Number.isFinite(bounds.minX)) {
    throw new Error('No usable vector artwork was produced from this image.')
  }
  // Small allowance for curve bulge beyond the outermost vertices.
  const bulgeX = (bounds.maxX - bounds.minX) * 0.004
  const bulgeY = (bounds.maxY - bounds.minY) * 0.004
  bounds.minX -= bulgeX; bounds.maxX += bulgeX
  bounds.minY -= bulgeY; bounds.maxY += bulgeY
  const sourceWidth = Math.max(1, bounds.maxX - bounds.minX)
  const sourceHeight = Math.max(1, bounds.maxY - bounds.minY)
  const available = 512 * (1 - padding * 2)
  const scale = available / Math.max(sourceWidth, sourceHeight)
  const offsetX = (512 - sourceWidth * scale) / 2 - bounds.minX * scale
  const offsetY = (512 - sourceHeight * scale) / 2 - bounds.minY * scale
  const mapPoint = ([x, y]: Point): Point => [
    Math.round((x * scale + offsetX) * 100) / 100,
    Math.round((y * scale + offsetY) * 100) / 100,
  ]

  type SourceGroup = Omit<LottieGroup, 'paths'> & { shapes: ShapePath[]; signature: string }
  const sourceGroups: SourceGroup[] = []

  for (const { source, shapes } of parsedSources) {
    const transformedShapes = shapes.map(shape => ({
      v: shape.v.map(mapPoint),
      i: shape.i.map(([x, y]) => [Math.round(x * scale * 100) / 100, Math.round(y * scale * 100) / 100] as Point),
      o: shape.o.map(([x, y]) => [Math.round(x * scale * 100) / 100, Math.round(y * scale * 100) / 100] as Point),
      c: shape.c,
    }))

    let gradient: LottieGroup['gradient']
    if (source.gradient) {
      const allPoints = transformedShapes.flatMap(shape => shape.v)
      const minX = Math.min(...allPoints.map(point => point[0]))
      const minY = Math.min(...allPoints.map(point => point[1]))
      const maxX = Math.max(...allPoints.map(point => point[0]))
      const maxY = Math.max(...allPoints.map(point => point[1]))
      const mapGradientPoint = (point: Point): Point => {
        const transformed = applyGradientTransform(point, source.gradient!.transform)
        if (source.gradient!.units === 'userSpaceOnUse') return mapPoint(transformed)
        return [
          Math.round((minX + transformed[0] * (maxX - minX)) * 100) / 100,
          Math.round((minY + transformed[1] * (maxY - minY)) * 100) / 100,
        ]
      }
      if (source.gradient.type === 'linear') {
        gradient = {
          type: 'linear',
          start: mapGradientPoint([source.gradient.x1, source.gradient.y1]),
          end: mapGradientPoint([source.gradient.x2, source.gradient.y2]),
          stops: source.gradient.stops,
        }
      } else {
        const center = mapGradientPoint([source.gradient.cx, source.gradient.cy])
        const radius = source.gradient.units === 'userSpaceOnUse'
          ? source.gradient.r * scale
          : source.gradient.r * Math.max(maxX - minX, maxY - minY)
        gradient = {
          type: 'radial', start: center,
          end: [Math.round((center[0] + radius) * 100) / 100, center[1]],
          stops: source.gradient.stops,
        }
      }
    }

    const paint: Omit<LottieGroup, 'paths'> = {
      fill: source.fill?.toUpperCase() || null,
      fillOpacity: source.fillOpacity,
      fillRule: source.fillRule,
      stroke: source.stroke?.toUpperCase() || null,
      strokeOpacity: source.strokeOpacity,
      strokeWidth: source.strokeWidth * scale,
      strokeLinecap: source.strokeLinecap,
      strokeLinejoin: source.strokeLinejoin,
      strokeMiterlimit: source.strokeMiterlimit,
      strokeDasharray: source.strokeDasharray.map(value => value * scale),
      gradient,
    }
    const signature = JSON.stringify(paint)
    const previous = sourceGroups[sourceGroups.length - 1]
    if (previous?.signature === signature && !gradient) {
      previous.shapes.push(...transformedShapes)
    } else {
      sourceGroups.push({ ...paint, shapes: transformedShapes, signature })
    }
  }

  return { sourceGroups, motion, padding }
}

export function createTelegramTgs(svg: string, options: boolean | TgsOptions = true) {
  const { sourceGroups, motion, padding } = fitArtwork(svg, options)
  const tolerances = [0, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 0.95]
  let best: Buffer | null = null
  let bestTolerance = 0
  let bestPathCount = 0
  let bestVertexCount = 0

  for (const tolerance of tolerances) {
    const groups: LottieGroup[] = []
    let vertexCount = 0
    let pathCount = 0
    for (const source of sourceGroups) {
      const paths = source.shapes.map(shape => simplifyPolygon(shape, tolerance))
      for (const path of paths) vertexCount += path.v.length
      pathCount += paths.length
      const { shapes: _shapes, signature: _signature, ...paint } = source
      groups.push({ ...paint, paths })
    }
    if (vertexCount > 150000) throw new Error('The vector output exceeds the safe geometry limit.')
    const lottie = makeLottie(groups, motion)
    validateTelegramTgs(lottie)
    const zipped = gzipSync(Buffer.from(JSON.stringify(lottie), 'utf8'), { level: 9 })
    best = zipped
    bestTolerance = tolerance
    bestPathCount = pathCount
    bestVertexCount = vertexCount
    if (zipped.byteLength <= 64 * 1024) break
  }

  if (!best || best.byteLength > 64 * 1024) {
    const size = best ? Math.ceil(best.byteLength / 1024) : 0
    throw new Error('The detail-preserving TGS is ' + size + ' KB, above Telegram’s 64 KB limit. Use a more compact tracing preset or static WebP for an exact pixel copy.')
  }

  return {
    buffer: best,
    pathCount: bestPathCount,
    vertexCount: bestVertexCount,
    tolerance: bestTolerance,
    motion,
    padding,
  }
}


function shapeToPathData(shape: ShapePath): string {
  const fmt = (value: number) => String(Math.round(value * 100) / 100)
  const count = shape.v.length
  if (!count) return ''
  let d = `M${fmt(shape.v[0][0])} ${fmt(shape.v[0][1])}`
  const segments = shape.c ? count : count - 1
  for (let index = 0; index < segments; index++) {
    const current = shape.v[index]
    const next = shape.v[(index + 1) % count]
    const c1 = add(current, shape.o[index])
    const c2 = add(next, shape.i[(index + 1) % count])
    d += `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(next[0])} ${fmt(next[1])}`
  }
  return shape.c ? d + 'Z' : d
}

/**
 * Telegram-ready SVG: exactly 512x512, path-only geometry already fitted to
 * the canvas with the same padding as the TGS, no groups, transforms, text,
 * images or external references. This is the shape SVG-to-TGS tools and
 * Telegram's animation requirements expect.
 */
export function createTelegramSvg(svg: string, options: boolean | TgsOptions = true): string {
  const { sourceGroups } = fitArtwork(svg, options)
  const fmt = (value: number) => String(Math.round(value * 1000) / 1000)
  const linecaps = ['', 'butt', 'round', 'square']
  const linejoins = ['', 'miter', 'round', 'bevel']

  const render = (tolerance: number): string => {
    const defs: string[] = []
    const paths: string[] = []
    sourceGroups.forEach((group, groupIndex) => {
      let fill = 'none'
      if (group.gradient) {
        const id = `g${groupIndex}`
        const stops = group.gradient.stops.map(stop =>
          `<stop offset="${fmt(stop.offset)}" stop-color="${stop.color}"${stop.opacity < 1 ? ` stop-opacity="${fmt(stop.opacity)}"` : ''}/>`,
        ).join('')
        if (group.gradient.type === 'linear') {
          defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(group.gradient.start[0])}" y1="${fmt(group.gradient.start[1])}" x2="${fmt(group.gradient.end[0])}" y2="${fmt(group.gradient.end[1])}">${stops}</linearGradient>`)
        } else {
          const radius = Math.hypot(group.gradient.end[0] - group.gradient.start[0], group.gradient.end[1] - group.gradient.start[1])
          defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(group.gradient.start[0])}" cy="${fmt(group.gradient.start[1])}" r="${fmt(radius)}">${stops}</radialGradient>`)
        }
        fill = `url(#${id})`
      } else if (group.fill) {
        fill = group.fill
      }
      const attrs = [
        `fill="${fill}"`,
        group.fillOpacity < 1 ? `fill-opacity="${fmt(group.fillOpacity)}"` : '',
        group.fillRule === 2 ? 'fill-rule="evenodd"' : '',
        group.stroke && group.strokeWidth > 0 ? `stroke="${group.stroke}"` : '',
        group.stroke && group.strokeWidth > 0 ? `stroke-width="${fmt(group.strokeWidth)}"` : '',
        group.stroke && group.strokeOpacity < 1 ? `stroke-opacity="${fmt(group.strokeOpacity)}"` : '',
        group.stroke && linecaps[group.strokeLinecap] ? `stroke-linecap="${linecaps[group.strokeLinecap]}"` : '',
        group.stroke && linejoins[group.strokeLinejoin] ? `stroke-linejoin="${linejoins[group.strokeLinejoin]}"` : '',
        group.stroke && group.strokeDasharray.length ? `stroke-dasharray="${group.strokeDasharray.map(fmt).join(' ')}"` : '',
      ].filter(Boolean).join(' ')
      for (const shape of group.shapes) {
        const simplified = simplifyPolygon(shape, tolerance)
        const d = shapeToPathData(simplified)
        if (d) paths.push(`<path d="${d}" ${attrs}/>`)
      }
    })
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
      (defs.length ? `<defs>${defs.join('')}</defs>` : '') +
      paths.join('') + '</svg>'
  }

  // Keep the file a sane size for other converters without losing the art.
  let output = render(0)
  for (const tolerance of [0.25, 0.5, 0.8, 1.2]) {
    if (output.length <= 512 * 1024) break
    output = render(tolerance)
  }
  return output
}

function parseTgsBuffer(buffer: Buffer): Record<string, unknown> {
  if (buffer.byteLength > 64 * 1024) throw new Error('TGS exceeds Telegram’s 64 KB limit.')
  if (buffer[0] !== 0x1f || buffer[1] !== 0x8b) throw new Error('TGS is not gzip-compressed.')
  try {
    return JSON.parse(gunzipSync(buffer, { maxOutputLength: 16 * 1024 * 1024 }).toString('utf8')) as Record<string, unknown>
  } catch {
    throw new Error('TGS does not contain valid gzipped Lottie JSON.')
  }
}

/** Strict buffer check for conversion output only. */
export function validateStrictTelegramTgsBuffer(buffer: Buffer): Record<string, unknown> {
  const document = parseTgsBuffer(buffer)
  validateTelegramTgs(document)
  return document
}

/** General buffer check: precomp preset templates pass, image/font
    assets and image/text layers are rejected. */
export function validateGeneralTelegramTgsBuffer(buffer: Buffer): Record<string, unknown> {
  const document = parseTgsBuffer(buffer)
  validateGeneralTelegramTgs(document)
  return document
}

/**
 * Download/publish gate (api/export.ts, api/publish.ts): creations
 * from presets carry precomp assets, so this is the general
 * validator. Conversion keeps the strict validator internally
 * (createTelegramTgs -> validateTelegramTgs).
 */
export function validateTelegramTgsBuffer(buffer: Buffer): Record<string, unknown> {
  return validateGeneralTelegramTgsBuffer(buffer)
}

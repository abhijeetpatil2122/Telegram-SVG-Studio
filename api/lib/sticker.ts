import { gzipSync } from 'node:zlib'

type Point = [number, number]
type ShapePath = { v: Point[]; i: Point[]; o: Point[]; c: boolean }
type VectorPath = { d: string; fill: string; fillRule: 1 | 2 }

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
    if (path.v.length >= 3) output.push(path)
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
        const q = ['q', 't'].includes(previous.toLowerCase()) && quadraticControl ? reflect(quadraticControl, before) : before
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
  return attrs.match(new RegExp('\\\\b' + name + '=["\\\\']([^"\\\\']*)["\\\\']', 'i'))?.[1]
}

function readStyleValue(style: string, name: string): string | undefined {
  return style.match(new RegExp('(?:^|;)\\\\s*' + name + '\\\\s*:\\\\s*([^;]+)', 'i'))?.[1]?.trim()
}

function extractSvg(svg: string) {
  const root = svg.match(/<svg\\b([^>]*)>/i)?.[1] || ''
  if (!root) throw new Error('The vectorizer output does not contain an SVG root element.')
  const viewBoxText = readSvgAttribute(root, 'viewBox')
  const viewBox = viewBoxText?.trim().split(/[ ,]+/).map(Number)
  const minX = Number(viewBox?.[0] ?? 0), minY = Number(viewBox?.[1] ?? 0)
  const width = Number(viewBox?.[2] ?? readSvgAttribute(root, 'width') ?? 512)
  const height = Number(viewBox?.[3] ?? readSvgAttribute(root, 'height') ?? 512)
  if (![minX, minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('The SVG canvas dimensions are invalid.')

  const rootStyle = readSvgAttribute(root, 'style') || ''
  const inheritedRootFill = readSvgAttribute(root, 'fill') || readStyleValue(rootStyle, 'fill') || '#000000'
  const inheritedRootRule = readSvgAttribute(root, 'fill-rule') || readStyleValue(rootStyle, 'fill-rule') || 'nonzero'
  const stack: Array<{ fill: string; fillRule: string }> = [{ fill: inheritedRootFill, fillRule: inheritedRootRule }]
  const paths: VectorPath[] = []

  // VTracer's optimized SVG groups consecutive same-colour paths as
  // <g fill="#..."><path .../></g>. Resolve inherited paint attributes instead
  // of incorrectly treating every path without a local fill as black.
  for (const token of svg.matchAll(/<\\/g\\s*>|<g\\b[^>]*>|<path\\b[^>]*>/gi)) {
    const tag = token[0]
    if (/^<\\/g/i.test(tag)) {
      if (stack.length > 1) stack.pop()
      continue
    }
    const attrs = tag.slice(tag.indexOf(' ') + 1, -1)
    const style = readSvgAttribute(attrs, 'style') || ''
    if (/^<g\\b/i.test(tag)) {
      const parent = stack[stack.length - 1]
      const fill = readSvgAttribute(attrs, 'fill') || readStyleValue(style, 'fill') || parent.fill
      const fillRule = readSvgAttribute(attrs, 'fill-rule') || readStyleValue(style, 'fill-rule') || parent.fillRule
      if (!/\\/\\s*>$/.test(tag)) stack.push({ fill, fillRule })
      continue
    }

    const d = readSvgAttribute(attrs, 'd')
    if (!d) continue
    const inherited = stack[stack.length - 1]
    const fill = readSvgAttribute(attrs, 'fill') || readStyleValue(style, 'fill') || inherited.fill
    const fillRuleText = readSvgAttribute(attrs, 'fill-rule') || readStyleValue(style, 'fill-rule') || inherited.fillRule
    if (fill.toLowerCase() === 'none' || fill.toLowerCase() === 'transparent') continue
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(fill.trim())) {
      throw new Error('Only solid hexadecimal SVG fills are supported for TGS export.')
    }
    paths.push({ d, fill, fillRule: fillRuleText.trim().toLowerCase() === 'evenodd' ? 2 : 1 })
  }
  if (!paths.length) throw new Error('The SVG contains no filled path elements.')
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

function makeLottie(groups: Array<{ color: string; paths: ShapePath[]; fillRule: 1 | 2 }>) {
  const shapes = groups.map(({ color, paths, fillRule }, index) => ({
    ty: 'gr',
    it: [
      ...paths.map(path => ({ ty: 'sh', ks: { a: 0, k: path }, nm: 'Vector path', mn: 'ADBE Vector Shape - Group', hd: false })),
      { ty: 'fl', c: { a: 0, k: parseColor(color) }, o: { a: 0, k: 100 }, r: fillRule, bm: 0, nm: 'Fill' },
      { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, nm: 'Transform' },
    ],
    nm: color, np: paths.length + 2, cix: 2, bm: 0, ix: index + 1, mn: 'ADBE Vector Group', hd: false,
  }))
  return {
    tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: 180, w: 512, h: 512, nm: 'Telegram Sticker', ddd: 0, assets: [],
    layers: [{
      ddd: 0, ind: 1, ty: 4, nm: 'Sticker Artwork', sr: 1,
      ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [256, 256, 0] }, a: { a: 0, k: [256, 256, 0] }, s: { a: 0, k: [100, 100, 100] } },
      ao: 0, shapes, ip: 0, op: 180, st: 0, bm: 0,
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
  if (!isRecord(prop) || prop.a !== 0 || !('k' in prop) || 'x' in prop) {
    throw new Error('Invalid TGS property at ' + where + '.')
  }
  const value = prop.k
  if (arrayLength === undefined) {
    if (!isFiniteNumber(value)) throw new Error('Invalid TGS numeric value at ' + where + '.')
  } else if (!Array.isArray(value) || value.length !== arrayLength || !value.every(isFiniteNumber)) {
    throw new Error('Invalid TGS vector value at ' + where + '.')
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
  if (!['gr', 'sh', 'fl', 'tr'].includes(item.ty)) {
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
    if (path.v.length < 3 || path.i.length !== path.v.length || path.o.length !== path.v.length) {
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

  validateTgsTransform(item, where)
}

function validateTelegramTgs(document: unknown) {
  if (!isRecord(document)) throw new Error('TGS document must be a JSON object.')
  if (document.tgs !== 1) throw new Error('TGS marker is missing.')
  if (document.ddd !== 0) throw new Error('TGS must not use 3D layers.')
  if (document.fr !== 60) throw new Error('Telegram TGS must use 60 FPS.')
  if (document.w !== 512 || document.h !== 512) throw new Error('Telegram TGS canvas must be 512 × 512.')
  if (document.ip !== 0 || !isFiniteNumber(document.op) || document.op <= 0 || document.op > 180) {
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

export function createTelegramTgs(svg: string, removeBackground = true) {
  const parsed = extractSvg(svg)
  const scale = 512 / Math.max(parsed.width, parsed.height)
  const offsetX = (512 - parsed.width * scale) / 2 - parsed.minX * scale
  const offsetY = (512 - parsed.height * scale) / 2 - parsed.minY * scale
  // Keep the original SVG path boundaries. A single SVG path may contain
  // several subpaths that share one fill operation; merging separate SVG paths
  // by colour can change holes and overpainting in the resulting sticker.
  const sourceGroups: Array<{ color: string; shapes: ShapePath[]; fillRule: 1 | 2 }> = []
  let sourceVertexCount = 0

  for (let sourceIndex = 0; sourceIndex < parsed.paths.length; sourceIndex++) {
    const source = parsed.paths[sourceIndex]
    const color = source.fill.trim().toUpperCase()
    const transformedShapes: ShapePath[] = []

    for (const shape of parsePath(source.d)) {
      // Background removal is permitted only for a literal full-canvas
      // rectangle. A path that merely touches the canvas edges is not enough.
      if (removeBackground && sourceIndex === 0 && isFullCanvasRectangle(shape, parsed.minX, parsed.minY, parsed.width, parsed.height)) continue

      const vertices = shape.v.map(([x, y]) => [
        Math.round((x * scale + offsetX) * 100) / 100,
        Math.round((y * scale + offsetY) * 100) / 100,
      ] as Point)
      if (vertices.length < 3) continue

      const transformed: ShapePath = {
        v: vertices,
        i: shape.i.map(([x, y]) => [Math.round(x * scale * 100) / 100, Math.round(y * scale * 100) / 100]),
        o: shape.o.map(([x, y]) => [Math.round(x * scale * 100) / 100, Math.round(y * scale * 100) / 100]),
        c: shape.c,
      }
      sourceVertexCount += transformed.v.length
      if (sourceVertexCount > 150000) {
        throw new Error('This image contains too much vector geometry for a Telegram sticker. Try a smaller source image or use the static WebP export.')
      }
      transformedShapes.push(transformed)
    }

    if (transformedShapes.length) {
      const previous = sourceGroups[sourceGroups.length - 1]
      if (previous?.color === color && previous.fillRule === source.fillRule) {
        // Merge only adjacent, same-colour SVG paths. This preserves SVG paint
        // order while avoiding hundreds of unnecessary Lottie group transforms.
        previous.shapes.push(...transformedShapes)
      } else {
        sourceGroups.push({ color, shapes: transformedShapes, fillRule: source.fillRule })
      }
    }
  }

  if (!sourceGroups.length) throw new Error('No usable vector artwork was produced from this image.')

  // Try progressively more compact exports, but keep the maximum geometric
  // deviation below one pixel on the final Telegram canvas. Curved paths and
  // small/narrow shapes are never simplified by this pass.
  const tolerances = [0, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 0.95]
  let best: Buffer | null = null
  let bestTolerance = 0
  let bestPathCount = 0

  for (const tolerance of tolerances) {
    const groups: Array<{ color: string; paths: ShapePath[]; fillRule: 1 | 2 }> = []
    let vertexCount = 0
    let pathCount = 0

    for (const source of sourceGroups) {
      const paths = source.shapes.map(shape => simplifyPolygon(shape, tolerance))
      for (const path of paths) vertexCount += path.v.length
      pathCount += paths.length
      groups.push({ color: source.color, paths, fillRule: source.fillRule })
    }

    if (vertexCount > 150000) throw new Error('The vector output exceeds the safe geometry limit.')
    const lottie = makeLottie(groups)
    validateTelegramTgs(lottie)
    const zipped = gzipSync(Buffer.from(JSON.stringify(lottie), 'utf8'), { level: 9 })

    best = zipped
    bestTolerance = tolerance
    bestPathCount = pathCount
    if (zipped.byteLength <= 64 * 1024) break

    // Keep checking slightly larger sub-pixel tolerances only when required;
    // all paths with curves or small dimensions remain unchanged.
  }

  if (!best || best.byteLength > 64 * 1024) {
    const size = best ? Math.ceil(best.byteLength / 1024) : 0
    throw new Error('The detail-preserving TGS is ' + size + ' KB, above Telegram’s 64 KB limit. The app has not removed fine details to force an export. Use static WebP for an exact pixel copy.')
  }

  return { buffer: best, pathCount: bestPathCount, tolerance: bestTolerance }
}

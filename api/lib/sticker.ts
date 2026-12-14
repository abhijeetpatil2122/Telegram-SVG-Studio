import { gzipSync } from 'node:zlib'

type Point = [number, number]
type Subpath = { points: Point[]; closed: boolean }
type VectorPath = { d: string; fill: string }

function parsePath(d: string): Subpath[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) || []
  const result: Subpath[] = []
  let points: Point[] = []
  let x = 0, y = 0, sx = 0, sy = 0
  let command = ''
  let previousCommand = ''
  let cubicControl: Point | null = null
  let quadraticControl: Point | null = null
  let i = 0

  const flush = (closed: boolean) => {
    if (points.length >= 3) result.push({ points, closed })
    points = []
  }
  const isCommand = () => i < tokens.length && /^[a-z]$/i.test(tokens[i])
  const hasNumbers = (count: number) => i + count <= tokens.length && !tokens.slice(i, i + count).some(token => /^[a-z]$/i.test(token))
  const number = () => {
    const value = Number(tokens[i++])
    if (!Number.isFinite(value)) throw new Error('The SVG contains invalid path coordinates.')
    return value
  }
  const point = (relative: boolean): Point => {
    const px = number(), py = number()
    return relative ? [x + px, y + py] : [px, py]
  }
  const addCubic = (p0: Point, p1: Point, p2: Point, p3: Point) => {
    for (let step = 1; step <= 10; step++) {
      const t = step / 10, u = 1 - t
      points.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ])
    }
  }
  const addQuadratic = (p0: Point, p1: Point, p2: Point) => {
    for (let step = 1; step <= 10; step++) {
      const t = step / 10, u = 1 - t
      points.push([
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
      ])
    }
  }

  while (i < tokens.length) {
    if (isCommand()) {
      command = tokens[i++]
      if (command.toLowerCase() === 'z') {
        flush(true)
        x = sx; y = sy
        previousCommand = command
        cubicControl = quadraticControl = null
        command = ''
        continue
      }
    }
    if (!command) throw new Error('The SVG path data is incomplete.')
    const relative = command === command.toLowerCase()
    const lower = command.toLowerCase()
    const before: Point = [x, y]

    switch (lower) {
      case 'm':
      case 'l': {
        if (!hasNumbers(2)) throw new Error('The SVG contains an incomplete move or line command.')
        const next = point(relative)
        if (lower === 'm') {
          if (points.length) flush(false)
          sx = next[0]; sy = next[1]
          command = relative ? 'l' : 'L'
        }
        x = next[0]; y = next[1]
        points.push([x, y])
        cubicControl = quadraticControl = null
        break
      }
      case 'h': {
        if (!hasNumbers(1)) throw new Error('The SVG contains an incomplete horizontal line command.')
        const value = number()
        x = relative ? x + value : value
        points.push([x, y])
        cubicControl = quadraticControl = null
        break
      }
      case 'v': {
        if (!hasNumbers(1)) throw new Error('The SVG contains an incomplete vertical line command.')
        const value = number()
        y = relative ? y + value : value
        points.push([x, y])
        cubicControl = quadraticControl = null
        break
      }
      case 'c': {
        if (!hasNumbers(6)) throw new Error('The SVG contains an incomplete cubic curve command.')
        const p1 = point(relative), p2 = point(relative), p3 = point(relative)
        addCubic(before, p1, p2, p3)
        x = p3[0]; y = p3[1]
        cubicControl = p2; quadraticControl = null
        break
      }
      case 's': {
        if (!hasNumbers(4)) throw new Error('The SVG contains an incomplete smooth curve command.')
        const p1: Point = ['c', 's'].includes(previousCommand.toLowerCase()) && cubicControl
          ? [2 * x - cubicControl[0], 2 * y - cubicControl[1]] : [x, y]
        const p2 = point(relative), p3 = point(relative)
        addCubic(before, p1, p2, p3)
        x = p3[0]; y = p3[1]
        cubicControl = p2; quadraticControl = null
        break
      }
      case 'q': {
        if (!hasNumbers(4)) throw new Error('The SVG contains an incomplete quadratic curve command.')
        const p1 = point(relative), p2 = point(relative)
        addQuadratic(before, p1, p2)
        x = p2[0]; y = p2[1]
        quadraticControl = p1; cubicControl = null
        break
      }
      case 't': {
        if (!hasNumbers(2)) throw new Error('The SVG contains an incomplete smooth quadratic command.')
        const p1: Point = ['q', 't'].includes(previousCommand.toLowerCase()) && quadraticControl
          ? [2 * x - quadraticControl[0], 2 * y - quadraticControl[1]] : [x, y]
        const p2 = point(relative)
        addQuadratic(before, p1, p2)
        x = p2[0]; y = p2[1]
        quadraticControl = p1; cubicControl = null
        break
      }
      default:
        throw new Error('This SVG uses an unsupported path command (' + command + '). Export it again with the PNG/JPEG vectorizer.')
    }
    previousCommand = command
  }
  if (points.length) flush(false)
  return result
}

function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length <= 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = 1; keep[points.length - 1] = 1
  const stack: Array<[number, number]> = [[0, points.length - 1]]
  const limit = tolerance * tolerance
  while (stack.length) {
    const [first, last] = stack.pop()!
    const a = points[first], b = points[last]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const lengthSq = dx * dx + dy * dy
    let best = limit, bestIndex = -1
    for (let j = first + 1; j < last; j++) {
      const p = points[j]
      const t = lengthSq ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq)) : 0
      const px = a[0] + t * dx, py = a[1] + t * dy
      const dist = (p[0] - px) ** 2 + (p[1] - py) ** 2
      if (dist > best) { best = dist; bestIndex = j }
    }
    if (bestIndex >= 0) {
      keep[bestIndex] = 1
      stack.push([first, bestIndex], [bestIndex, last])
    }
  }
  const output = points.filter((_, index) => keep[index] === 1)
  return output.length >= 3 ? output : [points[0], points[Math.floor(points.length / 2)], points[points.length - 1]]
}

function parseColor(color: string): number[] {
  const value = color.trim().toLowerCase()
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1]
  if (!hex) return [0, 0, 0, 1]
  const expanded = hex.length === 3 ? hex.split('').map(part => part + part).join('') : hex
  return [0, 2, 4].map(index => Number.parseInt(expanded.slice(index, index + 2), 16) / 255).concat(1)
}

function extractSvg(svg: string) {
  const root = svg.match(/<svg\b([^>]*)>/i)?.[1] || ''
  if (!root) throw new Error('The vectorizer output does not contain an SVG root element.')
  const viewBoxText = root.match(/\bviewBox=["']([^"']+)["']/i)?.[1]
  const viewBox = viewBoxText?.trim().split(/[ ,]+/).map(Number)
  const width = Number(viewBox?.[2] || root.match(/\bwidth=["']([\d.]+)/i)?.[1] || 512)
  const height = Number(viewBox?.[3] || root.match(/\bheight=["']([\d.]+)/i)?.[1] || 512)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error('The SVG canvas dimensions are invalid.')
  const paths: VectorPath[] = []
  for (const match of svg.matchAll(/<path\b([^>]*)>/gi)) {
    const attrs = match[1]
    const d = attrs.match(/\bd=["']([\s\S]*?)["']/i)?.[1]
    if (!d) continue
    const styleFill = attrs.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/i)?.[1]
    const fill = attrs.match(/\bfill=["']([^"']+)["']/i)?.[1] || styleFill || '#000000'
    if (fill.toLowerCase() === 'none' || fill.toLowerCase() === 'transparent') continue
    paths.push({ d, fill })
  }
  if (!paths.length) throw new Error('The SVG contains no filled <path> elements. Re-vectorize the image or upload a PNG/JPEG source.')
  return { width, height, paths }
}

function isFullCanvasBackground(path: VectorPath, width: number, height: number): boolean {
  try {
    const points = parsePath(path.d).flatMap(subpath => subpath.points)
    if (!points.length) return false
    const xs = points.map(point => point[0]), ys = points.map(point => point[1])
    return Math.min(...xs) <= 1 && Math.min(...ys) <= 1 && Math.max(...xs) >= width - 1 && Math.max(...ys) >= height - 1
  } catch { return false }
}

function makeLottie(groups: Map<string, unknown[]>) {
  const shapes = Array.from(groups.entries()).map(([color, paths], index) => ({
    ty: 'gr',
    it: [...paths, { ty: 'fl', c: { a: 0, k: parseColor(color) }, o: { a: 0, k: 100 }, r: 1, bm: 0, nm: 'Fill' }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, nm: 'Transform' }],
    nm: color, np: paths.length + 2, cix: 2, bm: 0, ix: index + 1, mn: 'ADBE Vector Group', hd: false,
  }))
  return {
    v: '5.7.4', fr: 60, ip: 0, op: 180, w: 512, h: 512, nm: 'Telegram Sticker', ddd: 0, assets: [],
    layers: [{
      ddd: 0, ind: 1, ty: 4, nm: 'Sticker Artwork', sr: 1,
      ks: {
        o: { a: 0, k: 100 }, r: { a: 0, k: 0 },
        p: { a: 0, k: [256, 256, 0] }, a: { a: 0, k: [256, 256, 0] },
        s: { a: 1, k: [
          { t: 0, s: [97, 97, 100], e: [100, 100, 100], o: { x: [0.333], y: [0.333] }, i: { x: [0.667], y: [0.667] }, h: 0 },
          { t: 90, s: [100, 100, 100], e: [97, 97, 100], o: { x: [0.333], y: [0.333] }, i: { x: [0.667], y: [0.667] }, h: 0 },
          { t: 180, s: [97, 97, 100] },
        ] },
      },
      ao: 0, shapes, ip: 0, op: 180, st: 0, bm: 0,
    }],
  }
}

export function createTelegramTgs(svg: string, removeBackground = true) {
  const parsed = extractSvg(svg)
  const sourcePaths = removeBackground && isFullCanvasBackground(parsed.paths[0], parsed.width, parsed.height) ? parsed.paths.slice(1) : parsed.paths
  const scale = 512 / Math.max(parsed.width, parsed.height)
  const offsetX = (512 - parsed.width * scale) / 2
  const offsetY = (512 - parsed.height * scale) / 2
  let best: Buffer | null = null
  let bestTolerance = 0
  let finalPathCount = 0
  for (const tolerance of [1.5, 2, 2.5, 3, 4, 5, 7, 9, 12, 16, 20]) {
    const groups = new Map<string, unknown[]>()
    let pathCount = 0
    let vertexCount = 0
    for (const source of sourcePaths) {
      const color = source.fill.toUpperCase()
      for (const subpath of parsePath(source.d)) {
        if (subpath.points.length < 3) continue
        const reduced = simplify(subpath.points, tolerance)
        const vertices = reduced.map(([x, y]) => [Math.round(Math.max(0, Math.min(512, x * scale + offsetX)) * 10) / 10, Math.round(Math.max(0, Math.min(512, y * scale + offsetY)) * 10) / 10])
        if (vertices.length < 3) continue
        vertexCount += vertices.length
        const zeros = vertices.map(() => [0, 0])
        const shape = { ty: 'sh', ks: { a: 0, k: { i: zeros, o: zeros, v: vertices, c: subpath.closed } }, nm: 'Path', mn: 'ADBE Vector Shape - Group', hd: false }
        const list = groups.get(color) || []
        list.push(shape); groups.set(color, list); pathCount++
      }
    }
    if (!pathCount || vertexCount > 20000) throw new Error('The artwork contains too much vector detail for Telegram. Reduce colours or increase speckle filtering.')
    const zipped = gzipSync(Buffer.from(JSON.stringify(makeLottie(groups)), 'utf8'), { level: 9 })
    best = zipped; bestTolerance = tolerance; finalPathCount = pathCount
    if (zipped.byteLength <= 64 * 1024) break
  }
  if (!best || best.byteLength > 64 * 1024) throw new Error('This artwork is still larger than Telegram’s 64 KB animated-sticker limit. Reduce the colour count or simplify the source artwork.')
  return { buffer: best, pathCount: finalPathCount, tolerance: bestTolerance }
}

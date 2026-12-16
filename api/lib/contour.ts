export type TraceQuality = 'auto' | 'detail' | 'balanced' | 'compact'

type Point = { x: number; y: number }
type Cluster = { r: number; g: number; b: number; count: number; border: number }

export type ContourTrace = {
  svg: string
  palette: string[]
  coverage: number
  vertices: number
  loops: number
}

const QUALITY = {
  detail: { epsilon: 0.26, minArea: 1.2, maxVertices: 4200 },
  auto: { epsilon: 0.4, minArea: 2.5, maxVertices: 3200 },
  balanced: { epsilon: 0.62, minArea: 4, maxVertices: 2400 },
  compact: { epsilon: 0.95, minArea: 7, maxVertices: 1600 },
} as const

function hex(cluster: Cluster): string {
  return '#' + [cluster.r, cluster.g, cluster.b]
    .map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0'))
    .join('')
}

function distance(r: number, g: number, b: number, cluster: Cluster): number {
  return Math.hypot(r - cluster.r, g - cluster.g, b - cluster.b)
}

function findPalette(rgba: Buffer, width: number, height: number): { clusters: Cluster[]; coverage: number } | null {
  const bins = new Map<number, Cluster & { sr: number; sg: number; sb: number }>()
  let opaque = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (rgba[i + 3] < 200) continue
      opaque++
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      const bin = bins.get(key) || { r: 0, g: 0, b: 0, sr: 0, sg: 0, sb: 0, count: 0, border: 0 }
      bin.sr += r; bin.sg += g; bin.sb += b; bin.count++
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) bin.border++
      bins.set(key, bin)
    }
  }
  if (!opaque) return null

  const sorted = [...bins.values()]
    .map(bin => ({
      r: bin.sr / bin.count, g: bin.sg / bin.count, b: bin.sb / bin.count,
      count: bin.count, border: bin.border,
    }))
    .sort((a, b) => b.count - a.count)

  // Merge neighbouring colour bins (anti-aliasing and JPEG-ish noise) into
  // real ink colours. A 30-unit RGB radius keeps distinct flat inks apart
  // while collapsing the fringe bins around each one.
  const clusters: Cluster[] = []
  for (const candidate of sorted) {
    const existing = clusters.find(cluster => distance(candidate.r, candidate.g, candidate.b, cluster) <= 30)
    if (existing) {
      const total = existing.count + candidate.count
      existing.r = (existing.r * existing.count + candidate.r * candidate.count) / total
      existing.g = (existing.g * existing.count + candidate.g * candidate.count) / total
      existing.b = (existing.b * existing.count + candidate.b * candidate.count) / total
      existing.count = total
      existing.border += candidate.border
    } else if (clusters.length < 32) {
      clusters.push({ ...candidate })
    }
  }

  const significant = clusters.filter(cluster => cluster.count >= Math.max(10, opaque * 0.00015))
  if (!significant.length || significant.length > 24) return null

  let covered = 0
  let distanceSum = 0
  let farPixels = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue
    let nearest = Infinity
    for (const cluster of significant) {
      nearest = Math.min(nearest, distance(rgba[i], rgba[i + 1], rgba[i + 2], cluster))
    }
    if (nearest <= 46) covered++
    distanceSum += Math.min(nearest, 80)
    if (nearest > 22) farPixels++
  }
  let visibleCount = 0
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] >= 128) visibleCount++
  const coverage = covered / Math.max(1, visibleCount)
  const meanDistance = distanceSum / Math.max(1, visibleCount)
  // Flat artwork is almost entirely explained by its palette, with pixels
  // sitting on the ink colours (mean distance near zero). A gradient can
  // pass a loose coverage test by banding, so it is rejected on distance:
  // gradients and photographs stay on the VTracer path.
  if (coverage < 0.93 || meanDistance > 7 || farPixels / Math.max(1, visibleCount) > 0.08) return null
  return { clusters: significant, coverage }
}

function membershipField(
  rgba: Buffer, width: number, height: number, clusters: Cluster[], target: number,
): Float32Array {
  const field = new Float32Array(width * height)
  for (let pixel = 0; pixel < width * height; pixel++) {
    const i = pixel * 4
    const alpha = rgba[i + 3] / 255
    if (alpha <= 0.01) continue
    let total = 1 - alpha
    let mine = 0
    for (let c = 0; c < clusters.length; c++) {
      const d = distance(rgba[i], rgba[i + 1], rgba[i + 2], clusters[c])
      const weight = alpha * Math.exp(-((d / 30) ** 2))
      total += weight
      if (c === target) mine = weight
    }
    field[pixel] = total > 0 ? mine / total : 0
  }
  return field
}

function key(point: Point): string {
  return Math.round(point.x * 1000) + ',' + Math.round(point.y * 1000)
}

/** Marching squares at the 50% membership level, with sub-pixel edge points. */
function extractLoops(field: Float32Array, width: number, height: number): Point[][] {
  const value = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : field[y * width + x]
  const segments: Array<[Point, Point]> = []

  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      // Pixel centres sit at integer coordinates; the artwork outline is the
      // 0.5 level set between neighbouring centres.
      const corners: Array<{ x: number; y: number; v: number }> = [
        { x, y, v: value(x, y) },
        { x: x + 1, y, v: value(x + 1, y) },
        { x: x + 1, y: y + 1, v: value(x + 1, y + 1) },
        { x, y: y + 1, v: value(x, y + 1) },
      ]
      const crossings: Array<{ edge: number; point: Point }> = []
      for (let edge = 0; edge < 4; edge++) {
        const a = corners[edge]
        const b = corners[(edge + 1) % 4]
        if ((a.v >= 0.5) === (b.v >= 0.5)) continue
        const t = (0.5 - a.v) / (b.v - a.v)
        crossings.push({ edge, point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } })
      }
      if (crossings.length === 2) {
        segments.push([crossings[0].point, crossings[1].point])
      } else if (crossings.length === 4) {
        // Saddle: pair crossings around the corners that share the centre's side.
        const centre = corners.reduce((sum, corner) => sum + corner.v, 0) / 4
        const byEdge = new Map(crossings.map(crossing => [crossing.edge, crossing.point]))
        const pairs: Array<[number, number]> = centre >= 0.5
          ? [[0, 1], [2, 3]]
          : [[3, 0], [1, 2]]
        for (const [a, b] of pairs) segments.push([byEdge.get(a)!, byEdge.get(b)!])
      }
    }
  }

  const adjacency = new Map<string, Array<{ point: Point; segment: number }>>()
  segments.forEach(([a, b], index) => {
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const list = adjacency.get(key(from)) || []
      list.push({ point: to, segment: index })
      adjacency.set(key(from), list)
    }
  })

  const used = new Uint8Array(segments.length)
  const loops: Point[][] = []
  for (let start = 0; start < segments.length; start++) {
    if (used[start]) continue
    used[start] = 1
    const loop: Point[] = [segments[start][0], segments[start][1]]
    let current = segments[start][1]
    for (let guard = 0; guard <= segments.length; guard++) {
      if (key(current) === key(loop[0])) break
      const next = (adjacency.get(key(current)) || []).find(entry => !used[entry.segment])
      if (!next) break
      used[next.segment] = 1
      current = next.point
      if (key(current) !== key(loop[0])) loop.push(current)
    }
    if (loop.length >= 3) loops.push(loop)
  }
  return loops
}

function loopArea(loop: Point[]): number {
  let area = 0
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]
    const b = loop[(i + 1) % loop.length]
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area / 2)
}

function perpendicularDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (!length) return Math.hypot(point.x - a.x, point.y - a.y)
  return Math.abs(dy * point.x - dx * point.y + b.x * a.y - b.y * a.x) / length
}

function simplifyChain(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points
  let farthest = -1
  let maxDistance = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDistance(points[i], points[0], points[points.length - 1])
    if (d > maxDistance) { maxDistance = d; farthest = i }
  }
  if (farthest < 0 || maxDistance <= epsilon) return [points[0], points[points.length - 1]]
  const left = simplifyChain(points.slice(0, farthest + 1), epsilon)
  const right = simplifyChain(points.slice(farthest), epsilon)
  return [...left.slice(0, -1), ...right]
}

function simplifyLoop(loop: Point[], epsilon: number): Point[] {
  if (loop.length <= 4) return loop
  // Split the closed loop at its two most distant points, then RDP each half.
  let a = 0, b = 0, best = -1
  for (let i = 0; i < loop.length; i++) {
    for (let j = i + 1; j < loop.length; j++) {
      const d = (loop[i].x - loop[j].x) ** 2 + (loop[i].y - loop[j].y) ** 2
      if (d > best) { best = d; a = i; b = j }
    }
  }
  const first = loop.slice(a, b + 1)
  const second = [...loop.slice(b), ...loop.slice(0, a + 1)]
  const simplified = [
    ...simplifyChain(first, epsilon).slice(0, -1),
    ...simplifyChain(second, epsilon).slice(0, -1),
  ]
  return simplified.length >= 3 ? simplified : loop
}

function format(value: number): string {
  return String(Math.round(value * 100) / 100)
}

function loopToPath(loop: Point[]): string {
  const count = loop.length
  const isCorner = loop.map((point, index) => {
    const prev = loop[(index - 1 + count) % count]
    const next = loop[(index + 1) % count]
    const v1 = { x: point.x - prev.x, y: point.y - prev.y }
    const v2 = { x: next.x - point.x, y: next.y - point.y }
    const lengths = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)
    if (!lengths) return true
    const cosine = (v1.x * v2.x + v1.y * v2.y) / lengths
    // Turn sharper than ~42 degrees stays a real corner; gentler runs are
    // smoothed with Catmull-Rom cubics so rounded edges stay round without
    // the spline overshoot that made straight edges look wavy.
    return cosine < 0.74
  })

  let d = `M${format(loop[0].x)} ${format(loop[0].y)}`
  for (let i = 0; i < count; i++) {
    const p0 = loop[(i - 1 + count) % count]
    const p1 = loop[i]
    const p2 = loop[(i + 1) % count]
    const p3 = loop[(i + 2) % count]
    if (!isCorner[i] && !isCorner[(i + 1) % count]) {
      // Clamp tangents to a third of this segment: a short segment next to a
      // long straight edge must not inherit the long edge's tangent and bulge.
      const segmentLength = Math.hypot(p2.x - p1.x, p2.y - p1.y)
      const clampTangent = (dx: number, dy: number) => {
        const length = Math.hypot(dx, dy)
        const max = segmentLength / 3
        return length > max && length > 0
          ? { x: (dx / length) * max, y: (dy / length) * max }
          : { x: dx, y: dy }
      }
      const t1 = clampTangent((p2.x - p0.x) / 6, (p2.y - p0.y) / 6)
      const t2 = clampTangent((p3.x - p1.x) / 6, (p3.y - p1.y) / 6)
      const c1 = { x: p1.x + t1.x, y: p1.y + t1.y }
      const c2 = { x: p2.x - t2.x, y: p2.y - t2.y }
      d += `C${format(c1.x)} ${format(c1.y)} ${format(c2.x)} ${format(c2.y)} ${format(p2.x)} ${format(p2.y)}`
    } else {
      d += `L${format(p2.x)} ${format(p2.y)}`
    }
  }
  return d + 'Z'
}

/**
 * Exact-contour tracer for flat-colour artwork (icons, logos, emoji, simple
 * stickers). It traces the sub-pixel 50% alpha/colour boundary of each ink
 * colour, so straight edges stay straight and corners stay corners instead
 * of being approximated by a generic spline fitter. Returns null for
 * gradients, photographs and other artwork a palette cannot explain.
 */
export function traceFlatArtwork(
  rgba: Buffer,
  width: number,
  height: number,
  quality: TraceQuality,
  removeBackground: boolean,
): ContourTrace | null {
  if (!width || !height || width * height > 6_000_000) return null
  const found = findPalette(rgba, width, height)
  if (!found) return null
  const { clusters, coverage } = found
  const settings = QUALITY[quality]
  const scale = Math.max(width, height) / 512
  const epsilon = settings.epsilon * Math.max(0.6, scale)
  const minArea = settings.minArea * scale * scale

  const borderTotal = 2 * width + 2 * height
  // Aliased or highly detailed flat art can produce thousands of staircase
  // vertices at the base tolerance; retry with a coarser tolerance so the
  // outline stays smooth and the TGS stays small.
  for (const epsilonScale of [1, 1.8, 3]) {
  const paths: Array<{ d: string; fill: string; area: number; vertices: number; loops: number }> = []
  let totalVertices = 0
  let totalLoops = 0
  let overflow = false

  for (let c = 0; c < clusters.length; c++) {
    const cluster = clusters[c]
    // An opaque border-to-border colour is the background when the user asked
    // for background removal; the client flood-fill usually handled it, this
    // covers direct API uploads.
    if (removeBackground && cluster.border > borderTotal * 0.92 && clusters.length > 1) continue
    const field = membershipField(rgba, width, height, clusters, c)
    const loops = extractLoops(field, width, height)
      .filter(loop => loopArea(loop) >= minArea)
    if (!loops.length) continue
    const simplified = loops.map(loop => simplifyLoop(loop, epsilon * epsilonScale))
    const vertices = simplified.reduce((sum, loop) => sum + loop.length, 0)
    totalVertices += vertices
    totalLoops += simplified.length
    if (totalVertices > settings.maxVertices || totalLoops > 900) { overflow = true; break }
    paths.push({
      d: simplified.map(loopToPath).join(''),
      fill: hex(cluster),
      area: loops.reduce((sum, loop) => sum + loopArea(loop), 0),
      vertices,
      loops: simplified.length,
    })
  }
  if (overflow) continue
  if (!paths.length) return null
  if (totalVertices > 1100 && epsilonScale < 3 && quality !== 'detail') continue

  // Largest ink first so small details paint on top of the fills under them.
  paths.sort((a, b) => b.area - a.area)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 ${width} ${height}">` +
    paths.map(path => `<path d="${path.d}" fill="${path.fill}" fill-rule="evenodd"/>`).join('') +
    '</svg>'
  return {
    svg,
    palette: clusters.map(hex),
    coverage,
    vertices: totalVertices,
    loops: totalLoops,
  }
  }
  return null
}

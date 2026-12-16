export type TraceQuality = 'auto' | 'detail' | 'balanced' | 'compact'

type Point = { x: number; y: number }
type Cluster = { r: number; g: number; b: number; alpha: number; count: number; border: number }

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
  // Candidate ink pixels: opaque pixels, plus semi-transparent pixels whose
  // neighbours share their colour and alpha (the interior of a glass/ghost
  // fill). Anti-aliased edge pixels fail the neighbour test, so they do not
  // invent extra alpha bands around opaque shapes.
  const candidate = new Uint8Array(width * height)
  let candidateCount = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x
      const i = pixel * 4
      const alpha = rgba[i + 3]
      if (alpha < 40) continue
      if (alpha >= 245) {
        candidate[pixel] = 1
        candidateCount++
        continue
      }
      let stable = true
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) { stable = false; break }
        const j = (ny * width + nx) * 4
        if (Math.abs(rgba[j + 3] - alpha) > 14 ||
            Math.hypot(rgba[j] - rgba[i], rgba[j + 1] - rgba[i + 1], rgba[j + 2] - rgba[i + 2]) > 24) {
          stable = false
          break
        }
      }
      if (stable) {
        candidate[pixel] = 1
        candidateCount++
      }
    }
  }
  if (!candidateCount) return null

  const bins = new Map<number, Cluster & { sr: number; sg: number; sb: number; sa: number }>()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x
      if (!candidate[pixel]) continue
      const i = pixel * 4
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], a = rgba[i + 3]
      const key = (((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)) * 8 + (a >> 5)
      const bin = bins.get(key) || { r: 0, g: 0, b: 0, alpha: 0, sr: 0, sg: 0, sb: 0, sa: 0, count: 0, border: 0 }
      bin.sr += r; bin.sg += g; bin.sb += b; bin.sa += a; bin.count++
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) bin.border++
      bins.set(key, bin)
    }
  }

  const sorted = [...bins.values()]
    .map(bin => ({
      r: bin.sr / bin.count, g: bin.sg / bin.count, b: bin.sb / bin.count,
      alpha: bin.sa / bin.count / 255,
      count: bin.count, border: bin.border,
    }))
    .sort((a, b) => b.count - a.count)

  // Merge neighbouring colour/alpha bins (anti-aliasing and JPEG-ish noise)
  // into real ink colours. A 30-unit RGB radius and a small alpha radius
  // keep distinct flat inks apart while collapsing fringe bins around each.
  const clusters: Cluster[] = []
  for (const item of sorted) {
    const existing = clusters.find(cluster =>
      distance(item.r, item.g, item.b, cluster) <= 30 &&
      Math.abs(item.alpha - cluster.alpha) <= 0.16)
    if (existing) {
      const total = existing.count + item.count
      existing.r = (existing.r * existing.count + item.r * item.count) / total
      existing.g = (existing.g * existing.count + item.g * item.count) / total
      existing.b = (existing.b * existing.count + item.b * item.count) / total
      existing.alpha = (existing.alpha * existing.count + item.alpha * item.count) / total
      existing.count = total
      existing.border += item.border
    } else if (clusters.length < 32) {
      clusters.push({ ...item })
    }
  }

  const significant = clusters.filter(cluster => cluster.count >= Math.max(10, candidateCount * 0.00015))
  if (!significant.length || significant.length > 24) return null

  // Coverage is judged on candidate ink pixels: flat artwork sits on its
  // palette colours and alphas, while a gradient's interior pixels are far
  // from any small palette and get rejected to the VTracer path instead of
  // being banded.
  let covered = 0
  let distanceSum = 0
  let farPixels = 0
  for (let pixel = 0; pixel < width * height; pixel++) {
    if (!candidate[pixel]) continue
    const i = pixel * 4
    const alpha = rgba[i + 3] / 255
    let nearest = Infinity
    let nearestAlpha = Infinity
    for (const cluster of significant) {
      const d = distance(rgba[i], rgba[i + 1], rgba[i + 2], cluster)
      const combined = d + Math.abs(alpha - cluster.alpha) * 90
      if (combined < nearest) {
        nearest = combined
        nearestAlpha = Math.abs(alpha - cluster.alpha)
      }
    }
    if (nearest <= 52) covered++
    distanceSum += Math.min(nearest, 90)
    if (nearest > 28 || nearestAlpha > 0.2) farPixels++
  }
  const coverage = covered / candidateCount
  const meanDistance = distanceSum / candidateCount
  if (coverage < 0.93 || meanDistance > 8 || farPixels / candidateCount > 0.08) return null
  return { clusters: significant, coverage }
}

function membershipField(
  rgba: Buffer, width: number, height: number, clusters: Cluster[], target: number,
): Float32Array {
  const field = new Float32Array(width * height)
  const ink = clusters[target]
  for (let pixel = 0; pixel < width * height; pixel++) {
    const i = pixel * 4
    const alpha = rgba[i + 3] / 255
    if (alpha <= 0.01) continue
    // Coverage of this ink at the pixel: for an opaque ink alpha is the
    // coverage; for a semi-transparent ink with intrinsic alpha A, a fully
    // covered pixel has alpha A, so coverage is alpha / A.
    const coverage = Math.min(1, alpha / Math.max(ink.alpha, 0.18))
    let total = 0.02
    let mine = 0
    for (let c = 0; c < clusters.length; c++) {
      const cluster = clusters[c]
      const d = distance(rgba[i], rgba[i + 1], rgba[i + 2], cluster)
      const colourAffinity = Math.exp(-((d / 30) ** 2))
      const alphaAffinity = 0.35 + 0.65 * Math.exp(-(((alpha - cluster.alpha) / 0.3) ** 2))
      const weight = colourAffinity * alphaAffinity
      total += weight
      if (c === target) mine = weight
    }
    field[pixel] = coverage * (mine / total)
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
  const paths: Array<{ d: string; fill: string; opacity: number; area: number; vertices: number; loops: number }> = []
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
      opacity: cluster.alpha,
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
    paths.map(path => `<path d="${path.d}" fill="${path.fill}"${path.opacity < 0.98 ? ` fill-opacity="${Math.round(path.opacity * 1000) / 1000}"` : ''} fill-rule="evenodd"/>`).join('') +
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

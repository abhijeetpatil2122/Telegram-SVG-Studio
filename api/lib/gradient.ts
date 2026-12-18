import { traceFlatArtwork } from './contour.js'

export type GradientTrace = { svg: string; error: number; kind: 'linear' | 'radial' }

type Pt = { x: number; y: number; r: number; g: number; b: number }
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map(v => clamp(v).toString(16).padStart(2, '0')).join('')

function solve3(m: number[][], v: number[]): number[] | null {
  const a = m.map((row, i) => [...row, v[i]])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r
    if (Math.abs(a[p][c]) < 1e-9) return null
    ;[a[c], a[p]] = [a[p], a[c]]
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = a[r][c] / a[c][c]
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k]
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]]
}

/**
 * Fit a single linear/radial gradient to artwork whose colour varies
 * smoothly across one shape (orbs, glossy icons, shaded faces). Returns
 * null unless the fit is genuinely good, so flat/multi-colour art keeps
 * using the contour/VTracer candidates. The shape outline comes from the
 * exact contour tracer on the alpha mask.
 */
export function traceGradientArtwork(
  rgba: Buffer, width: number, height: number,
): GradientTrace | null {
  const pts: Pt[] = []
  const step = Math.max(1, Math.floor(width * height / 9000))
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9
  for (let i = 0; i < width * height; i += step) {
    const o = i * 4
    if (rgba[o + 3] < 245) continue
    const x = i % width, y = Math.floor(i / width)
    pts.push({ x, y, r: rgba[o], g: rgba[o + 1], b: rgba[o + 2] })
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  if (pts.length < 200) return null
  // Colour range must be real, else this is flat art.
  let range = 0
  for (const ch of ['r', 'g', 'b'] as const) {
    let lo = 255, hi = 0
    for (const p of pts) { lo = Math.min(lo, p[ch]); hi = Math.max(hi, p[ch]) }
    range = Math.max(range, hi - lo)
  }
  if (range < 40) return null

  // Linear least squares: colour = a + b*x + c*y per channel.
  const n = pts.length
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
  for (const p of pts) { sx += p.x; sy += p.y; sxx += p.x * p.x; syy += p.y * p.y; sxy += p.x * p.y }
  const normal = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]]
  const linCoef: number[][] = []
  for (const ch of ['r', 'g', 'b'] as const) {
    let sv = 0, sxv = 0, syv = 0
    for (const p of pts) { sv += p[ch]; sxv += p.x * p[ch]; syv += p.y * p[ch] }
    const coef = solve3(normal, [sv, sxv, syv])
    if (!coef) return null
    linCoef.push(coef)
  }
  const linAt = (x: number, y: number) => linCoef.map(([a, b, c]) => a + b * x + c * y)
  let linErr = 0
  for (const p of pts) {
    const [r, g, b] = linAt(p.x, p.y)
    linErr += (r - p.r) ** 2 + (g - p.g) ** 2 + (b - p.b) ** 2
  }
  linErr = Math.sqrt(linErr / (n * 3))

  // Radial: grid-search centre, colour = a + b*distance per channel.
  let bestRadial: { cx: number; cy: number; coef: number[][]; err: number; maxD: number } | null = null
  for (let gy = 0; gy <= 8; gy++) for (let gx = 0; gx <= 8; gx++) {
    const cx = minX + (maxX - minX) * gx / 8
    const cy = minY + (maxY - minY) * gy / 8
    let sd = 0, sdd = 0, maxD = 0
    const sums = [0, 0, 0], dsums = [0, 0, 0]
    for (const p of pts) {
      const d = Math.hypot(p.x - cx, p.y - cy)
      sd += d; sdd += d * d; maxD = Math.max(maxD, d)
      sums[0] += p.r; sums[1] += p.g; sums[2] += p.b
      dsums[0] += d * p.r; dsums[1] += d * p.g; dsums[2] += d * p.b
    }
    const det = n * sdd - sd * sd
    if (Math.abs(det) < 1e-9) continue
    const coef = sums.map((sv, i) => [(sv * sdd - sd * dsums[i]) / det, (n * dsums[i] - sd * sv) / det])
    let err = 0
    for (const p of pts) {
      const d = Math.hypot(p.x - cx, p.y - cy)
      err += (coef[0][0] + coef[0][1] * d - p.r) ** 2
        + (coef[1][0] + coef[1][1] * d - p.g) ** 2
        + (coef[2][0] + coef[2][1] * d - p.b) ** 2
    }
    err = Math.sqrt(err / (n * 3))
    if (!bestRadial || err < bestRadial.err) bestRadial = { cx, cy, coef, err, maxD }
  }

  const useRadial = bestRadial !== null && bestRadial.err < linErr * 0.85
  const error = useRadial ? bestRadial!.err : linErr
  if (error > 16) return null

  // Shape outline from alpha mask via exact contour tracer.
  const mask = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    if (rgba[o + 3] > 128) { mask[o] = 255; mask[o + 1] = 255; mask[o + 2] = 255; mask[o + 3] = 255 }
  }
  const shape = traceFlatArtwork(mask, width, height, 'auto', false)
  if (!shape) return null
  const ds = [...shape.svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(m => m[1])
  if (!ds.length) return null

  let defs: string
  if (useRadial && bestRadial) {
    const { cx, cy, coef, maxD } = bestRadial
    const stops = [0, 0.5, 1].map(t => {
      const d = t * maxD
      return `<stop offset="${t}" stop-color="${hex(coef[0][0] + coef[0][1] * d, coef[1][0] + coef[1][1] * d, coef[2][0] + coef[2][1] * d)}"/>`
    }).join('')
    defs = `<radialGradient id="grad" gradientUnits="userSpaceOnUse" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${maxD.toFixed(1)}">${stops}</radialGradient>`
  } else {
    const bx = (linCoef[0][1] + linCoef[1][1] + linCoef[2][1]) / 3
    const by = (linCoef[0][2] + linCoef[1][2] + linCoef[2][2]) / 3
    const len = Math.hypot(bx, by) || 1
    const dx = bx / len, dy = by / len
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
    let lo = 1e9, hi = -1e9
    for (const p of pts) {
      const t = (p.x - cx) * dx + (p.y - cy) * dy
      lo = Math.min(lo, t); hi = Math.max(hi, t)
    }
    const x1 = cx + dx * lo, y1 = cy + dy * lo, x2 = cx + dx * hi, y2 = cy + dy * hi
    const stops = [0, 0.5, 1].map(t => {
      const [r, g, b] = linAt(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
      return `<stop offset="${t}" stop-color="${hex(r, g, b)}"/>`
    }).join('')
    defs = `<linearGradient id="grad" gradientUnits="userSpaceOnUse" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}">${stops}</linearGradient>`
  }
  const paths = ds.map(d => `<path d="${d}" fill="url(#grad)" fill-rule="evenodd"/>`).join('')
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><defs>${defs}</defs>${paths}</svg>`,
    error,
    kind: useRadial ? 'radial' : 'linear',
  }
}

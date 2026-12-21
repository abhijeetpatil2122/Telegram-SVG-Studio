/**
 * Render-back scoring for the candidate tournament: rasterizes a traced
 * SVG on a 160x160 grid and measures premultiplied colour + alpha error
 * against the source PNG. Lower is better.
 */
export type SourceImage = { data: Buffer; width: number; height: number }

type FillFn = (x: number, y: number) => [number, number, number, number]
type Poly = { subpaths: [number, number][][]; fill: FillFn; bbox: [number, number, number, number] }
function parseGradients(svg: string): Map<string, FillFn> {
  const map = new Map<string, FillFn>()
  for (const m of svg.matchAll(/<(linearGradient|radialGradient)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const attrs = m[2]
    const num = (name: string, fallback: number) => {
      const v = attrs.match(new RegExp(name + '="([\\d.\\-]+)"'))?.[1]
      return v === undefined ? fallback : Number(v)
    }
    const stops = [...m[3].matchAll(/<stop\b([^>]*?)\/>/g)].map(sm => {
      const off = Number(sm[1].match(/offset="([\d.]+)"/)?.[1] ?? 0)
      const col = sm[1].match(/stop-color="#([0-9a-f]{6})"/i)?.[1] || '000000'
      return { off, rgb: [parseInt(col.slice(0,2),16), parseInt(col.slice(2,4),16), parseInt(col.slice(4,6),16)] as number[] }
    }).sort((a, b) => a.off - b.off)
    if (!stops.length) continue
    const id = attrs.match(/id="([^"]+)"/)?.[1]
    if (!id) continue
    const at = (t: number): [number, number, number, number] => {
      const tt = Math.max(0, Math.min(1, t))
      let a = stops[0], b = stops[stops.length - 1]
      for (let i = 0; i < stops.length - 1; i++) if (tt >= stops[i].off && tt <= stops[i + 1].off) { a = stops[i]; b = stops[i + 1]; break }
      const f = b.off > a.off ? (tt - a.off) / (b.off - a.off) : 0
      return [a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f, a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f, a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f, 1]
    }
    if (m[1] === 'linearGradient') {
      const x1 = num('x1', 0), y1 = num('y1', 0), x2 = num('x2', 1), y2 = num('y2', 0)
      const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1
      map.set(id, (x, y) => at(((x - x1) * dx + (y - y1) * dy) / len2))
    } else {
      const cx = num('cx', 0), cy = num('cy', 0), r = num('r', 1) || 1
      map.set(id, (x, y) => at(Math.hypot(x - cx, y - cy) / r))
    }
  }
  return map
}
function parseFill(attrs: string, gradients: Map<string, FillFn>): FillFn | null {
  const m = attrs.match(/fill="([^"]+)"/) || attrs.match(/fill='([^']+)'/)
  const v = (m?.[1] || '#000').trim()
  if (v === 'none') return null
  const ref = v.match(/url\(#([^)]+)\)/)
  if (ref) return gradients.get(ref[1]) || null
  let rgb: [number, number, number] | null = null
  const hex = v.match(/^#([0-9a-f]{3,8})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = h.split('').map(c => c + c).join('')
    rgb = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const fn = v.match(/rgba?\(([^)]+)\)/)
  if (fn) { const p = fn[1].split(',').map(Number); rgb = [p[0], p[1], p[2]] }
  if (!rgb) return null
  const op = Number(attrs.match(/fill-opacity="([\d.]+)"/)?.[1] ?? attrs.match(/\bopacity="([\d.]+)"/)?.[1] ?? 1)
  const rgba: [number, number, number, number] = [rgb[0], rgb[1], rgb[2], Math.max(0, Math.min(1, op))]
  return () => rgba
}
function flatten(d: string): [number, number][][] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || []
  const polys: [number, number][][] = []
  let cur: [number, number][] = []
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, pcx = 0, pcy = 0
  const num = () => Number(tokens[i++])
  const push = () => { if (cur.length > 2) polys.push(cur); cur = [] }
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    if (C === 'Z') { push(); x = sx; y = sy; cmd = ''; continue }
    if (C === 'M') {
      push()
      x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); sx = x; sy = y
      cur = [[x, y]]; cmd = rel ? 'l' : 'L'; continue
    }
    if (C === 'L') { x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); cur.push([x, y]); continue }
    if (C === 'H') { x = num() + (rel ? x : 0); cur.push([x, y]); continue }
    if (C === 'V') { y = num() + (rel ? y : 0); cur.push([x, y]); continue }
    if (C === 'C' || C === 'S') {
      let c1x: number, c1y: number
      if (C === 'C') { c1x = num() + (rel ? x : 0); c1y = num() + (rel ? y : 0) }
      else { c1x = 2 * x - pcx; c1y = 2 * y - pcy }
      const c2x = num() + (rel ? x : 0), c2y = num() + (rel ? y : 0)
      const ex = num() + (rel ? x : 0), ey = num() + (rel ? y : 0)
      for (let s = 1; s <= 12; s++) {
        const t = s / 12, u = 1 - t
        cur.push([
          u ** 3 * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * ex,
          u ** 3 * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * ey,
        ])
      }
      pcx = c2x; pcy = c2y; x = ex; y = ey; continue
    }
    if (C === 'Q' || C === 'T') {
      let cx: number, cy: number
      if (C === 'Q') { cx = num() + (rel ? x : 0); cy = num() + (rel ? y : 0) }
      else { cx = 2 * x - pcx; cy = 2 * y - pcy }
      const ex = num() + (rel ? x : 0), ey = num() + (rel ? y : 0)
      for (let s = 1; s <= 10; s++) {
        const t = s / 10, u = 1 - t
        cur.push([u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey])
      }
      pcx = cx; pcy = cy; x = ex; y = ey; continue
    }
    if (C === 'A') { num(); num(); num(); num(); num(); x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); cur.push([x, y]); continue }
    i++
  }
  push()
  return polys
}
function rasterize(svg: string, srcW: number, srcH: number, grid = 160): Float32Array {
  const vb = svg.match(/viewBox="([\d.\- ]+)"/)?.[1].trim().split(/\s+/).map(Number)
  const [minX, minY, vbW, vbH] = vb && vb.length === 4 ? vb : [0, 0, srcW, srcH]
  const polys: Poly[] = []
  const gradients = parseGradients(svg)
  for (const m of svg.matchAll(/<path\b([^>]*)>/g)) {
    const fill = parseFill(m[1], gradients)
    const d = m[1].match(/\bd="([^"]+)"/)?.[1]
    if (!fill || !d) continue
    const subpaths = flatten(d)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const pts of subpaths) for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py) }
    if (subpaths.length) polys.push({ subpaths, fill, bbox: [x0, y0, x1, y1] })
  }
  const out = new Float32Array(grid * grid * 4) // premultiplied r,g,b,a in 0..1
  for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) {
    const px = minX + ((gx + 0.5) / grid) * vbW
    const py = minY + ((gy + 0.5) / grid) * vbH
    let r = 0, g = 0, b = 0, a = 0
    for (const poly of polys) {
      if (px < poly.bbox[0] || px > poly.bbox[2] || py < poly.bbox[1] || py > poly.bbox[3]) continue
      let inside = false
      for (const pts of poly.subpaths) {
        for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
          const [xi, yi] = pts[k], [xj, yj] = pts[j]
          if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
        }
      }
      if (!inside) continue
      const fc = poly.fill(px, py)
      const sa = fc[3]
      r = (fc[0] / 255) * sa + r * (1 - sa)
      g = (fc[1] / 255) * sa + g * (1 - sa)
      b = (fc[2] / 255) * sa + b * (1 - sa)
      a = sa + a * (1 - sa)
    }
    const o = (gy * grid + gx) * 4
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a
  }
  return out
}
const sourceGridCache = new WeakMap<SourceImage, Float32Array>()

function sourceGrid(img: SourceImage, grid: number): Float32Array {
  const cached = sourceGridCache.get(img)
  if (cached) return cached
  const out = new Float32Array(grid * grid * 4)
  for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) {
    const x0 = Math.floor((gx / grid) * img.width), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) / grid) * img.width))
    const y0 = Math.floor((gy / grid) * img.height), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) / grid) * img.height))
    let sr = 0, sg = 0, sb = 0, sa = 0, n = 0
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4, a = img.data[i + 3] / 255
      sr += (img.data[i] / 255) * a; sg += (img.data[i + 1] / 255) * a; sb += (img.data[i + 2] / 255) * a; sa += a; n++
    }
    const o = (gy * grid + gx) * 4
    out[o] = sr / n; out[o + 1] = sg / n; out[o + 2] = sb / n; out[o + 3] = sa / n
  }
  sourceGridCache.set(img, out)
  return out
}

export function scoreSvgAgainstSource(img: SourceImage, svg: string): { err: number; alphaIou: number } {
  const grid = 160
  const rendered = rasterize(svg, img.width, img.height, grid)
  const source = sourceGrid(img, grid)
  let err = 0, inter = 0, union = 0
  for (let cell = 0; cell < grid * grid; cell++) {
    const o = cell * 4
    const sr = source[o], sg = source[o + 1], sb = source[o + 2], sa = source[o + 3]
    err += (sr - rendered[o]) ** 2 + (sg - rendered[o + 1]) ** 2 + (sb - rendered[o + 2]) ** 2 + 1.5 * (sa - rendered[o + 3]) ** 2
    if (sa > 0.5 && rendered[o + 3] > 0.5) inter++
    if (sa > 0.5 || rendered[o + 3] > 0.5) union++
  }
  return { err: Math.sqrt(err / (grid * grid)) * 100, alphaIou: union ? inter / union : 1 }
}


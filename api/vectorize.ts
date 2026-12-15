import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as vtracer from '@visioncortex/vtracer'
import { PNG } from 'pngjs'
import { parse as parseSvg } from 'svg-parser'
import svgpath from 'svgpath'
import { createTelegramTgs, isFullCanvasSvgPath } from './lib/sticker.js'

export const config = { api: { bodyParser: false } }
const MAX_BYTES = 4 * 1024 * 1024

async function readBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += part.length
    if (size > MAX_BYTES) throw new Error('Image exceeds the 4 MB upload limit.')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}

function normalizeSvg(output: string, removeBackground: boolean): string {
  let svg = output.replace(/^\uFEFF/, '').trim().replace(/^<\?xml[^?]*\?>\s*/i, '')
  const root = svg.match(/<svg\b([^>]*)>/i)
  if (!root) throw new Error('The vectorizer output does not contain an SVG root element.')

  const viewBoxText = root[1].match(/\bviewBox=["']([^"']+)["']/i)?.[1]
  const viewBox = viewBoxText?.trim().split(/[ ,]+/).map(Number)
  const fallbackWidth = Number(root[1].match(/\bwidth=["']([\d.]+)/i)?.[1] || 512)
  const fallbackHeight = Number(root[1].match(/\bheight=["']([\d.]+)/i)?.[1] || 512)
  const minX = viewBox?.length === 4 ? viewBox[0] : 0
  const minY = viewBox?.length === 4 ? viewBox[1] : 0
  const width = viewBox?.length === 4 ? viewBox[2] : fallbackWidth
  const height = viewBox?.length === 4 ? viewBox[3] : fallbackHeight
  if (![minX, minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error('The vectorizer returned invalid SVG dimensions.')
  }

  if (removeBackground) {
    const first = svg.match(/<path\b([^>]*)>/i)
    const d = first?.[1].match(/\bd=["']([\s\S]*?)["']/i)?.[1]
    // Compare actual geometry, not one particular SVG command spelling.
    if (first && d && isFullCanvasSvgPath(d, minX, minY, width, height)) {
      svg = svg.replace(first[0], '')
    }
  }

  const displayScale = 512 / Math.max(width, height)
  const displayWidth = Math.round(width * displayScale * 100) / 100
  const displayHeight = Math.round(height * displayScale * 100) / 100
  const attributes = root[1].replace(/\s(?:width|height|viewBox|preserveAspectRatio)=["'][^"']*["']/gi, '')
  const namespace = /\bxmlns=/.test(attributes) ? '' : ' xmlns="http://www.w3.org/2000/svg"'
  const replacement = '<svg' + attributes + namespace +
    ' width="' + displayWidth + '" height="' + displayHeight +
    '" viewBox="' + [minX, minY, width, height].join(' ') +
    '" preserveAspectRatio="xMidYMid meet">'
  return svg.replace(root[0], replacement)
}


function preparePng(buffer: Buffer): { rgba: Buffer; width: number; height: number; hasTransparency: boolean } {
  const image = PNG.sync.read(buffer)
  const { width, height, data } = image
  if (!width || !height) throw new Error('The PNG has invalid dimensions.')
  if (width * height > 16_000_000) throw new Error('This PNG has too many pixels to trace safely. Resize it to 4096 × 4096 or smaller and try again.')

  let hasTransparency = false
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] === 0) { hasTransparency = true; break }
  }
  if (!hasTransparency) return { rgba: data, width, height, hasTransparency: false }

  // A transparent frame ensures VTracer's five-row alpha-key detector sees
  // transparency even when the original transparent pixels are only interior
  // details. The original RGBA pixels are copied without alteration.
  const paddedWidth = width + 2
  const paddedHeight = height + 2
  const rgba = Buffer.alloc(paddedWidth * paddedHeight * 4)
  for (let y = 0; y < height; y++) {
    const sourceStart = y * width * 4
    const targetStart = ((y + 1) * paddedWidth + 1) * 4
    data.copy(rgba, targetStart, sourceStart, sourceStart + width * 4)
  }
  return { rgba, width: paddedWidth, height: paddedHeight, hasTransparency: true }
}

function distanceRgb(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function colorBin(r: number, g: number, b: number): number {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
}

function hexColor(rgb: [number, number, number]): string {
  return '#' + rgb.map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')
}

/**
 * VTracer 1.0's AutoQuantize reserves slots for thin inks only when their
 * estimated support reaches 1% of the artwork. Small emoji details often fall
 * below that gate. A bounded source-derived palette keeps dominant fills and
 * adds rare colors found on high-contrast cross-sections before tracing starts.
 */
function protectedEmojiPalette(rgba: Buffer, width: number, height: number): string[] {
  // Keep the extra icon-analysis pass bounded; detailed scans use the normal
  // VTracer profile ladder without this palette pre-pass.
  if (width * height > 1_500_000) return []
  type Swatch = { count: number; samples: Map<number, number> }
  const histogram = new Map<number, Swatch>()
  const colorAt = (x: number, y: number): [number, number, number] | null => {
    if (x < 0 || y < 0 || x >= width || y >= height) return null
    const i = (y * width + x) * 4
    if (rgba[i + 3] < 250) return null
    return [rgba[i], rgba[i + 1], rgba[i + 2]]
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = colorAt(x, y)
      if (!rgb) continue
      const bin = colorBin(...rgb)
      const current = histogram.get(bin)
      const packed = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]
      if (current) {
        current.count++
        current.samples.set(packed, (current.samples.get(packed) || 0) + 1)
      } else {
        histogram.set(bin, { count: 1, samples: new Map([[packed, 1]]) })
      }
    }
  }

  if (histogram.size < 2 || histogram.size > 512) return []
  const entries = [...histogram.entries()].map(([bin, value]) => ({
    bin,
    count: value.count,
    rgb: (() => {
      const [packed] = [...value.samples.entries()].sort((a, b) => b[1] - a[1])[0]
      return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255] as [number, number, number]
    })(),
  }))
  const chosen = new Map<number, [number, number, number]>()
  for (const entry of [...entries].sort((a, b) => b.count - a.count).slice(0, 28)) {
    chosen.set(entry.bin, entry.rgb)
  }

  const inkSupport = new Map<number, { score: number; count: number; rgb: [number, number, number] }>()
  const axes: Array<[number, number]> = [[1, 0], [0, 1], [1, 1], [1, -1]]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const center = colorAt(x, y)
      if (!center) continue
      for (const [dx, dy] of axes) {
        // Sample beyond a one- or two-pixel ink so punctuation, thin eye
        // marks and small robot details can be detected even when two pixels
        // wide. The flanking paint must match closely on both sides.
        for (const step of [1, 2, 3]) {
          const left = colorAt(x - dx * step, y - dy * step)
          const right = colorAt(x + dx * step, y + dy * step)
          if (!left || !right) continue
          const flankDistance = distanceRgb(left, right)
          const flankColor: [number, number, number] = [
            (left[0] + right[0]) / 2,
            (left[1] + right[1]) / 2,
            (left[2] + right[2]) / 2,
          ]
          const contrast = distanceRgb(center, flankColor)
          if (flankDistance > 34 || contrast < 68) continue
          const bin = colorBin(...center)
          const existing = inkSupport.get(bin) || { score: 0, count: 0, rgb: center }
          existing.score += contrast - flankDistance * 0.35
          existing.count++
          inkSupport.set(bin, existing)
        }
      }
    }
  }

  const rareInks = [...inkSupport.entries()]
    .filter(([bin, item]) => !chosen.has(bin) && item.count >= 1)
    .sort((a, b) => b[1].score - a[1].score)
  for (const [bin, item] of rareInks.slice(0, 20)) chosen.set(bin, item.rgb)
  return [...chosen.values()].map(hexColor)
}

type SvgNode = {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: SvgNode[]
  value?: string
}

type SvgStyle = {
  fill: string
  fillRule: 'nonzero' | 'evenodd'
  stroke: string
  strokeWidth: number
  opacity: number
  fillOpacity: number
  strokeOpacity: number
  color: string
  display: string
  visibility: string
}

function parseSvgNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  const parsed = Number.parseFloat(String(value ?? ''))
  return Number.isFinite(parsed) ? parsed : fallback
}

function parseSvgOpacity(value: string | number | undefined, fallback = 1): number {
  if (value === undefined) return fallback
  const text = String(value).trim()
  const number = Number.parseFloat(text)
  if (!Number.isFinite(number)) return fallback
  return Math.max(0, Math.min(1, text.endsWith('%') ? number / 100 : number))
}

function svgStyle(properties: Record<string, unknown>, inherited: SvgStyle): SvgStyle {
  const result = { ...inherited }
  const style = typeof properties.style === 'string' ? properties.style : ''
  const declarations: Record<string, string> = {}
  for (const part of style.split(';')) {
    const split = part.indexOf(':')
    if (split > 0) declarations[part.slice(0, split).trim().toLowerCase()] = part.slice(split + 1).trim()
  }
  const get = (key: string) => {
    const direct = properties[key]
    return direct === undefined ? declarations[key] : String(direct)
  }
  const fill = get('fill')
  const fillRule = get('fill-rule')
  const stroke = get('stroke')
  const strokeWidth = get('stroke-width')
  const opacity = get('opacity')
  const fillOpacity = get('fill-opacity')
  const strokeOpacity = get('stroke-opacity')
  const color = get('color')
  const display = get('display')
  const visibility = get('visibility')
  if (fill !== undefined) result.fill = String(fill)
  if (fillRule !== undefined) result.fillRule = String(fillRule).toLowerCase() === 'evenodd' ? 'evenodd' : 'nonzero'
  if (stroke !== undefined) result.stroke = String(stroke)
  if (strokeWidth !== undefined) result.strokeWidth = parseSvgNumber(strokeWidth, result.strokeWidth)
  if (opacity !== undefined) result.opacity = parseSvgOpacity(opacity, result.opacity)
  if (fillOpacity !== undefined) result.fillOpacity = parseSvgOpacity(fillOpacity, result.fillOpacity)
  if (strokeOpacity !== undefined) result.strokeOpacity = parseSvgOpacity(strokeOpacity, result.strokeOpacity)
  if (color !== undefined) result.color = String(color)
  if (display !== undefined) result.display = String(display)
  if (visibility !== undefined) result.visibility = String(visibility)
  return result
}

const SVG_NAMED_COLORS: Record<string, string> = {
  black:'#000000', white:'#ffffff', red:'#ff0000', green:'#008000', blue:'#0000ff',
  yellow:'#ffff00', orange:'#ffa500', gold:'#ffd700', tomato:'#ff6347', pink:'#ffc0cb',
  purple:'#800080', violet:'#ee82ee', magenta:'#ff00ff', cyan:'#00ffff', aqua:'#00ffff',
  lime:'#00ff00', navy:'#000080', teal:'#008080', olive:'#808000', maroon:'#800000',
  gray:'#808080', grey:'#808080', silver:'#c0c0c0', coral:'#ff7f50', brown:'#a52a2a',
  crimson:'#dc143c', indigo:'#4b0082', khaki:'#f0e68c', beige:'#f5f5dc',
}

function normalizeSvgPaint(value: string, currentColor: string): string | null {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'none' || normalized === 'transparent') return null
  if (normalized === 'currentcolor') return normalizeSvgPaint(currentColor, '#000000')
  if (/^#[0-9a-f]{6}$/i.test(normalized)) return normalized
  if (/^#[0-9a-f]{3}$/i.test(normalized)) return '#' + normalized.slice(1).split('').map(part => part + part).join('')
  const rgb = normalized.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/)
  if (rgb) {
    if (rgb[4] !== undefined && Number(rgb[4]) < 0.999) throw new Error('SVG/XML uses transparent paint. Convert it to opaque solid fills first.')
    const parts = [rgb[1], rgb[2], rgb[3]].map(part => Math.max(0, Math.min(255, Math.round(Number(part)))))
    return '#' + parts.map(part => part.toString(16).padStart(2, '0')).join('')
  }
  const named = SVG_NAMED_COLORS[normalized]
  if (named) return named
  throw new Error('SVG/XML to TGS supports hexadecimal, RGB and common named solid colours. Unsupported colour: ' + value + '.')
}

function svgShapePath(node: SvgNode): string {
  const p = node.properties || {}
  const n = (key: string, fallback = 0) => parseSvgNumber(p[key], fallback)
  switch (node.tagName) {
    case 'path': return String(p.d || '')
    case 'circle': {
      const cx = n('cx'), cy = n('cy'), r = n('r')
      if (r <= 0) return ''
      return 'M ' + (cx + r) + ' ' + cy + ' A ' + r + ' ' + r + ' 0 1 0 ' + (cx - r) + ' ' + cy +
        ' A ' + r + ' ' + r + ' 0 1 0 ' + (cx + r) + ' ' + cy + ' Z'
    }
    case 'ellipse': {
      const cx = n('cx'), cy = n('cy'), rx = n('rx'), ry = n('ry')
      if (rx <= 0 || ry <= 0) return ''
      return 'M ' + (cx + rx) + ' ' + cy + ' A ' + rx + ' ' + ry + ' 0 1 0 ' + (cx - rx) + ' ' + cy +
        ' A ' + rx + ' ' + ry + ' 0 1 0 ' + (cx + rx) + ' ' + cy + ' Z'
    }
    case 'rect': {
      const x = n('x'), y = n('y'), width = n('width'), height = n('height')
      if (width <= 0 || height <= 0) return ''
      const rx = Math.min(width / 2, Math.max(0, n('rx', n('ry'))))
      const ry = Math.min(height / 2, Math.max(0, n('ry', rx)))
      if (!rx || !ry) return 'M ' + x + ' ' + y + ' H ' + (x + width) + ' V ' + (y + height) + ' H ' + x + ' Z'
      return 'M ' + (x + rx) + ' ' + y + ' H ' + (x + width - rx) + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (x + width) + ' ' + (y + ry) +
        ' V ' + (y + height - ry) + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (x + width - rx) + ' ' + (y + height) +
        ' H ' + (x + rx) + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + x + ' ' + (y + height - ry) +
        ' V ' + (y + ry) + ' A ' + rx + ' ' + ry + ' 0 0 1 ' + (x + rx) + ' ' + y + ' Z'
    }
    case 'polygon':
    case 'polyline': {
      const points = String(p.points || '').trim().split(/[\s,]+/).filter(Boolean).map(Number)
      if (points.length < 6 || points.length % 2) return ''
      let d = 'M ' + points[0] + ' ' + points[1]
      for (let i = 2; i < points.length; i += 2) d += ' L ' + points[i] + ' ' + points[i + 1]
      return d + ' Z'
    }
    case 'line':
      throw new Error('SVG/XML contains a line element. The TGS exporter currently supports filled geometry, not strokes; convert the line to an outlined path.')
    default: return ''
  }
}

function normalizeImportedSvg(source: string, removeBackground: boolean): string {
  const xml = source.replace(/^\uFEFF/, '').trim()
  if (!xml || /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml)) {
    throw new Error('Choose a valid, self-contained SVG/XML document.')
  }

  let tree: { children?: SvgNode[] }
  try { tree = parseSvg(xml) as { children?: SvgNode[] } }
  catch (error) { throw new Error(error instanceof Error ? error.message : 'The SVG/XML document could not be parsed.') }

  const root = tree.children?.filter(node => node.type === 'element')
  if (!root || root.length !== 1 || root[0].tagName !== 'svg') {
    throw new Error('XML input must contain exactly one SVG root element.')
  }
  const svgRoot = root[0]
  const rootProps = svgRoot.properties || {}
  const viewBoxParts = String(rootProps.viewBox || '').trim().split(/[\s,]+/).map(Number)
  const viewBox = viewBoxParts.length === 4 && viewBoxParts.every(Number.isFinite)
    ? viewBoxParts as [number, number, number, number]
    : [0, 0, parseSvgNumber(rootProps.width, 512), parseSvgNumber(rootProps.height, 512)] as [number, number, number, number]
  const [minX, minY, width, height] = viewBox
  if (![minX, minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error('The SVG/XML viewBox or root dimensions are invalid.')
  }

  const defaultStyle: SvgStyle = {
    fill: '#000000', fillRule: 'nonzero', stroke: 'none', strokeWidth: 1,
    opacity: 1, fillOpacity: 1, strokeOpacity: 1, color: '#000000',
    display: 'inline', visibility: 'visible',
  }
  const output: string[] = []
  let geometryCount = 0
  const walk = (node: SvgNode, inheritedStyle: SvgStyle, transforms: string[]) => {
    if (node.type !== 'element' || !node.tagName) return
    const name = node.tagName
    if (['title', 'desc', 'metadata'].includes(name)) return
    if (['defs', 'style', 'script', 'image', 'text', 'use', 'foreignObject', 'symbol', 'clipPath', 'mask', 'filter', 'linearGradient', 'radialGradient', 'pattern'].includes(name)) {
      throw new Error('SVG/XML contains unsupported element <' + name + '>. Convert text to paths and remove images, filters, gradients, masks and clipping effects first.')
    }
    if (!['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line'].includes(name)) {
      throw new Error('SVG/XML contains unsupported element <' + name + '>.')
    }

    const props = node.properties || {}
    for (const key of Object.keys(props)) {
      if (/^on/i.test(key) || ['href', 'xlink:href', 'class'].includes(key.toLowerCase())) {
        throw new Error('SVG/XML external references, CSS classes and event attributes are not supported. Use inline presentation attributes or styles.')
      }
    }
    const style = svgStyle(props, inheritedStyle)
    if (style.display === 'none' || style.visibility === 'hidden') return
    if (style.opacity < 0.999 || style.fillOpacity < 0.999) {
      throw new Error('SVG/XML uses partial opacity. Convert it to opaque, solid fills before TGS export.')
    }
    if (style.stroke !== 'none' && style.strokeOpacity > 0 && style.strokeWidth > 0) {
      throw new Error('SVG/XML contains strokes. Convert strokes to filled outlines before TGS export.')
    }

    const nextTransforms = [...transforms]
    if (typeof props.transform === 'string') nextTransforms.push(props.transform)
    if (name === 'svg' || name === 'g') {
      for (const child of node.children || []) walk(child, style, nextTransforms)
      return
    }

    let d = svgShapePath(node)
    if (!d) return
    try {
      const path = svgpath(d)
      if (nextTransforms.length) path.transform(nextTransforms.join(' '))
      d = path.round(2).toString()
    } catch (error) {
      throw new Error('SVG/XML path or transform could not be converted: ' + (error instanceof Error ? error.message : 'unsupported geometry'))
    }
    const color = normalizeSvgPaint(style.fill, style.color)
    if (!color) return
    const fillRule = style.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'
    output.push('<path d="' + d.replace(/&/g, '&amp;').replace(/"/g, '&quot;') +
      '" fill="' + color + '" fill-rule="' + fillRule + '"/>')
    geometryCount++
    if (geometryCount > 5000) throw new Error('SVG/XML contains too many vector shapes for a Telegram sticker (maximum 5,000 source shapes).')
  }

  // Root children are traversed in source paint order. Every ancestor transform
  // and inherited paint style is applied before a leaf becomes a standalone path.
  walk(svgRoot, defaultStyle, [])
  if (!output.length) throw new Error('The SVG/XML document contains no supported solid-filled vector geometry.')
  const svgOut = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="' +
    [minX, minY, width, height].join(' ') + '">' + output.join('') + '</svg>'
  return normalizeSvg(svgOut, removeBackground)
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to submit an image.' })
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (!['image/png', 'image/jpeg', 'image/svg+xml', 'application/xml', 'text/xml'].includes(type)) return res.status(415).json({ error: 'Choose a PNG, JPEG, SVG or SVG-based XML document.' })

  try {
    const buffer = await readBody(req)
    if (!buffer.length) return res.status(400).json({ error: 'The uploaded image is empty.' })
    let supplied: Record<string, unknown> = {}
    const raw = req.headers['x-trace-options']
    if (typeof raw === 'string') {
      try { supplied = JSON.parse(raw) as Record<string, unknown> } catch { return res.status(400).json({ error: 'Invalid vector settings.' }) }
    }
    const removeBackground = supplied.removeBackground !== false

    if (['image/svg+xml', 'application/xml', 'text/xml'].includes(type)) {
      const svg = normalizeImportedSvg(buffer.toString('utf8'), removeBackground)
      let sticker: ReturnType<typeof createTelegramTgs> | null = null
      let tgsError = ''
      try { sticker = createTelegramTgs(svg, removeBackground) }
      catch (error) { tgsError = error instanceof Error ? error.message : 'SVG could not be packaged as TGS.' }
      return res.status(200).json({
        svg,
        tgs: sticker ? sticker.buffer.toString('base64') : null,
        tgsBytes: sticker?.buffer.byteLength || 0,
        paths: sticker?.pathCount || [...svg.matchAll(/<path\b/gi)].length,
        simplification: sticker?.tolerance ?? null,
        profile: 'SVG source',
        tgsAvailable: Boolean(sticker),
        tgsError,
        canvas: '512x512',
        fps: 60,
        duration: 3,
        transparentBackground: removeBackground,
        inputFormat: 'svg',
      })
    }

    const png = type === 'image/png' ? preparePng(buffer) : null
    const emojiPalette = png ? protectedEmojiPalette(png.rgba, png.width, png.height) : []

    // Automatically try progressively smaller tracing profiles. Curve
    // simplification is performed by VTracer before Lottie conversion.
    const profiles: Array<{
      name: string
      maxColors?: number
      colorPrecision: number
      filterSpeckle: number
      simplify?: number
      pathPrecision: number
      mode: 'spline' | 'polygon' | 'pixel'
      clustering: 'color-cluster' | 'watershed'
      hierarchical: 'stacked' | 'cutout'
      watershedDetail?: number
      palette?: string[]
    }> = [
      ...(emojiPalette.length >= 2 ? [
        {
          name: 'Emoji · protected inks',
          colorPrecision: 8, filterSpeckle: 0, pathPrecision: 2,
          mode: 'pixel' as const, clustering: 'watershed' as const,
          hierarchical: 'cutout' as const, watershedDetail: 192,
          palette: emojiPalette,
        },
        {
          name: 'Emoji · smooth edges',
          colorPrecision: 8, filterSpeckle: 0, pathPrecision: 2,
          mode: 'polygon' as const, clustering: 'watershed' as const,
          hierarchical: 'cutout' as const, watershedDetail: 192,
          palette: emojiPalette,
        },
        {
          name: 'Palette · protected inks',
          colorPrecision: 8, filterSpeckle: 0, pathPrecision: 2,
          mode: 'polygon' as const, clustering: 'color-cluster' as const,
          hierarchical: 'cutout' as const, palette: emojiPalette,
        },
      ] : []),
      { name: 'Detailed', maxColors: 36, colorPrecision: 7, filterSpeckle: 0, simplify: 1.0, pathPrecision: 2, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Balanced', maxColors: 28, colorPrecision: 6, filterSpeckle: 1, simplify: 1.5, pathPrecision: 2, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Compact', maxColors: 20, colorPrecision: 6, filterSpeckle: 2, simplify: 2.0, pathPrecision: 2, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Small', maxColors: 14, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Small · polygon', maxColors: 12, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'polygon', clustering: 'color-cluster', hierarchical: 'stacked' },
    ]
    const failures: string[] = []
    let fallbackSvg = ''
    let fallbackProfile: typeof profiles[number] | null = null
    let fallbackPaths = 0
    let selected: {
      svg: string
      sticker: ReturnType<typeof createTelegramTgs>
      profile: typeof profiles[number]
    } | null = null

    for (const profile of profiles) {
      const options: vtracer.Options = {
        preset: 'poster',
        mode: profile.mode,
        clustering: profile.clustering,
        hierarchical: profile.hierarchical,
        colorPrecision: profile.colorPrecision,
        ...(profile.maxColors ? { maxColors: profile.maxColors } : {}),
        ...(profile.palette ? { palette: profile.palette } : {}),
        ...(profile.watershedDetail ? { watershedDetail: profile.watershedDetail } : {}),
        filterSpeckle: profile.filterSpeckle,
        ...(profile.simplify === undefined ? {} : { simplify: profile.simplify }),
        pathPrecision: profile.pathPrecision,
        optimize: 2,
      }

      try {
        const output = png?.hasTransparency
          ? vtracer.convertPixels(png.rgba, png.width, png.height, options)
          : vtracer.convertBuffer(buffer, options)
        if (typeof output !== 'string' || !output.trim()) throw new Error('The vectorizer returned an empty result.')

        const svg = normalizeSvg(output, removeBackground)
        if (!/<svg(?:\s|>)/i.test(svg) || /<image\b/i.test(svg) || !/<(?:path|polygon|polyline|rect|circle|ellipse)\b/i.test(svg)) {
          throw new Error('The vectorizer did not return valid editable vector geometry.')
        }

        // Preserve a high-quality SVG fallback if no vector profile can meet TGS limits.
        if (!fallbackSvg) {
          fallbackSvg = svg
          fallbackProfile = profile
          fallbackPaths = [...svg.matchAll(/<path\b/gi)].length
        }

        const sticker = createTelegramTgs(svg, removeBackground)
        selected = { svg, sticker, profile }
        break
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Conversion failed.'
        failures.push(profile.name + ': ' + message)
      }
    }

    if (!selected) {
      if (!fallbackSvg) {
        return res.status(422).json({
          error: failures[0] || 'The image could not be converted into editable vector artwork.',
          attempts: failures,
        })
      }

      const sizes = failures.map(message => Number(message.match(/(?:is|of)\s+(\d+)\s*KB/i)?.[1])).filter(Number.isFinite)
      const smallest = sizes.length ? Math.min(...sizes) : null
      const sizeHint = smallest === null ? '' : ' Smallest attempt: approximately ' + smallest + ' KB.'
      return res.status(200).json({
        svg: fallbackSvg,
        tgs: null,
        tgsBytes: 0,
        paths: fallbackPaths,
        simplification: null,
        profile: fallbackProfile?.name || 'Detailed',
        tgsAvailable: false,
        tgsError: 'This artwork is too detailed for Telegram’s 64 KB TGS limit after automatic optimization.' + sizeHint,
        tracing: fallbackProfile ? {
          preset: 'poster',
          mode: fallbackProfile.mode,
          clustering: 'color-cluster',
          maxColors: fallbackProfile.maxColors,
          colorPrecision: fallbackProfile.colorPrecision,
          filterSpeckle: fallbackProfile.filterSpeckle,
          simplify: fallbackProfile.simplify,
          pathPrecision: fallbackProfile.pathPrecision,
          optimize: 2,
        } : null,
        transparentBackground: removeBackground,
        sourceHasTransparency: png?.hasTransparency || false,
        paletteColors: emojiPalette.length,
      })
    }

    const { svg, sticker, profile } = selected
    const options: vtracer.Options = {
      preset: 'poster', mode: profile.mode, clustering: profile.clustering,
      hierarchical: profile.hierarchical, colorPrecision: profile.colorPrecision,
      ...(profile.maxColors ? { maxColors: profile.maxColors } : {}),
      ...(profile.palette ? { palette: profile.palette } : {}),
      ...(profile.watershedDetail ? { watershedDetail: profile.watershedDetail } : {}),
      filterSpeckle: profile.filterSpeckle,
      ...(profile.simplify === undefined ? {} : { simplify: profile.simplify }),
      pathPrecision: profile.pathPrecision, optimize: 2,
    }
    return res.status(200).json({
      svg,
      tgs: sticker.buffer.toString('base64'),
      tgsBytes: sticker.buffer.byteLength,
      tgsAvailable: true,
      paths: sticker.pathCount,
      simplification: sticker.tolerance,
      profile: profile.name,
      tracing: { preset: options.preset, mode: options.mode, clustering: options.clustering, maxColors: options.maxColors, colorPrecision: options.colorPrecision, filterSpeckle: options.filterSpeckle, simplify: options.simplify, pathPrecision: options.pathPrecision, optimize: options.optimize },
      canvas: '512x512',
      fps: 60,
      duration: 3,
      transparentBackground: removeBackground,
      sourceHasTransparency: png?.hasTransparency || false,
      paletteColors: emojiPalette.length,
      inputFormat: type === 'image/png' ? 'png' : type === 'image/jpeg' ? 'jpeg' : 'xml',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    console.error('Telegram sticker conversion failed', error)
    return res.status(422).json({ error: message })
  }
}

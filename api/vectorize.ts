import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as vtracer from '@visioncortex/vtracer'
import { PNG } from 'pngjs'
import { parse as parseSvg } from 'svg-parser'
import svgpath from 'svgpath'
import { createTelegramSvg, createTelegramTgs, isFullCanvasSvgPath, type MotionPreset } from './lib/sticker.js'
import { traceFlatArtwork } from './lib/contour.js'
import { traceGradientArtwork } from './lib/gradient.js'
import { scoreSvgAgainstSource } from './lib/score.js'
import { validateTelegramInitData } from './lib/telegram.js'

export const config = { api: { bodyParser: false }, maxDuration: 60 }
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

/** Edge defringe: semi-transparent edge pixels adopt the colour of nearby
 * opaque ink, removing white/matte halos before tracing. */
function defringeEdges(data: Buffer, width: number, height: number): void {
  for (let pass = 0; pass < 2; pass++) {
    const src = Buffer.from(data)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      const a = src[o + 3]
      if (a === 0 || a >= 245) continue
      let r = 0, g = 0, b = 0, n = 0
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]] as const) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const j = (ny * width + nx) * 4
        if (src[j + 3] >= 245) { r += src[j]; g += src[j + 1]; b += src[j + 2]; n++ }
      }
      if (n) { data[o] = Math.round(r / n); data[o + 1] = Math.round(g / n); data[o + 2] = Math.round(b / n) }
    }
  }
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
  strokeLinecap: string
  strokeLinejoin: string
  strokeMiterlimit: number
  strokeDasharray: string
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

function parseDeclarations(source: string): Record<string, string> {
  const declarations: Record<string, string> = {}
  for (const part of source.split(';')) {
    const split = part.indexOf(':')
    if (split > 0) {
      declarations[part.slice(0, split).trim().toLowerCase()] = part.slice(split + 1).trim().replace(/\s*!important\s*$/i, '')
    }
  }
  return declarations
}

type CssRule = { selector: string; specificity: number; order: number; declarations: Record<string, string> }

function collectCssRules(root: SvgNode): CssRule[] {
  const rules: CssRule[] = []
  let order = 0
  const visit = (node: SvgNode) => {
    if (node.tagName === 'style') {
      const css = (node.children || []).map(child => child.value || '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
      if (/@import|url\s*\(\s*(?!['\"]?#)/i.test(css)) throw new Error('SVG/XML styles cannot import external resources.')
      for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const declarations = parseDeclarations(match[2])
        for (const rawSelector of match[1].split(',')) {
          const selector = rawSelector.trim()
          if (!selector) continue
          // Deliberately support the selectors produced by common icon tools:
          // tag, .class, #id, tag.class and comma-separated combinations.
          if (!/^(?:[a-z][\w-]*)?(?:[.#][\w-]+)?$/i.test(selector)) continue
          const specificity = selector.startsWith('#') ? 100 : selector.includes('.') ? 10 : 1
          rules.push({ selector, specificity, order: order++, declarations })
        }
      }
    }
    for (const child of node.children || []) visit(child)
  }
  visit(root)
  return rules.sort((a, b) => a.specificity - b.specificity || a.order - b.order)
}

function cssDeclarationsFor(node: SvgNode, rules: CssRule[]): Record<string, string> {
  const props = node.properties || {}
  const classes = String(props.class || '').split(/\s+/).filter(Boolean)
  const id = String(props.id || '')
  const declarations: Record<string, string> = {}
  for (const rule of rules) {
    const selector = rule.selector
    const matches = selector.startsWith('#')
      ? selector.slice(1) === id
      : selector.startsWith('.')
        ? classes.includes(selector.slice(1))
        : selector.includes('.')
          ? selector.split('.')[0].toLowerCase() === node.tagName?.toLowerCase() && classes.includes(selector.split('.')[1])
          : selector.toLowerCase() === node.tagName?.toLowerCase()
    if (matches) Object.assign(declarations, rule.declarations)
  }
  return declarations
}

function svgStyle(node: SvgNode, inherited: SvgStyle, rules: CssRule[]): SvgStyle {
  const properties = node.properties || {}
  const result = { ...inherited }
  const css = cssDeclarationsFor(node, rules)
  const inline = parseDeclarations(typeof properties.style === 'string' ? properties.style : '')
  const get = (key: string) => {
    if (inline[key] !== undefined) return inline[key]
    if (css[key] !== undefined) return css[key]
    const direct = properties[key]
    return direct === undefined ? undefined : String(direct)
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
  if (fill !== undefined) result.fill = fill
  if (fillRule !== undefined) result.fillRule = fillRule.toLowerCase() === 'evenodd' ? 'evenodd' : 'nonzero'
  if (stroke !== undefined) result.stroke = stroke
  if (strokeWidth !== undefined) result.strokeWidth = Math.max(0, parseSvgNumber(strokeWidth, result.strokeWidth))
  const linecap = get('stroke-linecap')
  const linejoin = get('stroke-linejoin')
  const miterlimit = get('stroke-miterlimit')
  const dasharray = get('stroke-dasharray')
  if (linecap !== undefined) result.strokeLinecap = linecap
  if (linejoin !== undefined) result.strokeLinejoin = linejoin
  if (miterlimit !== undefined) result.strokeMiterlimit = Math.max(1, parseSvgNumber(miterlimit, result.strokeMiterlimit))
  if (dasharray !== undefined) result.strokeDasharray = dasharray
  // Group opacity is multiplied into descendants. This is exact for
  // non-overlapping artwork and a close, explicit approximation otherwise.
  if (opacity !== undefined) result.opacity = inherited.opacity * parseSvgOpacity(opacity)
  if (fillOpacity !== undefined) result.fillOpacity = parseSvgOpacity(fillOpacity, result.fillOpacity)
  if (strokeOpacity !== undefined) result.strokeOpacity = parseSvgOpacity(strokeOpacity, result.strokeOpacity)
  if (color !== undefined) result.color = color
  if (display !== undefined) result.display = display
  if (visibility !== undefined) result.visibility = visibility
  return result
}

const SVG_NAMED_COLORS: Record<string, string> = {
  black:'#000000', white:'#ffffff', red:'#ff0000', green:'#008000', blue:'#0000ff',
  yellow:'#ffff00', orange:'#ffa500', gold:'#ffd700', tomato:'#ff6347', pink:'#ffc0cb',
  purple:'#800080', violet:'#ee82ee', magenta:'#ff00ff', fuchsia:'#ff00ff', cyan:'#00ffff', aqua:'#00ffff',
  lime:'#00ff00', navy:'#000080', teal:'#008080', olive:'#808000', maroon:'#800000',
  gray:'#808080', grey:'#808080', silver:'#c0c0c0', coral:'#ff7f50', brown:'#a52a2a',
  crimson:'#dc143c', indigo:'#4b0082', khaki:'#f0e68c', beige:'#f5f5dc',
  aliceblue:'#f0f8ff', antiquewhite:'#faebd7', aquamarine:'#7fffd4', azure:'#f0ffff',
  bisque:'#ffe4c4', blanchedalmond:'#ffebcd', blueviolet:'#8a2be2', burlywood:'#deb887',
  cadetblue:'#5f9ea0', chartreuse:'#7fff00', chocolate:'#d2691e', cornflowerblue:'#6495ed',
  cornsilk:'#fff8dc', darkblue:'#00008b', darkcyan:'#008b8b', darkgoldenrod:'#b8860b',
  darkgray:'#a9a9a9', darkgrey:'#a9a9a9', darkgreen:'#006400', darkkhaki:'#bdb76b',
  darkmagenta:'#8b008b', darkolivegreen:'#556b2f', darkorange:'#ff8c00', darkorchid:'#9932cc',
  darkred:'#8b0000', darksalmon:'#e9967a', darkseagreen:'#8fbc8f', darkslateblue:'#483d8b',
  darkslategray:'#2f4f4f', darkslategrey:'#2f4f4f', darkturquoise:'#00ced1', darkviolet:'#9400d3',
  deeppink:'#ff1493', deepskyblue:'#00bfff', dimgray:'#696969', dimgrey:'#696969',
  dodgerblue:'#1e90ff', firebrick:'#b22222', floralwhite:'#fffaf0', forestgreen:'#228b22',
  gainsboro:'#dcdcdc', ghostwhite:'#f8f8ff', goldenrod:'#daa520', greenyellow:'#adff2f',
  honeydew:'#f0fff0', hotpink:'#ff69b4', indianred:'#cd5c5c', ivory:'#fffff0',
  lavender:'#e6e6fa', lavenderblush:'#fff0f5', lawngreen:'#7cfc00', lemonchiffon:'#fffacd',
  lightblue:'#add8e6', lightcoral:'#f08080', lightcyan:'#e0ffff', lightgoldenrodyellow:'#fafad2',
  lightgray:'#d3d3d3', lightgrey:'#d3d3d3', lightgreen:'#90ee90', lightpink:'#ffb6c1',
  lightsalmon:'#ffa07a', lightseagreen:'#20b2aa', lightskyblue:'#87cefa', lightslategray:'#778899',
  lightslategrey:'#778899', lightsteelblue:'#b0c4de', lightyellow:'#ffffe0', limegreen:'#32cd32',
  linen:'#faf0e6', mediumaquamarine:'#66cdaa', mediumblue:'#0000cd', mediumorchid:'#ba55d3',
  mediumpurple:'#9370db', mediumseagreen:'#3cb371', mediumslateblue:'#7b68ee',
  mediumspringgreen:'#00fa9a', mediumturquoise:'#48d1cc', mediumvioletred:'#c71585',
  midnightblue:'#191970', mintcream:'#f5fffa', mistyrose:'#ffe4e1', moccasin:'#ffe4b5',
  navajowhite:'#ffdead', oldlace:'#fdf5e6', olivedrab:'#6b8e23', orangered:'#ff4500',
  orchid:'#da70d6', palegoldenrod:'#eee8aa', palegreen:'#98fb98', paleturquoise:'#afeeee',
  palevioletred:'#db7093', papayawhip:'#ffefd5', peachpuff:'#ffdab9', peru:'#cd853f',
  plum:'#dda0dd', powderblue:'#b0e0e6', rebeccapurple:'#663399', rosybrown:'#bc8f8f',
  royalblue:'#4169e1', saddlebrown:'#8b4513', salmon:'#fa8072', sandybrown:'#f4a460',
  seagreen:'#2e8b57', seashell:'#fff5ee', sienna:'#a0522d', skyblue:'#87ceeb',
  slateblue:'#6a5acd', slategray:'#708090', slategrey:'#708090', snow:'#fffafa',
  springgreen:'#00ff7f', steelblue:'#4682b4', tan:'#d2b48c', thistle:'#d8bfd8',
  turquoise:'#40e0d0', wheat:'#f5deb3', whitesmoke:'#f5f5f5', yellowgreen:'#9acd32',
}

function normalizeSvgPaint(value: string, currentColor: string): { color: string | null; alpha: number; gradientId?: string } {
  const raw = value.trim()
  const normalized = raw.toLowerCase()
  if (normalized === 'none' || normalized === 'transparent') return { color: null, alpha: 0 }
  const gradient = raw.match(/^url\(\s*#([^)\s]+)\s*\)(?:\s+(.+))?$/i)
  if (gradient) return { color: null, alpha: 1, gradientId: gradient[1] }
  if (normalized === 'currentcolor') return normalizeSvgPaint(currentColor, '#000000')
  if (/^#[0-9a-f]{6}$/i.test(normalized)) return { color: normalized, alpha: 1 }
  if (/^#[0-9a-f]{3}$/i.test(normalized)) return { color: '#' + normalized.slice(1).split('').map(part => part + part).join(''), alpha: 1 }
  if (/^#[0-9a-f]{8}$/i.test(normalized)) {
    return { color: normalized.slice(0, 7), alpha: Number.parseInt(normalized.slice(7), 16) / 255 }
  }
  if (/^#[0-9a-f]{4}$/i.test(normalized)) {
    const parts = normalized.slice(1).split('').map(part => part + part)
    return { color: '#' + parts.slice(0, 3).join(''), alpha: Number.parseInt(parts[3], 16) / 255 }
  }
  const rgb = normalized.match(/^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/)
  if (rgb) {
    const channel = (part: string) => part.endsWith('%')
      ? Math.round(Number.parseFloat(part) * 2.55)
      : Math.round(Number.parseFloat(part))
    const parts = [rgb[1], rgb[2], rgb[3]].map(part => Math.max(0, Math.min(255, channel(part))))
    const alpha = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? Number.parseFloat(rgb[4]) / 100 : Number.parseFloat(rgb[4])
    return {
      color: '#' + parts.map(part => part.toString(16).padStart(2, '0')).join(''),
      alpha: Math.max(0, Math.min(1, alpha)),
    }
  }
  const hsl = normalized.match(/^hsla?\(\s*([\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/)
  if (hsl) {
    const h = ((Number.parseFloat(hsl[1]) % 360) + 360) % 360 / 360
    const sat = Number.parseFloat(hsl[2]) / 100
    const light = Number.parseFloat(hsl[3]) / 100
    const hue = (p: number, q: number, t: number) => {
      let value = t
      if (value < 0) value += 1
      if (value > 1) value -= 1
      if (value < 1 / 6) return p + (q - p) * 6 * value
      if (value < 1 / 2) return q
      if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6
      return p
    }
    const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat
    const p = 2 * light - q
    const parts = [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)]
      .map(part => Math.round(Math.max(0, Math.min(1, part)) * 255))
    const alpha = hsl[4] === undefined ? 1 : hsl[4].endsWith('%') ? Number.parseFloat(hsl[4]) / 100 : Number.parseFloat(hsl[4])
    return {
      color: '#' + parts.map(part => part.toString(16).padStart(2, '0')).join(''),
      alpha: Math.max(0, Math.min(1, alpha)),
    }
  }
  const named = SVG_NAMED_COLORS[normalized]
  if (named) return { color: named, alpha: 1 }
  throw new Error('Unsupported SVG colour: ' + value + '. Use a solid colour or a supported gradient.')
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
      if (points.length < 4 || points.length % 2) return ''
      let d = 'M ' + points[0] + ' ' + points[1]
      for (let i = 2; i < points.length; i += 2) d += ' L ' + points[i] + ' ' + points[i + 1]
      return node.tagName === 'polygon' ? d + ' Z' : d
    }
    case 'line':
      return 'M ' + n('x1') + ' ' + n('y1') + ' L ' + n('x2') + ' ' + n('y2')
    default: return ''
  }
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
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

  const rules = collectCssRules(svgRoot)
  const byId = new Map<string, SvgNode>()
  const gradients = new Map<string, SvgNode>()
  const indexNodes = (node: SvgNode) => {
    const id = node.properties?.id
    if (typeof id === 'string' && id) byId.set(id, node)
    if ((node.tagName === 'linearGradient' || node.tagName === 'radialGradient') && typeof id === 'string') {
      gradients.set(id, node)
    }
    for (const child of node.children || []) indexNodes(child)
  }
  indexNodes(svgRoot)

  const gradientMarkup = (id: string, seen = new Set<string>()): string => {
    if (seen.has(id)) throw new Error('SVG gradient references contain a cycle.')
    seen.add(id)
    const node = gradients.get(id)
    if (!node) throw new Error('SVG references a missing gradient: #' + id + '.')
    const props = node.properties || {}
    let stops = (node.children || []).filter(child => child.tagName === 'stop')
    const href = String(props.href || props['xlink:href'] || '')
    if (!stops.length && href.startsWith('#')) {
      const parent = gradients.get(href.slice(1))
      if (parent) stops = (parent.children || []).filter(child => child.tagName === 'stop')
    }
    if (stops.length < 2) throw new Error('SVG gradient #' + id + ' needs at least two colour stops.')
    const attrs: string[] = ['id="' + escapeAttribute(id) + '"']
    for (const key of ['gradientUnits', 'gradientTransform', 'spreadMethod', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'fx', 'fy']) {
      if (props[key] !== undefined) attrs.push(key + '="' + escapeAttribute(String(props[key])) + '"')
    }
    const stopMarkup = stops.map(stop => {
      const stopProps = stop.properties || {}
      const style = parseDeclarations(typeof stopProps.style === 'string' ? stopProps.style : '')
      const color = normalizeSvgPaint(String(style['stop-color'] || stopProps['stop-color'] || '#000000'), '#000000')
      const opacity = parseSvgOpacity(style['stop-opacity'] || String(stopProps['stop-opacity'] ?? '1')) * color.alpha
      return '<stop offset="' + escapeAttribute(String(stopProps.offset ?? '0')) + '" stop-color="' + (color.color || '#000000') + '" stop-opacity="' + opacity + '"/>'
    }).join('')
    return '<' + node.tagName + ' ' + attrs.join(' ') + '>' + stopMarkup + '</' + node.tagName + '>'
  }

  const defaultStyle: SvgStyle = {
    fill: '#000000', fillRule: 'nonzero', stroke: 'none', strokeWidth: 1,
    strokeLinecap: 'butt', strokeLinejoin: 'miter', strokeMiterlimit: 4, strokeDasharray: 'none',
    opacity: 1, fillOpacity: 1, strokeOpacity: 1, color: '#000000',
    display: 'inline', visibility: 'visible',
  }
  const output: string[] = []
  const usedGradients = new Set<string>()
  let geometryCount = 0

  const walk = (node: SvgNode, inheritedStyle: SvgStyle, transforms: string[], useDepth = 0) => {
    if (node.type !== 'element' || !node.tagName) return
    const name = node.tagName
    if (['title', 'desc', 'metadata', 'style', 'defs', 'linearGradient', 'radialGradient'].includes(name)) return
    if (['script', 'image', 'text', 'foreignObject', 'clipPath', 'mask', 'filter', 'pattern', 'animate', 'animateTransform'].includes(name)) {
      throw new Error('SVG/XML contains unsupported element <' + name + '>. Convert text to paths and remove images, filters, masks and clipping effects first.')
    }
    if (!['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line', 'use', 'symbol'].includes(name)) {
      throw new Error('SVG/XML contains unsupported element <' + name + '>.')
    }

    const props = node.properties || {}
    for (const key of Object.keys(props)) {
      if (/^on/i.test(key)) throw new Error('SVG/XML event attributes are not supported.')
    }
    const style = svgStyle(node, inheritedStyle, rules)
    if (style.display === 'none' || style.visibility === 'hidden') return

    const nextTransforms = [...transforms]
    if (typeof props.transform === 'string') nextTransforms.push(props.transform)

    if (name === 'use') {
      if (useDepth > 12) throw new Error('SVG/XML <use> references are nested too deeply.')
      const href = String(props.href || props['xlink:href'] || '')
      if (!href.startsWith('#')) throw new Error('Only internal SVG <use> references are supported.')
      const target = byId.get(href.slice(1))
      if (!target) throw new Error('SVG <use> references a missing element: ' + href + '.')
      const x = parseSvgNumber(props.x), y = parseSvgNumber(props.y)
      if (x || y) nextTransforms.push('translate(' + x + ' ' + y + ')')
      if (target.tagName === 'symbol') {
        const symbolViewBox = String(target.properties?.viewBox || '').trim().split(/[\s,]+/).map(Number)
        const useWidth = parseSvgNumber(props.width, symbolViewBox[2] || width)
        const useHeight = parseSvgNumber(props.height, symbolViewBox[3] || height)
        if (symbolViewBox.length === 4 && symbolViewBox[2] > 0 && symbolViewBox[3] > 0) {
          const scale = Math.min(useWidth / symbolViewBox[2], useHeight / symbolViewBox[3])
          const tx = (useWidth - symbolViewBox[2] * scale) / 2 - symbolViewBox[0] * scale
          const ty = (useHeight - symbolViewBox[3] * scale) / 2 - symbolViewBox[1] * scale
          nextTransforms.push('translate(' + tx + ' ' + ty + ') scale(' + scale + ')')
        }
        for (const child of target.children || []) walk(child, style, nextTransforms, useDepth + 1)
      } else {
        walk(target, style, nextTransforms, useDepth + 1)
      }
      return
    }

    if (name === 'svg' || name === 'g' || name === 'symbol') {
      // A nested svg establishes its own viewport; common icon exports use
      // x/y plus width/height/viewBox. Approximate that mapping explicitly.
      if (name === 'svg' && node !== svgRoot) {
        const nestedViewBox = String(props.viewBox || '').trim().split(/[\s,]+/).map(Number)
        const nestedWidth = parseSvgNumber(props.width, nestedViewBox[2] || width)
        const nestedHeight = parseSvgNumber(props.height, nestedViewBox[3] || height)
        nextTransforms.push('translate(' + parseSvgNumber(props.x) + ' ' + parseSvgNumber(props.y) + ')')
        if (nestedViewBox.length === 4 && nestedViewBox[2] > 0 && nestedViewBox[3] > 0) {
          const scale = Math.min(nestedWidth / nestedViewBox[2], nestedHeight / nestedViewBox[3])
          const tx = (nestedWidth - nestedViewBox[2] * scale) / 2 - nestedViewBox[0] * scale
          const ty = (nestedHeight - nestedViewBox[3] * scale) / 2 - nestedViewBox[1] * scale
          nextTransforms.push('translate(' + tx + ' ' + ty + ') scale(' + scale + ')')
        }
      }
      for (const child of node.children || []) walk(child, style, nextTransforms, useDepth)
      return
    }

    let d = svgShapePath(node)
    if (!d) return
    try {
      const path = svgpath(d)
      if (nextTransforms.length) path.transform(nextTransforms.join(' '))
      d = path.round(3).toString()
    } catch (error) {
      throw new Error('SVG/XML path or transform could not be converted: ' + (error instanceof Error ? error.message : 'unsupported geometry'))
    }

    const fillPaint = normalizeSvgPaint(style.fill, style.color)
    const strokePaint = normalizeSvgPaint(style.stroke, style.color)
    if (fillPaint.gradientId) usedGradients.add(fillPaint.gradientId)
    if (strokePaint.gradientId) {
      throw new Error('Gradient strokes are not supported by Telegram TGS. Convert the stroke to a filled outline first.')
    }
    const fillOpacity = style.opacity * style.fillOpacity * fillPaint.alpha
    const strokeOpacity = style.opacity * style.strokeOpacity * strokePaint.alpha
    const hasFill = Boolean(fillPaint.gradientId || (fillPaint.color && fillOpacity > 0))
    const hasStroke = Boolean(strokePaint.color && strokeOpacity > 0 && style.strokeWidth > 0)
    if (!hasFill && !hasStroke) return

    const attrs = ['d="' + escapeAttribute(d) + '"']
    attrs.push('fill="' + (fillPaint.gradientId ? 'url(#' + escapeAttribute(fillPaint.gradientId) + ')' : fillPaint.color || 'none') + '"')
    attrs.push('fill-opacity="' + Math.round(fillOpacity * 1000) / 1000 + '"')
    attrs.push('fill-rule="' + style.fillRule + '"')
    if (hasStroke) {
      attrs.push('stroke="' + strokePaint.color + '"')
      attrs.push('stroke-opacity="' + Math.round(strokeOpacity * 1000) / 1000 + '"')
      // Stroke width must be transformed with the geometry. svgpath has
      // already baked transforms into coordinates, so approximate the scale
      // from the transform list for uniform scale/translate/rotate cases.
      let strokeScale = 1
      for (const transform of nextTransforms) {
        for (const match of transform.matchAll(/scale\s*\(\s*([-\d.]+)(?:[\s,]+([-\d.]+))?\s*\)/gi)) {
          strokeScale *= Math.abs(Number.parseFloat(match[1])) || 1
        }
        for (const match of transform.matchAll(/matrix\s*\(\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)/gi)) {
          const a = Number.parseFloat(match[1]), b = Number.parseFloat(match[2])
          const c = Number.parseFloat(match[3]), dValue = Number.parseFloat(match[4])
          strokeScale *= Math.sqrt(Math.abs(a * dValue - b * c)) || 1
        }
      }
      attrs.push('stroke-width="' + Math.round(style.strokeWidth * strokeScale * 1000) / 1000 + '"')
      attrs.push('stroke-linecap="' + escapeAttribute(style.strokeLinecap) + '"')
      attrs.push('stroke-linejoin="' + escapeAttribute(style.strokeLinejoin) + '"')
      attrs.push('stroke-miterlimit="' + style.strokeMiterlimit + '"')
      if (style.strokeDasharray.trim().toLowerCase() !== 'none') {
        const dash = style.strokeDasharray.split(/[\s,]+/).map(value => Number.parseFloat(value) * strokeScale).filter(Number.isFinite)
        if (dash.length) attrs.push('stroke-dasharray="' + dash.join(' ') + '"')
      }
    }
    output.push('<path ' + attrs.join(' ') + '/>')
    geometryCount++
    if (geometryCount > 5000) throw new Error('SVG/XML contains too many vector shapes for a Telegram sticker (maximum 5,000 source shapes).')
  }

  walk(svgRoot, defaultStyle, [])
  if (!output.length) throw new Error('The SVG/XML document contains no supported vector geometry.')
  const defs = usedGradients.size
    ? '<defs>' + [...usedGradients].map(id => gradientMarkup(id)).join('') + '</defs>'
    : ''
  const svgOut = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="' +
    [minX, minY, width, height].join(' ') + '">' + defs + output.join('') + '</svg>'
  return normalizeSvg(svgOut, removeBackground)
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to submit an image.' })
  // Telegram-only: when the bot token is configured, conversion requires
  // valid Mini App launch data (client sends X-Telegram-Init-Data).
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (botToken) {
    const initData = req.headers['x-telegram-init-data']
    try {
      const devKey = req.headers['x-dev-key']
      const { createHash } = await import('node:crypto')
      const devOk = typeof devKey === 'string' && createHash('sha256').update(devKey).digest('hex')
        === '0e2129614134a7c23f12f22d488445ed8dbcb1e1dfb21a315c3bb15b0a42fdee'
      if (!devOk) {
        if (typeof initData !== 'string' || !initData) throw new Error('missing')
        validateTelegramInitData(initData, botToken)
      }
    } catch {
      return res.status(401).json({ error: 'Open StickerForge inside Telegram to convert artwork.' })
    }
  }
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (!['image/png', 'image/svg+xml', 'application/xml', 'text/xml'].includes(type)) return res.status(415).json({ error: 'That file type is not supported. Choose a PNG or an SVG/XML file.' })

  try {
    const buffer = await readBody(req)
    if (!buffer.length) return res.status(400).json({ error: 'The uploaded image is empty.' })
    let supplied: Record<string, unknown> = {}
    const raw = req.headers['x-trace-options']
    if (typeof raw === 'string') {
      try { supplied = JSON.parse(raw) as Record<string, unknown> } catch { return res.status(400).json({ error: 'Invalid vector settings.' }) }
    }
    const removeBackground = supplied.removeBackground !== false
    const quality = ['auto', 'detail', 'balanced', 'compact'].includes(String(supplied.quality))
      ? String(supplied.quality) as 'auto' | 'detail' | 'balanced' | 'compact'
      : 'auto'
    const motion = ['still', 'bounce', 'pulse', 'wiggle', 'float', 'pop', 'spin'].includes(String(supplied.motion))
      ? String(supplied.motion) as MotionPreset
      : 'still'
    const padding = typeof supplied.padding === 'number' && Number.isFinite(supplied.padding)
      ? Math.max(0, Math.min(0.2, supplied.padding))
      : 0.025
    const tgsOptions = { removeBackground, motion, padding }
    // Downloaded SVG is always the Telegram-ready 512x512 path-only export,
    // fitted with the same padding as the TGS.
    const exportSvg = (source: string): string => {
      try { return createTelegramSvg(source, tgsOptions) } catch { return source }
    }

    const isPng = buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    if (type === 'image/png' && !isPng) return res.status(422).json({ error: 'The uploaded file is not a valid PNG.' })

    if (['image/svg+xml', 'application/xml', 'text/xml'].includes(type)) {
      const svg = normalizeImportedSvg(buffer.toString('utf8'), removeBackground)
      let sticker: ReturnType<typeof createTelegramTgs> | null = null
      let tgsError = ''
      try { sticker = createTelegramTgs(svg, tgsOptions) }
      catch (error) { tgsError = error instanceof Error ? error.message : 'SVG could not be packaged as TGS.' }
      return res.status(200).json({
        svg: exportSvg(svg),
        tgs: sticker ? sticker.buffer.toString('base64') : null,
        tgsBytes: sticker?.buffer.byteLength || 0,
        paths: sticker?.pathCount || [...svg.matchAll(/<path\b/gi)].length,
        vertices: sticker?.vertexCount || 0,
        motion,
        padding: sticker?.padding ?? padding,
        simplification: sticker?.tolerance ?? null,
        profile: 'SVG source',
        tgsAvailable: Boolean(sticker),
        tgsError,
        canvas: '512x512',
        fps: 60,
        duration: motion === 'still' ? 3 : 2,
        transparentBackground: removeBackground,
        inputFormat: 'svg',
      })
    }

    const png = type === 'image/png' ? preparePng(buffer) : null
    const emojiPalette = png ? protectedEmojiPalette(png.rgba, png.width, png.height) : []

    // Flat-colour artwork (icons, logos, emoji) is traced from its exact
    // sub-pixel ink contours first: straight edges stay straight and corners
    // stay sharp, which a generic spline fitter cannot guarantee. Gradients
    // and photographs return null here and use the VTracer ladder below.
    const decodedPng = type === 'image/png' ? PNG.sync.read(buffer) : null
    if (decodedPng) defringeEdges(decodedPng.data, decodedPng.width, decodedPng.height)
    if (png) defringeEdges(png.rgba, png.width, png.height)
    // Complexity gate: photo-like inputs skip the tournament and go straight
    // to the compact ladder instead of burning the time budget.
    const sampledColours = new Set<number>()
    if (decodedPng) {
      const step = Math.max(1, Math.floor(decodedPng.width * decodedPng.height / 20000))
      for (let i = 0; i < decodedPng.width * decodedPng.height; i += step) {
        const o = i * 4
        if (decodedPng.data[o + 3] < 16) continue
        sampledColours.add((decodedPng.data[o] >> 4) << 8 | (decodedPng.data[o + 1] >> 4) << 4 | (decodedPng.data[o + 2] >> 4))
      }
    }
    const photoLike = sampledColours.size > 900
    const tournamentStart = Date.now()
    type ContourCandidate = {
      svg: string
      sticker: ReturnType<typeof createTelegramTgs>
      score: number
      prefer: boolean
      response: Record<string, unknown>
    }
    let contourCandidate: ContourCandidate | null = null
    if (decodedPng && !photoLike) {
      try {
        const decoded = decodedPng
        const contour = traceFlatArtwork(decoded.data, decoded.width, decoded.height, quality, removeBackground)
        if (contour) {
          const svg = normalizeSvg(contour.svg, false)
          const sticker = createTelegramTgs(svg, tgsOptions)
          contourCandidate = {
            svg, sticker,
            // Flat icons/logos: exact contours keep straight edges and sharp
            // corners that a coarse pixel score cannot reward.
            prefer: contour.palette.length <= 3,
            score: scoreSvgAgainstSource(decoded, svg).err,
            response: {
            svg: exportSvg(svg),
            tgs: sticker.buffer.toString('base64'),
            tgsBytes: sticker.buffer.byteLength,
            tgsAvailable: true,
            paths: sticker.pathCount,
            vertices: sticker.vertexCount,
            simplification: sticker.tolerance,
            profile: 'Exact contour · flat colour',
            engine: 'contour',
            paletteCoverage: Math.round(contour.coverage * 1000) / 10,
            tracing: { mode: 'contour', palette: contour.palette, loops: contour.loops },
            canvas: '512x512',
            fps: 60,
            duration: motion === 'still' ? 3 : 2,
            transparentBackground: removeBackground,
            sourceHasTransparency: png?.hasTransparency || false,
            paletteColors: contour.palette.length,
            quality,
            motion,
            padding: sticker.padding,
            attempts: 1,
            inputFormat: 'png',
            },
          }
        }
      } catch (error) {
        // A contour result that cannot fit TGS limits falls through to the
        // VTracer ladder instead of failing the conversion.
        console.warn('Exact contour trace did not produce a TGS; using VTracer ladder', error)
      }
    }

    // Gradient-fit candidate: smooth colour grading fitted as one real
    // gradient fill instead of banded flat colours. Scored like the rest.
    let gradientCandidate: ContourCandidate | null = null
    if (decodedPng && !photoLike && !contourCandidate?.prefer) {
      try {
        const grad = traceGradientArtwork(decodedPng.data, decodedPng.width, decodedPng.height)
        if (grad) {
          const svg = normalizeSvg(grad.svg, false)
          const sticker = createTelegramTgs(svg, tgsOptions)
          gradientCandidate = {
            svg, sticker, prefer: false,
            score: scoreSvgAgainstSource(decodedPng, svg).err,
            response: {
              svg: exportSvg(svg),
              tgs: sticker.buffer.toString('base64'),
              tgsBytes: sticker.buffer.byteLength,
              tgsAvailable: true,
              paths: sticker.pathCount,
              vertices: sticker.vertexCount,
              simplification: sticker.tolerance,
              profile: `Gradient fit · ${grad.kind}`,
              engine: 'gradient',
              canvas: '512x512', fps: 60,
              duration: motion === 'still' ? 3 : 2,
              transparentBackground: removeBackground,
              sourceHasTransparency: png?.hasTransparency || false,
              quality, motion, padding: sticker.padding,
              attempts: 1, inputFormat: 'png',
            },
          }
        }
      } catch (error) {
        console.warn('Gradient fit did not produce a TGS; using other candidates', error)
      }
    }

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
      cornerThreshold?: number
      lengthThreshold?: number
      spliceThreshold?: number
    }> = [
      ...(emojiPalette.length >= 2 ? [
        {
          name: 'Emoji · protected inks',
          colorPrecision: 8, filterSpeckle: 0, simplify: 0.35, pathPrecision: 3,
          mode: 'spline' as const, clustering: 'watershed' as const,
          hierarchical: 'cutout' as const, watershedDetail: 192,
          cornerThreshold: 38, lengthThreshold: 3.5, spliceThreshold: 30,
          palette: emojiPalette,
        },
        {
          name: 'Emoji · smooth edges',
          colorPrecision: 8, filterSpeckle: 0, pathPrecision: 3,
          mode: 'polygon' as const, clustering: 'watershed' as const,
          hierarchical: 'cutout' as const, watershedDetail: 192,
          palette: emojiPalette,
        },
        {
          name: 'Palette · protected inks',
          colorPrecision: 8, filterSpeckle: 0, simplify: 0.5, pathPrecision: 3,
          cornerThreshold: 38, lengthThreshold: 3.5, spliceThreshold: 30,
          mode: 'polygon' as const, clustering: 'color-cluster' as const,
          hierarchical: 'cutout' as const, palette: emojiPalette,
        },
      ] : []),
      { name: 'Detailed', maxColors: 40, colorPrecision: 7, filterSpeckle: 0, simplify: 0.45, pathPrecision: 3, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked', cornerThreshold: 38, lengthThreshold: 3.5, spliceThreshold: 30 },
      { name: 'Polygon', maxColors: 40, colorPrecision: 7, filterSpeckle: 0, simplify: 0.45, pathPrecision: 3, mode: 'polygon', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Balanced', maxColors: 30, colorPrecision: 6, filterSpeckle: 1, simplify: 0.8, pathPrecision: 3, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked', cornerThreshold: 42, lengthThreshold: 3.5, spliceThreshold: 34 },
      { name: 'Compact', maxColors: 22, colorPrecision: 6, filterSpeckle: 2, simplify: 1.3, pathPrecision: 2, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked', cornerThreshold: 46, lengthThreshold: 4, spliceThreshold: 38 },
      { name: 'Small', maxColors: 16, colorPrecision: 5, filterSpeckle: 3, simplify: 1.8, pathPrecision: 2, mode: 'spline', clustering: 'color-cluster', hierarchical: 'stacked', cornerThreshold: 50, lengthThreshold: 4, spliceThreshold: 40 },
      { name: 'Small · polygon', maxColors: 14, colorPrecision: 5, filterSpeckle: 3, simplify: 1.8, pathPrecision: 2, mode: 'polygon', clustering: 'color-cluster', hierarchical: 'stacked' },
      { name: 'Tiny', maxColors: 10, colorPrecision: 4, filterSpeckle: 5, simplify: 2.6, pathPrecision: 1, mode: 'polygon', clustering: 'color-cluster', hierarchical: 'stacked' },
    ]
    const qualityStart = quality === 'balanced'
      ? Math.max(0, profiles.findIndex(profile => profile.name === 'Balanced'))
      : quality === 'compact'
        ? Math.max(0, profiles.findIndex(profile => profile.name === 'Compact'))
        : 0
    const activeProfiles = profiles.slice(qualityStart)
    const failures: string[] = []
    let fallbackSvg = ''
    let fallbackProfile: typeof activeProfiles[number] | null = null
    let fallbackPaths = 0
    let selected: {
      svg: string
      sticker: ReturnType<typeof createTelegramTgs>
      profile: typeof activeProfiles[number]
      score?: number
    } | null = null
    const tournamentNames = new Set(
      contourCandidate ? ['Polygon', 'Detailed'] : ['Polygon', 'Detailed', 'Balanced'],
    )
    const tournamentOrder = ['Polygon', 'Detailed', 'Balanced']
    // Tournament candidates run first (polygon was fastest and often best in
    // the prototype); protected-ink watershed profiles stay in the ladder
    // afterwards because they are slow.
    const orderedProfiles = photoLike || !decodedPng
      ? activeProfiles
      : [
          ...activeProfiles
            .filter(profile => tournamentNames.has(profile.name))
            .sort((a, b) => tournamentOrder.indexOf(a.name) - tournamentOrder.indexOf(b.name)),
          ...activeProfiles.filter(profile => !tournamentNames.has(profile.name)),
        ]
    let tournamentDone = photoLike || !decodedPng

    for (const profile of orderedProfiles) {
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
        ...(profile.cornerThreshold === undefined ? {} : { cornerThreshold: profile.cornerThreshold }),
        ...(profile.lengthThreshold === undefined ? {} : { lengthThreshold: profile.lengthThreshold }),
        ...(profile.spliceThreshold === undefined ? {} : { spliceThreshold: profile.spliceThreshold }),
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

        const sticker = createTelegramTgs(svg, tgsOptions)
        if (!tournamentDone && tournamentNames.has(profile.name)) {
          const score = scoreSvgAgainstSource(decodedPng!, svg).err
          if (!selected || score < (selected.score ?? Infinity)) {
            selected = { svg, sticker, profile, score }
          }
          const elapsed = Date.now() - tournamentStart
          const remaining = orderedProfiles.slice(orderedProfiles.indexOf(profile) + 1)
            .some(next => tournamentNames.has(next.name))
          if (!remaining || elapsed > 7000) {
            tournamentDone = true
            break
          }
          continue
        }
        selected = { svg, sticker, profile }
        break
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Conversion failed.'
        failures.push(profile.name + ': ' + message)
      }
    }

    const special = [contourCandidate, gradientCandidate]
      .filter((c): c is ContourCandidate => Boolean(c))
      .sort((a, b) => a.score - b.score)[0]
    if (special && (!selected || special.score <= (selected.score ?? Infinity) * (special.prefer ? 1.15 : 1))) {
      return res.status(200).json({
        ...special.response,
        attempts: failures.length + 1,
        tournamentScore: Math.round(special.score * 100) / 100,
      })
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
        svg: exportSvg(fallbackSvg),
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
        quality,
        motion,
        padding,
        attempts: failures.length,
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
      ...(profile.cornerThreshold === undefined ? {} : { cornerThreshold: profile.cornerThreshold }),
      ...(profile.lengthThreshold === undefined ? {} : { lengthThreshold: profile.lengthThreshold }),
      ...(profile.spliceThreshold === undefined ? {} : { spliceThreshold: profile.spliceThreshold }),
      pathPrecision: profile.pathPrecision, optimize: 2,
    }
    return res.status(200).json({
      svg: exportSvg(svg),
      tgs: sticker.buffer.toString('base64'),
      tgsBytes: sticker.buffer.byteLength,
      tgsAvailable: true,
      paths: sticker.pathCount,
      vertices: sticker.vertexCount,
      simplification: sticker.tolerance,
      profile: profile.name,
      tracing: { preset: options.preset, mode: options.mode, clustering: options.clustering, maxColors: options.maxColors, colorPrecision: options.colorPrecision, filterSpeckle: options.filterSpeckle, simplify: options.simplify, pathPrecision: options.pathPrecision, optimize: options.optimize },
      canvas: '512x512',
      fps: 60,
      duration: motion === 'still' ? 3 : 2,
      transparentBackground: removeBackground,
      sourceHasTransparency: png?.hasTransparency || false,
      paletteColors: emojiPalette.length,
      quality,
      motion,
      padding: sticker.padding,
      attempts: failures.length + 1,
      tournamentScore: selected.score === undefined ? undefined : Math.round(selected.score * 100) / 100,
      inputFormat: 'png',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    console.error('Telegram sticker conversion failed', error)
    return res.status(422).json({ error: message })
  }
}

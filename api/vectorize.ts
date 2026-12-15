import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as vtracer from '@visioncortex/vtracer'
import { PNG } from 'pngjs'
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

  // VTracer alpha-keying samples only five horizontal rows and can miss small
  // transparent margins. A one-pixel transparent frame guarantees detection;
  // all original RGBA pixels are copied unchanged into the padded image.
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

function normalizeImportedSvg(source: string, removeBackground: boolean): string {
  const svg = source.replace(/^\uFEFF/, '').trim()
  if (!/<svg\b/i.test(svg) || /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(svg)) {
    throw new Error('Choose a valid, self-contained SVG file.')
  }

  const allowedAttributes: Record<string, Set<string>> = {
    svg: new Set(['xmlns', 'width', 'height', 'viewbox', 'version', 'preserveaspectratio', 'fill', 'fill-rule', 'style']),
    g: new Set(['fill', 'fill-rule', 'style']),
    path: new Set(['d', 'fill', 'fill-rule', 'style']),
  }
  const tags = [...svg.matchAll(/<(\/?)([a-z][\w:-]*)\b([^>]*)>/gi)]
  if (!tags.length || tags.some(match => !allowedAttributes[match[2].toLowerCase()])) {
    throw new Error('SVG to TGS supports SVG groups and filled paths only.')
  }
  for (const tag of tags) {
    if (tag[1] === '/') continue
    const name = tag[2].toLowerCase()
    const attrs = tag[3]
    for (const attr of attrs.matchAll(/([:\w-]+)\s*=\s*(["'])(.*?)\2/gs)) {
      const key = attr[1].toLowerCase()
      if (!allowedAttributes[name].has(key)) {
        throw new Error('This SVG uses unsupported effects or attributes. Convert it to simple filled paths first.')
      }
      const value = attr[3].trim()
      if (key === 'fill' && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) && !['none', 'transparent'].includes(value.toLowerCase())) {
        throw new Error('SVG to TGS supports solid hexadecimal fills. Convert gradients to flat colours first.')
      }
      if (key === 'fill-rule' && !['evenodd', 'nonzero'].includes(value.toLowerCase())) {
        throw new Error('This SVG uses an unsupported fill rule.')
      }
      if (key === 'style') {
        const declarations = value.split(';').map(part => part.trim()).filter(Boolean)
        if (declarations.some(part => !/^(?:fill|fill-rule)\s*:/i.test(part))) {
          throw new Error('SVG to TGS supports fill and fill-rule styling only.')
        }
        const styleFill = declarations.find(part => /^fill\s*:/i.test(part))?.split(':').slice(1).join(':').trim()
        const styleRule = declarations.find(part => /^fill-rule\s*:/i.test(part))?.split(':').slice(1).join(':').trim()
        if (styleFill && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(styleFill) && !['none', 'transparent'].includes(styleFill.toLowerCase())) {
          throw new Error('SVG to TGS supports solid hexadecimal fills. Convert gradients to flat colours first.')
        }
        if (styleRule && !['evenodd', 'nonzero'].includes(styleRule.toLowerCase())) {
          throw new Error('This SVG uses an unsupported fill rule.')
        }
      }
    }
  }
  if (!/<path\b/i.test(svg)) throw new Error('SVG to TGS requires at least one filled path.')
  return normalizeSvg(svg, removeBackground)
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to submit an image.' })
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(type)) return res.status(415).json({ error: 'Choose a PNG, JPEG or path-based SVG image.' })

  try {
    const buffer = await readBody(req)
    if (!buffer.length) return res.status(400).json({ error: 'The uploaded image is empty.' })
    let supplied: Record<string, unknown> = {}
    const raw = req.headers['x-trace-options']
    if (typeof raw === 'string') {
      try { supplied = JSON.parse(raw) as Record<string, unknown> } catch { return res.status(400).json({ error: 'Invalid vector settings.' }) }
    }
    const removeBackground = supplied.removeBackground !== false

    if (type === 'image/svg+xml') {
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

    // Automatically try progressively smaller tracing profiles. Curve
    // simplification is performed by VTracer before Lottie conversion.
    const profiles = [
      { name: 'Detailed', maxColors: 36, colorPrecision: 7, filterSpeckle: 0, simplify: 1.0, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Balanced', maxColors: 28, colorPrecision: 6, filterSpeckle: 1, simplify: 1.5, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Compact', maxColors: 20, colorPrecision: 6, filterSpeckle: 2, simplify: 2.0, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Small', maxColors: 14, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'spline' as const },
      { name: 'Small · polygon', maxColors: 12, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'polygon' as const },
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
        clustering: 'color-cluster',
        hierarchical: 'stacked',
        colorPrecision: profile.colorPrecision,
        maxColors: profile.maxColors,
        filterSpeckle: profile.filterSpeckle,
        simplify: profile.simplify,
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
      })
    }

    const { svg, sticker, profile } = selected
    const options: vtracer.Options = {
      preset: 'poster', mode: profile.mode, clustering: 'color-cluster',
      hierarchical: 'stacked', colorPrecision: profile.colorPrecision,
      maxColors: profile.maxColors, filterSpeckle: profile.filterSpeckle,
      simplify: profile.simplify, pathPrecision: profile.pathPrecision, optimize: 2,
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
      inputFormat: type === 'image/png' ? 'png' : 'jpeg',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    console.error('Telegram sticker conversion failed', error)
    return res.status(422).json({ error: message })
  }
}

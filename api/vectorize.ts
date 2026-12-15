import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as vtracer from '@visioncortex/vtracer'
import { createTelegramTgs } from './lib/sticker.js'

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

function closeEnough(a: number, b: number): boolean {
  return Math.abs(a - b) <= 0.75
}

function isFullCanvasRectanglePath(d: string, minX: number, minY: number, width: number, height: number): boolean {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) || []
  if (tokens.length !== 13) return false
  const command = (index: number, expected: string) => tokens[index]?.toLowerCase() === expected.toLowerCase()
  const value = (index: number) => Number(tokens[index])
  if (!command(0, 'M') || !command(3, 'L') || !command(6, 'l') || !command(9, 'L') || !command(12, 'Z')) return false
  const expected = [
    [1, minX], [2, minY],
    [4, minX + width], [5, minY],
    [7, 0], [8, height],
    [10, minX], [11, minY + height],
  ]
  return expected.every(([index, target]) => Number.isFinite(value(index)) && closeEnough(value(index), target))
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
    if (first && d && isFullCanvasRectanglePath(d, minX, minY, width, height)) {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to submit an image.' })
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (!['image/png', 'image/jpeg'].includes(type)) return res.status(415).json({ error: 'Only PNG and JPEG images are supported.' })

  try {
    const buffer = await readBody(req)
    if (!buffer.length) return res.status(400).json({ error: 'The uploaded image is empty.' })
    let supplied: Record<string, unknown> = {}
    const raw = req.headers['x-trace-options']
    if (typeof raw === 'string') {
      try { supplied = JSON.parse(raw) as Record<string, unknown> } catch { return res.status(400).json({ error: 'Invalid vector settings.' }) }
    }
    // Automatically try progressively smaller tracing profiles. Curve
    // simplification is performed by VTracer before Lottie conversion; the old
    // exporter only reduced straight segments, leaving most spline geometry.
    const profiles = [
      { name: 'Detailed', maxColors: 36, colorPrecision: 7, filterSpeckle: 0, simplify: 1.0, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Balanced', maxColors: 28, colorPrecision: 6, filterSpeckle: 1, simplify: 1.5, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Compact', maxColors: 20, colorPrecision: 6, filterSpeckle: 2, simplify: 2.0, pathPrecision: 2, mode: 'spline' as const },
      { name: 'Small', maxColors: 14, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'spline' as const },
      { name: 'Small · polygon', maxColors: 12, colorPrecision: 5, filterSpeckle: 3, simplify: 2.5, pathPrecision: 1, mode: 'polygon' as const },
    ]

    const removeBackground = supplied.removeBackground !== false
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
        const output = vtracer.convertBuffer(buffer, options)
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

      const sizes = failures.map(message => Number(message.match(/(?:is|of)\\s+(\\d+)\\s*KB/i)?.[1])).filter(Number.isFinite)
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
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    console.error('Telegram sticker conversion failed', error)
    return res.status(422).json({ error: message })
  }
}

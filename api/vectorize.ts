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

function normalizeSvg(output: string, removeBackground: boolean): string {
  let svg = output.replace(/^\uFEFF/, '').trim().replace(/^<\?xml[^?]*\?>\s*/i, '')
  const root = svg.match(/<svg\b([^>]*)>/i)
  if (!root) return svg
  const width = Number(root[1].match(/\bwidth=["']([\d.]+)/i)?.[1] || 512)
  const height = Number(root[1].match(/\bheight=["']([\d.]+)/i)?.[1] || 512)
  if (removeBackground) {
    const first = svg.match(/<path\b[^>]*>/i)?.[0]
    const d = first?.match(/\bd=["']([^"']+)["']/i)?.[1] || ''
    const rectangle = new RegExp('^M\\s*0[, ]0\\s*L\\s*' + width + '[, ]0\\s*l\\s*0[, ]' + height + '\\s*L\\s*0[, ]' + height + 'Z$', 'i')
    if (first && rectangle.test(d.replace(/\s+/g, ''))) svg = svg.replace(first, '')
  }
  const attributes = root[1].replace(/\s(?:width|height|viewBox)=["'][^"']*["']/gi, '')
  const namespace = /\bxmlns=/.test(attributes) ? '' : ' xmlns="http://www.w3.org/2000/svg"'
  const replacement = '<svg' + attributes + namespace + ' width="512" height="512" viewBox="0 0 ' + width + ' ' + height + '">'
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
    const options: vtracer.Options = {
      // A calm, illustration-first profile. Avoid watershed's aggressive region
      // splitting here: the output must stay compact enough for Telegram.
      preset: 'poster',
      mode: 'spline',
      clustering: 'color-cluster',
      hierarchical: 'stacked',
      colorPrecision: 8,
      maxColors: 48,
      filterSpeckle: 0,
      pathPrecision: 4,
      optimize: 1,
    }
    const output = vtracer.convertBuffer(buffer, options)
    if (typeof output !== 'string' || !output.trim()) {
      console.error('VTracer returned an empty or non-string result', { resultType: typeof output, bytes: buffer.length })
      return res.status(422).json({ error: 'The vectorizer returned an empty result. Try another image or different vector settings.' })
    }
    const removeBackground = supplied.removeBackground !== false
    const svg = normalizeSvg(output, removeBackground)
    if (!/<svg(?:\s|>)/i.test(svg) || /<image\b/i.test(svg) || !/<(?:path|polygon|polyline|rect|circle|ellipse)\b/i.test(svg)) {
      return res.status(422).json({ error: 'The vectorizer did not return valid editable vector geometry.' })
    }
    const sticker = createTelegramTgs(svg, removeBackground)
    return res.status(200).json({
      svg,
      tgs: sticker.buffer.toString('base64'),
      tgsBytes: sticker.buffer.byteLength,
      paths: sticker.pathCount,
      simplification: sticker.tolerance,
      tracing: { preset: options.preset, clustering: options.clustering, maxColors: options.maxColors, filterSpeckle: options.filterSpeckle },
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

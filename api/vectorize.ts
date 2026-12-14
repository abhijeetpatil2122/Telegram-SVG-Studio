import type { VercelRequest, VercelResponse } from '@vercel/node'
import * as vtracer from '@visioncortex/vtracer'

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

function normalizeSvg(output: string): string {
  // VTracer returns SVG XML; some builds include an XML declaration or BOM
  // before the root element, so do not assume the document starts with <svg.
  return output.replace(/^\uFEFF/, '').trim().replace(/^<\?xml[^?]*\?>\s*/i, '')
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

    const presets = ['poster', 'photo', 'bw']
    const modes = ['spline', 'polygon', 'pixel']
    const options: vtracer.Options = {
      preset: presets.includes(String(supplied.preset)) ? supplied.preset as vtracer.Options['preset'] : 'poster',
      mode: modes.includes(String(supplied.mode)) ? supplied.mode as vtracer.Options['mode'] : 'spline',
      colorPrecision: Math.max(1, Math.min(8, Number(supplied.colorPrecision) || 6)),
      maxColors: Math.max(4, Math.min(64, Number(supplied.maxColors) || 32)),
      filterSpeckle: Math.max(0, Math.min(32, Number(supplied.filterSpeckle) || 0)),
      pathPrecision: Math.max(1, Math.min(8, Number(supplied.pathPrecision) || 3)),
      optimize: 1,
    }

    const output = vtracer.convertBuffer(buffer, options)
    if (typeof output !== 'string' || !output.trim()) {
      console.error('VTracer returned an empty or non-string result', { resultType: typeof output, bytes: buffer.length })
      return res.status(422).json({ error: 'The vectorizer returned an empty result. Try another image or different vector settings.' })
    }

    const svg = normalizeSvg(output)
    if (!/<svg(?:\s|>)/i.test(svg)) {
      console.error('VTracer output did not contain an SVG root', { outputStart: svg.slice(0, 160), outputLength: svg.length })
      return res.status(422).json({ error: 'The vectorizer could not create a valid SVG from this image. Try another image or different vector settings.' })
    }
    if (/<image\b/i.test(svg)) {
      console.error('VTracer unexpectedly returned an embedded raster image', { outputLength: svg.length })
      return res.status(422).json({ error: 'The vectorizer returned an embedded image instead of editable vector shapes.' })
    }
    if (!/<(?:path|polygon|polyline|rect|circle|ellipse)\b/i.test(svg)) {
      console.error('VTracer SVG contained no vector geometry', { outputStart: svg.slice(0, 240), outputLength: svg.length })
      return res.status(422).json({ error: 'No vector shapes could be extracted from this image. Try increasing colour detail or changing the artwork type.' })
    }

    return res.status(200).json({ svg })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    console.error('VTracer conversion failed', error)
    return res.status(400).json({ error: message })
  }
}

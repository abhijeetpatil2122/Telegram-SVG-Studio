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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to submit an image.' })
  const type = String(req.headers['content-type'] || '')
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
      simplify: Math.max(0, Math.min(5, Number(supplied.simplify) || 0)),
      optimize: 1,
    }
    const svg = vtracer.convertBuffer(buffer, options)
    if (!svg.startsWith('<svg') || !/<path\b/.test(svg)) return res.status(422).json({ error: 'The image could not be converted into vector paths.' })
    if (/<image\b/i.test(svg)) return res.status(422).json({ error: 'The vectorizer returned an embedded image instead of paths.' })
    return res.status(200).json({ svg })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Vectorization failed.'
    return res.status(400).json({ error: message })
  }
}

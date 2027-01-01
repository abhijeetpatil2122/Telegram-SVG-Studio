import type { VercelRequest, VercelResponse } from '@vercel/node'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Access-Control-Allow-Origin', 'https://web.telegram.org')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Vary', 'Origin')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET to download an export.' })

  const source = typeof req.query.url === 'string' ? req.query.url : ''
  const name = (typeof req.query.name === 'string' ? req.query.name : 'telegram-sticker.tgs')
    .replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 100) || 'telegram-sticker.tgs'
  try {
    const blobUrl = new URL(source)
    if (blobUrl.protocol !== 'https:' || !blobUrl.hostname.endsWith('.public.blob.vercel-storage.com') || !blobUrl.pathname.startsWith('/exports/')) {
      return res.status(400).json({ error: 'Invalid export reference.' })
    }
    const upstream = await fetch(blobUrl, { signal: AbortSignal.timeout(10000) })
    if (!upstream.ok) return res.status(404).json({ error: 'The prepared export is no longer available.' })
    const declared = Number(upstream.headers.get('content-length') || 0)
    if (declared > 4 * 1024 * 1024) return res.status(413).json({ error: 'The export is too large.' })
    const body = Buffer.from(await upstream.arrayBuffer())
    if (body.byteLength > 4 * 1024 * 1024) return res.status(413).json({ error: 'The export is too large.' })
    const contentType = name.endsWith('.tgs') ? 'application/x-tgsticker' : name.endsWith('.webp') ? 'image/webp' : name.endsWith('.png') ? 'image/png' : 'image/svg+xml; charset=utf-8'
    res.setHeader('Content-Type', contentType)
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`)
    res.setHeader('Content-Length', String(body.byteLength))
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return res.status(200).send(body)
  } catch (error) {
    console.error('Export download failed', error)
    return res.status(400).json({ error: 'Unable to retrieve the prepared export.' })
  }
}

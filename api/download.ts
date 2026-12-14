import type { VercelRequest, VercelResponse } from '@vercel/node'
import { gunzipSync } from 'node:zlib'

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Access-Control-Allow-Origin', 'https://web.telegram.org')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET to download an SVG.' })
  try {
    const encoded = typeof req.query.data === 'string' ? req.query.data : ''
    if (!encoded || encoded.length > 8_000_000) return res.status(400).json({ error: 'Missing or oversized SVG payload.' })
    const name = (typeof req.query.name === 'string' ? req.query.name : 'vector-artwork.svg')
      .replace(/[\\/:*?"<>|\\r\\n]+/g, '-').slice(0, 120) || 'vector-artwork.svg'
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const svg = gunzipSync(Buffer.from(base64, 'base64')).toString('utf8')
    if (!/<svg(?:\\s|>)/i.test(svg) || /<image\\b/i.test(svg) || !/<(?:path|polygon|polyline|rect|circle|ellipse)\\b/i.test(svg)) {
      return res.status(422).json({ error: 'The requested file is not a valid vector SVG.' })
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="' + name.replace(/"/g, '') + '"')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return res.status(200).send(svg)
  } catch {
    return res.status(400).json({ error: 'Unable to prepare this SVG download.' })
  }
}

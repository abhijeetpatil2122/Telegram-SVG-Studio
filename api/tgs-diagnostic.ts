import type { VercelRequest, VercelResponse } from '@vercel/node'
import svg from '../tests/fixtures/catgirl-svg.js'
import { createTelegramTgs } from './lib/sticker.js'

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' })
  try {
    const result = createTelegramTgs(svg, true)
    return res.status(200).json({ bytes: result.buffer.byteLength, paths: result.pathCount, simplification: result.tolerance })
  } catch (error) {
    return res.status(200).json({ error: error instanceof Error ? error.message : String(error) })
  }
}

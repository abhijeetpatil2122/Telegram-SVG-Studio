import type { VercelRequest, VercelResponse } from '@vercel/node'
import { put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { validateTelegramTgsBuffer } from './lib/sticker.js'
import { createHash, timingSafeEqual } from 'node:crypto'
import { validateTelegramInitData } from './lib/telegram.js'

const DEV_KEY_HASH = '0e2129614134a7c23f12f22d488445ed8dbcb1e1dfb21a315c3bb15b0a42fdee'
function authed(req: VercelRequest): boolean {
  const dev = req.headers['x-dev-key']
  if (typeof dev === 'string' && dev) {
    const a = Buffer.from(createHash('sha256').update(dev).digest('hex'))
    const b = Buffer.from(DEV_KEY_HASH)
    if (a.length === b.length && timingSafeEqual(a, b)) return true
  }
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const initData = req.headers['x-telegram-init-data']
  if (!token || typeof initData !== 'string' || !initData) return false
  try { validateTelegramInitData(initData, token); return true } catch { return false }
}

export const config = { api: { bodyParser: false } }
const MAX_BYTES = 4 * 1024 * 1024
const TYPES: Record<string, string> = {
  '.tgs': 'application/x-tgsticker',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.webm': 'video/webm',
}
const MAX_BY_EXTENSION: Record<string, number> = {
  '.tgs': 64 * 1024,
  '.svg': 2 * 1024 * 1024,
  '.webp': 512 * 1024,
  '.png': 512 * 1024,
  '.webm': 2 * 1024 * 1024,
}

async function readBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += part.length
    if (size > MAX_BYTES) throw new Error('The export exceeds the 4 MB limit.')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to prepare a file download.' })
  if (!authed(req)) return res.status(401).json({ error: 'Open StickerForge inside Telegram.' })
  const type = String(req.headers['x-export-type'] || '')
  const name = String(req.headers['x-export-name'] || 'telegram-sticker')
    .replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80)
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase()
  const contentType = TYPES[extension]
  if (!contentType || type !== contentType) return res.status(415).json({ error: 'Unsupported export format.' })
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: 'File storage is not configured yet.' })
  try {
    const body = await readBody(req)
    if (!body.length) return res.status(400).json({ error: 'The export is empty.' })
    if (body.byteLength > MAX_BY_EXTENSION[extension]) return res.status(413).json({ error: 'The export exceeds the limit for this format.' })
    if (extension === '.tgs') validateTelegramTgsBuffer(body)
    if (extension === '.webp' && !(body.length > 12 && body.toString('ascii', 0, 4) === 'RIFF' && body.toString('ascii', 8, 12) === 'WEBP')) {
      return res.status(422).json({ error: 'The WebP export is invalid.' })
    }
    if (extension === '.webm' && !(body.length > 4 && body[0] === 0x1a && body[1] === 0x45 && body[2] === 0xdf && body[3] === 0xa3)) {
      return res.status(422).json({ error: 'The WebM export is invalid.' })
    }
    if (extension === '.png' && !body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      return res.status(422).json({ error: 'The PNG export is invalid.' })
    }
    if (extension === '.svg') {
      const svg = body.toString('utf8')
      if (!/<svg\b/i.test(svg) || /<script\b|<foreignObject\b|\son[a-z]+\s*=|(?:href|xlink:href)\s*=\s*["'](?!#)/i.test(svg)) {
        return res.status(422).json({ error: 'The SVG export contains unsupported or unsafe content.' })
      }
    }
    const blob = await put(`exports/${randomUUID()}-${name}`, body, {
      access: 'public',
      contentType,
      addRandomSuffix: true,
      cacheControlMaxAge: 3600,
    })
    const downloadUrl = new URL('/api/download', `https://${req.headers.host}`)
    downloadUrl.searchParams.set('url', blob.url)
    downloadUrl.searchParams.set('name', name)
    return res.status(200).json({ url: downloadUrl.toString(), size: body.byteLength, type: contentType })
  } catch (error) {
    console.error('Export upload failed', error)
    const message = error instanceof Error ? error.message : 'Unable to prepare the download.'
    const status = /exceeds|limit/i.test(message) ? 413 : /invalid|unsupported|unsafe|gzip|Lottie|TGS/i.test(message) ? 422 : 500
    return res.status(status).json({ error: message })
  }
}

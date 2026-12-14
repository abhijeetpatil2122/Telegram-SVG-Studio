import type { VercelRequest, VercelResponse } from '@vercel/node'
import { put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'

export const config = { api: { bodyParser: false } }
const MAX_BYTES = 4 * 1024 * 1024
const TYPES: Record<string, string> = {
  '.tgs': 'application/x-tgsticker',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

async function readBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += part.length
    if (size > MAX_BYTES) throw new Error('The export exceeds the 1 MB limit.')
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST to prepare a file download.' })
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
    if (extension === '.tgs' && (body[0] !== 0x1f || body[1] !== 0x8b)) return res.status(422).json({ error: 'The TGS file is not gzip-compressed.' })
    const blob = await put(`exports/${randomUUID()}-${name}`, body, {
      access: 'public',
      contentType,
      addRandomSuffix: true,
      cacheControlMaxAge: 60,
    })
    const downloadUrl = new URL('/api/download', `https://${req.headers.host}`)
    downloadUrl.searchParams.set('url', blob.url)
    downloadUrl.searchParams.set('name', name)
    return res.status(200).json({ url: downloadUrl.toString(), size: body.byteLength, type: contentType })
  } catch (error) {
    console.error('Export upload failed', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to prepare the download.' })
  }
}

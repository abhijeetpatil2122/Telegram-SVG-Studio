import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import handler from '../api/vectorize.js'
import { validateTelegramTgsBuffer } from '../api/lib/sticker.js'

type Result = { status: number; body: Record<string, unknown> }

async function call(body: Buffer, contentType: string, options: Record<string, unknown> = {}): Promise<Result> {
  const req = {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'x-trace-options': JSON.stringify(options),
    },
    async *[Symbol.asyncIterator]() {
      yield body
    },
  }
  let status = 0
  let payload: Record<string, unknown> = {}
  const res = {
    setHeader() { return this },
    status(code: number) {
      status = code
      return this
    },
    json(value: Record<string, unknown>) {
      payload = value
      return this
    },
  }
  await handler(req as never, res as never)
  return { status, body: payload }
}

function transparentPng(): Buffer {
  const png = new PNG({ width: 160, height: 160 })
  for (let y = 0; y < 160; y++) {
    for (let x = 0; x < 160; x++) {
      const index = (160 * y + x) * 4
      const dx = x - 80
      const dy = y - 80
      const inside = dx * dx + dy * dy < 58 * 58
      png.data[index] = 34
      png.data[index + 1] = 158
      png.data[index + 2] = 217
      png.data[index + 3] = inside ? 255 : 0
      if ((x - 58) ** 2 + (y - 68) ** 2 < 100 || (x - 102) ** 2 + (y - 68) ** 2 < 100) {
        png.data[index] = 255
        png.data[index + 1] = 255
        png.data[index + 2] = 255
        png.data[index + 3] = 255
      }
    }
  }
  return PNG.sync.write(png)
}

describe('/api/vectorize', () => {
  it('converts a transparent PNG to a valid motion TGS', async () => {
    const result = await call(transparentPng(), 'image/png', {
      quality: 'auto', motion: 'bounce', padding: 0.04, removeBackground: true,
    })
    expect(result.status).toBe(200)
    expect(result.body.tgsAvailable).toBe(true)
    const tgs = Buffer.from(String(result.body.tgs), 'base64')
    expect(tgs.length).toBeLessThanOrEqual(64 * 1024)
    expect(validateTelegramTgsBuffer(tgs).op).toBe(120)
  })

  it('normalizes SVG CSS, gradients, strokes and use references', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <style>.body{fill:url(#g)} .smile{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round}</style>
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#7c3aed"/>
        </linearGradient>
        <circle id="eye" cx="0" cy="0" r="7" fill="#fff"/>
      </defs>
      <rect class="body" x="14" y="14" width="92" height="92" rx="28"/>
      <use href="#eye" transform="translate(43 52)"/>
      <use href="#eye" transform="translate(77 52)"/>
      <path class="smile" d="M38 78 Q60 96 82 78"/>
    </svg>`
    const result = await call(Buffer.from(svg), 'image/svg+xml', { motion: 'pulse', padding: 0.04 })
    expect(result.status).toBe(200)
    expect(result.body.tgsAvailable).toBe(true)
    expect(String(result.body.svg)).toContain('linearGradient')
    expect(validateTelegramTgsBuffer(Buffer.from(String(result.body.tgs), 'base64')).op).toBe(120)
    const document = JSON.parse(gunzipSync(Buffer.from(String(result.body.tgs), 'base64')).toString('utf8')) as {
      layers: Array<{ shapes: Array<{ it: Array<{ ty: string; o?: { k: number } }> }> }>
    }
    const stroke = document.layers[0].shapes.flatMap(shape => shape.it).find(item => item.ty === 'st')
    expect(stroke?.o?.k).toBe(100)
  })

  it('rejects unsafe SVG', async () => {
    const result = await call(
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>'),
      'image/svg+xml',
    )
    expect(result.status).toBe(422)
    expect(String(result.body.error)).toMatch(/script|unsupported|unsafe/i)
  })
})

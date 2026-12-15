import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { createTelegramTgs, validateTelegramTgsBuffer, type MotionPreset } from '../api/lib/sticker.js'

const solidSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 8a42 42 0 1 0 0 84 42 42 0 0 0 0-84z" fill="#229ed9"/><path d="M30 60 Q50 78 70 60" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/></svg>`
const gradientSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><path d="M36 12h28a24 24 0 0 1 24 24v28a24 24 0 0 1-24 24H36a24 24 0 0 1-24-24V36a24 24 0 0 1 24-24z" fill="url(#body)"/></svg>`

describe('Telegram TGS exporter', () => {
  it('creates a valid still TGS with fill and stroke shapes', () => {
    const result = createTelegramTgs(solidSvg, { motion: 'still', padding: 0.04 })
    expect(result.buffer.length).toBeLessThanOrEqual(64 * 1024)
    expect(result.pathCount).toBe(2)
    const parsed = validateTelegramTgsBuffer(result.buffer)
    expect(parsed).toMatchObject({ tgs: 1, w: 512, h: 512, fr: 60, op: 180 })
    const json = JSON.parse(gunzipSync(result.buffer).toString('utf8')) as {
      layers: Array<{ shapes: Array<{ nm: string }> }>
    }
    // Lottie groups are front-to-back: the smile stroke must precede the body fill.
    expect(json.layers[0].shapes.map(shape => shape.nm)).toEqual(['#FFFFFF', '#229ED9'])
  })

  it.each(['bounce', 'pulse', 'wiggle', 'float'] as MotionPreset[])(
    'creates a valid %s motion TGS',
    motion => {
      const result = createTelegramTgs(solidSvg, { motion, padding: 0 })
      const parsed = validateTelegramTgsBuffer(result.buffer)
      expect(result.motion).toBe(motion)
      expect(result.padding).toBeGreaterThanOrEqual(0.055)
      expect(parsed.op).toBe(120)
      const json = JSON.parse(gunzipSync(result.buffer).toString('utf8')) as {
        layers: Array<{ ks: Record<string, { a: number }> }>
      }
      expect(Object.values(json.layers[0].ks).some(value => value.a === 1)).toBe(true)
    },
  )

  it('preserves linear gradients as Lottie gradient fills', () => {
    const result = createTelegramTgs(gradientSvg, { motion: 'still', padding: 0.02 })
    const json = JSON.parse(gunzipSync(result.buffer).toString('utf8')) as {
      layers: Array<{ shapes: Array<{ it: Array<{ ty: string }> }> }>
    }
    expect(json.layers[0].shapes[0].it.some(item => item.ty === 'gf')).toBe(true)
    expect(() => validateTelegramTgsBuffer(result.buffer)).not.toThrow()
  })

  it('rejects non-TGS buffers', () => {
    expect(() => validateTelegramTgsBuffer(Buffer.from('not a tgs'))).toThrow()
  })
})

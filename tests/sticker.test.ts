import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { createTelegramSvg, createTelegramTgs, validateTelegramTgsBuffer, type MotionPreset } from '../api/lib/sticker.js'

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

  it.each(['bounce', 'pulse', 'wiggle', 'float', 'pop', 'spin'] as MotionPreset[])(
    'creates a valid %s motion TGS',
    motion => {
      const result = createTelegramTgs(solidSvg, { motion, padding: 0 })
      const parsed = validateTelegramTgsBuffer(result.buffer)
      expect(result.motion).toBe(motion)
      expect(result.padding).toBeGreaterThanOrEqual(0.025)
      expect(parsed.op).toBe(120)
      const json = JSON.parse(gunzipSync(result.buffer).toString('utf8')) as {
        layers: Array<{ ks: Record<string, { a: number }> }>
      }
      expect(Object.values(json.layers[0].ks).some(value => value.a === 1)).toBe(true)
    },
  )

  it('exports a Telegram-ready 512x512 path-only SVG fitted like the TGS', () => {
    const svg = createTelegramSvg(solidSvg, { motion: 'still', padding: 0.02 })
    expect(svg).toContain('width="512" height="512" viewBox="0 0 512 512"')
    expect(svg).not.toMatch(/transform=|<g[ >]|<text|<image/)
    const coords = [...svg.matchAll(/d="([^"]+)"/g)]
      .flatMap(match => match[1].match(/-?\d*\.?\d+/g) || [])
      .map(Number)
    expect(Math.min(...coords)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...coords)).toBeLessThanOrEqual(512)
    // Artwork fills the canvas: with 2% padding the circle spans ~490px.
    expect(Math.max(...coords) - Math.min(...coords)).toBeGreaterThan(460)
  })

  it('keeps gradient stop opacity, reflect spread and focal grading', () => {
    const graded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>` +
      `<linearGradient id="a" x1="0" y1="0" x2="0.5" y2="0" spreadMethod="reflect">` +
      `<stop offset="0" stop-color="#38bdf8" stop-opacity="0.4"/><stop offset="1" stop-color="#7c3aed"/></linearGradient>` +
      `<radialGradient id="b" cx="0.5" cy="0.5" r="0.5" fx="0.35" fy="0.35">` +
      `<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f59e0b" stop-opacity="0.6"/></radialGradient></defs>` +
      `<path d="M5 5h90v45H5z" fill="url(#a)"/><path d="M50 48a24 24 0 1 0 0 48 24 24 0 0 0 0-48z" fill="url(#b)"/></svg>`
    const result = createTelegramTgs(graded, { motion: 'still', padding: 0.02 })
    const json = JSON.parse(gunzipSync(result.buffer).toString('utf8')) as {
      layers: Array<{ shapes: Array<{ it: Array<Record<string, any>> }> }>
    }
    const fills = json.layers[0].shapes.flatMap(shape => shape.it).filter(item => item.ty === 'gf')
    expect(fills).toHaveLength(2)
    // Reflect expands 2 stops to 4; opacity stops are appended after colours.
    const reflect = fills.find(fill => fill.g.p === 4)
    expect(reflect).toBeTruthy()
    expect(reflect!.g.k.k).toHaveLength(4 * 4 + 4 * 2)
    expect(reflect!.g.k.k).toContain(0.4)
    const radial = fills.find(fill => fill.t === 2)
    expect(radial!.g.k.k).toContain(0.6)
    const svg = createTelegramSvg(graded, { motion: 'still', padding: 0.02 })
    expect(svg).toContain('stop-opacity="0.4"')
    expect(svg).toContain('viewBox="0 0 512 512"')
  })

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

import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  createTelegramSvg, createTelegramTgs, validateGeneralTelegramTgs,
  validateStrictTelegramTgsBuffer, validateTelegramTgs,
  validateTelegramTgsBuffer, type MotionPreset,
} from '../api/lib/sticker.js'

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

describe('general TGS validator (preset download/publish)', () => {
  const shapeLayer = (ind: number) => ({
    ddd: 0, ind, ty: 4, nm: 'shape', sr: 1,
    ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [256, 256, 0] },
      a: { a: 0, k: [256, 256, 0] }, s: { a: 0, k: [100, 100, 100] } },
    ao: 0, ip: 0, op: 180, st: 0, bm: 0,
    shapes: [{ ty: 'gr', nm: 'g', it: [
      { ty: 'sh', ks: { a: 0, k: { v: [[0, 0], [10, 0], [10, 10]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]], c: true } } },
      { ty: 'tm', s: { a: 0, k: 0 }, e: { a: 0, k: 100 }, o: { a: 0, k: 0 }, m: 1 },
      { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 }, r: 1 },
      { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] },
        s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
    ] }],
  })
  const precompDoc = () => ({
    tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: 180, w: 512, h: 512, ddd: 0,
    assets: [{ id: 'comp_0', layers: [shapeLayer(1),
      { ddd: 0, ind: 2, ty: 3, nm: 'null', sr: 1, ks: {}, ao: 0, ip: 0, op: 180, st: 0, bm: 0 }] }],
    layers: [{ ddd: 0, ind: 1, ty: 0, refId: 'comp_0', sr: 1, ks: {}, ao: 0,
      w: 512, h: 512, ip: 0, op: 180, st: 0, bm: 0 }],
  })
  const gz = (doc: unknown) => gzipSync(Buffer.from(JSON.stringify(doc)))

  it('allows precomp assets/nulls/trim paths; strict conversion validator still rejects them', () => {
    const doc = precompDoc()
    expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
    expect(validateTelegramTgsBuffer(gz(doc)).op).toBe(180)
    expect(() => validateTelegramTgs(doc)).toThrow(/assets/)
    expect(() => validateStrictTelegramTgsBuffer(gz(doc))).toThrow()
    // A real preset template (Hello Duck) downloads/publishes fine.
    const hello = JSON.parse(readFileSync(
      new URL('../api/_assets/hello-duck.json', import.meta.url), 'utf8'))
    expect(() => validateGeneralTelegramTgs(hello)).not.toThrow()
    expect(() => validateTelegramTgsBuffer(gz(hello))).not.toThrow()
    expect(() => validateTelegramTgs(hello)).toThrow()
  })

  it('conversion output passes both strict and general validators', () => {
    const result = createTelegramTgs(solidSvg, { motion: 'still', padding: 0.04 })
    expect(() => validateStrictTelegramTgsBuffer(result.buffer)).not.toThrow()
    expect(() => validateTelegramTgsBuffer(result.buffer)).not.toThrow()
  })

  it('rejects image/font assets and image/text layers', () => {
    const imageAsset: any = precompDoc()
    imageAsset.assets.push({ id: 'img', w: 10, h: 10, u: '', p: 'x.png', e: 0 })
    expect(() => validateGeneralTelegramTgs(imageAsset)).toThrow(/image\/font assets/)

    const embedded: any = precompDoc()
    embedded.assets = [{ id: 'img', w: 10, h: 10, u: '', p: 'data:image/png;base64,AAAA', e: 1 }]
    embedded.layers = [shapeLayer(1)]
    expect(() => validateGeneralTelegramTgs(embedded)).toThrow(/image\/font assets/)

    const fonts: any = precompDoc()
    fonts.fonts = { list: [{ fName: 'X' }] }
    expect(() => validateGeneralTelegramTgs(fonts)).toThrow(/font assets/)
    const chars: any = precompDoc()
    chars.chars = [{ ch: 'a' }]
    expect(() => validateGeneralTelegramTgs(chars)).toThrow(/font assets/)

    const imageLayer: any = precompDoc()
    imageLayer.layers = [{ ind: 1, ty: 2, refId: 'comp_0', ks: {}, ip: 0, op: 180 }]
    expect(() => validateGeneralTelegramTgs(imageLayer)).toThrow(/image layers/)

    const textLayer: any = precompDoc()
    textLayer.layers = [{ ind: 1, ty: 5, t: { d: { k: [] } }, ks: {}, ip: 0, op: 180 }]
    expect(() => validateGeneralTelegramTgs(textLayer)).toThrow(/text layers/)

    // Nested inside a precomp counts too.
    const nested: any = precompDoc()
    nested.assets[0].layers.push({ ind: 9, ty: 2, refId: 'comp_0', ks: {}, ip: 0, op: 180 })
    expect(() => validateGeneralTelegramTgs(nested)).toThrow(/image layers/)
  })

  it('rejects unresolved/cyclic precomps, expressions and bad headline specs', () => {
    const missing: any = precompDoc()
    missing.layers[0].refId = 'nope'
    expect(() => validateGeneralTelegramTgs(missing)).toThrow(/missing asset/)

    const cyclic: any = precompDoc()
    cyclic.assets.push({ id: 'comp_1', layers: [
      { ind: 1, ty: 0, refId: 'comp_0', ks: {}, ip: 0, op: 180 }] })
    cyclic.assets[0].layers.push(
      { ind: 3, ty: 0, refId: 'comp_1', ks: {}, ip: 0, op: 180 })
    expect(() => validateGeneralTelegramTgs(cyclic)).toThrow(/cycle/)

    // Reachable nested dangling reference is rejected, but a dead
    // unused asset with a dangling inner reference never renders
    // (Verified Badge's exact original carries one) and passes —
    // while an image layer inside a dead asset is still rejected.
    const nestedMissing: any = precompDoc()
    nestedMissing.assets[0].layers.push(
      { ind: 3, ty: 0, refId: 'gone', ks: {}, ip: 0, op: 180 })
    expect(() => validateGeneralTelegramTgs(nestedMissing)).toThrow(/missing asset/)
    const dead: any = precompDoc()
    dead.assets.push({ id: 'dead', layers: [
      { ind: 1, ty: 0, refId: 'gone', ks: {}, ip: 0, op: 180 }] })
    expect(() => validateGeneralTelegramTgs(dead)).not.toThrow()
    const badge = JSON.parse(readFileSync(
      new URL('../api/_assets/verified-badge.json', import.meta.url), 'utf8'))
    expect(() => validateGeneralTelegramTgs(badge)).not.toThrow()

    const expr: any = precompDoc()
    expr.assets[0].layers[0].ks.o = { a: 0, k: 100, x: 'time*10' }
    expect(() => validateGeneralTelegramTgs(expr)).toThrow(/expressions/)

    for (const bad of [
      { ...precompDoc(), fr: 30 },
      { ...precompDoc(), w: 256 },
      { ...precompDoc(), op: 181 },
      { ...precompDoc(), tgs: 0 },
      { ...precompDoc(), markers: [] },
    ]) expect(() => validateGeneralTelegramTgs(bad)).toThrow()
    expect(() => validateTelegramTgsBuffer(gz({ ...precompDoc(), op: 999 }))).toThrow()
  })
})

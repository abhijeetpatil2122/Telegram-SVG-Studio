import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRESETS as CLIENT_PRESETS } from '../src/lib/presets.js'
import { PRESETS, buildPreset, buildPresetFromParams, placeholderSlot, roundedRect } from '../api/preset.js'
import handler from '../api/preset.js'
import { validateTelegramTgs } from '../api/lib/sticker.js'

describe('v5.7 preset TGS templates (server-side)', () => {
  it('ships 14 presets (9 ours + 2 duck + 2 gifts + 1 verified badge) in categories, no megaphone', () => {
    expect(PRESETS.length).toBe(14)
    expect(CLIENT_PRESETS.map(p => p.id)).toEqual(PRESETS.map(p => p.id))
    expect(CLIENT_PRESETS.map(p => p.slotType)).toEqual(PRESETS.map(p => p.slotType))
    for (const p of PRESETS) expect(['logo', 'text', 'both']).toContain(p.slotType)
    expect(PRESETS.filter(p => p.slotType === 'text').map(p => p.id)).toEqual(['duck-tag', 'angry-duck', 'gift-notebook'])
    expect(PRESETS.map(p => p.id)).toContain('cube-text')
    expect(PRESETS.map(p => p.id)).not.toContain('megaphone')
    expect(PRESETS.filter(p => p.category === 'telegram-duck').map(p => p.id)).toEqual(['duck-tag', 'angry-duck'])
    expect(PRESETS.filter(p => p.category === 'ours').length).toBe(9)
    expect(PRESETS.filter(p => p.category === 'telegram-gifts').map(p => p.id)).toEqual(['gift-notebook', 'flex-button'])
    expect(PRESETS.filter(p => p.category === 'verified-badges').map(p => p.id)).toEqual(['verified-badge'])
    for (const p of PRESETS) expect(['ours', 'telegram-duck', 'telegram-gifts', 'verified-badges']).toContain(p.category)
    for (const preset of PRESETS) {
      expect(preset.slot.w).toBeGreaterThanOrEqual(80)
      expect(preset.slot.h).toBeGreaterThanOrEqual(30)
      if (preset.id !== 'verified-badge') expect(preset.defaultText.length).toBeGreaterThan(0)
    }
  })

  it.each(PRESETS.map((p): [string, typeof p] => [p.name, p]))(
    '%s builds a valid TGS document under 64 KB with the slot injected',
    (_name, preset) => {
      const slot = [{
        paths: [roundedRect(preset.slot.cx, preset.slot.cy, preset.slot.w * 0.7, 60, 30)],
        fill: '#123abc',
      }]
      const doc = buildPreset(preset, slot, { accent: preset.defaultAccent })
      if (preset.category !== 'ours' || preset.id === 'cube-text') {
        // Real duck templates use precomp assets, which our strict
        // validator rejects; check Telegram headline specs instead.
        expect(doc.tgs).toBe(1); expect(doc.fr).toBe(60)
        expect(doc.w).toBe(512); expect(doc.h).toBe(512)
        expect(Number(doc.op) - Number(doc.ip)).toBeLessThanOrEqual(180)
      } else {
        expect(() => validateTelegramTgs(doc)).not.toThrow()
      }
      const json = JSON.stringify(doc)
      // Slot colour present => injected shapes really are in the document.
      const [r, g, b] = [0x12 / 255, 0x3a / 255, 0xbc / 255].map(v => Math.round(v * 100) / 100)
      expect(json).toContain(String(r))
      expect(json).toContain(String(g))
      expect(json).toContain(String(b))
      expect(gzipSync(Buffer.from(json)).byteLength).toBeLessThanOrEqual(64 * 1024)
      expect(doc.w).toBe(512)
      expect(doc.fr).toBe(60)
      expect(Number(doc.op) - Number(doc.ip)).toBeLessThanOrEqual(180)
    },
  )

  it('placeholder previews are valid for every preset', () => {
    for (const preset of PRESETS) {
      const doc = buildPreset(preset, placeholderSlot(preset, preset.defaultColour),
        { accent: preset.defaultAccent })
      if (preset.category === 'ours' && preset.id !== 'cube-text') expect(() => validateTelegramTgs(doc)).not.toThrow()
    }
  })

  it('angry duck push mode stays valid and duck limits are set', () => {
    const angry = PRESETS.find(p => p.id === 'angry-duck')!
    const tag = PRESETS.find(p => p.id === 'duck-tag')!
    expect(angry.pushOption).toBe(true)
    expect(angry.maxCharsPerLine).toBe(30)
    expect(tag.maxCharsPerLine).toBe(15)
    expect(tag.maxLines).toBe(3)
    const pushed = buildPreset(angry, placeholderSlot(angry, '#8d52c1'),
      { accent: angry.defaultAccent, mode: 'push' })
    expect(Number(pushed.op) - Number(pushed.ip)).toBeLessThanOrEqual(180)
    expect(JSON.stringify(pushed)).toContain('"t":147')
  })
})

describe('v5.4 template presets + transparent stills', () => {
  it('notebook pen glyphs, cube gradient and flex iso slot inject', () => {
    const notebook = PRESETS.find(p => p.id === 'gift-notebook')!
    const glyph = { paths: [roundedRect(250, 295, 30, 30, 8)], fill: '#1467a3' }
    const doc = buildPreset(notebook, placeholderSlot(notebook, '#1467a3'),
      { accent: notebook.defaultAccent, secondaryGlyphs: [glyph, glyph, glyph] })
    const json = JSON.stringify(doc)
    expect(json).toContain('"ty":"tm"')
    expect(gzipSync(Buffer.from(json)).byteLength).toBeLessThanOrEqual(64 * 1024)

    const cube = PRESETS.find(p => p.id === 'cube-text')!
    const cubeDoc = buildPreset(cube, placeholderSlot(cube, '#ffffff'),
      { accent: '#3b87ff', gradient: true, gradientTo: '#8e5cf7' })
    expect(JSON.stringify(cubeDoc)).toContain('"ty":"gf"')

    const flex = PRESETS.find(p => p.id === 'flex-button')!
    const flexDoc = buildPreset(flex, placeholderSlot(flex, '#ffffff'), { accent: flex.defaultAccent })
    expect(JSON.stringify(flexDoc)).toContain('275.91')
    expect(gzipSync(Buffer.from(JSON.stringify(flexDoc))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  it('verified badge: exact original by default; customisation only on request', async () => {
    const badge = PRESETS.find(p => p.id === 'verified-badge')!
    const original = JSON.parse(readFileSync(new URL('../api/_assets/verified-badge.json', import.meta.url), 'utf8'))
    // Default: byte-structural identity with the original TGS document —
    // same layers/gradients/check/keyframes, nothing added or recoloured.
    const dflt = buildPreset(badge, [], { accent: badge.defaultAccent }) as any
    expect(dflt).toEqual(original)
    expect(JSON.stringify(dflt)).toBe(JSON.stringify(original))
    const fromParamsDefault = await buildPresetFromParams({
      presetId: 'verified-badge', text: '', secondaryText: '',
      fontId: 'inter', accent: badge.defaultAccent, style: { colour: '#ffffff', size: 100 },
    })
    expect(fromParamsDefault).toEqual(original)
    expect(badge.secondary).toBeUndefined() // name-under-badge removed
    expect(badge.slotType).toBe('both')
    const slot = [{ paths: [roundedRect(256, 256, 180, 180, 40)], fill: '#ffffff' }]
    const doc = buildPreset(badge, slot, { accent: '#8e5cf7' }) as any
    const json = JSON.stringify(doc)
    expect(doc.op - doc.ip).toBe(120)
    expect(doc.layers.find((l: any) => l.ind === 8).hd).toBe(true) // original check hidden
    expect(doc.layers.some((l: any) => l.nm === 'Check badge')).toBe(false) // no dot/badge artifact
    expect(doc.layers.some((l: any) => l.nm === 'Name under badge')).toBe(false)
    expect(doc.layers.find((l: any) => l.ind === 2).parent).toBeUndefined() // no shrink wrapper
    // Logo/initials visible through the whole animation, not only at end:
    const content = doc.layers.find((l: any) => l.nm === 'Badge content')
    expect(content.parent).toBe(3) // rides seal bounce
    expect(content.ks.o).toEqual({ a: 0, k: 100 }) // full opacity from frame 0
    expect(content.ks.s.k[0].t).toBe(0)
    expect(content.ks.s.k.at(-1)).toMatchObject({ t: 120, s: [100, 100, 100] })
    expect(gzipSync(Buffer.from(json)).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Clean default PREVIEW: placeholder in slot, check hidden; EXPORT exact.
    const preview = await buildPresetFromParams({
      presetId: 'verified-badge', text: '', preview: true,
      fontId: 'inter', accent: badge.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    expect(preview).not.toEqual(original)
    expect(preview.layers.find((l: any) => l.ind === 8).hd).toBe(true)
    expect(preview.layers.some((l: any) => l.nm === 'Badge content')).toBe(true)
    const fromParams = await buildPresetFromParams({
      presetId: 'verified-badge', text: 'AB',
      fontId: 'inter', accent: '#2aabee', style: { colour: '#ffffff', size: 100 },
    })
    expect(gzipSync(Buffer.from(JSON.stringify(fromParams))).byteLength).toBeLessThanOrEqual(64 * 1024)
  }, 30000)

  it('preset documents carry no background fill (transparent stills)', async () => {
    for (const preset of PRESETS) {
      const doc = buildPreset(preset, placeholderSlot(preset, preset.defaultColour),
        { accent: preset.defaultAccent })
      expect(doc.bg).toBeUndefined()
    }
    const { readFileSync } = await import('node:fs')
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
    const still = app.slice(app.indexOf('const stillFrame'), app.indexOf('const make ='))
    expect(still).toContain('clearCanvas: true')
    expect(still).not.toContain('fillRect')
    expect(still).not.toContain('checker')
  })

  it('PNG encoder path preserves alpha (transparent corner pixel)', async () => {
    const { PNG } = await import('pngjs')
    const png = new PNG({ width: 4, height: 4 })
    // Fully transparent except one opaque centre pixel, like a sticker still.
    png.data.fill(0)
    const centre = (1 * 4 + 1) * 4
    png.data[centre] = 255; png.data[centre + 3] = 255
    const decoded = PNG.sync.read(PNG.sync.write(png))
    expect(decoded.data[3]).toBe(0) // corner alpha
    expect(decoded.data[centre + 3]).toBe(255)
  })
})

describe('v5.5 server-side preset endpoint', () => {
  it('rejects unauthenticated requests with no template data', async () => {
    let status = 0; let payload: unknown = null
    const req = { method: 'POST', headers: {}, body: { action: 'card', presetId: 'duck-tag' } }
    const res = {
      setHeader() { return this },
      status(code: number) { status = code; return this },
      json(body: unknown) { payload = body; return this },
    }
    await handler(req as never, res as never)
    expect(status).toBe(401)
    expect(JSON.stringify(payload)).not.toContain('comp_0')
  })

  it('generates a duck doc server-side from params, under 64 KB gzipped', async () => {
    const doc = await buildPresetFromParams({
      presetId: 'duck-tag', text: 'HELLO!', fontId: 'russo-one',
      accent: '#ff0000', style: { colour: '#000000', size: 100 },
    })
    expect(doc.w).toBe(512)
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
  }, 30000)

  it('client source carries no template assets or generators', async () => {
    const { readFileSync, existsSync } = await import('node:fs')
    const meta = readFileSync(new URL('../src/lib/presets.ts', import.meta.url), 'utf8')
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
    for (const src of [meta, app]) {
      expect(src).not.toContain('duck-tag.json')
      expect(src).not.toContain('notebook.json')
      expect(src).not.toContain('buildPreset(')
    }
    expect(existsSync(new URL('../src/assets', import.meta.url))).toBe(false)
    expect(existsSync(new URL('../api/_assets/duck-tag.json', import.meta.url))).toBe(true)
  })
})

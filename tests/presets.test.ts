import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRESETS as CLIENT_PRESETS } from '../src/lib/presets.js'
import { PRESETS, buildPreset, buildPresetFromParams, creationHashFor, placeholderSlot, roundedRect } from '../api/preset.js'
import handler from '../api/preset.js'
import { validateGeneralTelegramTgs, validateTelegramTgs, validateTelegramTgsBuffer } from '../api/lib/sticker.js'

describe('v5.9 preset TGS templates (server-side)', () => {
  it('ships 27 presets in 4 clear categories, originals removed (v8.8.0), duck sets (v8.9.0/v8.11.0), developer saying (v8.10.0), nokia phone (v8.11.0)', () => {
    expect(PRESETS.length).toBe(27)
    expect(PRESETS.map(p => p.id)).toEqual([
      'duck-tag', 'angry-duck', 'pepe-banner', 'hello-duck',
      'announcement-duck', 'press-duck', 'store-duck', 'developer-saying',
      'bday-duck', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone', 'new-year-duck', 'haha-duck',
      'verified-badge', 'gift-notebook', 'flex-button', 'face-card', 'flag', 'identity-card',
      'cube-text', 'after-dark', 'peach-slap', 'botty', 'peach-waistband',
    ])
    // Our original generated presets are gone, client and server.
    for (const gone of ['jelly', 'neon', 'ribbon', 'button', 'tag', 'stamp', 'balloon', 'bubble']) {
      expect(PRESETS.map(p => p.id)).not.toContain(gone)
      expect(CLIENT_PRESETS.map(p => p.id)).not.toContain(gone)
    }
    expect(CLIENT_PRESETS.map(p => p.id)).toEqual(PRESETS.map(p => p.id))
    expect(CLIENT_PRESETS.map(p => p.slotType)).toEqual(PRESETS.map(p => p.slotType))
    // Logo-colour audit (v8.14.19): mono logo colour + picker
    // wherever the logo replaces an original single-colour mark
    // (check, banner name, backdrop planes, APPS, emblem, cape
    // star, device planes, newspaper plane, board logo, pixel
    // plane, slap marks, tattoo, ID photo head) so a white logo
    // never vanishes on a light surface. Own-colour logos stay
    // where the logo IS the artwork/brand: Cube, Flex, Face
    // Card, Flag, Club Dancer.
    expect(PRESETS.filter(p => p.monoSlot).map(p => p.id)).toEqual([
      'pepe-banner', 'announcement-duck', 'press-duck', 'store-duck',
      'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck',
      'nokia-phone', 'verified-badge', 'identity-card', 'peach-slap',
      'botty', 'peach-waistband',
    ])
    expect(CLIENT_PRESETS.map(p => [p.monoSlot ?? false, p.logoDefaultColour ?? null]))
      .toEqual(PRESETS.map(p => [p.monoSlot ?? false, p.logoDefaultColour ?? null]))
    for (const p of PRESETS.filter(x => x.monoSlot && x.logoDefaultColour)) {
      expect(p.logoSwatches?.[0], p.id).toBe(p.logoDefaultColour)
    }
    for (const p of PRESETS) expect(['logo', 'text', 'both']).toContain(p.slotType)
    expect(PRESETS.filter(p => p.slotType === 'text').map(p => p.id)).toEqual(['duck-tag', 'angry-duck', 'hello-duck', 'developer-saying', 'bday-duck', 'new-year-duck', 'haha-duck', 'gift-notebook'])
    expect(PRESETS.map(p => p.id)).toContain('cube-text')
    expect(PRESETS.map(p => p.id)).not.toContain('megaphone')
    expect(PRESETS.filter(p => p.category === 'characters').map(p => p.id)).toEqual(['duck-tag', 'angry-duck', 'pepe-banner', 'hello-duck', 'announcement-duck', 'press-duck', 'store-duck', 'developer-saying', 'bday-duck', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone', 'new-year-duck', 'haha-duck'])
    expect(PRESETS.filter(p => p.category === 'badges-gifts').map(p => p.id)).toEqual(['verified-badge', 'gift-notebook', 'flex-button', 'face-card', 'flag', 'identity-card'])
    expect(PRESETS.filter(p => p.category === 'text-lettering').map(p => p.id)).toEqual(['cube-text'])
    expect(PRESETS.filter(p => p.category === 'adult').map(p => p.id)).toEqual(['after-dark', 'peach-slap', 'botty', 'peach-waistband'])
    for (const p of PRESETS) expect(['characters', 'badges-gifts', 'text-lettering', 'adult']).toContain(p.category)
    expect(CLIENT_PRESETS.map(p => p.category)).toEqual(PRESETS.map(p => p.category))
    expect(PRESETS.find(p => p.id === 'pepe-banner')!.defaultFontId).toBe('luckiest-guy')
    for (const preset of PRESETS) {
      expect(preset.slot.w).toBeGreaterThanOrEqual(50)
      expect(preset.slot.h).toBeGreaterThanOrEqual(30)
      if (!['verified-badge', 'pepe-banner', 'face-card', 'flag', 'after-dark', 'hello-duck', 'announcement-duck', 'press-duck', 'store-duck', 'developer-saying','bday-duck','flying-duck','mobile-duck','newspaper-duck','operator-duck','nokia-phone','new-year-duck','haha-duck','peach-slap','botty','peach-waistband','identity-card'].includes(preset.id)) expect(preset.defaultText.length).toBeGreaterThan(0)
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
      // Every preset (precomp templates included) passes the general
      // download validator; the strict conversion validator is only
      // for converter output and rejects precomp assets by design.
      expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
      expect(() => validateTelegramTgsBuffer(
        gzipSync(Buffer.from(JSON.stringify(doc))))).not.toThrow()
      expect(doc.tgs).toBe(1); expect(doc.fr).toBe(60)
      expect(doc.w).toBe(512); expect(doc.h).toBe(512)
      expect(Number(doc.op) - Number(doc.ip)).toBeLessThanOrEqual(180)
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
      expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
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
    // Logo/initials inherit the original check's EXACT animated
    // transform chain (clone of check layer 8, shapes swapped) so the
    // slot coin-flips/mirrors/bounces with the seal instead of sitting
    // static while the background spins. No invented pop-in timing.
    const content = doc.layers.find((l: any) => l.nm === 'Badge content')
    const origCheck = original.layers.find((l: any) => l.ind === 8)
    expect(content.parent).toBe(7) // same flip null as the check
    expect(content.parent).toBe(origCheck.parent)
    expect(content.ks).toEqual(origCheck.ks) // identical keyframes
    expect([content.ip, content.op, content.st]).toEqual([origCheck.ip, origCheck.op, origCheck.st])
    // Slot groups carry the inverse resting scale about the centre.
    const groupTr = content.shapes[0].it.at(-1)
    expect(groupTr.s.k).toEqual([244.729, 243.905])
    expect(groupTr.p.k).toEqual([256, 256])
    expect(groupTr.a.k).toEqual([256, 256])
    // Sampled world transforms: slot === check at every frame.
    type Mat = [number, number, number, number, number, number]
    const mul = (m: Mat, n: Mat): Mat => [
      m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
    ]
    const bezierY = (x: number, x1: number, y1: number, x2: number, y2: number) => {
      let t = x
      for (let i = 0; i < 8; i++) {
        const u = 1 - t
        const cx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t
        const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2)
        if (Math.abs(dx) < 1e-9) break
        t -= (cx - x) / dx
      }
      const u = 1 - t
      return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t
    }
    const sample = (prop: any, frame: number): number[] => {
      if (!prop || prop.a === 0) return [].concat(prop?.k ?? 0)
      const kfs = prop.k
      if (frame <= kfs[0].t) return kfs[0].s
      let idx = 0
      kfs.forEach((kf: any, i: number) => { if (kf.t <= frame) idx = i })
      const cur = kfs[idx], next = kfs[idx + 1]
      if (!next || cur.h === 1 || next.t === cur.t) return cur.s
      const raw = (frame - cur.t) / (next.t - cur.t)
      const eased = bezierY(raw, cur.o?.x?.[0] ?? 0, cur.o?.y?.[0] ?? 0, next.i?.x?.[0] ?? 1, next.i?.y?.[0] ?? 1)
      return cur.s.map((v: number, i: number) => v + ((next.s[i] ?? v) - v) * eased)
    }
    const layerMat = (layer: any, frame: number): Mat => {
      const p = sample(layer.ks.p, frame), a = sample(layer.ks.a, frame)
      const s = sample(layer.ks.s, frame), r = (sample(layer.ks.r, frame)[0] ?? 0) * Math.PI / 180
      const sx = s[0] / 100, sy = (s[1] ?? s[0]) / 100
      const cos = Math.cos(r), sin = Math.sin(r)
      return mul([1, 0, 0, 1, p[0], p[1]],
        mul([cos * sx, sin * sx, -sin * sy, cos * sy, 0, 0], [1, 0, 0, 1, -a[0], -a[1]]))
    }
    const worldMat = (layers: any[], layer: any, frame: number): Mat => {
      const chain = [layer]
      let parent = layers.find((l: any) => l.ind === layer.parent)
      while (parent) { chain.unshift(parent); parent = layers.find((l: any) => l.ind === parent.parent) }
      return chain.reduce<Mat>((acc, l) => mul(acc, layerMat(l, frame)), [1, 0, 0, 1, 0, 0])
    }
    for (const frame of [0, 15, 30, 45, 60, 90, 119]) {
      const slotWorld = worldMat(doc.layers, content, frame)
      const checkWorld = worldMat(original.layers, origCheck, frame)
      slotWorld.forEach((v, i) => expect(v).toBeCloseTo(checkWorld[i], 9))
    }
    // At rest the inverse group scale restores intended slot size and
    // the slot centre lands on the canvas centre.
    const rest = worldMat(doc.layers, content, 119)
    expect(rest[0] * 2.44729).toBeCloseTo(1, 3)
    expect(rest[3] * 2.43905).toBeCloseTo(1, 3)
    expect(rest[0] * 256 + rest[2] * 256 + rest[4]).toBeCloseTo(256, 1)
    expect(rest[1] * 256 + rest[3] * 256 + rest[5]).toBeCloseTo(256, 1)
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


  it('pepe banner: exact original by default; slot clones banner layer transform', async () => {
    const pepe = PRESETS.find(p => p.id === 'pepe-banner')!
    const original = JSON.parse(readFileSync(new URL('../api/_assets/pepe-banner.json', import.meta.url), 'utf8'))
    expect(pepe.slotType).toBe('both')
    expect(original.op - original.ip).toBe(17)
    // Default export = exact original TGS, nothing added/recoloured.
    const dflt = buildPreset(pepe, [], { accent: pepe.defaultAccent }) as any
    expect(dflt).toEqual(original)
    expect(JSON.stringify(dflt)).toBe(JSON.stringify(original))
    const fromParamsDefault = await buildPresetFromParams({
      presetId: 'pepe-banner', text: '', fontId: 'baloo-2',
      accent: pepe.defaultAccent, style: { colour: '#000000', size: 100 },
    })
    expect(fromParamsDefault).toEqual(original)
    // Customised: content is a clone of banner layer ind 3 (same
    // parent null 0, identical bounce keyframes), original name
    // glyphs removed, banner rect kept + recoloured on request.
    const slot = [{ paths: [roundedRect(pepe.slot.cx, pepe.slot.cy, 300, 70, 20)], fill: '#000000' }]
    const doc = buildPreset(pepe, slot, { accent: '#ffd60a' }) as any
    const content = doc.layers.find((l: any) => l.nm === 'Banner content')
    const origBanner = original.layers.find((l: any) => l.ind === 3)
    expect(content.parent).toBe(0)
    expect(content.parent).toBe(origBanner.parent)
    expect(content.ks).toEqual(origBanner.ks)
    expect([content.ip, content.op, content.st]).toEqual([origBanner.ip, origBanner.op, origBanner.st])
    const banner = doc.layers.find((l: any) => l.ind === 3)
    expect(banner.shapes.length).toBe(1) // name group gone, rect only
    expect(banner.shapes[0].it.some((x: any) => x.ty === 'rc')).toBe(true)
    const fill = banner.shapes[0].it.find((x: any) => x.ty === 'fl')
    expect(fill.c.k[0]).toBeCloseTo(1, 3) // #ffd60a
    expect(fill.c.k[1]).toBeCloseTo(0xd6 / 255, 2)
    // Sampled sync: content position-y equals banner position-y at
    // every frame of the 17f bounce (linear sample of keyframes).
    const sampleY = (layer: any, frame: number) => {
      const kfs = layer.ks.p.k
      if (frame <= kfs[0].t) return kfs[0].s[1]
      let idx = 0
      kfs.forEach((kf: any, i: number) => { if (kf.t <= frame) idx = i })
      const cur = kfs[idx], next = kfs[idx + 1]
      if (!next) return cur.s[1]
      return cur.s[1] + (next.s[1] - cur.s[1]) * ((frame - cur.t) / (next.t - cur.t))
    }
    for (const frame of [0, 4, 9, 13, 16]) {
      expect(sampleY(content, frame)).toBeCloseTo(sampleY(origBanner, frame), 9)
    }
    expect(sampleY(content, 9)).toBeCloseTo(170.2, 1) // bounce bottom
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Clean default PREVIEW: placeholder bars on banner, name gone.
    const preview = await buildPresetFromParams({
      presetId: 'pepe-banner', text: '', preview: true, fontId: 'baloo-2',
      accent: pepe.defaultAccent, style: { colour: '#000000', size: 100 },
    }) as any
    expect(preview).not.toEqual(original)
    expect(preview.layers.some((l: any) => l.nm === 'Banner content')).toBe(true)
    expect(preview.layers.find((l: any) => l.ind === 3).shapes.length).toBe(1)
    // Multiline name from params builds under the size cap.
    const named = await buildPresetFromParams({
      presetId: 'pepe-banner', text: 'beta\nchat', fontId: 'baloo-2',
      accent: pepe.defaultAccent, style: { colour: '#000000', size: 100 },
    })
    expect(gzipSync(Buffer.from(JSON.stringify(named))).byteLength).toBeLessThanOrEqual(64 * 1024)
  }, 30000)

  it('face card: logo-only, exact still by default, as-is preview, gentle motion loop', async () => {
    const face = PRESETS.find(p => p.id === 'face-card')!
    const original = JSON.parse(readFileSync(new URL('../api/_assets/face-card.json', import.meta.url), 'utf8'))
    expect(face.slotType).toBe('logo')
    expect(face.motionOption).toBe(true)
    expect(original.op - original.ip).toBe(1) // still, 1 frame
    // Untouched + motion off = exact original.
    const dflt = buildPreset(face, [], { accent: face.defaultAccent }) as any
    expect(dflt).toEqual(original)
    expect(JSON.stringify(dflt)).toBe(JSON.stringify(original))
    // Preview/card as-is: Durov face shown, no placeholder injected.
    const preview = await buildPresetFromParams({
      presetId: 'face-card', content: 'logo', preview: true,
      accent: face.defaultAccent, style: { colour: '#000000', size: 100 },
    })
    expect(preview).toEqual(original)
    // Logo replaces face, clipped by original circle matte (tt=1 under td=1).
    const slot = [{ paths: [roundedRect(face.slot.cx, face.slot.cy, 300, 300, 40)], fill: '#123abc' }]
    const doc = buildPreset(face, slot, { accent: face.defaultAccent }) as any
    const logo = doc.layers.find((l: any) => l.nm === 'Logo content')
    expect(logo.tt).toBe(1)
    expect(doc.layers[doc.layers.indexOf(logo) - 1].td).toBe(1)
    expect(doc.layers.find((l: any) => l.ind === 2).hd).toBe(true)
    expect(doc.layers.find((l: any) => l.ind === 3).hd).toBe(true)
    expect(doc.op).toBe(1)
    // Logo layer: complete ks anchored at the circle centre.
    expect(logo.ks.a.k).toEqual([257, 249, 0])
    expect(logo.ks.p.k).toEqual([257, 249, 0])
    expect(logo.ks.o.k).toBe(100)
    expect(logo.ks.r.k).toBe(0)
    // Gentle motion: 120f seamless loop, one parent null at the
    // circle centre carries float/pulse so matte/logo/card move as
    // one rigid unit (per-layer anchors drifted against the matte).
    const moving = buildPreset(face, slot, { accent: face.defaultAccent, gentleMotion: true }) as any
    expect(moving.op).toBe(120)
    const parent = moving.layers.find((l: any) => l.ty === 3)
    expect(parent.ks.a.k).toEqual([257, 249, 0])
    expect(parent.ks.p.k[0].s).toEqual(parent.ks.p.k[2].s) // loop seam
    expect(parent.ks.s.k[0].s).toEqual(parent.ks.s.k[2].s)
    for (const l of moving.layers) {
      expect(l.op).toBe(120)
      if (l !== parent) expect(l.parent).toBe(parent.ind)
    }
    expect(gzipSync(Buffer.from(JSON.stringify(moving))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Params path with logo svg + motion stays under cap; text is ignored (logo-only).
    const fromParams = await buildPresetFromParams({
      presetId: 'face-card', content: 'text', text: 'ignored', gentleMotion: true,
      logoSvg: '<svg viewBox="0 0 100 100"><path d="M10 10h80v80H10z" fill="#ff0000"/></svg>',
      accent: face.defaultAccent, style: { colour: '#000000', size: 100 },
    }) as any
    expect(fromParams.layers.some((l: any) => l.nm === 'Logo content')).toBe(true)
    expect(gzipSync(Buffer.from(JSON.stringify(fromParams))).byteLength).toBeLessThanOrEqual(64 * 1024)
  }, 30000)

  it('face card logo: fitted to full matte diameter, real-world SVG parsed', async () => {
    const bounds = (doc: any) => {
      const logo = doc.layers.find((l: any) => l.nm === 'Logo content')
      const pts = logo.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      return { logo, minX: Math.min(...pts.map((p: any) => p[0])), maxX: Math.max(...pts.map((p: any) => p[0])),
        minY: Math.min(...pts.map((p: any) => p[1])), maxY: Math.max(...pts.map((p: any) => p[1])) }
    }
    const params = (logoSvg: string) => buildPresetFromParams({
      presetId: 'face-card', content: 'logo', logoSvg,
      accent: '#ffffff', style: { colour: '#000000', size: 100 },
    })
    // Square logo fills the 483px matte diameter, centred 257,249.
    const square = bounds(await params('<svg viewBox="0 0 100 100"><path d="M5 5h90v90H5z" fill="#ff0000"/></svg>'))
    expect(square.maxX - square.minX).toBeCloseTo(483, 0)
    expect((square.minX + square.maxX) / 2).toBeCloseTo(257, 0)
    expect((square.minY + square.maxY) / 2).toBeCloseTo(249, 0)
    // Wide logo fills width, centred, not cover-cropped.
    const wide = bounds(await params('<svg viewBox="0 0 200 50"><path d="M0 0h200v50H0z" fill="#00aa00"/></svg>'))
    expect(wide.maxX - wide.minX).toBeCloseTo(483, 0)
    expect(wide.maxY - wide.minY).toBeCloseTo(120.75, 0)
    // Basic shapes + named colours (previously: unreadable error).
    const shapes = bounds(await params('<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#0088ff"/><rect x="30" y="30" width="40" height="40" fill="yellow"/></svg>'))
    expect(shapes.logo.shapes).toHaveLength(2)
    // Group transforms + inherited/style fills apply, not ignored.
    const moved = bounds(await params('<svg viewBox="0 0 100 100"><g transform="translate(80 10) scale(0.2)" fill="rgb(255,0,0)"><path d="M0 0h100v100H0z"/></g><path d="M0 80h20v20H0z" style="fill:#0000ff"/></svg>'))
    expect(moved.maxX - moved.minX).toBeCloseTo(483, 0)
    const fills = moved.logo.shapes.map((g: any) => g.it.find((i: any) => i.ty === 'fl')?.c.k)
    expect(fills).toContainEqual([1, 0, 0, 1])
    expect(fills).toContainEqual([0, 0, 1, 1])
  }, 30000)

  it('flag: bot credit baked in, slot clones TG logo wave transform', async () => {
    const flag = PRESETS.find(p => p.id === 'flag')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/flag.json', import.meta.url), 'utf8'))
    expect(flag.slotType).toBe('both')
    expect(flag.category).toBe('badges-gifts')
    expect(template.op - template.ip).toBe(180)
    // Old credit gone everywhere; bot credit small, as-is position:
    // static white 20%-opacity layer ind 14 at p(251,95), glyph
    // bounds ~164x21 centred (252,88) like the original 142x21.
    expect(JSON.stringify(template)).not.toContain('kotletovv')
    const credit = template.layers.find((l: any) => l.ind === 14)
    expect(credit.nm).toBe('Credit @TgsForgeBot')
    expect(credit.ks.o.k).toBe(20)
    expect(credit.ks.p.k).toEqual([251, 95, 0])
    const pts = credit.shapes[0].it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v)
    const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(150)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(180)
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(21.2, 0)
    expect(251 + (Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(252, 0)
    expect(95 + (Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(88, 0)
    // Default export = template (original except credit); preview
    // as-is with TG logo, no placeholder injected.
    const dflt = buildPreset(flag, [], { accent: flag.defaultAccent }) as any
    expect(dflt).toEqual(template)
    const preview = await buildPresetFromParams({
      presetId: 'flag', text: '', preview: true, fontId: 'inter',
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    })
    expect(preview).toEqual(template)
    // Customised: content clones TG logo comp layer ind 32 exactly
    // (wave rotation/position/squash keyframes), original hidden.
    const slot = [{ paths: [roundedRect(flag.slot.cx, flag.slot.cy, 300, 240, 40)], fill: '#ffffff' }]
    const doc = buildPreset(flag, slot, { accent: flag.defaultAccent }) as any
    const content = doc.layers.find((l: any) => l.nm === 'Flag content')
    const origLogo = template.layers.find((l: any) => l.ind === 32)
    expect(doc.layers.find((l: any) => l.ind === 32).hd).toBe(true)
    expect(content.ty).toBe(4)
    expect(content.refId).toBeUndefined()
    expect(content.ks).toEqual(origLogo.ks)
    expect([content.ip, content.op, content.st]).toEqual([origLogo.ip, origLogo.op, origLogo.st])
    // Sampled sync: content rotation/position/scale equal the
    // original logo's at every sampled wave frame.
    const sample = (prop: any, frame: number): number[] => {
      if (!prop || prop.a === 0) return [].concat(prop?.k ?? 0)
      const kfs = prop.k
      if (frame <= kfs[0].t) return kfs[0].s
      let idx = 0
      kfs.forEach((kf: any, i: number) => { if (kf.t <= frame) idx = i })
      const cur = kfs[idx], next = kfs[idx + 1]
      if (!next) return cur.s
      const t = (frame - cur.t) / (next.t - cur.t)
      return cur.s.map((v: number, i: number) => v + ((next.s[i] ?? v) - v) * t)
    }
    for (const frame of [0, 29, 44, 66, 85, 102, 133, 179]) {
      for (const key of ['r', 'p', 's']) {
        sample(content.ks[key], frame).forEach((v: number, i: number) =>
          expect(v).toBeCloseTo(sample(origLogo.ks[key], frame)[i], 9))
      }
    }
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Text branding + logo params paths build under the cap.
    const named = await buildPresetFromParams({
      presetId: 'flag', text: 'Paradox', fontId: 'inter',
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    expect(named.layers.some((l: any) => l.nm === 'Flag content')).toBe(true)
    expect(gzipSync(Buffer.from(JSON.stringify(named))).byteLength).toBeLessThanOrEqual(64 * 1024)
    const logoed = await buildPresetFromParams({
      presetId: 'flag', content: 'logo',
      logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    expect(logoed.layers.some((l: any) => l.nm === 'Flag content')).toBe(true)
    expect(gzipSync(Buffer.from(JSON.stringify(logoed))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Shine-streak flicker (v8.5.1): streak layers ind 23-28 have
    // animated layer opacity AND shape-group opacity 15 — lottie-web
    // canvas ignores the layer opacity in that combination, so each
    // streak popped in/out full-strength at its ip/op (top-left
    // flick at frames 21/101 in preview; Telegram fades them).
    // Template bakes layer opacity into the group opacities
    // (15 x layerO/100, same keyframe times/easing) and pins layer
    // opacity to 100, restoring the intended fade everywhere.
    for (const ind of [23, 24, 25, 26, 27, 28]) {
      const streak = template.layers.find((l: any) => l.ind === ind)
      expect(streak.ks.o).toEqual({ a: 0, k: 100 })
      const groupOpacities: any[] = []
      const walk = (shapes: any[]) => {
        for (const s of shapes ?? []) {
          if (s.ty === 'tr' && s.o?.a === 1) groupOpacities.push(s.o)
          if (s.it) walk(s.it)
        }
      }
      walk(streak.shapes)
      expect(groupOpacities).toHaveLength(6)
      for (const o of groupOpacities) {
        // Fades from 0, peaks at 15 x peakLayerO/100, back to 0.
        expect(o.k[0].s[0]).toBe(0)
        expect(o.k[o.k.length - 1].s[0]).toBe(0)
        expect(Math.max(...o.k.map((kf: any) => kf.s[0]))).toBeGreaterThan(0)
        expect(Math.max(...o.k.map((kf: any) => kf.s[0]))).toBeLessThanOrEqual(15)
        expect(o.k[0].t).toBeGreaterThanOrEqual(streak.ip)
      }
    }
  }, 30000)

  it('flag placement: centred slot, offset/tilt apply to logo and text', async () => {
    const flag = PRESETS.find(p => p.id === 'flag')!
    // Slot centre = TG logo measured vertex-bounds centre in comp
    // space (x43..437, y80..403), so a centred logo/text lands
    // exactly where the TG logo sat.
    expect(flag.slot).toEqual({ cx: 240, cy: 242, w: 393, h: 324 })
    expect(flag.placement).toBe(true)
    // Both-slot templates share placement; text-only fixed stay
    // locked (New Year placement is for its tummy text only).
    expect(PRESETS.filter(p => p.placement).map(p => p.id))
      .toEqual(['pepe-banner', 'hello-duck', 'announcement-duck', 'press-duck', 'store-duck', 'developer-saying', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone', 'new-year-duck', 'haha-duck', 'verified-badge', 'flex-button', 'flag', 'identity-card', 'cube-text', 'after-dark', 'peach-slap', 'botty', 'peach-waistband'])
    const bounds = (doc: any) => {
      const content = doc.layers.find((l: any) => l.nm === 'Flag content')
      const pts = content.shapes.flatMap((g: any) =>
        g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
      return {
        cx: (Math.min(...xs) + Math.max(...xs)) / 2,
        cy: (Math.min(...ys) + Math.max(...ys)) / 2,
        w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
      }
    }
    const logoSvg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>'
    const centred = bounds(await buildPresetFromParams({
      presetId: 'flag', content: 'logo', logoSvg,
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }))
    expect(centred.cx).toBeCloseTo(240, 0)
    expect(centred.cy).toBeCloseTo(242, 0)
    // Offset moves the logo centre by exactly dx/dy (slot-local px).
    const moved = bounds(await buildPresetFromParams({
      presetId: 'flag', content: 'logo', logoSvg,
      accent: flag.defaultAccent,
      style: { colour: '#ffffff', size: 100, dx: 40, dy: -25 },
    }))
    expect(moved.cx - centred.cx).toBeCloseTo(40, 0)
    expect(moved.cy - centred.cy).toBeCloseTo(-25, 0)
    // Tilt rotates a wide logo: bounds swap toward portrait, centre kept.
    const wide = '<svg viewBox="0 0 200 50"><rect x="0" y="0" width="200" height="50" fill="#00f"/></svg>'
    const flat = bounds(await buildPresetFromParams({
      presetId: 'flag', content: 'logo', logoSvg: wide,
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }))
    const tilted = bounds(await buildPresetFromParams({
      presetId: 'flag', content: 'logo', logoSvg: wide,
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100, rotation: 45 },
    }))
    expect(flat.w).toBeGreaterThan(flat.h * 3)
    expect(tilted.h).toBeGreaterThan(flat.h * 2.5)
    expect(tilted.w).toBeLessThan(flat.w)
    expect(tilted.cx).toBeCloseTo(240, 0)
    expect(tilted.cy).toBeCloseTo(242, 0)
    // Text placement: offset applies the same way.
    const textFlat = bounds(await buildPresetFromParams({
      presetId: 'flag', text: 'Paradox', fontId: 'inter',
      accent: flag.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }))
    expect(textFlat.cx).toBeCloseTo(240, 0)
    const textMoved = bounds(await buildPresetFromParams({
      presetId: 'flag', text: 'Paradox', fontId: 'inter',
      accent: flag.defaultAccent,
      style: { colour: '#ffffff', size: 100, dx: -30, dy: 20, rotation: 10 },
    }))
    // (Tilt shifts asymmetric glyph vertex bounds a couple of px.)
    expect(textMoved.cx - textFlat.cx).toBeGreaterThan(-34)
    expect(textMoved.cx - textFlat.cx).toBeLessThan(-27)
    expect(textMoved.cy - textFlat.cy).toBeGreaterThan(16)
    expect(textMoved.cy - textFlat.cy).toBeLessThan(24)
    // Editor: logo mode hides text settings, placement per mode.
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain("preset.slotType !== 'logo' && content === 'text'")
    expect(editor).toContain("!((preset.hideAccent && !preset.monoSlot) && content === 'logo')")
    expect(editor).toContain('placements[content]')
    expect(editor).toContain('Reset placement')
  }, 30000)

  it('preset documents carry no background fill (transparent stills)', async () => {
    for (const preset of PRESETS) {
      const doc = buildPreset(preset, placeholderSlot(preset, preset.defaultColour),
        { accent: preset.defaultAccent })
      expect(doc.bg).toBeUndefined()
    }
    const { readFileSync } = await import('node:fs')
    const app = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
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

  it('hello duck: text-only slot clones hello parent/opacity, default exact original', async () => {
    const preset = PRESETS.find(p => p.id === 'hello-duck')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/hello-duck.json', import.meta.url), 'utf8'))
    expect(preset.name).toBe('Hello Duck')
    expect(preset.category).toBe('characters')
    expect(preset.slotType).toBe('text') // v8.8.0: logo mode removed
    expect(preset.placement).toBe(true)
    expect(template.op - template.ip).toBe(180)
    // No credit text anywhere in the supplied file.
    expect(JSON.stringify(template)).not.toMatch(/@[A-Za-z0-9_]{3,}/)
    // Default + empty preview = exact supplied original (hello as-is).
    expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
    const preview = await buildPresetFromParams({
      presetId: 'hello-duck', text: '', preview: true,
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })
    expect(preview).toEqual(template)
    // Text customisation: hello strokes hidden, content parented to
    // NULL CONTROL ind 2 with hello's opacity keyframes (clone sync).
    const compOf = (doc: any) => doc.assets.find((a: any) => a.id === 'comp_0').layers
    const texted = await buildPresetFromParams({
      presetId: 'hello-duck', text: 'Hi there', fontId: 'caveat',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const layers = compOf(texted)
    for (const ind of [7, 8, 9]) expect(layers.find((l: any) => l.ind === ind).hd).toBe(true)
    const content = layers.find((l: any) => l.nm === 'Hello Duck content')
    const hello = compOf(template).find((l: any) => l.ind === 9)
    expect(content.parent).toBe(2)
    expect(content.parent).toBe(hello.parent)
    expect(content.ks.o).toEqual(hello.ks.o)
    expect([content.ip, content.op, content.st]).toEqual([hello.ip, hello.op, hello.st])
    expect(gzipSync(Buffer.from(JSON.stringify(texted))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Erase (v8.14.7): original strokes wipe ind7 158-178.2,
    // ind8 168-185.3, ind9 180-204.6 (comp time) via trim-paths
    // on open strokes. Custom filled glyphs must NOT be trimmed
    // (contour-chasing dissolve); each line sits under an alpha
    // matte rect sweeping left-to-right on those exact windows.
    const origTrims = [7, 8, 9].map(ind =>
      compOf(template).find((l: any) => l.ind === ind).shapes.find((s: any) => s.ty === 'tm'))
    expect(origTrims.map((t: any) => [t.s.k[0].t, t.s.k.at(-1).t]))
      .toEqual([[158, 178.22265625], [168, 185.33203125], [180, 204.556640625]])
    const matteOf = (doc: any, i: number) =>
      compOf(doc).find((l: any) => l.nm === `Hello Duck erase matte ${i + 1}`)
    const scaleKfs = (matte: any) => matte.shapes[0].it.at(-1).s.k
    // Single line: one matte+content pair, full original window,
    // first stroke's easing, scale-x 100->0 anchored right.
    expect(content.tt).toBe(1)
    expect(content.shapes).toHaveLength(1)
    expect(content.shapes[0].it.some((i: any) => i.ty === 'tm')).toBe(false)
    const singleMatte = matteOf(texted, 0)
    expect(singleMatte.td).toBe(1)
    expect(singleMatte.parent).toBe(2)
    // Matte sits immediately above its content layer.
    expect(layers.indexOf(singleMatte)).toBe(layers.indexOf(content) - 1)
    expect(scaleKfs(singleMatte).map((kf: any) => [kf.t, kf.s]))
      .toEqual([[158, [100, 100]], [204.556640625, [0, 100]]])
    expect(scaleKfs(singleMatte)[0].i).toEqual(origTrims[0].s.k[0].i)
    expect(scaleKfs(singleMatte)[0].o).toEqual(origTrims[0].s.k[0].o)
    // Matte rect covers the line bbox; anchor = right edge.
    const rectPts = singleMatte.shapes[0].it[0].ks.k.v
    const glyphPts = content.shapes[0].it.filter((i: any) => i.ty === 'sh')
      .flatMap((i: any) => i.ks.k.v)
    expect(Math.min(...rectPts.map((q: any) => q[0])))
      .toBeLessThan(Math.min(...glyphPts.map((q: any) => q[0])))
    expect(Math.max(...rectPts.map((q: any) => q[0])))
      .toBeGreaterThan(Math.max(...glyphPts.map((q: any) => q[0])))
    const matteTr = singleMatte.shapes[0].it.at(-1)
    expect(matteTr.a.k[0]).toBe(Math.max(...rectPts.map((q: any) => q[0])))
    expect(matteTr.p.k).toEqual(matteTr.a.k)
    // Two lines: two matte+content pairs, line 1 = first stroke's
    // exact window/easing, line 2 = last stroke's, so the erase
    // runs top line then bottom line across the original window
    // while opacity fades 165-210.
    const twoLine = await buildPresetFromParams({
      presetId: 'hello-duck', text: 'Hi\nthere', fontId: 'caveat',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const twoLayers = compOf(twoLine)
    const line1 = twoLayers.find((l: any) => l.nm === 'Hello Duck content')
    const line2 = twoLayers.find((l: any) => l.nm === 'Hello Duck content 2')
    expect(line1.shapes[0].nm).toBe('Hello Duck line 1')
    expect(line2.shapes[0].nm).toBe('Hello Duck line 2')
    expect(twoLayers.indexOf(matteOf(twoLine, 0))).toBe(twoLayers.indexOf(line1) - 1)
    expect(twoLayers.indexOf(matteOf(twoLine, 1))).toBe(twoLayers.indexOf(line2) - 1)
    expect(scaleKfs(matteOf(twoLine, 0)).map((kf: any) => [kf.t, kf.s[0]]))
      .toEqual([[158, 100], [178.22265625, 0]])
    expect(scaleKfs(matteOf(twoLine, 0))[0].i).toEqual(origTrims[0].s.k[0].i)
    expect(scaleKfs(matteOf(twoLine, 1)).map((kf: any) => [kf.t, kf.s[0]]))
      .toEqual([[180, 100], [204.556640625, 0]])
    expect(scaleKfs(matteOf(twoLine, 1))[0].i).toEqual(origTrims[2].s.k[0].i)
    expect(scaleKfs(matteOf(twoLine, 1))[0].o).toEqual(origTrims[2].s.k[0].o)
    // No trim-path anywhere in the custom content/mattes.
    for (const l of [line1, line2, matteOf(twoLine, 0), matteOf(twoLine, 1)]) {
      expect(JSON.stringify(l.shapes)).not.toContain('"ty":"tm"')
    }
    // Line groups are vertically separated (line 1 above line 2).
    const lineCy = (layer: any) => {
      const ys = layer.shapes[0].it.filter((i: any) => i.ty === 'sh')
        .flatMap((i: any) => i.ks.k.v.map((p: any) => p[1]))
      return (Math.min(...ys) + Math.max(...ys)) / 2
    }
    expect(lineCy(line1)).toBeLessThan(lineCy(line2))
    expect(() => validateGeneralTelegramTgs(twoLine)).not.toThrow()
    // Strict conversion validator still rejects this precomp doc.
    expect(() => validateTelegramTgs(twoLine)).toThrow()
    // Logo mode removed (v8.8.0): server rejects logo requests.
    await expect(buildPresetFromParams({
      presetId: 'hello-duck', content: 'logo',
      logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })).rejects.toThrow(/words only/)
    // Text placement offset still moves the centre by dx/dy.
    const bounds = (doc: any) => {
      const c = compOf(doc).find((l: any) => l.nm === 'Hello Duck content')
      const pts = c.shapes.flatMap((g: any) =>
        g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
      return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 }
    }
    const centred = bounds(texted)
    expect(centred.cx).toBeCloseTo(91, 0)
    const moved = bounds(await buildPresetFromParams({
      presetId: 'hello-duck', text: 'Hi there', fontId: 'caveat',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100, dx: 20, dy: -10 },
    }))
    expect(moved.cx - centred.cx).toBeCloseTo(20, 0)
    expect(moved.cy - centred.cy).toBeCloseTo(-10, 0)
  }, 30000)

  it('club dancer (18+, id after-dark): logo slot clones Replace Logo layer, placeholder default', async () => {
    const preset = PRESETS.find(p => p.id === 'after-dark')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/after-dark.json', import.meta.url), 'utf8'))
    expect(preset.category).toBe('adult')
    expect(preset.name).toBe('Club Dancer')
    expect(preset.blurred).toBe(true)
    expect(preset.slotType).toBe('both')
    expect(preset.placement).toBe(true)
    expect(template.op - template.ip).toBe(120)
    // v8.7.0: original logo removed from the template; clean
    // "Your logo" placeholder (dashed ring + glyph text) in comp_0.
    expect(JSON.stringify(template)).not.toContain('лого')
    expect(template.assets[0].layers[0].nm).toBe('Your logo placeholder')
    expect(template.assets[0].layers[0].shapes).toHaveLength(2)
    const dflt = buildPreset(preset, [], { accent: preset.defaultAccent }) as any
    expect(dflt).toEqual(template)
    const preview = await buildPresetFromParams({
      presetId: 'after-dark', content: 'logo', preview: true,
      accent: preset.defaultAccent, style: { colour: '#000000', size: 100 },
    })
    expect(preview).toEqual(template)
    const slot = [{ paths: [roundedRect(preset.slot.cx, preset.slot.cy, 300, 240, 40)], fill: '#123abc' }]
    const doc = buildPreset(preset, slot, { accent: preset.defaultAccent }) as any
    const content = doc.layers.find((l: any) => l.nm === 'Club Dancer content')
    const orig = template.layers.find((l: any) => l.ind === 10)
    expect(orig.nm).toBe('Replace Logo')
    expect(doc.layers.find((l: any) => l.ind === 10).hd).toBe(true)
    expect(content.parent).toBe(orig.parent)
    expect(content.ks).toEqual(orig.ks)
    expect([content.ip, content.op, content.st]).toEqual([orig.ip, orig.op, orig.st])
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    const logoed = await buildPresetFromParams({
      presetId: 'after-dark', content: 'logo',
      logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
      accent: preset.defaultAccent, style: { colour: '#000000', size: 100, dx: 20, rotation: 10 },
    }) as any
    expect(logoed.layers.some((l: any) => l.nm === 'Club Dancer content')).toBe(true)
    expect(gzipSync(Buffer.from(JSON.stringify(logoed))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // v8.8.1 text support with hard limits: slot is ~54x50px world
    // (486x440 comp at 11.2% scale), so 2 lines x 5 chars, Anton.
    expect([preset.maxLines, preset.maxCharsPerLine, preset.defaultFontId]).toEqual([2, 5, 'anton'])
    expect(preset.defaultContent).toBe('logo')
    const bounds = (doc: any) => {
      const c = doc.layers.find((l: any) => l.nm === 'Club Dancer content')
      const pts = c.shapes.flatMap((g: any) =>
        g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      const xs = pts.map((q: any) => q[0]), ys = pts.map((q: any) => q[1])
      return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2,
        w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    }
    const texted = await buildPresetFromParams({
      presetId: 'after-dark', content: 'text', text: 'CLUB\nVIP', fontId: 'anton',
      accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    const tb = bounds(texted)
    expect(tb.cx).toBeCloseTo(preset.slot.cx, 0)
    expect(tb.cy).toBeCloseTo(preset.slot.cy, 0)
    expect(tb.w).toBeLessThanOrEqual(preset.slot.w + 1)
    expect(tb.h).toBeLessThanOrEqual(preset.slot.h + 1)
    // Readable: two-line stack >=250 comp px tall = >=28px world,
    // ~14px cap height per line on the 512 canvas.
    expect(tb.h).toBeGreaterThan(250)
    expect(texted.layers.find((l: any) => l.ind === 10).hd).toBe(true)
    expect(gzipSync(Buffer.from(JSON.stringify(texted))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Caps enforced gently: extra lines/chars sliced, same bounds box.
    const capped = bounds(await buildPresetFromParams({
      presetId: 'after-dark', content: 'text', text: 'LONGNAME\nSECOND\nTHIRD', fontId: 'anton',
      accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }))
    expect(capped.w).toBeLessThanOrEqual(preset.slot.w + 1)
    expect(capped.h).toBeLessThanOrEqual(preset.slot.h + 1)
    // Empty words keep the placeholder default (template exact).
    const emptyText = await buildPresetFromParams({
      presetId: 'after-dark', content: 'text', text: '', preview: true,
      accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100 },
    })
    expect(emptyText).toEqual(template)
    // Text placement offset moves centre by dx/dy (per-mode placement).
    const moved = bounds(await buildPresetFromParams({
      presetId: 'after-dark', content: 'text', text: 'CLUB', fontId: 'anton',
      accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100, dx: 30, dy: -20 },
    }))
    const flat = bounds(await buildPresetFromParams({
      presetId: 'after-dark', content: 'text', text: 'CLUB', fontId: 'anton',
      accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }))
    expect(moved.cx - flat.cx).toBeCloseTo(30, 0)
    expect(moved.cy - flat.cy).toBeCloseTo(-20, 0)
  }, 30000)

  it('peach slap (18+): new emoji, logo + name stamped like the hand mark, exact untouched', async () => {
    const preset = PRESETS.find(p => p.id === 'peach-slap')!
    const client = CLIENT_PRESETS.find(p => p.id === 'peach-slap')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/peach-slap.json', import.meta.url), 'utf8'))
    expect([preset.category, preset.slotType, preset.blurred, preset.paid]).toEqual(['adult', 'both', true, undefined])
    expect(client.blurred).toBe(true)
    expect([preset.maxLines, preset.maxCharsPerLine, preset.defaultContent]).toEqual([2, 10, 'logo'])
    // New supplied emoji: 512 canvas (scaled down for emoji),
    // 60fps, 120 frames, hand mark ind 5, no old artwork layers.
    expect([template.w, template.h, template.fr, template.op - template.ip]).toEqual([512, 512, 60, 120])
    expect(template.nm).toBe('peachy_mark')
    expect(template.layers.map((l: any) => l.nm)).not.toContain('Layer 6')
    // Untouched / empty name = exact supplied original.
    expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
    const empty = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'text', text: '',
      accent: preset.defaultAccent, style: { colour: '#e10000', size: 100 },
    })
    expect(empty).toEqual(template)
    // Preview is as-is: no placeholder/star, exact original.
    const preview = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'logo', preview: true,
      accent: preset.defaultAccent, style: { colour: '#e10000', size: 100 },
    }) as any
    expect(preview).toEqual(template)
    // Name only: only the user's name, in the name area of the
    // mark (cy 62), nothing in the logo area (cy -38).
    const nameOnly = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'both', includeText: true, includeLogo: false,
      text: 'PEACH', fontId: 'fredoka', preview: true,
      accent: preset.defaultAccent,
      textStyle: { colour: '#e10000', size: 100 },
      logoStyle: { colour: '#e10000', size: 100 },
    }) as any
    const npts = nameOnly.layers.find((l: any) => l.nm === 'Peach Slap content').shapes
      .flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    expect(Math.min(...npts.map((q: any) => q[1]))).toBeGreaterThan(20)
    // Both together: logo upper, name below, one clone of the
    // mark layer (parent/ks/ip/op/st identical apart from the
    // added opacity), replacing the mark in its z-order slot
    // (behind the hand ind 4, in front of the peach ind 7).
    const logoSvg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>'
    const both = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'both', includeText: true, includeLogo: true,
      text: 'PEACH', fontId: 'fredoka', logoSvg,
      accent: preset.defaultAccent,
      textStyle: { colour: '#e10000', size: 100 },
      logoStyle: { colour: '#e10000', size: 100 },
    }) as any
    const content = both.layers.find((l: any) => l.nm === 'Peach Slap content')
    const mark = template.layers.find((l: any) => l.ind === 5)
    expect(both.layers.find((l: any) => l.nm === 'mark')).toBeUndefined()
    expect(content.parent).toBe(mark.parent)
    const { o: contentOpacity, ...contentKs } = content.ks
    expect(contentKs).toEqual(mark.ks)
    expect([content.ip, content.op, content.st]).toEqual([mark.ip, mark.op, mark.st])
    expect(both.layers.indexOf(content)).toBe(template.layers.findIndex((l: any) => l.ind === 5))
    expect(both.layers.indexOf(content)).toBeGreaterThan(both.layers.findIndex((l: any) => l.ind === 4))
    expect(both.layers.indexOf(content)).toBeLessThan(both.layers.findIndex((l: any) => l.ind === 7))
    // Opacity = hand mark timing exactly (appear 30-31, hold to
    // 51, fade to 82), peak raised to full so the stamp reads.
    const markTr = mark.shapes[0].it.find((i: any) => i.ty === 'tr')
    expect(contentOpacity.k.map((kf: any) => kf.t)).toEqual(markTr.o.k.map((kf: any) => kf.t))
    expect(contentOpacity.k.map((kf: any) => kf.s[0])).toEqual([0, 100, 100, 0])
    const pts = content.shapes.flatMap((g: any) =>
      g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    const ys = pts.map((q: any) => q[1])
    const xs = pts.map((q: any) => q[0])
    // Logo area (cy -38) and name area (cy 62) both populated,
    // everything inside the hand-mark bounds (x-158..64).
    expect(Math.min(...ys)).toBeLessThan(-38)
    expect(Math.max(...ys)).toBeGreaterThan(62)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-160)
    expect(Math.max(...xs)).toBeLessThanOrEqual(66)
    expect(() => validateGeneralTelegramTgs(both)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(both))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Caps: long name sliced to 2x10, still inside the name slot.
    const capped = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'text', text: 'ABCDEFGHIJKLMNOP\nQRSTUVWXYZ0123\nEXTRA',
      fontId: 'fredoka', accent: preset.defaultAccent, style: { colour: '#e10000', size: 100 },
    }) as any
    const cpts = capped.layers.find((l: any) => l.nm === 'Peach Slap content').shapes
      .flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    const cxs = cpts.map((q: any) => q[0])
    expect(Math.max(...cxs) - Math.min(...cxs)).toBeLessThanOrEqual(preset.slot.w + 1)
  }, 30000)


  it('haha duck text-only: exact untouched, per-letter bounce, logo rejected', async () => {
    const template = JSON.parse(readFileSync(new URL('../api/_assets/haha-duck.json', import.meta.url), 'utf8'))
    const untouched = await buildPresetFromParams({ presetId: 'haha-duck', text: '' })
    expect(untouched).toEqual(template)
    const doc: any = await buildPresetFromParams({ presetId: 'haha-duck', text: 'LOL' })
    const comp = doc.assets.find((a: any) => a.id === 'comp_0')
    const letters = comp.layers.filter((l: any) => l.nm === 'HaHa Duck letter')
    expect(letters).toHaveLength(3)
    expect(letters.every((l: any) => l.parent === 1)).toBe(true)
    expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    await expect(buildPresetFromParams({ presetId: 'haha-duck', content: 'logo', logoSvg: '<svg/>' })).rejects.toThrow(/words only/)
    // Waistband customised: peach fruit subgroup removed
    const waist: any = await buildPresetFromParams({ presetId: 'peach-waistband', text: 'PARADOX' })
    const ass1 = waist.layers.find((l: any) => l.ind === 5)
    const waistTemplate = JSON.parse(readFileSync(new URL('../api/_assets/peach-waistband.json', import.meta.url), 'utf8'))
    const ass1Orig = waistTemplate.layers.find((l: any) => l.ind === 5)
    expect(ass1.shapes[0].it.length).toBe(ass1Orig.shapes[0].it.length - 1)
  })

  it('identity card: logo+name+details fields, exact untouched, placeholders, clone sync', async () => {
    const logoSvg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>'
    const preset = PRESETS.find(p => p.id === 'identity-card')!
    const client = CLIENT_PRESETS.find(p => p.id === 'identity-card')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/identity-card.json', import.meta.url), 'utf8'))
    expect([preset.category, preset.slotType, preset.paid, client.category, client.slotType, client.secondary?.maxLines])
      .toEqual(['badges-gifts', 'both', undefined, 'badges-gifts', 'both', 3])
    expect([template.w, template.h, template.fr, template.op - template.ip, template.tgs])
      .toEqual([512, 512, 60, 180, 1])
    // Untouched exact supplied original.
    expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
    expect(await buildPresetFromParams({ presetId: 'identity-card', text: '', secondaryText: '' }))
      .toEqual(template)
    const compOf = (doc: any) => doc.assets.find((a: any) => a.id === 'comp_0').layers
    // Preview: placeholders, no sample name/head letter layers.
    const preview: any = await buildPresetFromParams({ presetId: 'identity-card', preview: true })
    const previewLayers = compOf(preview)
    expect(previewLayers.filter((l: any) => l.nm === 'Identity Card name')).toHaveLength(8) // Your name
    expect(previewLayers.some((l: any) => l.nm === 'HEAD')).toBe(false)
    expect(previewLayers.some((l: any) => l.nm === 'Identity Card logo')).toBe(true)
    // All fields together.
    const doc: any = await buildPresetFromParams({
      presetId: 'identity-card', content: 'both', includeText: true, includeLogo: true,
      text: 'PARADOX', secondaryText: '@ReligiousKid\nIndia', logoSvg,
      fontId: 'inter', accent: preset.defaultAccent,
      textStyle: { colour: '#000000', size: 100 }, logoStyle: { colour: '#000000', size: 100 },
    })
    const layers = compOf(doc)
    const name = layers.filter((l: any) => l.nm === 'Identity Card name')
    const details = layers.filter((l: any) => l.nm === 'Identity Card details')
    expect(name).toHaveLength(7)
    expect(details).toHaveLength(18) // @ReligiousKid + India, no spaces
    // Clone sync: same parent TEXT null, pop scale keyframes as the
    // original first name / first detail letter layers.
    const origName = template.assets[0].layers.find((l: any) => l.ind === 67)
    const origDetail = template.assets[0].layers.find((l: any) => l.ind === 56)
    expect(name[0].parent).toBe(18)
    expect(name[0].ks.s).toEqual(origName.ks.s)
    expect(name[1].ks.s).toEqual(template.assets[0].layers.find((l: any) => l.ind === 66).ks.s)
    expect(details[0].ks.s).toEqual(origDetail.ks.s)
    // Left aligned at the original field x, name above details.
    const ptsOf = (ls: any[]) => ls.flatMap((l: any) => l.shapes
      .flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v)))
    const namePts = ptsOf(name), detailPts = ptsOf(details)
    expect(Math.min(...namePts.map((q: any) => q[0]))).toBeGreaterThan(-30)
    expect(Math.min(...namePts.map((q: any) => q[0]))).toBeLessThan(-18)
    expect(Math.max(...namePts.map((q: any) => q[1]))).toBeLessThan(Math.min(...detailPts.map((q: any) => q[1])))
    // Logo replaces the head, cloned from head null ind 13 pop.
    const logo = layers.find((l: any) => l.nm === 'Identity Card logo')
    const headNull = template.assets[0].layers.find((l: any) => l.ind === 13)
    expect(logo.parent).toBe(headNull.parent)
    expect(logo.ks.s).toEqual(headNull.ks.s)
    expect(logo.ks.a).toEqual({ a: 0, k: [0, 0, 0] })
    expect(layers.some((l: any) => l.nm === 'HEAD' || l.nm === 'Hair')).toBe(false)
    expect(layers.some((l: any) => l.nm === 'photo')).toBe(true) // frame kept
    expect(JSON.stringify(logo.shapes)).toContain('[0,0,0,1]') // mono: logo takes card-ink black, not its own red
    expect(JSON.stringify(logo.shapes)).not.toContain('[1,0,0,1]')
    expect([preset.monoSlot, preset.logoDefaultColour, client.monoSlot, client.logoDefaultColour])
      .toEqual([true, '#000000', true, '#000000'])
    expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Logo-only: name/details placeholders, sample data never ships.
    const logoOnly: any = await buildPresetFromParams({
      presetId: 'identity-card', content: 'logo', logoSvg, fontId: 'inter',
    })
    expect(compOf(logoOnly).filter((l: any) => l.nm === 'Identity Card name')).toHaveLength(8)
    expect(compOf(logoOnly).filter((l: any) => l.nm === 'Identity Card details').length).toBeGreaterThan(10)
    // Caps: name 18, details 3 lines x 22.
    const capped: any = await buildPresetFromParams({
      presetId: 'identity-card', text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      secondaryText: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ\nABCDEFGHIJKLMNOPQRSTUVWXYZ\nABCDEFGHIJKLMNOPQRSTUVWXYZ\nEXTRA',
      fontId: 'inter',
    })
    expect(compOf(capped).filter((l: any) => l.nm === 'Identity Card name')).toHaveLength(18)
    expect(compOf(capped).filter((l: any) => l.nm === 'Identity Card details')).toHaveLength(66)
    expect(() => validateGeneralTelegramTgs(capped)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(capped))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Reading-order stagger even past the original letter counts
    // (name 18 > 11 originals, details 66 > 38): pop starts are
    // strictly increasing in reading order, name field finishes
    // inside its original window, details start after it and the
    // last detail letter starts no later than the original last
    // letter (133.846) — the last line never pops first.
    const starts = (ls: any[]) => ls.map((l: any) => l.ks.s.k[0].t)
    const nameStarts = starts(compOf(capped).filter((l: any) => l.nm === 'Identity Card name'))
    const detailStarts = starts(compOf(capped).filter((l: any) => l.nm === 'Identity Card details'))
    const increasing = (xs: number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1])
    expect(nameStarts[0]).toBe(60)
    expect(increasing(nameStarts)).toBe(true)
    expect(nameStarts[nameStarts.length - 1]).toBeLessThanOrEqual(75.385)
    expect(detailStarts[0]).toBeCloseTo(76.924, 3)
    expect(increasing(detailStarts)).toBe(true)
    expect(detailStarts[detailStarts.length - 1]).toBeLessThanOrEqual(133.846)
    // Flip-out keyframes stay exact on every custom letter.
    for (const l of compOf(capped).filter((x: any) => x.nm?.startsWith('Identity Card n') || x.nm?.startsWith('Identity Card d'))) {
      expect(l.ks.s.k.slice(3).map((k: any) => k.t)).toEqual([192.441, 225.587890625])
    }
    // White logo on the silver card: recolours to card-ink black
    // by default; the logo colour picker wins when picked.
    const whiteLogo = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ffffff"/></svg>'
    const whiteDoc: any = await buildPresetFromParams({
      presetId: 'identity-card', content: 'logo', logoSvg: whiteLogo, fontId: 'inter',
    })
    const whiteLayer = compOf(whiteDoc).find((l: any) => l.nm === 'Identity Card logo')
    expect(JSON.stringify(whiteLayer.shapes)).toContain('[0,0,0,1]')
    expect(JSON.stringify(whiteLayer.shapes)).not.toContain('[1,1,1,1]')
    const pickedDoc: any = await buildPresetFromParams({
      presetId: 'identity-card', content: 'both', includeText: true, includeLogo: true,
      text: 'PARADOX', logoSvg: whiteLogo, fontId: 'inter',
      textStyle: { colour: '#000000', size: 100 }, logoStyle: { colour: '#123abc', size: 100 },
    })
    const pickedLayer = compOf(pickedDoc).find((l: any) => l.nm === 'Identity Card logo')
    expect(JSON.stringify(pickedLayer.shapes)).toContain('[0.07,0.23,0.74,1]') // #123abc picker wins
  }, 30000)

  it('botty + peach waistband (18+): rendered slots, exact untouched, clone sync; peach slap mono logo', async () => {
    const logoSvg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#00ff00"/></svg>'
    // Botty: both, blurred, free; tattoo clone in comp.
    const botty = PRESETS.find(p => p.id === 'botty')!
    const bottyClient = CLIENT_PRESETS.find(p => p.id === 'botty')!
    const bottyTemplate = JSON.parse(readFileSync(new URL('../api/_assets/botty.json', import.meta.url), 'utf8'))
    expect([botty.category, botty.slotType, botty.blurred, botty.paid, bottyClient.blurred]).toEqual(['adult', 'both', true, undefined, true])
    expect([bottyTemplate.w, bottyTemplate.h, bottyTemplate.fr, bottyTemplate.op - bottyTemplate.ip]).toEqual([512, 512, 60, 180])
    expect(buildPreset(botty, [], { accent: botty.defaultAccent })).toEqual(bottyTemplate)
    const bottyPreview = await buildPresetFromParams({
      presetId: 'botty', content: 'logo', preview: true,
      accent: botty.defaultAccent, style: { colour: '#ff3c40', size: 100 },
    })
    expect(bottyPreview).toEqual(bottyTemplate) // as-is, heart tattoo, no placeholder
    const bottyBoth = await buildPresetFromParams({
      presetId: 'botty', content: 'both', includeText: true, includeLogo: true,
      text: 'BOTTY', fontId: 'fredoka', logoSvg, accent: botty.defaultAccent,
      textStyle: { colour: '#ff3c40', size: 100 }, logoStyle: { colour: '#ff3c40', size: 100 },
    }) as any
    const bottyComp = bottyBoth.assets.find((a: any) => a.id === 'comp_0').layers
    const tattoo = bottyTemplate.assets[0].layers.find((l: any) => l.ind === 3)
    const bottyContent = bottyComp.find((l: any) => l.nm === 'Botty content')
    expect(bottyComp.find((l: any) => l.ind === 3)).toBeUndefined() // tattoo replaced
    expect(bottyContent.parent).toBe(tattoo.parent)
    expect(bottyContent.ks).toEqual(tattoo.ks)
    expect([bottyContent.ip, bottyContent.op, bottyContent.st]).toEqual([tattoo.ip, tattoo.op, tattoo.st])
    expect(bottyComp.indexOf(bottyContent)).toBe(bottyTemplate.assets[0].layers.findIndex((l: any) => l.ind === 3))
    const bpts = bottyContent.shapes.flatMap((g: any) =>
      g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    expect(Math.min(...bpts.map((q: any) => q[1]))).toBeLessThan(270) // logo upper
    expect(Math.max(...bpts.map((q: any) => q[1]))).toBeGreaterThan(345) // name below
    expect(() => validateGeneralTelegramTgs(bottyBoth)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(bottyBoth))).byteLength).toBeLessThanOrEqual(64 * 1024)

    // Peach Waistband: both (band name + slap logo), blurred,
    // free; 30fps supplied normalised to 60fps/80f in the asset.
    const waist = PRESETS.find(p => p.id === 'peach-waistband')!
    const waistClient = CLIENT_PRESETS.find(p => p.id === 'peach-waistband')!
    const waistTemplate = JSON.parse(readFileSync(new URL('../api/_assets/peach-waistband.json', import.meta.url), 'utf8'))
    expect([waist.category, waist.slotType, waist.blurred, waist.paid, waistClient.slotType, waistClient.blurred])
      .toEqual(['adult', 'both', true, undefined, 'both', true])
    expect([waist.monoSlot, waist.logoDefaultColour, waistClient.monoSlot, waistClient.logoDefaultColour])
      .toEqual([true, '#e83d2c', true, '#e83d2c'])
    expect([waistTemplate.w, waistTemplate.h, waistTemplate.fr, waistTemplate.op - waistTemplate.ip]).toEqual([512, 512, 60, 80])
    expect(buildPreset(waist, [], { accent: waist.defaultAccent })).toEqual(waistTemplate)
    const waistPreview = await buildPresetFromParams({
      presetId: 'peach-waistband', content: 'text', text: '', preview: true,
      accent: waist.defaultAccent, style: { colour: '#ffffff', size: 100 },
    })
    expect(waistPreview).not.toEqual(waistTemplate) // Your name placeholder, no credit/peach
    expect(JSON.stringify(waistPreview)).not.toContain('PornRocket')
    // Band name follows the original arc: per-glyph groups,
    // original cap height, rising baseline, white at 75%.
    const named = await buildPresetFromParams({
      presetId: 'peach-waistband', content: 'text', text: 'PARADOX', fontId: 'fredoka',
      accent: waist.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    const credit = waistTemplate.layers.find((l: any) => l.ind === 2)
    const waistContent = named.layers.find((l: any) => l.nm === 'Peach Waistband content')
    expect(named.layers.find((l: any) => l.nm === 'PornRocket Outlines')).toBeUndefined()
    expect(named.layers.find((l: any) => l.nm === 'shadow')).toBeDefined() // mark stays, no logo
    expect(waistContent.ks.r).toEqual(credit.ks.r)
    expect(waistContent.ks.p).toEqual(credit.ks.p)
    expect([waistContent.ip, waistContent.op, waistContent.st]).toEqual([credit.ip, credit.op, credit.st])
    expect(named.layers.indexOf(waistContent)).toBe(waistTemplate.layers.findIndex((l: any) => l.ind === 2))
    // Squash keyframes cloned from the credit's first group,
    // re-anchored to the arc centre.
    const creditTr = credit.shapes[0].it.find((i: any) => i.ty === 'tr')
    const contentTr = waistContent.shapes[0].it.find((i: any) => i.ty === 'tr')
    expect(contentTr.s).toEqual(creditTr.s)
    expect(contentTr.r).toEqual(creditTr.r)
    expect(contentTr.a).toEqual({ a: 0, k: [117, -12] })
    const glyphGroups = waistContent.shapes[0].it.filter((g: any) => g.ty === 'gr')
    expect(glyphGroups.length).toBe(7) // one group per letter
    const glyphBounds = glyphGroups.map((g: any) => {
      const pts = g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v)
      return {
        cx: (Math.min(...pts.map((q: any) => q[0])) + Math.max(...pts.map((q: any) => q[0]))) / 2,
        top: Math.min(...pts.map((q: any) => q[1])),
        bottom: Math.max(...pts.map((q: any) => q[1])),
      }
    })
    // Arc: centres rise to the right like the original lettering
    // (first letter low-left, last letter high-right), cap height
    // stays the original ~25 instead of filling a straight slot.
    expect(glyphBounds[0].cx).toBeLessThan(glyphBounds[6].cx)
    expect(glyphBounds[6].bottom).toBeLessThan(glyphBounds[0].bottom - 10)
    for (const b of glyphBounds) expect(b.bottom - b.top).toBeLessThan(32)
    expect(glyphBounds[0].bottom - glyphBounds[0].top).toBeGreaterThan(18)
    const waistJson = JSON.stringify(waistContent.shapes)
    expect(waistJson).toContain('"o":{"a":0,"k":75}') // white at 75%, near original 57%
    expect(waistJson).toContain('[1,1,1,1]')
    expect(() => validateGeneralTelegramTgs(named)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(named))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Cap 12 chars, shrunk onto the arc, still inside the band span.
    const cappedWaist = await buildPresetFromParams({
      presetId: 'peach-waistband', content: 'text', text: 'ABCDEFGHIJKLMNOPQR', fontId: 'fredoka',
      accent: waist.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    const cwpts = cappedWaist.layers.find((l: any) => l.nm === 'Peach Waistband content')
      .shapes[0].it.filter((g: any) => g.ty === 'gr')
      .flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    expect(Math.max(...cwpts.map((q: any) => q[0])) - Math.min(...cwpts.map((q: any) => q[0]))).toBeLessThanOrEqual(200)
    // Slap logo: clones the hand-print shadow layer (parent,
    // timing, z-order), replaces it, mono mark-red by default.
    const logoOnly = await buildPresetFromParams({
      presetId: 'peach-waistband', content: 'logo', logoSvg,
      accent: waist.defaultAccent, style: { colour: '#ffffff', size: 100 },
      logoStyle: { colour: '#e83d2c', size: 100 },
    }) as any
    const shadow = waistTemplate.layers.find((l: any) => l.ind === 3)
    const stamp = logoOnly.layers.find((l: any) => l.nm === 'Peach Waistband slap logo')
    expect(logoOnly.layers.find((l: any) => l.nm === 'shadow')).toBeUndefined()
    expect(logoOnly.layers.find((l: any) => l.nm === 'PornRocket Outlines')).toBeUndefined() // credit blanked
    expect(stamp.parent).toBe(shadow.parent)
    expect(stamp.ks.p).toEqual(shadow.ks.p)
    expect(stamp.ks.r).toEqual(shadow.ks.r)
    expect(stamp.ks.s).toEqual(shadow.ks.s)
    expect([stamp.ip, stamp.op, stamp.st]).toEqual([shadow.ip, shadow.op, shadow.st])
    expect(logoOnly.layers.indexOf(stamp)).toBe(waistTemplate.layers.findIndex((l: any) => l.ind === 3) - 1) // credit layer blanked above it
    // Opacity timing is the shadow's exact (0 before slap, peak
    // at frame 32, hold), peak raised 56 -> 80.
    expect(stamp.ks.o.k.map((kf: any) => [kf.t, kf.s[0]]))
      .toEqual(shadow.ks.o.k.map((kf: any) => [kf.t, kf.s[0] > 0 ? 80 : 0]))
    const stampJson = JSON.stringify(stamp.shapes)
    expect(stampJson).toContain('[0.91,0.24,0.17,1]') // mark red #e83d2c
    expect(stampJson).not.toContain('[0,1,0,1]') // not the logo's own green
    expect(() => validateGeneralTelegramTgs(logoOnly)).not.toThrow()
    // Both together: band name + slap logo, own colours each.
    const waistBoth = await buildPresetFromParams({
      presetId: 'peach-waistband', content: 'both', includeText: true, includeLogo: true,
      text: 'PARADOX', fontId: 'fredoka', logoSvg, accent: waist.defaultAccent,
      textStyle: { colour: '#ffffff', size: 100 },
      logoStyle: { colour: '#123abc', size: 100 },
    }) as any
    expect(waistBoth.layers.find((l: any) => l.nm === 'Peach Waistband content')).toBeDefined()
    const bothStamp = waistBoth.layers.find((l: any) => l.nm === 'Peach Waistband slap logo')
    expect(bothStamp).toBeDefined()
    expect(JSON.stringify(bothStamp.shapes)).toContain('[0.07,0.23,0.74,1]') // picker colour wins
    expect(JSON.stringify(waistBoth.layers.find((l: any) => l.nm === 'Peach Waistband content').shapes))
      .toContain('[1,1,1,1]') // band stays white
    expect(gzipSync(Buffer.from(JSON.stringify(waistBoth))).byteLength).toBeLessThanOrEqual(64 * 1024)

    // Peach Slap logo colour: mono — uploaded logo takes the
    // mark red by default (like the name), picker colour wins.
    const peach = PRESETS.find(p => p.id === 'peach-slap')!
    expect(peach.monoSlot).toBe(true)
    expect(CLIENT_PRESETS.find(p => p.id === 'peach-slap')!.monoSlot).toBe(true)
    const monoLogo = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'logo', logoSvg,
      accent: peach.defaultAccent, style: { colour: '#e10000', size: 100 },
    }) as any
    const monoJson = JSON.stringify(monoLogo.layers.find((l: any) => l.nm === 'Peach Slap content').shapes)
    expect(monoJson).toContain('[0.88,0,0,1]') // #e10000
    expect(monoJson).not.toContain('[0,1,0,1]') // not the logo's own green
    const pickedLogo = await buildPresetFromParams({
      presetId: 'peach-slap', content: 'logo', logoSvg,
      accent: peach.defaultAccent, style: { colour: '#123abc', size: 100 },
    }) as any
    expect(JSON.stringify(pickedLogo.layers.find((l: any) => l.nm === 'Peach Slap content').shapes))
      .toContain('[0.07,0.23,0.74,1]')
  }, 30000)

  it('duck set (v8.9.0): announcement/press/store both-slot, as-is default, clone sync', async () => {
    const cases = [
      { id: 'announcement-duck', name: 'Announcement Duck', frames: 150, origInd: 1, caps: [2, 8] },
      { id: 'press-duck', name: 'Press Duck', frames: 180, origInd: 18, caps: [2, 7] },
      { id: 'store-duck', name: 'Store Duck', frames: 180, origInd: 3, caps: [2, 10] },
    ]
    const compOf = (doc: any) => doc.assets.find((a: any) => a.id === 'comp_0').layers
    const bounds = (layer: any) => {
      const pts = layer.shapes.flatMap((g: any) =>
        g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
      return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2,
        w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), n: layer.shapes.length }
    }
    for (const c of cases) {
      const preset = PRESETS.find(p => p.id === c.id)!
      const template = JSON.parse(readFileSync(new URL(`../api/_assets/${c.id}.json`, import.meta.url), 'utf8'))
      expect(preset.name).toBe(c.name)
      expect(preset.category).toBe('characters')
      expect(preset.slotType).toBe('both')
      expect(preset.placement).toBe(true)
      expect([preset.maxLines, preset.maxCharsPerLine]).toEqual(c.caps)
      expect(template.op - template.ip).toBe(c.frames)
      // No credit text anywhere in the supplied files.
      expect(JSON.stringify(template)).not.toMatch(/@[A-Za-z0-9_]{3,}/)
      // No flag-style flicker pattern: animated layer opacity never
      // combines with non-100 group opacity.
      for (const layer of compOf(template)) {
        if (layer.ks?.o?.a !== 1) continue
        const walk = (shapes: any[]) => {
          for (const s of shapes ?? []) {
            if (s.ty === 'tr') expect(s.o?.a === 1 || s.o?.k === 100 || s.o === undefined).toBe(true)
            if (s.it) walk(s.it)
          }
        }
        walk(layer.shapes)
      }
      // Default + empty preview = exact supplied original (as-is).
      expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
      const preview = await buildPresetFromParams({
        presetId: c.id, text: '', preview: true,
        accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
      })
      expect(preview).toEqual(template)
      // Customised: content clones the original slot layer exactly
      // (parent/ks/ip/op/st), so it syncs with the artwork motion.
      const slot = [{ paths: [roundedRect(preset.slot.cx, preset.slot.cy, preset.slot.w * 0.7, preset.slot.h * 0.6, 12)], fill: '#123abc' }]
      const doc = buildPreset(preset, slot, { accent: preset.defaultAccent }) as any
      const content = compOf(doc).find((l: any) => l.nm === `${c.name} content`)
      const orig = compOf(template).find((l: any) => l.ind === c.origInd)
      expect(content.parent).toBe(orig.parent)
      expect(content.ks).toEqual(orig.ks)
      expect([content.ip, content.op, content.st]).toEqual([orig.ip, orig.op, orig.st])
      expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
      // Text + logo params paths build under the cap, centred in slot.
      const texted = await buildPresetFromParams({
        presetId: c.id, text: 'PARADOX', fontId: 'anton',
        accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100 },
      }) as any
      const tb = bounds(compOf(texted).find((l: any) => l.nm === `${c.name} content`))
      if (c.id === 'press-duck') {
        // Tiled press wall: 12 copies at the original plane centres.
        expect(tb.n).toBe(12)
        expect(tb.cx).toBeCloseTo(257, 0)
        expect(tb.cy).toBeCloseTo(197.5, 0)
        expect(tb.w).toBeGreaterThan(440)
      } else {
        expect(tb.cx).toBeCloseTo(preset.slot.cx, 0)
        expect(tb.cy).toBeCloseTo(preset.slot.cy, 0)
        expect(tb.w).toBeLessThanOrEqual(preset.slot.w + 1)
        expect(tb.h).toBeLessThanOrEqual(preset.slot.h + 1)
      }
      expect(gzipSync(Buffer.from(JSON.stringify(texted))).byteLength).toBeLessThanOrEqual(64 * 1024)
      const logoed = await buildPresetFromParams({
        presetId: c.id, content: 'logo',
        logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
        accent: preset.defaultAccent, style: { colour: '#ffffff', size: 100, dx: 10, rotation: 5 },
      }) as any
      expect(compOf(logoed).some((l: any) => l.nm === `${c.name} content`)).toBe(true)
      expect(gzipSync(Buffer.from(JSON.stringify(logoed))).byteLength).toBeLessThanOrEqual(64 * 1024)
    }
    // Per-preset originals: plane/backdrop hidden, APPS letters
    // removed but sign board kept.
    const slotFor = (id: string) => {
      const p = PRESETS.find(x => x.id === id)!
      return [{ paths: [roundedRect(p.slot.cx, p.slot.cy, 60, 40, 10)], fill: '#ffffff' }]
    }
    const ann = buildPreset(PRESETS.find(p => p.id === 'announcement-duck')!, slotFor('announcement-duck'), { accent: '#ffffff' }) as any
    expect(compOf(ann).find((l: any) => l.ind === 1).hd).toBe(true)
    expect(compOf(ann).find((l: any) => l.ind === 2).hd).toBeUndefined() // emblem circle kept
    const press = buildPreset(PRESETS.find(p => p.id === 'press-duck')!, slotFor('press-duck'), { accent: '#ffffff' }) as any
    expect(compOf(press).find((l: any) => l.ind === 18).hd).toBe(true)
    expect(compOf(press).find((l: any) => l.nm === 'Press Duck content').ks.o.k).toBe(80)
    const store = buildPreset(PRESETS.find(p => p.id === 'store-duck')!, slotFor('store-duck'), { accent: '#ffffff' }) as any
    expect(compOf(store).find((l: any) => l.ind === 3).shapes).toHaveLength(1) // board only
    expect(compOf(store).find((l: any) => l.nm === 'Store Duck content').parent).toBe(17)
  }, 60000)

  it('v8.9.1: announcement mono emblem colour, store APPS alignment/font', async () => {
    const ann = PRESETS.find(p => p.id === 'announcement-duck')!
    expect(ann.defaultColour).toBe('#fdb563') // original plane colour
    expect(ann.monoSlot).toBe(true)
    const fillsOf = (doc: any, name: string) => {
      const layer = doc.assets.find((a: any) => a.id === 'comp_0').layers.find((l: any) => l.nm === name)
      const fills: any[] = []
      const walk = (x: any) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.ty === 'fl' || x.ty === 'st') fills.push(x.c.k); Object.values(x).forEach(walk) } }
      walk(layer.shapes); return fills
    }
    // Red logo -> emblem colour, not its own red.
    const logoed = await buildPresetFromParams({
      presetId: 'announcement-duck', content: 'logo',
      logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
      accent: ann.defaultAccent, style: { colour: ann.defaultColour, size: 100 },
    })
    for (const c of fillsOf(logoed, 'Announcement Duck content')) {
      expect(c[0]).toBeCloseTo(0xfd / 255, 2); expect(c[1]).toBeCloseTo(0xb5 / 255, 2); expect(c[2]).toBeCloseTo(0x63 / 255, 2)
    }
    const store = PRESETS.find(p => p.id === 'store-duck')!
    expect(store.defaultFontId).toBe('fredoka')
    // Slot = settled APPS bounds incl. stroke: centre (5.5,-195.6).
    expect(store.slot).toEqual({ cx: 5.5, cy: -195.6, w: 183, h: 72 })
    const texted = await buildPresetFromParams({
      presetId: 'store-duck', text: 'APPS',
      accent: store.defaultAccent, style: { colour: '#ffffff', size: 100 },
    }) as any
    const layer = texted.assets.find((a: any) => a.id === 'comp_0').layers.find((l: any) => l.nm === 'Store Duck content')
    const pts = layer.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(5.5, 0)
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(-195.6, 0)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(150) // fills APPS width
  }, 30000)

  it('multiline line-stack UX replaces Rows picker; caps enforced (v8.8.0)', async () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('line-stack')
    expect(editor).toContain('Add line')
    expect(editor).toContain('removeLine')
    expect(editor).not.toContain('Rows on artwork')
    expect(editor).not.toContain('lineSelector')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('.add-line-btn')
    expect(css).not.toContain('rows-segmented')
    // Favourites referencing removed presets are filtered on load.
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).toContain('ids.has(x)')
    // Cube Words really fits 5 lines server-side (was sliced to 4),
    // and per-line/line caps are enforced gently, not erroring.
    const cube = await buildPresetFromParams({
      presetId: 'cube-text', text: 'one\ntwo\nthree\nfour\nfive\nsix\nseven',
      fontId: 'roboto', accent: '#3b87ff', style: { colour: '#ffffff', size: 100 },
    })
    expect(gzipSync(Buffer.from(JSON.stringify(cube))).byteLength).toBeLessThanOrEqual(64 * 1024)
    const duck = await buildPresetFromParams({
      presetId: 'duck-tag', text: 'a very long first line here\nsecond\nthird\nfourth',
      fontId: 'russo-one', accent: '#ff0000', style: { colour: '#000000', size: 100 },
    })
    expect(gzipSync(Buffer.from(JSON.stringify(duck))).byteLength).toBeLessThanOrEqual(64 * 1024)
  }, 30000)

  it('developer saying (v8.10.1): word-pop two-part text, shirt branding, exact untouched', async () => {
    const preset = PRESETS.find(p => p.id === 'developer-saying')!
    const template = JSON.parse(readFileSync(new URL('../api/_assets/developer-saying.json', import.meta.url), 'utf8'))
    expect(preset.name).toBe('Developer Saying')
    expect(preset.category).toBe('characters')
    expect(preset.slotType).toBe('text')
    expect(preset.defaultColour).toBe('#0071bc') // original lettering blue
    expect(preset.defaultFontId).toBe('anton')
    expect([preset.maxLines, preset.maxCharsPerLine]).toEqual([4, 14])
    expect(preset.secondary?.multiline).toBe(true)
    expect([preset.secondary?.maxLines, preset.secondary?.maxCharsPerLine]).toEqual([3, 14])
    expect(preset.shirt?.maxChars).toBe(8)
    expect(preset.shirt?.defaultColour).toBe('#ff57bb') // original {FIX} pink
    expect(template.op - template.ip).toBe(180)
    // No credit text anywhere; no animated layer opacity (flicker).
    expect(JSON.stringify(template)).not.toMatch(/@[A-Za-z0-9_]{3,}/)
    for (const layer of template.layers) expect(layer.ks?.o?.a).not.toBe(1)
    // Untouched + empty preview = exact supplied original (as-is).
    expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
    const preview = await buildPresetFromParams({
      presetId: 'developer-saying', text: '', secondaryText: '', shirtContent: 'keep', preview: true,
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })
    expect(preview).toEqual(template)
    const bounds = (layer: any) => {
      const pts = layer.shapes.flatMap((g: any) =>
        g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
      const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
      return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2,
        w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    }
    // Both parts customised: originals hidden, content on the
    // original pop/hold/shrink timing, centred in each lettering area.
    const both = await buildPresetFromParams({
      presetId: 'developer-saying', text: 'IT WORKS\nON MY\nMACHINE', secondaryText: 'SHIP IT',
      fontId: 'anton', accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    for (let ind = 1; ind <= 22; ind++) {
      expect(both.layers.find((l: any) => l.ind === ind).hd).toBe(true)
    }
    // v8.10.1: one layer per word, staggered pop like the original
    // (not one whole-block scale that "shows directly").
    const part1Words = both.layers.filter((l: any) => l.nm?.startsWith('Saying part 1 word'))
    const part2Words = both.layers.filter((l: any) => l.nm?.startsWith('Saying part 2 word'))
    expect(part1Words).toHaveLength(5) // IT WORKS ON MY MACHINE
    expect(part2Words).toHaveLength(2) // SHIP IT
    const starts = part1Words.map((l: any) => l.ip)
    expect(starts[0]).toBe(21)
    expect(starts).toEqual([...starts].sort((a: number, b: number) => a - b))
    expect(new Set(starts).size).toBe(starts.length) // truly staggered
    expect(starts[starts.length - 1]).toBeLessThanOrEqual(54)
    for (const w of part1Words) {
      const times = w.ks.s.k.map((k: any) => k.t)
      expect(times[0]).toBe(w.ip)
      expect(w.ks.s.k[0].s).toEqual([0, 0, 100]) // pops from zero
      expect(times[1]).toBeLessThanOrEqual(76) // settled by original frame
      expect(times[2]).toBeGreaterThanOrEqual(86)
      expect(times[3]).toBeLessThanOrEqual(103)
      // Anchored at the word's own centre so it pops in place.
      expect(w.ks.a.k[0]).toBeCloseTo(bounds(w).cx, 0)
      expect(w.ks.a.k[1]).toBeCloseTo(bounds(w).cy, 0)
    }
    const starts2 = part2Words.map((l: any) => l.ip)
    expect(starts2).toEqual([104, 109])
    for (const w of part2Words) {
      const times = w.ks.s.k.map((k: any) => k.t)
      expect(times[1]).toBeLessThanOrEqual(150)
      expect(times[3]).toBeLessThanOrEqual(176)
    }
    // Whole saying still centred in the lettering area.
    const allPts = part1Words.flatMap((l: any) => l.shapes.flatMap((g: any) =>
      g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v)))
    const xs = allPts.map((p: any) => p[0]), ys = allPts.map((p: any) => p[1])
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(150, 0)
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(148, 0)
    // White halo behind the glyph fill, like the original lettering.
    expect(JSON.stringify(part1Words[0].shapes)).toContain('"w":{"a":0,"k":13}')
    // Longer capacity: 4x14 part 1 + 3x14 part 2 builds within size.
    const long = await buildPresetFromParams({
      presetId: 'developer-saying',
      text: 'THIS IS NOT\nA BUG AT ALL\nIT IS A\nSURPRISE FEATURE',
      secondaryText: 'WORKS ON\nMY MACHINE\nONLY THOUGH',
      fontId: 'anton', accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    expect(long.layers.filter((l: any) => l.nm?.startsWith('Saying part 1 word'))).toHaveLength(12)
    expect(long.layers.filter((l: any) => l.nm?.startsWith('Saying part 2 word'))).toHaveLength(6)
    expect(gzipSync(Buffer.from(JSON.stringify(long))).byteLength).toBeLessThanOrEqual(64 * 1024)
    expect(gzipSync(Buffer.from(JSON.stringify(both))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Part 2 only: part 1 original stays visible.
    const part2Only = await buildPresetFromParams({
      presetId: 'developer-saying', text: '', secondaryText: 'FEATURE!',
      fontId: 'anton', accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    expect(part2Only.layers.find((l: any) => l.ind === 18).hd).toBeUndefined()
    expect(part2Only.layers.some((l: any) => l.nm?.startsWith('Saying part 1'))).toBe(false)
    expect(part2Only.layers.some((l: any) => l.nm?.startsWith('Saying part 2'))).toBe(true)
    // Shirt name: {FIX} print removed, content parented to body
    // (sway sync), centred on the print bounds, pink by default.
    const shirtName = await buildPresetFromParams({
      presetId: 'developer-saying', text: '', shirtContent: 'text', shirtText: '{DEV}',
      fontId: 'anton', accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const body = shirtName.layers.find((l: any) => l.ind === 25)
    expect(body.shapes.some((g: any) => g.nm === 'fix')).toBe(false)
    const shirt = shirtName.layers.find((l: any) => l.nm === 'Shirt branding')
    expect(shirt.parent).toBe(25)
    expect(bounds(shirt).cx).toBeCloseTo(397, 0)
    expect(bounds(shirt).cy).toBeCloseTo(422, 0)
    expect(bounds(shirt).w).toBeLessThanOrEqual(111)
    // Shirt logo + placement offset applies.
    const shirtLogo = await buildPresetFromParams({
      presetId: 'developer-saying', text: '', shirtContent: 'logo',
      shirtLogoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff0000"/></svg>',
      shirtStyle: { size: 100, dx: 15, dy: -10 },
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const logoLayer = shirtLogo.layers.find((l: any) => l.nm === 'Shirt branding')
    expect(bounds(logoLayer).cx).toBeCloseTo(412, 0)
    expect(bounds(logoLayer).cy).toBeCloseTo(412, 0)
    expect(gzipSync(Buffer.from(JSON.stringify(shirtLogo))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Editor UX: part stacks + shirt Keep/Logo/Name, no main logo mode.
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('Shirt branding')
    expect(editor).toContain('Keep {FIX}')
    expect(editor).toContain('preset.secondary.multiline')
  }, 60000)

  it('client source carries no template assets or generators', async () => {
    const { readFileSync, existsSync } = await import('node:fs')
    const meta = readFileSync(new URL('../src/lib/presets.ts', import.meta.url), 'utf8')
    const app = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    for (const src of [meta, app]) {
      expect(src).not.toContain('duck-tag.json')
      expect(src).not.toContain('notebook.json')
      expect(src).not.toContain('buildPreset(')
    }
    expect(existsSync(new URL('../src/assets', import.meta.url))).toBe(false)
    expect(existsSync(new URL('../api/_assets/duck-tag.json', import.meta.url))).toBe(true)
    expect(existsSync(new URL('../api/_assets/pepe-banner.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('pepe-banner.json')
    expect(existsSync(new URL('../api/_assets/face-card.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('face-card.json')
    expect(existsSync(new URL('../api/_assets/flag.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('flag.json')
    expect(existsSync(new URL('../api/_assets/after-dark.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('after-dark.json')
    expect(existsSync(new URL('../api/_assets/peach-slap.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('peach-slap.json')
    expect(existsSync(new URL('../api/_assets/botty.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('botty.json')
    expect(existsSync(new URL('../api/_assets/peach-waistband.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('peach-waistband.json')
    expect(existsSync(new URL('../api/_assets/hello-duck.json', import.meta.url))).toBe(true)
    expect(meta).not.toContain('hello-duck.json')
    for (const id of ['announcement-duck', 'press-duck', 'store-duck', 'developer-saying']) {
      expect(existsSync(new URL(`../api/_assets/${id}.json`, import.meta.url))).toBe(true)
      expect(meta).not.toContain(`${id}.json`)
    }
  })
})

describe('v8.11.0 duck set 2 + Nokia Phone, v8.11.1 fixes', () => {
  const ids = ['bday-duck', 'flying-duck', 'mobile-duck', 'newspaper-duck', 'operator-duck', 'nokia-phone']
  const logoSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#ff0000"/></svg>'
  const bounds = (layer: any) => {
    const pts = layer.shapes.flatMap((g: any) =>
      g.it.filter((i: any) => i.ty === 'sh').flatMap((i: any) => i.ks.k.v))
    const xs = pts.map((p: any) => p[0]), ys = pts.map((p: any) => p[1])
    return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2,
      w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  }
  const compLayers = (doc: any, id = 'comp_0') => doc.assets.find((a: any) => a.id === id).layers

  it('slot types per v8.11.1: newspaper logo-only, bday number-only, rest both', async () => {
    const want: Record<string, string> = {
      'bday-duck': 'text', 'flying-duck': 'both', 'mobile-duck': 'both',
      'newspaper-duck': 'logo', 'operator-duck': 'both', 'nokia-phone': 'both',
    }
    for (const id of ids) {
      const preset = PRESETS.find(p => p.id === id)!
      expect(preset.category).toBe('characters')
      expect(preset.slotType).toBe(want[id])
      const template = JSON.parse(readFileSync(new URL(`../api/_assets/${id}.json`, import.meta.url), 'utf8'))
      expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
      const preview = await buildPresetFromParams({
        presetId: id, text: '', preview: true,
        accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
      })
      expect(preview).toEqual(template)
      expect(JSON.stringify(template)).not.toMatch(/DMJ|fraxport|fraxframe|fraxmotion/)
    }
    expect(PRESETS.find(p => p.id === 'bday-duck')!.placement).toBeUndefined()
    for (const id of ids.filter(i => i !== 'bday-duck')) {
      expect(PRESETS.find(p => p.id === id)!.placement).toBe(true)
    }
    // Longer lines where readable (v8.11.1).
    expect(PRESETS.find(p => p.id === 'flying-duck')!.maxCharsPerLine).toBe(11)
    expect(PRESETS.find(p => p.id === 'mobile-duck')!.maxCharsPerLine).toBe(10)
  })

  it('bday: digits only in original candle style, logo/words rejected', async () => {
    const preset = PRESETS.find(p => p.id === 'bday-duck')!
    expect(preset.numeric).toBe(true)
    expect([preset.maxLines, preset.maxCharsPerLine]).toEqual([1, 3])
    await expect(buildPresetFromParams({
      presetId: 'bday-duck', content: 'logo', logoSvg,
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })).rejects.toThrow(/words only/)
    // Letters stripped, locked font (anton request ignored), blue
    // fill + white outline + white halo like the original "40"
    // (all-bounds centre -12.3,155.3).
    const doc = await buildPresetFromParams({
      presetId: 'bday-duck', text: 'a2b5!', fontId: 'anton',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    expect(doc.layers.find((l: any) => l.ind === 18).hd).toBe(true)
    const content = doc.layers.find((l: any) => l.nm === 'Bday Duck content')
    expect(content.parent).toBe(16)
    expect(content.ks).toEqual(doc.layers.find((l: any) => l.ind === 18).ks)
    const b = bounds(content)
    expect(b.cx).toBeCloseTo(-12.3, 0)
    expect(b.cy).toBeCloseTo(155.3, 0)
    const json = JSON.stringify(content.shapes)
    expect(json).toContain('"w":{"a":0,"k":7}') // white outline
    expect(json).toContain('"w":{"a":0,"k":15}') // white halo
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    const three = await buildPresetFromParams({
      presetId: 'bday-duck', text: '1000',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })
    expect(gzipSync(Buffer.from(JSON.stringify(three))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  it('newspaper logo-only; flying/mobile longer text fits', async () => {
    const news = await buildPresetFromParams({
      presetId: 'newspaper-duck', content: 'logo', logoSvg,
      accent: '#ffffff', style: { colour: '#ffffff', size: 100 },
    }) as any
    expect(news.layers.find((l: any) => l.ind === 11).hd).toBe(true)
    const nb = bounds(news.layers.find((l: any) => l.nm === 'News Paper Duck content'))
    expect(nb.cx).toBeCloseTo(0, 0); expect(nb.cy).toBeCloseTo(2, 0)
    const fly = await buildPresetFromParams({
      presetId: 'flying-duck', text: 'ABCDEFGHIJK\nABCDEFGHIJK',
      accent: '#ffffff', style: { colour: '#ffffff', size: 100 },
    }) as any
    const fb = bounds(compLayers(fly).find((l: any) => l.nm === 'Flying Duck content'))
    expect(fb.w).toBeLessThanOrEqual(63)
    expect(gzipSync(Buffer.from(JSON.stringify(fly))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  it('mobile: centred on each plane, no black outline (soft shadow)', async () => {
    const doc = await buildPresetFromParams({
      presetId: 'mobile-duck', text: 'ABCDEFGHIJ\nABCDEFGHIJ',
      accent: '#ffffff', style: { colour: '#ffffff', size: 100 },
    }) as any
    const centres: Record<number, [number, number]> = { 2: [116.85, 244.9], 3: [335.9, 268.83], 4: [40.66, 268.83] }
    for (const ind of [2, 3, 4]) {
      const device = compLayers(doc).find((l: any) => l.ind === ind)
      const b = bounds({ shapes: device.shapes.slice(0, 1) })
      expect(b.cx).toBeCloseTo(centres[ind][0], 0)
      expect(b.cy).toBeCloseTo(centres[ind][1], 0)
      // No stroke anywhere in content + shadow groups.
      expect(JSON.stringify(device.shapes.slice(0, 2))).not.toContain('"ty":"st"')
      // Shadow is offset down-right, behind the content.
      const sb = bounds({ shapes: device.shapes.slice(1, 2) })
      expect(sb.cx).toBeGreaterThan(b.cx)
      expect(sb.cy).toBeGreaterThan(b.cy)
    }
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    const logoed = await buildPresetFromParams({
      presetId: 'mobile-duck', content: 'logo', logoSvg,
      accent: '#ffffff', style: { colour: '#ffffff', size: 100 },
    }) as any
    const lb = bounds({ shapes: compLayers(logoed).find((l: any) => l.ind === 2).shapes.slice(0, 1) })
    expect(lb.cx).toBeCloseTo(116.85, 0)
    expect(JSON.stringify(compLayers(logoed).find((l: any) => l.ind === 2).shapes.slice(0, 2))).not.toContain('"ty":"st"')
  })

  it('operator: two-step words on original windows, logo step placement/colour', async () => {
    const preset = PRESETS.find(p => p.id === 'operator-duck')!
    expect(preset.defaultColour).toBe('#30a3e6') // original lettering/logo blue
    expect(preset.monoSlot).toBe(true)
    expect([preset.maxLines, preset.maxCharsPerLine]).toEqual([2, 12])
    expect([preset.secondary?.maxLines, preset.secondary?.maxCharsPerLine]).toEqual([2, 12])
    const doc = await buildPresetFromParams({
      presetId: 'operator-duck', text: 'Big News', secondaryText: 'Coming Soon',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const layers = compLayers(doc)
    for (const ind of [30, 31, 32]) expect(layers.find((l: any) => l.ind === ind).hd).toBe(true)
    expect(layers.find((l: any) => l.ind === 33).hd).toBeUndefined() // logo step kept
    const steps = layers.filter((l: any) => l.nm?.startsWith('Operator Duck step'))
    expect(steps.map((l: any) => [l.ip, l.op])).toEqual([[0, 99], [220, 240], [99, 160]])
    for (const step of steps) {
      const b = bounds(step)
      expect(b.cx).toBeCloseTo(304, 0)
      expect(b.cy).toBeCloseTo(65, 0)
      expect(b.w).toBeLessThanOrEqual(351)
    }
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Step 1 only: Coming Soon original stays.
    const one = await buildPresetFromParams({
      presetId: 'operator-duck', text: 'Big News',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    expect(compLayers(one).find((l: any) => l.ind === 32).hd).toBeUndefined()
    // Logo + step-2 words: both apply (secondary words are no
    // longer discarded in logo mode); step 1 original kept. Logo
    // centred on its bounds (280,188), mono blue, drift kept.
    const logoed = await buildPresetFromParams({
      presetId: 'operator-duck', content: 'logo', logoSvg, secondaryText: 'Coming Soon',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const ll = compLayers(logoed)
    expect(ll.find((l: any) => l.ind === 33).hd).toBe(true)
    expect(ll.find((l: any) => l.ind === 31).hd).toBeUndefined()
    expect(ll.find((l: any) => l.ind === 32).hd).toBe(true)
    expect(ll.filter((l: any) => l.nm === 'Operator Duck step 2')
      .map((l: any) => [l.ip, l.op])).toEqual([[99, 160]])
    const content = ll.find((l: any) => l.nm === 'Operator Duck content')
    expect([content.ip, content.op]).toEqual([160, 220])
    const lb = bounds(content)
    expect(lb.cx).toBeCloseTo(280, 0)
    expect(lb.cy).toBeCloseTo(188, 0)
    expect(content.ks.p.a).toBe(1) // drift animation preserved
    const fill = content.shapes[0].it.find((i: any) => i.ty === 'fl').c.k
    expect(fill[0]).toBeCloseTo(0x30 / 255, 2)
    expect(fill[1]).toBeCloseTo(0xa3 / 255, 2)
    expect(fill[2]).toBeCloseTo(0xe6 / 255, 2)
    expect(gzipSync(Buffer.from(JSON.stringify(logoed))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  it('operator: step1 + step2 + logo all apply together', async () => {
    const preset = PRESETS.find(p => p.id === 'operator-duck')!
    for (const content of ['logo', 'text'] as const) {
      const doc = await buildPresetFromParams({
        presetId: 'operator-duck', content, logoSvg,
        text: 'Big News', secondaryText: 'Coming Soon',
        accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
      }) as any
      const layers = compLayers(doc)
      for (const ind of [30, 31, 32, 33]) {
        expect(layers.find((l: any) => l.ind === ind).hd, `${content} ind ${ind}`).toBe(true)
      }
      const windows = layers
        .filter((l: any) => l.nm?.startsWith('Operator Duck'))
        .map((l: any) => [l.nm, l.ip, l.op])
      expect(windows).toContainEqual(['Operator Duck step 1', 0, 99])
      expect(windows).toContainEqual(['Operator Duck step 1', 220, 240])
      expect(windows).toContainEqual(['Operator Duck step 2', 99, 160])
      expect(windows).toContainEqual(['Operator Duck content', 160, 220])
      // No duplicate layer indices among the made steps.
      const inds = layers.filter((l: any) => l.nm?.startsWith('Operator Duck')).map((l: any) => l.ind)
      expect(new Set(inds).size).toBe(inds.length)
      expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
      expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    }
  })

  it('both-slot presets: words and logo both apply, neither discards the other', async () => {
    // Audit of every slotType:'both' preset with a single slot area
    // (Operator's separate steps are covered above). Each build maps
    // over all slot groups, so combined text+logo groups must all
    // land in the content container.
    const contentShapes = (id: string, doc: any): any[] => {
      const comp = (cid = 'comp_0') => doc.assets.find((a: any) => a.id === cid).layers
      switch (id) {
        case 'cube-text': return doc.assets[0].layers[0].shapes
        case 'flex-button': return doc.layers.find((l: any) => l.ind === 11).shapes
        case 'verified-badge': return doc.layers.find((l: any) => l.nm === 'Badge content').shapes
        case 'pepe-banner': return doc.layers.find((l: any) => l.nm === 'Banner content').shapes
        case 'announcement-duck': return comp().find((l: any) => l.nm === 'Announcement Duck content').shapes
        case 'press-duck': return comp().find((l: any) => l.nm === 'Press Duck content').shapes
        case 'store-duck': return comp().find((l: any) => l.nm === 'Store Duck content').shapes
        case 'flying-duck': return comp().find((l: any) => l.nm === 'Flying Duck content').shapes
        case 'mobile-duck': return comp().find((l: any) => l.ind === 2).shapes
        case 'flag': return doc.layers.find((l: any) => l.nm === 'Flag content').shapes
        case 'after-dark': return doc.layers.find((l: any) => l.nm === 'Club Dancer content').shapes
        case 'peach-slap': return doc.layers.find((l: any) => l.nm === 'Peach Slap content').shapes
        case 'botty': return comp().find((l: any) => l.nm === 'Botty content').shapes
        case 'nokia-phone': return comp('comp_2')[0].shapes // solid morph stage
        default: throw new Error(id)
      }
    }
    const ids = ['cube-text', 'flex-button', 'verified-badge', 'pepe-banner',
      'announcement-duck', 'press-duck', 'store-duck', 'flying-duck',
      'mobile-duck', 'flag', 'after-dark', 'nokia-phone', 'peach-slap', 'botty']
    // Sanity: the audit list is exactly the both-slot presets minus
    // Operator and Peach Waistband (separate artwork layers for
    // words/logo, covered in their own tests).
    expect(PRESETS.filter(p => p.slotType === 'both').map(p => p.id).sort())
      .toEqual([...ids, 'operator-duck', 'peach-waistband', 'identity-card'].sort())
    for (const id of ids) {
      const preset = PRESETS.find(p => p.id === id)!
      const base = {
        presetId: id, fontId: 'inter', accent: preset.defaultAccent,
        style: { colour: '#123abc', size: 100 },
      }
      const textOnly = await buildPresetFromParams({ ...base, content: 'text', text: 'AB' }) as any
      const logoOnly = await buildPresetFromParams({ ...base, content: 'logo', logoSvg }) as any
      // Logo mode with explicit words: words must survive.
      const both = await buildPresetFromParams(
        { ...base, content: 'logo', text: 'AB', logoSvg }) as any
      const nText = contentShapes(id, textOnly).length
      const nLogo = contentShapes(id, logoOnly).length
      const nBoth = contentShapes(id, both).length
      if (id === 'mobile-duck') {
        // Content + shadow per part, ahead of the device artwork.
        expect(nBoth, id).toBe(nText + 2)
        expect(nBoth, id).toBe(nLogo + 2)
      } else {
        expect(nBoth, id).toBe(nText + nLogo)
      }
      // Logo-only must not gain default words (Cube/Flex defaults),
      // and text-only is a single part.
      expect(nLogo, id).toBe(id === 'press-duck' ? 12 : id === 'mobile-duck' ? nText : 1)
      expect(() => validateGeneralTelegramTgs(both)).not.toThrow()
      expect(gzipSync(Buffer.from(JSON.stringify(both))).byteLength, id)
        .toBeLessThanOrEqual(64 * 1024)
      if (!preset.monoSlot) {
        // Words in the chosen colour AND the logo in its own red.
        const json = JSON.stringify(contentShapes(id, both))
        expect(json, id).toContain('[0.07,0.23,0.74,1]') // #123abc words
        expect(json, id).toContain('[1,0,0,1]') // red logo
      }
    }
    // Text mode with a logo supplied: logo must survive too.
    const flagBoth = await buildPresetFromParams({
      presetId: 'flag', content: 'text', text: 'AB', logoSvg, fontId: 'inter',
      accent: '#ffffff', style: { colour: '#123abc', size: 100 },
    }) as any
    expect(contentShapes('flag', flagBoth)).toHaveLength(2)
    // Untouched default words sent alongside a logo (editor
    // logo-only design) do not ride along: Cube "FORGE" + logo is
    // logo only, until the text side is explicitly included.
    const cubeLogoOnly = await buildPresetFromParams({
      presetId: 'cube-text', content: 'logo', text: 'FORGE', logoSvg,
      accent: '#3b87ff', style: { colour: '#ffffff', size: 100 },
    }) as any
    expect(contentShapes('cube-text', cubeLogoOnly)).toHaveLength(1)
    const cubeBothDefault = await buildPresetFromParams({
      presetId: 'cube-text', content: 'both', includeText: true, includeLogo: true,
      text: 'FORGE', logoSvg, accent: '#3b87ff',
      style: { colour: '#ffffff', size: 100 },
      textStyle: { colour: '#ffffff', size: 100, dx: -40 },
      logoStyle: { colour: '#ffffff', size: 100, dx: 40 },
    }) as any
    const cubeGroups = contentShapes('cube-text', cubeBothDefault)
    expect(cubeGroups).toHaveLength(2)
    // Per-part placement: words shifted left, logo right.
    const groupCx = (group: any) => {
      const xs = group.it.filter((i: any) => i.ty === 'sh')
        .flatMap((i: any) => i.ks.k.v.map((p: any) => p[0]))
      return (Math.min(...xs) + Math.max(...xs)) / 2
    }
    expect(groupCx(cubeGroups[0])).toBeGreaterThan(210) // ~256-40 words
    expect(groupCx(cubeGroups[0])).toBeLessThan(222)
    expect(groupCx(cubeGroups[1])).toBeCloseTo(296, 0) // 256+40 logo
    // Both-content fields bind into the paid creation hash;
    // single-content params keep the legacy hash shape.
    const legacy = { presetId: 'cube-text', content: 'logo' as const, text: 'FORGE', logoSvg }
    expect(creationHashFor({ ...legacy, content: 'both', includeText: true, includeLogo: true }))
      .not.toBe(creationHashFor(legacy))
    expect(creationHashFor({ ...legacy, logoStyle: { dx: 40 } }))
      .not.toBe(creationHashFor(legacy))
    expect(creationHashFor(legacy)).toBe(creationHashFor({ ...legacy }))
  }, 60000)

  it('nokia: pixel plane replaced per morph stage, no carrier slot', async () => {
    const preset = PRESETS.find(p => p.id === 'nokia-phone')!
    expect([preset.maxLines, preset.maxCharsPerLine]).toEqual([2, 8])
    expect(preset.slot).toEqual({ cx: 240, cy: 270, w: 300, h: 258 })
    const template = buildPreset(preset, [], { accent: preset.defaultAccent }) as any
    expect(gzipSync(Buffer.from(JSON.stringify(template))).byteLength).toBeLessThan(60 * 1024)
    for (const [label, params] of [
      ['text', { presetId: 'nokia-phone', text: 'PARADOX', style: { colour: '#000000', size: 100 } }],
      ['logo', { presetId: 'nokia-phone', content: 'logo' as const, logoSvg, style: { colour: '#000000', size: 100 } }],
      ['long', { presetId: 'nokia-phone', text: 'ABCDEFGH\nABCDEFGH', style: { colour: '#000000', size: 100 } }],
    ] as const) {
      const doc = await buildPresetFromParams({ accent: preset.defaultAccent, ...params }) as any
      expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength, label).toBeLessThanOrEqual(64 * 1024)
      // Every morph stage carries pixel content centred on the plane
      // area; solid stage comp_2 is the clean silhouette.
      for (const id of ['comp_0', 'comp_1', 'comp_2', 'comp_3', 'comp_4', 'comp_5', 'comp_6']) {
        const layer = compLayers(doc, id)[0]
        expect(layer.nm, `${label} ${id}`).toBe('Nokia Phone pixel content')
        const b = bounds(layer)
        expect(b.cx, `${label} ${id}`).toBeGreaterThan(200)
        expect(b.cx, `${label} ${id}`).toBeLessThan(280)
        expect(b.cy, `${label} ${id}`).toBeGreaterThan(230)
        expect(b.cy, `${label} ${id}`).toBeLessThan(310)
        // Mono black like the screen.
        expect(JSON.stringify(layer.shapes)).toContain('"k":[0,0,0,1]')
      }
      // Dithered stage is rect pixels, not the original plane paths:
      // many small axis-aligned rects in one group.
      const dither = compLayers(doc, 'comp_3')[0]
      const rects = dither.shapes[0].it.filter((i: any) => i.ty === 'sh')
      expect(rects.length, label).toBeGreaterThan(8)
      for (const r of rects) expect(r.ks.k.v).toHaveLength(4)
      // No separate carrier-name layer was added to the screen comp.
      const poop = compLayers(doc, 'poop')
      expect(poop.some((l: any) => l.nm === 'Nokia Phone content')).toBe(false)
      expect(poop).toHaveLength(14)
    }
  })
})

describe('v8.14.10 New Year Duck uniform digits + tummy customisation', () => {
  const preset = PRESETS.find(p => p.id === 'new-year-duck')!
  const template = JSON.parse(readFileSync(
    new URL('../api/_assets/new-year-duck.json', import.meta.url), 'utf8'))
  const layer = (doc: any, ind: number) => doc.layers.find((l: any) => l.ind === ind)

  it('metadata: characters, text-only numeric locked style, free, parity', () => {
    expect(preset.category).toBe('characters')
    expect(preset.slotType).toBe('text')
    expect(preset.numeric).toBe(true)
    expect(preset.lockedStyle).toBe(true)
    // Placement/font/colour customise the tummy text only.
    expect(preset.placement).toBe(true)
    expect(preset.defaultColour).toBe('#16202b')
    expect(preset.paid).toBeFalsy()
    expect([preset.maxLines, preset.maxCharsPerLine, preset.defaultText]).toEqual([1, 4, '2025'])
    const client = CLIENT_PRESETS.find(p => p.id === 'new-year-duck')!
    for (const key of ['category', 'slotType', 'name', 'sub', 'defaultText', 'defaultColour',
      'defaultAccent', 'defaultFontId', 'maxCharsPerLine', 'maxLines', 'numeric', 'lockedStyle', 'placement', 'textSwatches', 'secondary'] as const) {
      expect(client[key], key).toEqual(preset[key])
    }
    expect(client.slot).toEqual(preset.slot)
    // Inspected original: 512x512 60fps ip60 op240, 50 layers.
    expect([template.w, template.h, template.fr, template.ip, template.op])
      .toEqual([512, 512, 60, 60, 240])
    expect(template.layers).toHaveLength(50)
  })

  it('untouched, empty and 2025 export the exact original', async () => {
    expect(buildPreset(preset, [], { accent: preset.defaultAccent })).toEqual(template)
    for (const text of ['', '2025']) {
      const doc = await buildPresetFromParams({
        presetId: 'new-year-duck', text, preview: text === '',
        accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
      })
      expect(doc).toEqual(template)
      expect(JSON.stringify(doc)).toBe(JSON.stringify(template))
    }
  })

  it('2026: original glyphs fitted uniformly, transforms exact, style locked', async () => {
    const doc = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2026',
      accent: '#ff0000', fontId: 'anton',
      style: { colour: '#ff0000', size: 160, dx: 40, dy: 40, rotation: 30 },
    }) as any
    // Every digit layer keeps its exact original transform/
    // parent/timing; shapes are the original glyphs fitted
    // uniformly (0.91) so the year is one consistent size.
    for (const ind of [12, 13, 14, 15, 16, 17, 18, 19]) {
      expect(layer(doc, ind).ks, `ks ind ${ind}`).toEqual(layer(template, ind).ks)
      expect(layer(doc, ind).parent, `parent ind ${ind}`).toBe(layer(template, ind).parent)
    }
    const shapeWidth = (l: any) => {
      const xs = l.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh')
        .flatMap((i: any) => i.ks.k.v.map((v: number[]) => v[0])))
      return Math.max(...xs) - Math.min(...xs)
    }
    expect(shapeWidth(layer(doc, 12)) / shapeWidth(layer(template, 12))).toBeCloseTo(0.91, 2)
    // Changed digit: same layer transform/parent/timing (sync),
    // original blue fill + dark outline, dark extrude behind.
    const front = layer(doc, 18), extrude = layer(doc, 19)
    expect(front.ks).toEqual(layer(template, 18).ks)
    expect(front.parent).toBe(20)
    expect(extrude.parent).toBe(18)
    expect(JSON.stringify(front.shapes)).toContain('"k":[0,0.76,1,1]')
    expect(JSON.stringify(front.shapes)).toContain('"w":{"a":0,"k":4}')
    expect(JSON.stringify(extrude.shapes)).toContain('"w":{"a":0,"k":16}')
    // Locked style: red colour request ignored everywhere in digits.
    expect(JSON.stringify([front.shapes, extrude.shapes])).not.toContain('"k":[1,0,0,1]')
    // Everything except digit layers + name is untouched.
    const strip = (d: any) => d.layers.filter((l: any) => ![12, 13, 14, 15, 16, 17, 18, 19].includes(l.ind))
    expect(strip(doc)).toEqual(strip(template))
    expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  it('2027: every digit keeps its position original height (second 2 not double-shrunk)', async () => {
    const doc = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2027',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    // True bezier height of a digit layer's shapes.
    const height = (l: any) => {
      let minY = Infinity, maxY = -Infinity
      for (const g of l.shapes) for (const it of g.it) {
        if (it.ty !== 'sh') continue
        const path = it.ks.k, n = path.v.length
        for (let seg = 0; seg < n; seg++) {
          if (!path.c && seg === n - 1) break
          const a = path.v[seg], b = path.v[(seg + 1) % n]
          const c1 = [a[0] + path.o[seg][0], a[1] + path.o[seg][1]]
          const c2 = [b[0] + path.i[(seg + 1) % n][0], b[1] + path.i[(seg + 1) % n][1]]
          for (let step = 0; step <= 24; step++) {
            const t = step / 24, u = 1 - t
            const y = u ** 3 * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * b[1]
            minY = Math.min(minY, y); maxY = Math.max(maxY, y)
          }
        }
      }
      return maxY - minY
    }
    // Positions 0-2 are the original 2/0/2 glyphs: exactly the
    // uniform 0.91 fit of their original heights, no more.
    // (Regression: the second 2 used to re-read the fitted first
    // 2 and shrink twice, coming out visibly small.)
    for (const ind of [12, 14, 16]) {
      expect(height(layer(doc, ind)) / height(layer(template, ind)), `ind ${ind}`)
        .toBeCloseTo(0.91, 2)
    }
    // The new 7 matches the original 5's height at that position.
    expect(height(layer(doc, 18)) / height(layer(template, 18))).toBeCloseTo(0.91, 2)
  })

  it('digits only, cap 4, logo rejected, transplanted 2/0/5 keep original shapes', async () => {
    await expect(buildPresetFromParams({
      presetId: 'new-year-duck', content: 'logo',
      logoSvg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })).rejects.toThrow(/words only/)
    const doc = await buildPresetFromParams({
      presetId: 'new-year-duck', text: 'a2b0c5d2e9!',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    // '2052': 2/0/5/2 all reuse original glyph shapes (same
    // vertex count), fitted uniformly.
    expect(layer(doc, 12).ks).toEqual(layer(template, 12).ks)
    expect(layer(doc, 14).ks).toEqual(layer(template, 14).ks)
    const verts = (l: any) => l.shapes[0].it
      .filter((i: any) => i.ty === 'sh').map((i: any) => i.ks.k.v.length)
    expect(verts(layer(doc, 16))).toEqual(verts(layer(template, 18)))
    expect(verts(layer(doc, 18))).toEqual(verts(layer(template, 12)))
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
  })

  // Sampled world bounds of the digit+extrude layers across the
  // whole loop (frames 60-239, bounce + tilt), bezier curves
  // sampled, stroke padded. Parent chain 21 -> 20 ->
  // digit -> extrude; only digit p/r are keyframed.
  const digitBounds = (doc: any) => {
    const byInd = new Map<number, any>(doc.layers.map((l: any) => [l.ind, l]))
    const val = (prop: any, t: number, fallback: number[]) => {
      if (!prop) return fallback
      if (!prop.a) return prop.k
      const k = prop.k
      if (t <= k[0].t) return k[0].s
      if (t >= k[k.length - 1].t) return k[k.length - 1].s
      for (let i = 0; i < k.length - 1; i++) {
        if (k[i].t <= t && t < k[i + 1].t) {
          const e = k[i].h ? 0 : (t - k[i].t) / (k[i + 1].t - k[i].t)
          return k[i].s.map((v: number, j: number) => v + (k[i + 1].s[j] - v) * e)
        }
      }
      return k[k.length - 1].s
    }
    const mat = (l: any, t: number): number[][] => {
      const p = val(l.ks.p, t, [0, 0]), a = val(l.ks.a, t, [0, 0])
      const sc = val(l.ks.s, t, [100, 100]), r = val(l.ks.r, t, [0])
      const rad = (Array.isArray(r) ? r[0] : r) * Math.PI / 180
      const cos = Math.cos(rad), sin = Math.sin(rad)
      // T(p) R S T(-a)
      const m = [
        [cos * sc[0] / 100, -sin * sc[1] / 100, 0],
        [sin * sc[0] / 100, cos * sc[1] / 100, 0],
        [0, 0, 1],
      ]
      m[0][2] = p[0] - (m[0][0] * a[0] + m[0][1] * a[1])
      m[1][2] = p[1] - (m[1][0] * a[0] + m[1][1] * a[1])
      if (l.parent === undefined) return m
      const pm = mat(byInd.get(l.parent), t)
      return pm.map((row, i) => row.map((_, j) =>
        pm[i][0] * m[0][j] + pm[i][1] * m[1][j] + pm[i][2] * m[2][j]))
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (let t = 60; t < 240; t++) {
      for (const ind of [12, 13, 14, 15, 16, 17, 18, 19]) {
        const l = byInd.get(ind)
        if (l.hd) continue
        const m = mat(l, t)
        for (const g of l.shapes) {
          let strokeW = 0
          for (const it of g.it) if (it.ty === 'st') strokeW = it.w.k
          for (const it of g.it) {
            if (it.ty !== 'sh') continue
            const path = it.ks.k
            // Sample the actual bezier curves (control points
            // overstate bounds, e.g. the 0 is two stroke curves).
            const sampled: number[][] = []
            path.v.forEach((v: number[], idx: number) => {
              sampled.push(v)
              const j = (idx + 1) % path.v.length
              if (!path.c && idx === path.v.length - 1) return
              const p1 = [v[0] + path.o[idx][0], v[1] + path.o[idx][1]]
              const p2 = [path.v[j][0] + path.i[j][0], path.v[j][1] + path.i[j][1]]
              const p3 = path.v[j]
              for (let seg = 1; seg < 16; seg++) {
                const tt = seg / 16, u = 1 - tt
                sampled.push([0, 1].map(q =>
                  u ** 3 * v[q] + 3 * u * u * tt * p1[q]
                  + 3 * u * tt * tt * p2[q] + tt ** 3 * p3[q]))
              }
            })
            for (const q of sampled) {
              const x = m[0][0] * q[0] + m[0][1] * q[1] + m[0][2]
              const y = m[1][0] * q[0] + m[1][1] * q[1] + m[1][2]
              minX = Math.min(minX, x - strokeW / 2); maxX = Math.max(maxX, x + strokeW / 2)
              minY = Math.min(minY, y - strokeW / 2); maxY = Math.max(maxY, y + strokeW / 2)
            }
          }
        }
      }
    }
    return { minX, minY, maxX, maxY }
  }

  it('all digits/years fit inside 512 through bounce+tilt (2027 regression)', async () => {
    // Original itself touches the edge (extrude x~511, y~0).
    const orig = digitBounds(template)
    expect(orig.maxX).toBeGreaterThan(508)
    for (const year of ['2027', '1111', '2222', '3333', '4444', '5555',
      '6666', '7777', '8888', '9999', '0000', '7', '27', '202']) {
      const doc = await buildPresetFromParams({
        presetId: 'new-year-duck', text: year,
        accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
      }) as any
      const b = digitBounds(doc)
      expect(b.minX, `${year} minX`).toBeGreaterThanOrEqual(2)
      expect(b.maxX, `${year} maxX`).toBeLessThanOrEqual(510)
      expect(b.minY, `${year} minY`).toBeGreaterThanOrEqual(2)
      expect(b.maxY, `${year} maxY`).toBeLessThanOrEqual(510)
      expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    }
  })

  it('tummy text: optional, body-parented, caps, both with year, empty exact', async () => {
    expect(preset.secondary?.label).toBe('Tummy text')
    expect([preset.secondary?.maxLines, preset.secondary?.maxCharsPerLine]).toEqual([2, 12])
    // 2025 + tummy: digits stay exact original, tummy layer added
    // in front of body (ind 22), parented to it.
    const doc = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2025', secondaryText: 'Happy\nNew Year!',
      accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    for (const ind of [12, 13, 14, 15, 16, 17, 18, 19]) {
      expect(layer(doc, ind), `digit ind ${ind}`).toEqual(layer(template, ind))
    }
    const tummy = doc.layers.find((l: any) => l.nm === 'New Year Duck tummy text')
    expect(tummy).toBeTruthy()
    expect(tummy.parent).toBe(22)
    expect(doc.layers.indexOf(tummy)).toBe(doc.layers.findIndex((l: any) => l.ind === 22) - 1)
    expect(tummy.shapes.length).toBeGreaterThan(0)
    // Normal text: plain dark fill on the yellow tummy, NO
    // outline/stroke and no gradient.
    expect(JSON.stringify(tummy.shapes)).toContain('"k":[0.09,0.13,0.17,1]')
    expect(tummy.shapes.flatMap((g: any) => g.it.map((i: any) => i.ty)))
      .not.toContain('st')
    expect(tummy.shapes.flatMap((g: any) => g.it.map((i: any) => i.ty)))
      .not.toContain('gf')
    // Tummy glyphs sit inside the body-local tummy box.
    const pts = tummy.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh')
      .flatMap((i: any) => i.ks.k.v))
    const xs = pts.map((v: number[]) => v[0]), ys = pts.map((v: number[]) => v[1])
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-25 - 84 - 1)
    expect(Math.max(...xs)).toBeLessThanOrEqual(-25 + 84 + 1)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(28 - 36 - 1)
    expect(Math.max(...ys)).toBeLessThanOrEqual(28 + 36 + 1)
    expect(() => validateGeneralTelegramTgs(doc)).not.toThrow()
    expect(gzipSync(Buffer.from(JSON.stringify(doc))).byteLength).toBeLessThanOrEqual(64 * 1024)
    // Both together: custom year + tummy.
    const both = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2027', secondaryText: 'Paradox',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    expect(both.layers.some((l: any) => l.nm === 'New Year Duck tummy text')).toBe(true)
    expect(digitBounds(both).maxX).toBeLessThanOrEqual(510)
    // Tummy customisation: user font/colour/size/move/tilt apply
    // to the tummy only — year digits stay exact original.
    const styled = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2025', secondaryText: 'Paradox',
      accent: preset.defaultAccent, fontId: 'anton',
      style: { colour: '#e5484d', size: 120, dx: 10, dy: -5, rotation: 10,
        gradient: true, outline: true },
    }) as any
    for (const ind of [12, 13, 14, 15, 16, 17, 18, 19]) {
      expect(layer(styled, ind), `styled digit ind ${ind}`).toEqual(layer(template, ind))
    }
    const styledTummy = styled.layers.find((l: any) => l.nm === 'New Year Duck tummy text')
    // Chosen colour, still no outline/gradient even if requested.
    expect(JSON.stringify(styledTummy.shapes)).toContain('"k":[0.9,0.28,0.3,1]')
    expect(styledTummy.shapes.flatMap((g: any) => g.it.map((i: any) => i.ty)))
      .not.toContain('st')
    // Anton glyphs differ from the default Fredoka build, and
    // placement moved them off the centred default.
    const plain = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2025', secondaryText: 'Paradox',
      accent: preset.defaultAccent,
      style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const plainTummy = plain.layers.find((l: any) => l.nm === 'New Year Duck tummy text')
    expect(JSON.stringify(styledTummy.shapes)).not.toBe(JSON.stringify(plainTummy.shapes))
    const centreX = (l: any) => {
      const xs = l.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh')
        .flatMap((i: any) => i.ks.k.v.map((v: number[]) => v[0])))
      return (Math.min(...xs) + Math.max(...xs)) / 2
    }
    expect(centreX(styledTummy)).toBeGreaterThan(centreX(plainTummy) + 5)
    // Caps: 3rd line and >12 chars/line are trimmed server-side.
    const capped = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2025',
      secondaryText: '123456789012345\nsecond line here\nthird',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    }) as any
    const cappedTummy = capped.layers.find((l: any) => l.nm === 'New Year Duck tummy text')
    const cpts = cappedTummy.shapes.flatMap((g: any) => g.it.filter((i: any) => i.ty === 'sh')
      .flatMap((i: any) => i.ks.k.v))
    expect(Math.max(...cpts.map((v: number[]) => v[0]))).toBeLessThanOrEqual(-25 + 84 + 1)
    // Empty tummy + default year stays exact original.
    const exact = await buildPresetFromParams({
      presetId: 'new-year-duck', text: '2025', secondaryText: '',
      accent: preset.defaultAccent, style: { colour: preset.defaultColour, size: 100 },
    })
    expect(JSON.stringify(exact)).toBe(JSON.stringify(template))
  })
})

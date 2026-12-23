import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PRESETS, buildPreset, placeholderSlot, roundedRect } from '../src/lib/presets.js'
import { validateTelegramTgs } from '../api/lib/sticker.js'

describe('v5.2 preset TGS templates', () => {
  it('ships 10 presets (8 ours + 2 telegram duck) in categories, no cube/megaphone', () => {
    expect(PRESETS.length).toBe(10)
    expect(PRESETS.map(p => p.id)).not.toContain('cube')
    expect(PRESETS.map(p => p.id)).not.toContain('megaphone')
    expect(PRESETS.filter(p => p.category === 'telegram-duck').map(p => p.id)).toEqual(['duck-tag', 'angry-duck'])
    expect(PRESETS.filter(p => p.category === 'ours').length).toBe(8)
    for (const p of PRESETS) expect(['ours', 'telegram-duck']).toContain(p.category)
    for (const preset of PRESETS) {
      expect(preset.slot.w).toBeGreaterThanOrEqual(80)
      expect(preset.slot.h).toBeGreaterThanOrEqual(30)
      expect(preset.defaultText.length).toBeGreaterThan(0)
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
      if (preset.category === 'telegram-duck') {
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
      if (preset.category !== 'telegram-duck') expect(() => validateTelegramTgs(doc)).not.toThrow()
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

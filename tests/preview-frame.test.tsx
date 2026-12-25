import { describe, expect, it } from 'vitest'
import { staticFrame } from '../src/components/Preview.js'
import { PRESETS, buildPreset, placeholderSlot } from '../api/preset.js'

/* v7.1 audit: Duck Tag + Face Card card previews were persistently
   blank, Angry Duck clipped, Jelly sliver. Root cause was one static
   fraction (0.88) for every preset. */
describe('static preview frame', () => {
  it('never seeks past the last frame (1-frame Face Card still)', () => {
    expect(staticFrame(1, 'face-card')).toBe(0)
    expect(staticFrame(1)).toBe(0)
    expect(staticFrame(0)).toBe(0)
  })

  it('duck tag lands in the tag hold, not the exit fade', () => {
    // ip 60 / op 240 => 180 frames; reveal done abs 141, exit 221+.
    const abs = 60 + staticFrame(180, 'duck-tag')
    expect(abs).toBeGreaterThan(141)
    expect(abs).toBeLessThan(215)
  })

  it('angry duck lands while its title layer is alive', () => {
    expect(staticFrame(180, 'angry-duck')).toBeLessThan(130)
    expect(staticFrame(180, 'angry-duck')).toBeGreaterThan(60)
  })

  it('every preset card doc has a valid settled frame', () => {
    expect(PRESETS).toHaveLength(16)
    for (const preset of PRESETS) {
      const doc = preset.id === 'face-card'
        ? buildPreset(preset, [], { accent: preset.defaultAccent })
        : buildPreset(preset, placeholderSlot(preset, preset.defaultColour), { accent: preset.defaultAccent })
      const total = Math.floor(Number(doc.op) - Number(doc.ip))
      const frame = staticFrame(total, preset.id)
      expect(total, preset.id).toBeGreaterThan(0)
      expect(frame, preset.id).toBeGreaterThanOrEqual(0)
      expect(frame, preset.id).toBeLessThan(total)
      // Settled, not entrance/exit edges (except the still).
      if (total > 1) {
        expect(frame / total, preset.id).toBeGreaterThan(0.35)
        expect(frame / total, preset.id).toBeLessThan(0.85)
      }
    }
  })
})

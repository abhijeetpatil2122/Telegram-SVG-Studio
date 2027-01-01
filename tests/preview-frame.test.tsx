import { describe, expect, it } from 'vitest'
import { staticFrame } from '../src/components/Preview.js'
import { readFileSync } from 'node:fs'
import { PRESETS, buildPreset, placeholderSlot, stripCardDoc } from '../api/preset.js'

/* v7.1 audit: Duck Tag + Face Card card previews were persistently
   blank, Angry Duck clipped. Root cause was one static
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
    expect(PRESETS).toHaveLength(25)
    for (const preset of PRESETS) {
      const doc = ['face-card','flag','after-dark','hello-duck','announcement-duck','press-duck','store-duck','developer-saying','bday-duck','flying-duck','mobile-duck','newspaper-duck','operator-duck','nokia-phone','new-year-duck','peach-slap','botty','peach-waistband'].includes(preset.id)
        ? buildPreset(preset, [], { accent: preset.defaultAccent })
        : buildPreset(preset, placeholderSlot(preset, preset.defaultColour), { accent: preset.defaultAccent })
      const total = Math.floor(Number(doc.op) - Number(doc.ip))
      const frame = staticFrame(total, preset.id)
      expect(total, preset.id).toBeGreaterThan(0)
      expect(frame, preset.id).toBeGreaterThanOrEqual(0)
      expect(frame, preset.id).toBeLessThan(total)
      // Settled, not entrance/exit edges (except the still and
      // Hello Duck, whose offset loop windows settle at frame ~2).
      if (preset.id === 'hello-duck') expect(frame).toBeLessThan(5)
      else if (total > 1) {
        expect(frame / total, preset.id).toBeGreaterThan(0.35)
        expect(frame / total, preset.id).toBeLessThan(0.85)
      }
    }
  })
})

/* v7.1.2: Duck Tag card was blank (15/16 rendered, no play chip).
   Root cause was NOT the settled frame: stripCardDoc removed `nm`
   everywhere, including stroke dash entries ({n:'d',nm:'dash',v}).
   lottie-web defineProperty()s dash entries by nm; undefined throws
   during load and the canvas never paints. Headless-verified:
   original 64,945 opaque px, nm-stripped 0, dash-nm-kept 64,945. */
describe('duck tag card doc (v7.1.2 blank preview)', () => {
  const preset = PRESETS.find(p => p.id === 'duck-tag')!
  const cardDoc = stripCardDoc(
    buildPreset(preset, placeholderSlot(preset, preset.defaultColour), { accent: preset.defaultAccent }),
  ) as Record<string, any>

  it('keeps nm on stroke dash entries, strips it elsewhere', () => {
    const dashNames: string[] = []
    let otherNames = 0
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk)
      if (!v || typeof v !== 'object') return
      const rec = v as Record<string, unknown>
      if ((rec.n === 'd' || rec.n === 'g' || rec.n === 'o') && 'v' in rec) dashNames.push(String(rec.nm))
      else if ('nm' in rec) otherNames++
      Object.values(rec).forEach(walk)
    }
    walk(cardDoc)
    expect(dashNames).toEqual(expect.arrayContaining(['dash', 'gap', 'offset']))
    expect(otherNames).toBe(0)
  })

  it('has visible shapes at the settled frame', () => {
    const total = Math.floor(cardDoc.op - cardDoc.ip)
    const abs = cardDoc.ip + staticFrame(total, 'duck-tag')
    const comp = cardDoc.assets.find((a: any) => a.id === 'comp_0')
    const inRange = comp.layers.filter((l: any) => abs >= l.ip && abs < l.op && (l.shapes?.length ?? 0) > 0)
    // Duck body/head/tag layers are alive and carrying shapes.
    expect(inRange.length).toBeGreaterThan(8)
    const shapeCount = inRange.reduce((n: number, l: any) => n + l.shapes.length, 0)
    expect(shapeCount).toBeGreaterThan(8)
    // Placeholder slot layer (ind 3) is fully opaque in the hold.
    const slot = comp.layers.find((l: any) => l.ind === 3)
    const opacityKeys = slot.ks.o.k as Array<{ t: number; s: number[] }>
    const atSettled = [...opacityKeys].reverse().find(k => k.t <= abs)
    expect(atSettled?.s[0]).toBe(100)
    expect(slot.shapes.length).toBeGreaterThan(0)
  })

  it('no play button: tapping the preview plays once (v8.4.3)', () => {
    const preview = readFileSync(new URL('../src/components/Preview.tsx', import.meta.url), 'utf8')
    const card = readFileSync(new URL('../src/components/PresetCard.tsx', import.meta.url), 'utf8')
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    expect(preview).not.toContain('PlayChip')
    expect(preview).not.toContain('showPlayChip')
    expect(css).not.toContain('preview-play-chip')
    // Preview tap plays + stops propagation (never opens the editor);
    // card meta opens the editor; stage tap never falls through.
    expect(preview).toContain('e.stopPropagation(); player.playOnce()')
    expect(preview).toContain('Play ${label} preview once')
    expect(card).toContain("preset-card-stage${concealed ? ' is-blurred' : ''}`} onClick={e => e.stopPropagation()}")
    expect(card).toContain('aria-label={`Open ${preset.name} editor`}')
    // Favourite inside the stage corner, not straddling the card edge.
    expect(css).toMatch(/\.fav-btn \{ top: 20px; right: 20px;/)
  })
})

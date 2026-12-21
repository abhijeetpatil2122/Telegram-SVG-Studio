import { describe, expect, it } from 'vitest'
import { traceGradientArtwork } from '../api/lib/gradient.js'

function orb(size = 256): Buffer {
  const data = Buffer.alloc(size * size * 4)
  const cx = 120, cy = 110, r = 95
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x - cx, y - cy)
    if (d > r) continue
    const t = d / r
    const o = (y * size + x) * 4
    data[o] = Math.round(255 * (1 - t) + 30 * t)
    data[o + 1] = Math.round(180 * (1 - t) + 60 * t)
    data[o + 2] = Math.round(80 * (1 - t) + 220 * t)
    data[o + 3] = 255
  }
  return data
}

describe('gradient fit', () => {
  it('fits a radial orb as one gradient shape', () => {
    const result = traceGradientArtwork(orb(), 256, 256)
    expect(result).not.toBeNull()
    expect(result!.kind).toBe('radial')
    expect(result!.error).toBeLessThan(8)
    expect(result!.svg).toContain('radialGradient')
    expect(result!.svg).toContain('url(#grad)')
  })
  it('rejects flat colour art', () => {
    const data = Buffer.alloc(128 * 128 * 4)
    for (let i = 0; i < 128 * 128; i++) { data[i*4]=40; data[i*4+1]=160; data[i*4+2]=245; data[i*4+3]=255 }
    expect(traceGradientArtwork(data, 128, 128)).toBeNull()
  })
})

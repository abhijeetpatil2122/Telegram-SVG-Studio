import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { traceFlatArtwork } from '../api/lib/contour.js'

function flatIconPng(): { data: Buffer; width: number; height: number } {
  const width = 512
  const height = 512
  const png = new PNG({ width, height })
  // Blue rounded diamond with a transparent four-point star cut out, drawn
  // with 4x supersampling so edges carry realistic anti-aliasing.
  const insideDiamond = (x: number, y: number) => {
    const dx = Math.abs(x - 256) / 212
    const dy = Math.abs(y - 266) / 178
    return dx + dy <= 1
  }
  const insideStar = (x: number, y: number) => {
    const dx = Math.abs(x - 306) / 72
    const dy = Math.abs(y - 232) / 72
    return dx ** 0.55 + dy ** 0.55 <= 1
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let covered = 0
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const px = x + (sx + 0.5) / 4
          const py = y + (sy + 0.5) / 4
          if (insideDiamond(px, py) && !insideStar(px, py)) covered++
        }
      }
      const index = (y * width + x) * 4
      png.data[index] = 47
      png.data[index + 1] = 160
      png.data[index + 2] = 244
      png.data[index + 3] = Math.round((covered / 16) * 255)
    }
  }
  return { data: png.data, width, height }
}

describe('exact contour tracer', () => {
  it('traces a single-colour icon with a cutout as clean geometry', () => {
    const { data, width, height } = flatIconPng()
    const result = traceFlatArtwork(data, width, height, 'auto', true)
    expect(result).not.toBeNull()
    expect(result!.palette).toHaveLength(1)
    expect(result!.coverage).toBeGreaterThan(0.99)
    expect(result!.loops).toBe(2)
    // The old spline/polygon route needed 228 integer vertices for this kind
    // of shape and still looked wavy; exact contours need far fewer.
    expect(result!.vertices).toBeLessThan(110)
    expect(result!.svg).toContain('fill-rule="evenodd"')
    expect(result!.svg).toMatch(/L\d/)
    expect(result!.svg).toMatch(/C\d/)
  })

  it('traces semi-transparent flat fills with fill-opacity', () => {
    const width = 256
    const height = 256
    const png = new PNG({ width, height })
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let covered = 0
        for (let sy = 0; sy < 4; sy++) {
          for (let sx = 0; sx < 4; sx++) {
            const px = x + (sx + 0.5) / 4
            const py = y + (sy + 0.5) / 4
            if (Math.hypot(px - 128, py - 128) <= 92) covered++
          }
        }
        const index = (y * width + x) * 4
        png.data[index] = 80
        png.data[index + 1] = 180
        png.data[index + 2] = 255
        png.data[index + 3] = Math.round((covered / 16) * 140)
      }
    }
    const result = traceFlatArtwork(png.data, width, height, 'auto', true)
    expect(result).not.toBeNull()
    expect(result!.loops).toBe(1)
    expect(result!.svg).toMatch(/fill-opacity="0\.5\d*"/)
  })

  it('declines gradient artwork so VTracer handles it', () => {
    const width = 256
    const height = 256
    const png = new PNG({ width, height })
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4
        png.data[index] = x
        png.data[index + 1] = y
        png.data[index + 2] = 200
        png.data[index + 3] = 255
      }
    }
    expect(traceFlatArtwork(png.data, width, height, 'auto', true)).toBeNull()
  })
})

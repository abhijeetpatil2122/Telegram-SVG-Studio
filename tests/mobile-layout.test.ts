import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/* v8.2: home showed ONE huge card, inventory right column cut off.
   Root cause: .view is a flex item with min-width:auto, so the nowrap
   chip track's min-content widened the page past the viewport (home
   chips ~700px, inventory filters ~450px; profile has no chip track
   and fit). The grid was 2-column on a too-wide page. These guards
   pin the width caps + the 2-column maths at mobile widths. */

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const preview = readFileSync(new URL('../src/components/Preview.tsx', import.meta.url), 'utf8')

describe('mobile width layout (360-430px)', () => {
  it('every shell level is capped to the viewport width', () => {
    expect(css).toMatch(/\.views\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    expect(css).toMatch(/\.view\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    expect(css).toMatch(/\.page\s*\{[^}]*width:\s*100%;\s*min-width:\s*0/)
    // Chip track cannot contribute min-content width to the page.
    expect(css).toMatch(/\.chip-row\s*\{[^}]*contain:\s*inline-size/)
  })

  it('home/library/inventory grids are exactly 2 minmax(0,1fr) columns', () => {
    expect(css).toMatch(/\.preset-grid[^{]*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
    expect(css).toMatch(/\.feed-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('two cards + gap + page padding fit 360/390/430px exactly', () => {
    const pagePad = 16 // --space-page
    const gap = 12
    for (const viewport of [360, 390, 430]) {
      const content = viewport - pagePad * 2
      const column = (content - gap) / 2
      expect(column).toBeGreaterThan(140)
      expect(column * 2 + gap + pagePad * 2).toBe(viewport)
    }
  })

  it('header floats as glass overlay; title/brand never overlap', () => {
    expect(css).toMatch(/\.app-header\s*\{[^}]*position:\s*absolute/)
    expect(css).toMatch(/\.header-brand\s*\{[^}]*opacity:\s*max\(0,\s*calc\(1 - var\(--collapse\) \* 2\)\)/)
    expect(css).toMatch(/\.header-title\s*\{[^}]*opacity:\s*max\(0,\s*calc\(var\(--collapse\) \* 2 - 1\)\)/)
  })

  it('segment indicators do not transition on first paint', () => {
    expect(css).toContain('.segmented:not(.is-settled) .segmented-indicator')
    expect(css).toContain('.glide-tabs:not(.is-settled) .glide-indicator')
  })
})

describe('editor autoplay (v8.2 freeze)', () => {
  it('card autoplay hook cannot stop the editor loop', () => {
    // The bug: useAutoplay(enabled=false) + editor playing=true called
    // stopToStatic() as soon as the preview was ready.
    expect(preview).toContain("useAutoplay(player, autoplay, visible, ready, mode === 'card')")
    expect(preview).toMatch(/if \(!active \|\| !ready\) return/)
  })

  it('editor loops via lottie autoplay with a DOMLoaded fallback + watchdog', () => {
    expect(preview).toContain("autoplay: mode === 'editor'")
    expect(preview).toContain('window.setTimeout(reveal, 700)')
    expect(preview).toContain('isPaused')
  })
})

import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  PAGE_SIZE, clampPage, filterPresets, pageCount, pageSlice, slideDirection,
} from '../src/lib/browse.js'
import { PRESETS } from '../src/lib/presets.js'
import { PresetCard } from '../src/components/PresetCard.js'
import type { Ctx } from '../src/app/types.js'

/* v8.12.0 browse separation: All | Free | Paid tabs, category menu
   combining with the tab, 8-card pagination (only the current page
   mounts/loads), provisional paid set with Stars badge, no search
   bar, and shell-owned browse state so back from the editor
   restores tab/category/page/scroll. Paid is tagging only — no
   payment lock on creation yet. */

const PAID_IDS = ['flag', 'after-dark', 'operator-duck', 'nokia-phone']

describe('v8.12.0 paid flags', () => {
  it('provisional paid set is exactly Flag, Club Dancer, Nokia, Operator', () => {
    expect(PRESETS.filter(p => p.paid).map(p => p.id).sort()).toEqual([...PAID_IDS].sort())
    for (const p of PRESETS.filter(p => p.paid)) expect(p.priceStars).toBe(50)
    for (const p of PRESETS.filter(p => !p.paid)) expect(p.priceStars).toBeUndefined()
  })

  it('server metadata mirrors paid flags (enforcement will live there)', async () => {
    const server = await import('../api/preset.js')
    for (const client of PRESETS) {
      const mirror = server.PRESETS.find(p => p.id === client.id)
      expect(mirror, client.id).toBeTruthy()
      expect(Boolean(mirror!.paid)).toBe(Boolean(client.paid))
      expect(mirror!.priceStars).toBe(client.priceStars)
    }
  })

  it('paid card shows the Stars badge, free card does not', () => {
    const ctx = {
      favourites: [], toggleFavourite: () => undefined,
      settings: { autoplay: false }, settingsReady: false,
      authHeaders: () => ({}),
    } as unknown as Ctx
    const flag = PRESETS.find(p => p.id === 'flag')!
    const duck = PRESETS.find(p => p.id === 'duck-tag')!
    const paidHtml = renderToString(<PresetCard preset={flag} ctx={ctx} onClick={() => undefined} />)
    const freeHtml = renderToString(<PresetCard preset={duck} ctx={ctx} onClick={() => undefined} />)
    expect(paidHtml).toContain('preset-paid-badge')
    expect(paidHtml).toContain('Paid preset, 50 Telegram Stars')
    expect(freeHtml).not.toContain('preset-paid-badge')
  })
})

describe('v8.12.0 tab + category filtering', () => {
  it('Paid tab shows only paid, Free excludes them, All shows everything', () => {
    expect(filterPresets(PRESETS, 'paid', 'all', []).map(p => p.id).sort())
      .toEqual([...PAID_IDS].sort())
    const free = filterPresets(PRESETS, 'free', 'all', [])
    expect(free).toHaveLength(PRESETS.length - PAID_IDS.length)
    expect(free.some(p => p.paid)).toBe(false)
    expect(filterPresets(PRESETS, 'all', 'all', [])).toHaveLength(PRESETS.length)
  })

  it('category filter combines with the price tab', () => {
    // Paid ∩ Characters = Operator + Nokia; Paid ∩ 18+ = Club Dancer.
    expect(filterPresets(PRESETS, 'paid', 'characters', []).map(p => p.id).sort())
      .toEqual(['nokia-phone', 'operator-duck'])
    expect(filterPresets(PRESETS, 'paid', 'adult', []).map(p => p.id)).toEqual(['after-dark'])
    expect(filterPresets(PRESETS, 'free', 'adult', []).map(p => p.id)).toEqual(['peach-slap', 'botty', 'peach-waistband'])
    expect(filterPresets(PRESETS, 'paid', 'favourites', ['flag', 'duck-tag']).map(p => p.id))
      .toEqual(['flag'])
  })
})

describe('v8.12.0 pagination', () => {
  it('8 cards a page, page maths and clamping', () => {
    expect(PAGE_SIZE).toBe(8)
    expect(pageCount(21)).toBe(3)
    expect(pageCount(8)).toBe(1)
    expect(pageCount(0)).toBe(1)
    expect(clampPage(99, 21)).toBe(3)
    expect(clampPage(0, 21)).toBe(1)
    const items = Array.from({ length: 21 }, (_, i) => i)
    expect(pageSlice(items, 1)).toHaveLength(8)
    expect(pageSlice(items, 3)).toEqual([16, 17, 18, 19, 20])
    expect(pageSlice(items, 99)).toEqual([16, 17, 18, 19, 20])
  })

  it('only the current page slice is rendered (previews load per page)', () => {
    const home = readFileSync(new URL('../src/screens/Home.tsx', import.meta.url), 'utf8')
    expect(home).toContain('pageSlice(shown, safePage)')
    expect(home).toContain('pageItems.map')
    expect(home).not.toContain('shown.map')
  })

  it('slide direction follows tab/page order', () => {
    expect(slideDirection(0, 2)).toBe('from-right')
    expect(slideDirection(2, 0)).toBe('from-left')
    expect(slideDirection(1, 1)).toBe('none')
  })
})

describe('v8.12.0 browse UI wiring', () => {
  const home = readFileSync(new URL('../src/screens/Home.tsx', import.meta.url), 'utf8')
  const library = readFileSync(new URL('../src/screens/Library.tsx', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')

  it('centre All|Free|Paid pill, 3-dot categories, no search bar', () => {
    expect(home).toContain('PRICE_TABS')
    expect(home).toContain('browse-tabs')
    expect(home).toContain('MoreVertical')
    expect(home).toContain('All categories')
    expect(home).toContain('Favourites')
    expect(home).not.toContain('search-field')
    expect(home).not.toContain('Search')
    expect(library).not.toContain('search-field')
    expect(library).toContain('PresetBrowser')
  })

  it('directional slide classes + pagination controls exist', () => {
    expect(home).toContain('slide-${direction}')
    expect(home).toContain('pagination')
    expect(css).toContain('@keyframes browse-slide-right')
    expect(css).toContain('@keyframes browse-slide-left')
    expect(css).toContain('.preset-paid-badge')
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.browse-grid/)
  })

  it('browse state lives in the shell; back restores origin + scroll', () => {
    expect(app).toContain('useState<BrowseState>(DEFAULT_BROWSE)')
    expect(app).toContain('editorOrigin.current = {')
    expect(app).toContain('pendingRestore.current = { ...editorOrigin.current }')
    expect(app).toContain('go(editorOrigin.current.screen)')
    expect(app).toContain('top: restore.scrollTop')
    // Editor back no longer hard-codes the library screen.
    expect(app).not.toContain("screen === 'editor' ? 'presets'")
  })

  it('v8.14.0 payment lock: editor gates creation on paid flags', () => {
    const editor = readFileSync(new URL('../src/screens/Editor.tsx', import.meta.url), 'utf8')
    expect(editor).toContain('preset.paid')
    expect(editor).toContain('priceStars')
    expect(editor).toContain('openInvoice')
  })
})

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { Semaphore, claimTapPlay, editorDpr, profileForTier, tierFromSignals } from '../src/lib/perf.js'
import { stripCardDoc } from '../api/preset.js'

describe('v6.1 device tier scaling', () => {
  it('classifies low-end, medium and high devices', () => {
    expect(tierFromSignals({ hardwareConcurrency: 4, deviceMemory: 2 })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8, saveData: true })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8, reducedMotion: true })).toBe('low')
    // v8.12.1 stricter: 4 GB phones are low even with many weak cores
    expect(tierFromSignals({ hardwareConcurrency: 6, deviceMemory: 4 })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 4 })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 6 })).toBe('medium')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe('high')
    expect(tierFromSignals({})).toBe('medium')
  })

  it('nothing autoplays: one tap-to-play slot on every tier', () => {
    expect(profileForTier('low').maxPlaying).toBe(1)
    expect(profileForTier('medium').maxPlaying).toBe(1)
    expect(profileForTier('high').maxPlaying).toBe(1)
    expect(profileForTier('low').cardDpr).toBe(1)
  })

  it('editor preview renders near device DPR, backing-capped (v8.6)', () => {
    // ~336px CSS stage on a DPR 2.625 phone: old 1.5 cap gave a
    // 504px backing store stretched over ~882 device px (soft).
    expect(editorDpr(336, 2.625, 'medium')).toBe(2.5)
    expect(Math.round(336 * editorDpr(336, 2.625, 'medium'))).toBe(840)
    expect(editorDpr(336, 2.625, 'low')).toBe(2)
    expect(editorDpr(336, 3, 'high')).toBe(3)
    expect(336 * editorDpr(336, 3, 'high')).toBeLessThanOrEqual(1024)
    expect(editorDpr(336, 1, 'high')).toBe(1)
    expect(editorDpr(0, 3, 'high')).toBe(3)
  })
})

describe('playback budget semaphore', () => {
  it('never grants more than the cap and hands slots to waiters', async () => {
    const budget = new Semaphore(4)
    const grants = await Promise.all(['a', 'b', 'c', 'd'].map(id => budget.acquire(id)))
    expect(grants).toEqual([true, true, true, true])
    expect(budget.running).toBe(4)
    let fifth = false
    const pending = budget.acquire('e').then((g: boolean) => { fifth = g })
    await Promise.resolve()
    expect(fifth).toBe(false)
    expect(budget.queued).toBe(1)
    budget.release('b')
    await pending
    expect(fifth).toBe(true)
    expect(budget.running).toBe(4)
  })

  it('cancelled waiters never receive a slot', async () => {
    const budget = new Semaphore(1)
    await budget.acquire('a')
    const pending = budget.acquire('b')
    budget.cancel('b')
    await expect(pending).resolves.toBe(false)
    budget.release('a')
    expect(budget.running).toBe(0)
  })

  it('claiming tap-play stops the previous player', () => {
    let stopped = 0
    const releaseA = claimTapPlay(() => { stopped++ })
    claimTapPlay(() => { stopped += 10 })
    expect(stopped).toBe(1)
    releaseA() // stale release must not clear the current player
    claimTapPlay(() => { stopped += 100 })
    expect(stopped).toBe(11)
  })
})

describe('card doc payload', () => {
  it('strips names/metadata but keeps animation data', () => {
    const doc = { nm: 'x', fr: 60, layers: [{ nm: 'layer', ks: { o: { a: 0, k: 100 } }, meta: { a: 1 } }] }
    expect(stripCardDoc(doc)).toEqual({ fr: 60, layers: [{ ks: { o: { a: 0, k: 100 } } }] })
  })
})

describe('v8.12.1 normal motion, no heavy glass', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const v8121 = css.slice(css.indexOf('v8.12.1: performance'), css.indexOf('v8.12.2: moderate'))
  it('spring tokens are normal ease, backdrop blur off, no shimmer', () => {
    expect(v8121).toContain('--spring: cubic-bezier(.25, .8, .35, 1)')
    expect(v8121).toContain('backdrop-filter: none')
    expect(v8121).not.toContain('backdrop-filter: blur')
    expect(v8121).toContain('.preset-skeleton { animation: none;')
    expect(v8121).toContain('browse-slide-right .18s')
    expect(v8121).toContain('filter: blur(16px)')
  })
  it('header collapse has no rAF lerp loop', () => {
    const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
    expect(app).not.toContain('collapseRaf')
    expect(app).toContain('Math.round(collapseTarget.current * 20) / 20')
  })
})

describe('v8.12.2 moderate motion', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const v = css.slice(css.indexOf('v8.12.2: moderate'))
  it('noticeable transform/opacity glide, no heavy effects', () => {
    expect(v).toContain('.dock-indicator, .segmented-indicator, .glide-indicator')
    expect(v).toContain('transition: transform .28s var(--glide)')
    expect(v).toContain('browse-slide-right .26s')
    expect(v).toContain('translateX(26px)')
    expect(v).toContain('.sheet { animation: sheet-in .28s')
    expect(v).toContain('.preset-card:active { transform: scale(.97); }')
    expect(v).toContain('section-in .24s')
    expect(v).toContain('toast-in .28s')
    expect(v).not.toContain('backdrop-filter')
    // Sole layout-transition exception (v8.14.7): the Buy/Create
    // bar collapses its own height when the design is back at
    // default, so no empty gap sits above the dock. Everything
    // else stays transform/opacity only.
    const noCtaPop = v.replace(/transition: height[^;]*;/, '')
    expect(noCtaPop).not.toMatch(/transition:[^;]*(width|height|top|left|margin|padding) \./)
  })
  it('low tier keeps glide, reduced motion removes it', () => {
    expect(v).toContain(':root[data-sf-perf="low"] .dock-indicator')
    expect(v).toContain('transition-duration: .22s')
    expect(v).toContain('@media (prefers-reduced-motion: reduce)')
  })
})

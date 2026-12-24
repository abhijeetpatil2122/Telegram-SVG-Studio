import { describe, expect, it } from 'vitest'
import { Semaphore, profileForTier, tierFromSignals } from '../src/lib/perf.js'
import { stripCardDoc } from '../api/preset.js'

describe('v6.0 device tier scaling', () => {
  it('classifies low-end, medium and high devices', () => {
    expect(tierFromSignals({ hardwareConcurrency: 4, deviceMemory: 2 })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8, saveData: true })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8, reducedMotion: true })).toBe('low')
    expect(tierFromSignals({ hardwareConcurrency: 6, deviceMemory: 4 })).toBe('medium')
    expect(tierFromSignals({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe('high')
    expect(tierFromSignals({})).toBe('medium')
  })

  it('caps concurrent card playback per tier', () => {
    expect(profileForTier('low').maxPlaying).toBe(0)
    expect(profileForTier('medium').maxPlaying).toBe(4)
    expect(profileForTier('high').maxPlaying).toBe(6)
    expect(profileForTier('low').cardDpr).toBe(1)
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

  it('low-end tap-to-play raises a zero budget to one', async () => {
    const budget = new Semaphore(0)
    let granted = false
    const pending = budget.acquire('tap').then((g: boolean) => { granted = g })
    await Promise.resolve()
    expect(granted).toBe(false)
    budget.setLimit(1)
    await pending
    expect(granted).toBe(true)
  })
})

describe('card doc payload', () => {
  it('strips names/metadata but keeps animation data', () => {
    const doc = { nm: 'x', fr: 60, layers: [{ nm: 'layer', ks: { o: { a: 0, k: 100 } }, meta: { a: 1 } }] }
    expect(stripCardDoc(doc)).toEqual({ fr: 60, layers: [{ ks: { o: { a: 0, k: 100 } } }] })
  })
})

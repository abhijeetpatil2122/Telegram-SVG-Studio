/* Performance scaling for low-end devices.
   The home grid used to fetch + autoplay every preset Lottie at once
   (16 SVG animations + a 396 KB TGS player for the hero), which froze
   low-end phones. Now: device tier decides how many animations may run
   concurrently, docs fetch lazily near the viewport through a small
   queue, and card previews render a static canvas frame until granted
   a playback slot. */

export type DeviceTier = 'low' | 'medium' | 'high'

export type PerfProfile = {
  tier: DeviceTier
  /** Max tap-to-play animations at once (always 1). */
  maxPlaying: number
  /** Max autoplaying card animations when the user enables autoplay
      in settings (default off). Visible cards only, budget-enforced. */
  autoplayMax: number
  /** Max concurrent card-doc fetches. */
  maxFetches: number
  /** Max concurrent Lottie instantiations (parse + first frame). */
  maxBuilds: number
  /** Canvas backing-store scale cap for card previews. */
  cardDpr: number
}

export function profileForTier(tier: DeviceTier): PerfProfile {
  if (tier === 'low') return { tier, maxPlaying: 1, autoplayMax: 1, maxFetches: 2, maxBuilds: 1, cardDpr: 1 }
  if (tier === 'high') return { tier, maxPlaying: 1, autoplayMax: 4, maxFetches: 4, maxBuilds: 2, cardDpr: 1.5 }
  return { tier, maxPlaying: 1, autoplayMax: 2, maxFetches: 3, maxBuilds: 1, cardDpr: 1.25 }
}

/* Editor preview resolution (v8.6): the single looping editor
   canvas was capped at DPR 1.5, so on a DPR ~2.6 phone the ~336px
   CSS stage got a ~504px backing store stretched over ~874 device
   px — visibly soft vs the exported TGS. Editor now renders at
   (near) device DPR, tier-capped and backing-store-capped so a
   low-end phone still rasterises one bounded canvas; card previews
   keep their light cardDpr. */
export function editorDpr(cssWidth: number, deviceDpr: number, tier: DeviceTier): number {
  const tierCap = tier === 'low' ? 2 : tier === 'high' ? 3 : 2.5
  const backingCap = cssWidth > 0 ? 1024 / cssWidth : tierCap
  return Math.max(1, Math.min(deviceDpr || 1, tierCap, backingCap))
}

export type DeviceSignals = {
  hardwareConcurrency?: number
  deviceMemory?: number
  saveData?: boolean
  reducedMotion?: boolean
}

export function tierFromSignals(s: DeviceSignals): DeviceTier {
  if (s.reducedMotion || s.saveData) return 'low'
  const cores = s.hardwareConcurrency ?? 8
  const mem = s.deviceMemory ?? 6
  // v8.12.1 stricter: 4 GB phones (the common low-end Android
  // in Telegram's WebView, often 8 weak cores) were 'medium' and
  // got full glass/spring motion — the lag the user reported.
  if (cores <= 6 || mem <= 4) return 'low'
  if (cores >= 8 && mem >= 8) return 'high'
  return 'medium'
}

let cached: PerfProfile | null = null
export function perfProfile(): PerfProfile {
  if (cached) return cached
  const nav = typeof navigator !== 'undefined'
    ? navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
    : undefined
  const reduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
  cached = profileForTier(tierFromSignals({
    hardwareConcurrency: nav?.hardwareConcurrency,
    deviceMemory: nav?.deviceMemory,
    saveData: nav?.connection?.saveData,
    reducedMotion: reduced,
  }))
  if (typeof document !== 'undefined') document.documentElement.dataset.sfPerf = cached.tier
  return cached
}

/** FIFO semaphore with cancellable waiters. Used for fetches, Lottie
    builds and the concurrent-playback budget. */
export class Semaphore {
  private active = new Set<string>()
  private waiters: Array<{ id: string; grant: () => void; deny: () => void }> = []
  constructor(private limit: number) {}

  get running(): number { return this.active.size }
  get queued(): number { return this.waiters.length }
  has(id: string): boolean { return this.active.has(id) }

  /** Resolves true when a slot is granted, false if cancelled first. */
  acquire(id: string, signal?: { cancelled: boolean }): Promise<boolean> {
    if (this.active.has(id)) return Promise.resolve(true)
    if (this.limit > 0 && this.active.size < this.limit && !this.waiters.length) {
      this.active.add(id)
      return Promise.resolve(true)
    }
    return new Promise(resolve => {
      this.waiters.push({
        id,
        grant: () => resolve(!(signal?.cancelled)),
        deny: () => resolve(false),
      })
    })
  }

  cancel(id: string): void {
    const denied = this.waiters.filter(w => w.id === id)
    this.waiters = this.waiters.filter(w => w.id !== id)
    denied.forEach(w => w.deny())
    this.release(id)
  }

  release(id: string): void {
    if (!this.active.delete(id)) return
    while (this.limit > 0 && this.active.size < this.limit && this.waiters.length) {
      const next = this.waiters.shift()!
      this.active.add(next.id)
      next.grant()
    }
  }

  /** Raise/lower the limit (e.g. tap-to-play on low-end grants 1). */
  setLimit(limit: number): void {
    this.limit = limit
    while (this.limit > 0 && this.active.size < this.limit && this.waiters.length) {
      const next = this.waiters.shift()!
      this.active.add(next.id)
      next.grant()
    }
  }
}

const profile = typeof window !== 'undefined' ? perfProfile() : profileForTier('medium')
export const fetchQueue = new Semaphore(profile.maxFetches)
export const buildQueue = new Semaphore(profile.maxBuilds)
/** Concurrent card playback. Low-end starts at 0; a tap raises it to 1. */
export const playBudget = new Semaphore(1)
/** v6.1: nothing autoplays outside the editor. A tap/hover claims the
    single playback slot, plays once, and stops back to a static frame;
    claiming stops whoever was playing before. */
let tapStop: (() => void) | null = null
export function claimTapPlay(stop: () => void): () => void {
  tapStop?.()
  tapStop = stop
  return () => { if (tapStop === stop) tapStop = null }
}
export function stopTapPlay(): void { tapStop?.(); tapStop = null }
/** Autoplay (settings opt-in) budget: visible cards only. */
export const autoplayBudget = new Semaphore(profile.autoplayMax)

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AnimationItem } from 'lottie-web'
import { autoplayBudget, buildQueue, claimTapPlay, editorDpr, perfProfile } from '../lib/perf'

/* Animation previews, load-scaled for low-end devices.
 *
 * Player choice (v6.1 research, kept): Telegram's rlottie/tlottie are
 * native C++ renderers with no maintained official web build; the
 * modern web option (@lottiefiles/dotlottie-web, ThorVG WASM) downloads
 * ~500 KB compressed WASM before first frame vs lottie-web's ~77 KB
 * gzip JS. On a low-end phone that download+compile is the heavier
 * path, so we keep lottie-web's canvas renderer, lazy-loaded, and
 * simply never autoplay outside the editor.
 *
 * Card mode (home/library/inventory/result): static representative
 * frame on every tier. Tap the preview itself (or hover) to play
 * ONCE, then back to static — no play button (v8.4.3). One global
 * playback slot. Instantiation is queued so
 * a grid never parses many animations in one frame; destroyed on
 * unmount. Autoplay is a settings opt-in (default off), budget-capped.
 *
 * Editor mode: the single looping animation; pauses when the tab is
 * hidden or `paused` (colour sheet open). */

let lottiePromise: Promise<typeof import('lottie-web')> | null = null
export function loadLottie() {
  lottiePromise ??= import('lottie-web')
  return lottiePromise
}

let previewSeq = 0
/* Settled static frame per preset (fraction of totalFrames).
   A single 0.88 fraction broke three ways in the v7.1 audit:
   - Face Card is a 1-frame still: round(1*0.88)=1 seeks past its
     only frame (op=1) and renders blank.
   - Duck Tag (ip 60, op 240): 0.88 = abs frame 218, inside the
     tag's exit fade (221-224) — scene nearly gone, blank card.
   - Angry Duck: 0.88 is past its title layer's out-point, leaving
     only clipped placeholder bars.
   Fractions below sit after each entrance/reveal and before any
   exit: presets settle by ~0.4 and exit from ~0.87. */
const STATIC_FRACTIONS: Record<string, number> = {
  'duck-tag': 0.62, // abs ~172: tag reveal (132-141) done, hold to 220
  'angry-duck': 0.55, // title layer alive, duck settled
  'pepe-banner': 0.5,
  'verified-badge': 0.75, // coin-flip ends ~67/120
  'gift-notebook': 0.65, // pen line done at 88/180
  'flex-button': 0.6,
  'face-card': 0,
  flag: 0.5, // 180f wave loop, settled mid-wave
  'after-dark': 0.5,
  'hello-duck': 0.01, // offset windows: frame ~2 = comp ~158, hello fully shown
  'announcement-duck': 0.36, // frame 54: megaphone swung to the face, eyes open
  'press-duck': 0.5, // mid press-conference, backdrop settled
  'store-duck': 0.75, // offset windows: frame 195 = comp 135, sign popped, shop open
  'developer-saying': 0.5, // frame ~91: part 1 fully shown, before shrink-out
  'bday-duck': 0.5,
  'flying-duck': 0.5,
  'mobile-duck': 0.5, // laptop device window
  'newspaper-duck': 0.5,
  'operator-duck': 0.5, // Coming Soon board shown
  'nokia-phone': 0.5, // dither plane mid-morph
}
const DEFAULT_STATIC_FRACTION = 0.7
/** Frame index for a static preview: never past the last frame. */
export function staticFrame(totalFrames: number, presetId?: string): number {
  const total = Math.max(1, Math.floor(totalFrames) || 1)
  const fraction = presetId ? (STATIC_FRACTIONS[presetId] ?? DEFAULT_STATIC_FRACTION) : DEFAULT_STATIC_FRACTION
  return Math.min(total - 1, Math.max(0, Math.floor(total * fraction)))
}

type PlayerState = {
  item: AnimationItem | null
  release: (() => void) | null
  playing: boolean
  setPlaying: (playing: boolean) => void
}

function usePlayer(presetId?: string, onPlayEnd?: () => void): PlayerState & { stopToStatic: () => void; playOnce: () => void } {
  const itemRef = useRef<AnimationItem | null>(null)
  const releaseRef = useRef<(() => void) | null>(null)
  const [playing, setPlayingState] = useState(false)
  const playingRef = useRef(false)
  const setPlaying = (next: boolean) => { playingRef.current = next; setPlayingState(next) }
  const onPlayEndRef = useRef(onPlayEnd)
  onPlayEndRef.current = onPlayEnd
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stopToStatic = () => {
    if (stopTimer.current) { clearTimeout(stopTimer.current); stopTimer.current = null }
    const item = itemRef.current
    if (item) item.goToAndStop(staticFrame(item.totalFrames, presetId), true)
    const wasPlaying = playingRef.current
    setPlaying(false)
    releaseRef.current?.()
    releaseRef.current = null
    // Tap-play finished/stopped (complete, safety timer, another
    // card claimed the slot, tab hidden): let the card react —
    // 18+ cards re-blur here (v8.7.0).
    if (wasPlaying) onPlayEndRef.current?.()
  }
  const playOnce = () => {
    const item = itemRef.current
    if (!item || playing) return
    releaseRef.current = claimTapPlay(stopToStatic)
    item.loop = false
    item.goToAndPlay(0, true)
    setPlaying(true)
    // Safety: if 'complete' never fires (render throw, hidden tab),
    // still return to the static frame.
    const ms = Math.min(6000, Math.max(600, (item.totalFrames / (item.frameRate || 60)) * 1000 + 400))
    stopTimer.current = setTimeout(stopToStatic, ms)
  }
  return {
    get item() { return itemRef.current },
    set item(next) { itemRef.current = next },
    get release() { return releaseRef.current },
    set release(next) { releaseRef.current = next },
    playing, setPlaying, stopToStatic, playOnce,
  } as PlayerState & { stopToStatic: () => void; playOnce: () => void }
}

function useVisibility(ref: React.RefObject<HTMLElement | null>, rootMargin: string, once = false) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => {
      const hit = entries.some(e => e.isIntersecting)
      if (once && hit) { setVisible(true); observer.disconnect() }
      else if (!once) setVisible(hit)
    }, { rootMargin })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, rootMargin, once])
  return visible
}

function useAutoplay(player: ReturnType<typeof usePlayer>, enabled: boolean, visible: boolean, ready: boolean, active = true) {
  const id = useRef(`autoplay-${++previewSeq}`)
  useEffect(() => {
    // Editor mode must never enter here: enabled=false + playing=true
    // used to stopToStatic() the editor loop the moment it was ready
    // (the "TGS not playing in editor" bug).
    if (!active || !ready) return
    const item = player.item
    if (!item) return
    if (!enabled || !visible || document.hidden) {
      autoplayBudget.cancel(id.current)
      if (player.playing) player.stopToStatic()
      return
    }
    const state = { cancelled: false }
    void autoplayBudget.acquire(id.current, state).then(granted => {
      if (!granted || state.cancelled || !player.item) return
      player.item.loop = true
      player.item.play()
      player.setPlaying(true)
    })
    return () => { state.cancelled = true; autoplayBudget.cancel(id.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, visible, ready, active])
}

export function PresetPreview({ document: doc, label, presetId, mode = 'card', paused = false, autoplay = false, concealed = false, onReveal, onTapOpen, onPlayEnd }: {
  document: Record<string, unknown>
  label: string
  presetId?: string
  mode?: 'card' | 'editor'
  paused?: boolean
  autoplay?: boolean
  /** 18+ blur still on: first tap reveals (onReveal) + plays once;
      hover never reveals. */
  concealed?: boolean
  onReveal?: () => void
  /** Revealed 18+ card: preview tap opens the editor instead of
      replaying (second-tap rule). */
  onTapOpen?: () => void
  /** Card tap-play ended: 18+ cards re-blur when this fires. */
  onPlayEnd?: () => void
}) {
  const mount = useRef<HTMLDivElement>(null)
  const player = usePlayer(presetId, onPlayEnd)
  const [ready, setReady] = useState(false)
  const visible = useVisibility(mount, '40px')
  const profile = perfProfile()
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    const host = mount.current
    if (!host) return
    const id = `preview-${++previewSeq}`
    const state = { cancelled: false }
    const onVisibility = () => {
      if (mode === 'editor') {
        if (document.hidden) { player.item?.pause(); player.setPlaying(false) }
        else if (!pausedRef.current && player.item) { player.item.loop = true; player.item.play(); player.setPlaying(true) }
      } else if (document.hidden) player.stopToStatic()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void (async () => {
      if (mode === 'card') {
        const built = await buildQueue.acquire(id, state)
        if (state.cancelled || !built) return
      }
      try {
        const { default: lottie } = await loadLottie()
        if (state.cancelled) return
        const item = lottie.loadAnimation({
          container: host,
          renderer: 'canvas',
          loop: mode === 'editor',
          autoplay: mode === 'editor',
          animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
          rendererSettings: {
            // @ts-expect-error lottie-web supports dpr at runtime; types omit it
            dpr: mode === 'card' ? profile.cardDpr : editorDpr(host.clientWidth, window.devicePixelRatio || 1, profile.tier),
            clearCanvas: true,
            preserveAspectRatio: 'xMidYMid meet',
          },
        })
        player.item = item
        // Skeleton stays until the settled frame is actually painted:
        // seek on DOMLoaded (canvas sized), then reveal next rAF.
        // Card: seek to settled frame. Editor: loop from frame 0 —
        // the old shared reveal() seeked to the static frame on
        // DOMLoaded, stopping the editor animation before it played.
        let revealed = false
        const reveal = () => {
          if (state.cancelled || revealed) return
          revealed = true
          if (mode === 'editor') {
            item.loop = true
            if (!document.hidden && !pausedRef.current) { item.goToAndPlay(0, true); player.setPlaying(true) }
            else item.goToAndStop(0, true)
          } else {
            item.goToAndStop(staticFrame(item.totalFrames, presetId), true)
          }
          requestAnimationFrame(() => { if (!state.cancelled) setReady(true) })
        }
        if ((item as unknown as { isLoaded?: boolean }).isLoaded) reveal()
        else {
          item.addEventListener('DOMLoaded', reveal)
          // Fallback: never leave the editor frozen if DOMLoaded is missed.
          window.setTimeout(reveal, 700)
        }
        if (mode === 'card') item.addEventListener('complete', player.stopToStatic)
      } catch {
        if (!state.cancelled) { host.textContent = label; setReady(true) }
      } finally {
        if (mode === 'card') buildQueue.release(id)
      }
    })()
    return () => {
      state.cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      if (mode === 'card') buildQueue.cancel(id)
      player.release?.()
      try { player.item?.destroy() } catch { /* already gone */ }
      player.item = null
      host.replaceChildren()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, label, mode])

  useAutoplay(player, autoplay, visible, ready, mode === 'card')

  useEffect(() => {
    if (mode !== 'editor') return
    const item = player.item
    if (!item) return
    if (paused || document.hidden) { item.pause(); player.setPlaying(false) }
    else { item.loop = true; item.play(); player.setPlaying(true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, mode, ready])

  // Watchdog: if anything paused the editor loop (sheet ref stuck,
  // visibility race, rebuild), resume it while the editor is open.
  useEffect(() => {
    if (mode !== 'editor' || !ready) return
    const timer = window.setInterval(() => {
      const item = player.item
      if (!item || pausedRef.current || document.hidden) return
      if ((item as unknown as { isPaused?: boolean }).isPaused) {
        item.loop = true; item.play(); player.setPlaying(true)
      }
    }, 900)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ready])

  // Card mode: tapping the preview plays it once (and never opens
  // the editor — the card's name/meta area does that). Editor mode:
  // the preview loops on its own, no tap action.
  // 18+ blurred cards: first tap lifts the blur AND plays once;
  // when playback stops the card re-blurs (onPlayEnd), and a tap
  // while still revealed opens the editor.
  const handleTap = (e: React.MouseEvent | React.KeyboardEvent) => {
    if (concealed) { onReveal?.(); e.stopPropagation(); player.playOnce() }
    else if (onTapOpen) { e.stopPropagation(); onTapOpen() }
    else { e.stopPropagation(); player.playOnce() }
  }
  const tapProps = mode === 'card' ? {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': concealed
      ? `Reveal 18+ preview of ${label} and play it once`
      : onTapOpen ? `Open ${label} editor` : `Play ${label} preview once`,
    title: concealed ? 'Tap to reveal' : onTapOpen ? 'Tap to open' : 'Tap to play',
    onClick: handleTap,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleTap(e) }
    },
  } : {}
  return (
    <div className="preset-preview-wrap" onMouseEnter={mode === 'card' && !concealed && !onTapOpen ? player.playOnce : undefined} {...tapProps}>
      <div ref={mount} className="preset-preview" role="img" aria-label={`${label} preview`} />
      {!ready && <span className="preset-skeleton preview-skeleton-overlay" aria-hidden="true" />}
    </div>
  )
}

/** TGS preview (result card / inventory) on the same lazy canvas
    player. Static frame by default; tap to play once. The document is
    only fetched/decoded when the preview nears the viewport. */
export function TgsPreview({ src, autoplay = false }: { src: string; autoplay?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const mount = useRef<HTMLDivElement>(null)
  const player = usePlayer()
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const near = useVisibility(wrap, '160px', true)
  const visible = useVisibility(wrap, '40px')

  useAutoplay(player, autoplay, visible, ready)

  useEffect(() => {
    const host = mount.current
    if (!host || !near || !src) return
    let alive = true
    const onVisibility = () => { if (document.hidden) player.stopToStatic() }
    document.addEventListener('visibilitychange', onVisibility)
    void (async () => {
      try {
        const [{ default: lottie }, response] = await Promise.all([loadLottie(), fetch(src)])
        const bytes = await response.arrayBuffer()
        let text: string
        try {
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
          text = await new Response(stream).text()
        } catch {
          text = new TextDecoder().decode(bytes) // already plain JSON
        }
        if (!alive) return
        const item = lottie.loadAnimation({
          container: host,
          renderer: 'canvas',
          loop: false,
          autoplay: false,
          animationData: JSON.parse(text) as Record<string, unknown>,
          rendererSettings: {
            // @ts-expect-error lottie-web supports dpr at runtime; types omit it
            dpr: perfProfile().cardDpr,
            clearCanvas: true,
            preserveAspectRatio: 'xMidYMid meet',
          },
        })
        player.item = item
        item.addEventListener('complete', player.stopToStatic)
        item.goToAndStop(staticFrame(item.totalFrames), true)
        if (alive) requestAnimationFrame(() => { if (alive) setReady(true) })
      } catch {
        if (alive) setError('The TGS preview could not be rendered.')
      }
    })()
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisibility)
      player.release?.()
      try { player.item?.destroy() } catch { /* gone */ }
      player.item = null
      host.replaceChildren()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, near])

  return (
    <div className="tgs-preview-wrap" ref={wrap} onMouseEnter={player.playOnce}
      role="button" tabIndex={0} aria-label="Play animation once" title="Tap to play"
      onClick={e => { e.stopPropagation(); player.playOnce() }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); player.playOnce() } }}>
      <div className="preset-preview" ref={mount} />
      {near && !ready && !error && <span className="preset-skeleton preview-skeleton-overlay" aria-hidden="true" />}
      {error && <div className="preview-warning">{error}</div>}
    </div>
  )
}


/* Header brand animation: the app's own hero TGS, restored to the
   heading (it was replaced by a static icon in the v6 perf pass).
   One tiny canvas, mounted once in the shell header so scroll and
   title changes never remount/restart it — the collapse transition
   only transforms/fades its wrapper via CSS. The decoded document is
   cached module-wide; lottie-web stays lazy. Low-end / reduced-motion
   devices get a static settled frame; playback pauses only when
   the tab is hidden (the mark stays beside the name in the pill). */
let heroDocPromise: Promise<Record<string, unknown>> | null = null
function loadHeroDoc(): Promise<Record<string, unknown>> {
  heroDocPromise ??= (async () => {
    const response = await fetch('/assets/hero-animation.tgs')
    if (!response.ok) throw new Error('hero tgs missing')
    const bytes = await response.arrayBuffer()
    let text: string
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      text = await new Response(stream).text()
    } catch {
      text = new TextDecoder().decode(bytes) // already plain JSON
    }
    return JSON.parse(text) as Record<string, unknown>
  })()
  return heroDocPromise
}

export function HeaderTgsMark({ fallback, active = true }: { fallback: ReactNode; active?: boolean }) {
  const mount = useRef<HTMLSpanElement>(null)
  const [ready, setReady] = useState(false)
  const itemRef = useRef<AnimationItem | null>(null)
  const activeRef = useRef(active)
  activeRef.current = active
  // v8.12.1: the mark slot is 0x0 on subpages, but the loop kept
  // rasterising invisibly. Pause whenever not on a main tab.
  useEffect(() => {
    const item = itemRef.current
    if (!item || perfProfile().tier === 'low') return
    if (active && !document.hidden) item.play()
    else item.pause()
  }, [active, ready])
  useEffect(() => {
    const host = mount.current
    if (!host) return
    let alive = true
    let item: AnimationItem | null = null
    const profile = perfProfile()
    const still = profile.tier === 'low'
    const syncPlayback = () => {
      if (!item || still) return
      // The mark lives in the expanded main-tab brand; its slot
      // shrinks away on collapse/subpages. Only a hidden tab pauses
      // it — resumes in place, never restarts.
      if (document.hidden || !activeRef.current) item.pause()
      else item.play() // resumes in place — never goToAndPlay/restart
    }
    void (async () => {
      try {
        const [{ default: lottie }, doc] = await Promise.all([loadLottie(), loadHeroDoc()])
        if (!alive) return
        item = lottie.loadAnimation({
          container: host,
          renderer: 'canvas',
          loop: true,
          autoplay: false,
          // Clone: lottie mutates animationData; keep the cache pristine.
          animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
          rendererSettings: {
            // @ts-expect-error lottie-web supports dpr at runtime; types omit it
            dpr: Math.min(window.devicePixelRatio || 1, 2),
            clearCanvas: true,
            preserveAspectRatio: 'xMidYMid slice',
          },
        })
        itemRef.current = item
        if (still) item.goToAndStop(staticFrame(item.totalFrames, 'duck-tag'), true)
        else syncPlayback()
        requestAnimationFrame(() => { if (alive) setReady(true) })
      } catch { /* static fallback mark stays */ }
    })()
    document.addEventListener('visibilitychange', syncPlayback)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', syncPlayback)
      try { item?.destroy() } catch { /* already gone */ }
      itemRef.current = null
      host.replaceChildren()
    }
  }, [])
  return (
    <span className={`header-tgs-mark${ready ? ' is-ready' : ''}`} aria-hidden="true">
      <span className="header-tgs-fallback">{fallback}</span>
      <span ref={mount} className="header-tgs-canvas" />
    </span>
  )
}

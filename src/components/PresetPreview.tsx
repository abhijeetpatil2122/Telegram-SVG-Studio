import { useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'
import { allowTapPlay, buildQueue, perfProfile, playBudget } from '../lib/perf'

let lottiePromise: Promise<typeof import('lottie-web')> | null = null
function loadLottie() {
  lottiePromise ??= import('lottie-web')
  return lottiePromise
}

let previewSeq = 0

/** Lottie preview with load scaling.
 *
 * Card mode (home/library grid): canvas renderer at capped DPR, static
 * representative frame by default. It only plays while on screen AND
 * holding a slot from the global playback budget (low-end: 0 auto-play,
 * tap the play chip to animate one). Instantiation itself is queued so
 * a grid never parses 16 animations in the same frame.
 *
 * Editor mode: single preview, plays immediately, pauses when the tab
 * is hidden or `paused` (colour sheet open). */
export function PresetPreview({ document: doc, label, mode = 'card', paused = false }: {
  document: Record<string, unknown>
  label: string
  mode?: 'card' | 'editor'
  paused?: boolean
}) {
  const mount = useRef<HTMLDivElement>(null)
  const itemRef = useRef<AnimationItem | null>(null)
  const [playing, setPlaying] = useState(false)
  const [tapPlay, setTapPlay] = useState(false)
  const profile = perfProfile()
  const lowEnd = profile.tier === 'low'

  useEffect(() => {
    const host = mount.current
    if (!host) return
    const id = `preview-${++previewSeq}`
    const state = { cancelled: false, visible: mode === 'editor', granted: false }
    let observer: IntersectionObserver | null = null

    const syncPlayback = () => {
      const item = itemRef.current
      if (!item) return
      const want = state.visible && state.granted && !document.hidden && !(mode === 'editor' && paused)
      if (want) { item.play(); setPlaying(true) }
      else { item.pause(); setPlaying(false) }
    }
    const onVisibility = () => syncPlayback()
    document.addEventListener('visibilitychange', onVisibility)

    const requestPlay = () => {
      if (mode === 'editor') { state.granted = true; syncPlayback(); return }
      void playBudget.acquire(id, state).then(granted => {
        if (state.cancelled || !granted) return
        state.granted = true
        syncPlayback()
      })
    }
    const releasePlay = () => {
      state.granted = false
      if (mode === 'card') playBudget.cancel(id)
      syncPlayback()
    }

    if (mode === 'card' && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          state.visible = entry.isIntersecting
          if (entry.isIntersecting) {
            if (!lowEnd || tapPlay) requestPlay()
          } else releasePlay()
        }
      }, { threshold: 0.15 })
      observer.observe(host)
    }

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
          loop: true,
          autoplay: false,
          animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
          rendererSettings: {
            // @ts-expect-error lottie-web supports dpr at runtime; types omit it
            dpr: mode === 'card' ? profile.cardDpr : Math.min(window.devicePixelRatio || 1, 2),
            clearCanvas: true,
            preserveAspectRatio: 'xMidYMid meet',
          },
        })
        itemRef.current = item
        item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
        if (mode === 'editor') requestPlay()
        else if (state.visible && (!lowEnd || tapPlay)) requestPlay()
      } catch {
        if (!state.cancelled) host.textContent = label
      } finally {
        if (mode === 'card') buildQueue.release(id)
      }
    })()

    return () => {
      state.cancelled = true
      observer?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      if (mode === 'card') { playBudget.cancel(id); buildQueue.cancel(id) }
      try { itemRef.current?.destroy() } catch { /* already gone */ }
      itemRef.current = null
      host.replaceChildren()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, label, mode])

  useEffect(() => {
    if (mode !== 'editor') return
    const item = itemRef.current
    if (!item) return
    if (paused || document.hidden) { item.pause(); setPlaying(false) }
    else { item.play(); setPlaying(true) }
  }, [paused, mode])

  useEffect(() => {
    if (!tapPlay || mode !== 'card') return
    allowTapPlay()
    const id = `tap-${label}`
    const state = { cancelled: false }
    void playBudget.acquire(id, state).then(granted => {
      if (state.cancelled || !granted) return
      itemRef.current?.play(); setPlaying(true)
    })
    return () => { state.cancelled = true; playBudget.cancel(id) }
  }, [tapPlay, mode, label])

  return (
    <div className="preset-preview-wrap">
      <div ref={mount} className="preset-preview" role="img" aria-label={`${label} animated preview`} />
      {mode === 'card' && lowEnd && !playing && (
        <span role="button" tabIndex={0} className="preview-play-chip" aria-label={`Animate ${label}`}
          onClick={e => { e.stopPropagation(); e.preventDefault(); setTapPlay(true) }}>
          ▶
        </span>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'
import { autoplayBudget, buildQueue, claimTapPlay, perfProfile } from '../lib/perf'

let lottiePromise: Promise<typeof import('lottie-web')> | null = null
export function loadLottie() {
  lottiePromise ??= import('lottie-web')
  return lottiePromise
}

let previewSeq = 0

/** Lottie preview, load-scaled for low-end devices.
 *
 * Player choice (v6.1 research): Telegram's rlottie/tlottie are native
 * C++ renderers with no maintained official web build; the modern web
 * option, @lottiefiles/dotlottie-web (ThorVG WASM), downloads ~500 KB
 * compressed WASM before first frame vs lottie-web's ~77 KB gzip JS.
 * On a low-end phone that WASM download+compile is the heavier path, so
 * we keep lottie-web's canvas renderer, lazy-loaded, and simply never
 * autoplay outside the editor.
 *
 * Card mode (home/library/inventory): static representative frame on
 * every tier. Tap the play chip (or hover on desktop) to play ONCE,
 * then it stops back to the static frame. Only one card plays at a
 * time globally. Instantiation is queued so a grid never parses many
 * animations in one frame, and the item is destroyed on unmount.
 *
 * Editor mode: the single full animation, loops, pauses when the tab
 * is hidden or `paused` (colour sheet open). */
export function PresetPreview({ document: doc, label, mode = 'card', paused = false, autoplay = false }: {
  document: Record<string, unknown>
  label: string
  mode?: 'card' | 'editor'
  paused?: boolean
  /** Settings opt-in (default off): visible cards loop within the
      perf autoplay budget; off-screen cards pause and release. */
  autoplay?: boolean
}) {
  const mount = useRef<HTMLDivElement>(null)
  const itemRef = useRef<AnimationItem | null>(null)
  const releaseRef = useRef<(() => void) | null>(null)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(false)
  const profile = perfProfile()
  const autoplayId = useRef(`autoplay-${++previewSeq}`)

  const stopToStatic = () => {
    const item = itemRef.current
    if (item) item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
    setPlaying(false)
    releaseRef.current?.()
    releaseRef.current = null
  }

  const playOnce = () => {
    const item = itemRef.current
    if (!item || playing) return
    releaseRef.current = claimTapPlay(stopToStatic)
    item.loop = false
    item.goToAndPlay(0, true)
    setPlaying(true)
  }

  useEffect(() => {
    const host = mount.current
    if (!host) return
    const id = `preview-${++previewSeq}`
    const state = { cancelled: false }
    const onVisibility = () => {
      if (!document.hidden) return
      if (mode === 'editor') { itemRef.current?.pause(); setPlaying(false) }
      else stopToStatic()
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
          autoplay: false,
          animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
          rendererSettings: {
            // @ts-expect-error lottie-web supports dpr at runtime; types omit it
            dpr: mode === 'card' ? profile.cardDpr : Math.min(window.devicePixelRatio || 1, 1.5),
            clearCanvas: true,
            preserveAspectRatio: 'xMidYMid meet',
          },
        })
        itemRef.current = item
        item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
        setReady(true)
        if (mode === 'card') {
          item.addEventListener('complete', stopToStatic)
        } else if (!document.hidden && !paused) {
          item.play(); setPlaying(true)
        }
      } catch {
        if (!state.cancelled) host.textContent = label
      } finally {
        if (mode === 'card') buildQueue.release(id)
      }
    })()

    return () => {
      state.cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      if (mode === 'card') buildQueue.cancel(id)
      releaseRef.current?.()
      try { itemRef.current?.destroy() } catch { /* already gone */ }
      itemRef.current = null
      autoplayBudget.cancel(autoplayId.current)
      host.replaceChildren()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, label, mode])

  useEffect(() => {
    if (mode !== 'card') return
    const el = mount.current
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => {
      setVisible(entries.some(e => e.isIntersecting))
    }, { rootMargin: '40px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [mode])

  useEffect(() => {
    if (mode !== 'card' || !ready) return
    const item = itemRef.current
    if (!item) return
    if (!autoplay || !visible || document.hidden) {
      autoplayBudget.cancel(autoplayId.current)
      if (!playing) return
      item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
      setPlaying(false)
      return
    }
    const state = { cancelled: false }
    void autoplayBudget.acquire(autoplayId.current, state).then(granted => {
      if (!granted || state.cancelled || !itemRef.current) return
      itemRef.current.loop = true
      itemRef.current.play()
      setPlaying(true)
    })
    return () => {
      state.cancelled = true
      autoplayBudget.cancel(autoplayId.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, visible, ready, mode])

  useEffect(() => {
    if (mode !== 'editor') return
    const item = itemRef.current
    if (!item) return
    if (paused || document.hidden) { item.pause(); setPlaying(false) }
    else { item.play(); setPlaying(true) }
  }, [paused, mode])

  return (
    <div className="preset-preview-wrap" onMouseEnter={mode === 'card' ? playOnce : undefined}>
      <div ref={mount} className="preset-preview" role="img" aria-label={`${label} preview`} />
      {mode === 'card' && !playing && !autoplay && (
        <span role="button" tabIndex={0} className="preview-play-chip" aria-label={`Play ${label} once`}
          onClick={e => { e.stopPropagation(); e.preventDefault(); playOnce() }}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); playOnce() } }}>
          ▶
        </span>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'
import { autoplayBudget, claimTapPlay, perfProfile } from '../lib/perf'
import { loadLottie } from './PresetPreview'

/** TGS preview (result card / inventory) on the same lazy lottie-web
    canvas player as preset cards — the old 396 KB tgs-player bundle is
    gone. Static frame by default on every tier; tap ▶ to play once,
    then it stops back to static. Only one preview plays at a time.
    The doc is only fetched/decoded when the preview nears viewport. */
export function TgsPreview({ src, autoplay = false }: { src: string; autoplay?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const mount = useRef<HTMLDivElement>(null)
  const itemRef = useRef<AnimationItem | null>(null)
  const releaseRef = useRef<(() => void) | null>(null)
  const [near, setNear] = useState(false)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(false)
  const autoplayId = useRef(`tgs-autoplay-${Math.random().toString(36).slice(2)}`)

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
    const el = wrap.current
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setNear(true); observer.disconnect() }
    }, { rootMargin: '160px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver(entries => {
      setVisible(entries.some(e => e.isIntersecting))
    }, { rootMargin: '40px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!ready) return
    const item = itemRef.current
    if (!item) return
    if (!autoplay || !visible || document.hidden) {
      autoplayBudget.cancel(autoplayId.current)
      if (playing) stopToStatic()
      return
    }
    const state = { cancelled: false }
    void autoplayBudget.acquire(autoplayId.current, state).then(granted => {
      if (!granted || state.cancelled || !itemRef.current) return
      itemRef.current.loop = true
      itemRef.current.play()
      setPlaying(true)
    })
    return () => { state.cancelled = true; autoplayBudget.cancel(autoplayId.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, visible, ready])

  useEffect(() => {
    const host = mount.current
    if (!host || !near || !src) return
    let alive = true
    const onVisibility = () => { if (document.hidden) stopToStatic() }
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
        itemRef.current = item
        item.addEventListener('complete', stopToStatic)
        item.goToAndStop(Math.round(item.totalFrames * 0.45), true)
        if (alive) setReady(true)
      } catch {
        if (alive) setError('The TGS preview could not be rendered.')
      }
    })()
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisibility)
      releaseRef.current?.()
      try { itemRef.current?.destroy() } catch { /* gone */ }
      itemRef.current = null
      host.replaceChildren()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, near])

  return (
    <div className="tgs-preview-wrap" ref={wrap} onMouseEnter={playOnce}>
      <div className="preset-preview tgs-player-mount" ref={mount} />
      {ready && !playing && !autoplay && (
        <button type="button" className="preview-play-chip is-static" aria-label="Play animation once"
          onClick={e => { e.stopPropagation(); playOnce() }}>▶</button>
      )}
      {near && !ready && !error && <div className="preview-loading">Loading preview…</div>}
      {error && <div className="preview-warning">{error}</div>}
    </div>
  )
}

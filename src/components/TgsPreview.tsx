import { useEffect, useRef, useState } from 'react'
import { perfProfile } from '../lib/perf'

/** TGS file preview (result card / inventory). The 396 KB player bundle
    loads only when a preview nears the viewport, the player element is
    removed when it scrolls far away, and low-end devices get a static
    placeholder until tapped — an inventory grid must never autoplay
    every saved sticker at once. */
export function TgsPreview({ src }: { src: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const mount = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [tapped, setTapped] = useState(false)
  const lowEnd = perfProfile().tier === 'low'
  const active = near && (!lowEnd || tapped)

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const observer = new IntersectionObserver(entries => {
      setNear(entries.some(e => e.isIntersecting))
    }, { rootMargin: '160px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!active) return
    let alive = true
    // @ts-expect-error The package exposes its TGS web component through this ESM file.
    import('@lottiefiles/lottie-player/dist/tgs-player.esm.js')
      .then(() => { if (alive) setReady(true) })
      .catch(() => { if (alive) setError('The TGS preview renderer could not be loaded.') })
    return () => { alive = false }
  }, [active])

  useEffect(() => {
    const host = mount.current
    if (!host || !ready || !src || !active) return
    setError('')
    const player = document.createElement('tgs-player') as HTMLElement & { pause?: () => void }
    player.setAttribute('src', src)
    player.setAttribute('autoplay', '')
    player.setAttribute('loop', '')
    player.setAttribute('mode', 'normal')
    player.style.display = 'block'
    player.style.width = '100%'
    player.style.height = '100%'
    const onError = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      setError(Array.isArray(detail) && detail.length ? detail.join(' · ') : 'The TGS preview could not be rendered.')
    }
    const onVisibility = () => { if (document.hidden) player.pause?.() }
    document.addEventListener('visibilitychange', onVisibility)
    player.addEventListener('error', onError)
    host.replaceChildren(player)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      player.removeEventListener('error', onError)
      try { player.pause?.() } catch { /* gone */ }
      host.replaceChildren()
    }
  }, [src, ready, active])

  return (
    <div className="tgs-preview-wrap" ref={wrap}>
      <div className="tgs-player-mount" ref={mount} />
      {lowEnd && !tapped && (
        <button type="button" className="preview-play-chip is-static" aria-label="Play animation"
          onClick={() => setTapped(true)}>▶</button>
      )}
      {active && !ready && !error && <div className="preview-loading">Loading TGS preview…</div>}
      {error && <div className="preview-warning">{error}</div>}
    </div>
  )
}

import { useEffect, useRef } from 'react'
import type { AnimationItem } from 'lottie-web'

/** Live Lottie preview of a generated preset document. Pauses off-screen
    so a full library grid does not animate every card at once.
    lottie-web is loaded lazily inside the effect: a top-level import
    failure must never blank the whole app. */
export function PresetPreview({ document: doc, label }: { document: Record<string, unknown>; label: string }) {
  const mount = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = mount.current
    if (!host) return
    let item: AnimationItem | null = null
    let observer: IntersectionObserver | null = null
    let alive = true
    import('lottie-web')
      .then(({ default: lottie }) => {
        if (!alive) return
        try {
          item = lottie.loadAnimation({
            container: host,
            renderer: 'svg',
            loop: true,
            autoplay: true,
            animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
          })
        } catch {
          host.textContent = label
          return
        }
        observer = typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver(entries => {
              for (const entry of entries) {
                if (entry.isIntersecting) item?.play()
                else item?.pause()
              }
            }, { threshold: 0.08 })
          : null
        observer?.observe(host)
      })
      .catch(() => { if (alive) host.textContent = label })
    return () => {
      alive = false
      observer?.disconnect()
      try { item?.destroy() } catch { /* already gone */ }
      host.replaceChildren()
    }
  }, [doc, label])

  return <div ref={mount} className="preset-preview" role="img" aria-label={`${label} animated preview`} />
}

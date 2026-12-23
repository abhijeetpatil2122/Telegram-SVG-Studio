import { useEffect, useRef } from 'react'
import lottie, { type AnimationItem } from 'lottie-web'

/** Live Lottie preview of a generated preset document. Pauses off-screen
    so a full library grid does not animate every card at once. */
export function PresetPreview({ document: doc, label }: { document: Record<string, unknown>; label: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const anim = useRef<AnimationItem | null>(null)

  useEffect(() => {
    const host = mount.current
    if (!host) return
    let item: AnimationItem | null = null
    try {
      item = lottie.loadAnimation({
        container: host,
        renderer: 'svg',
        loop: true,
        autoplay: true,
        animationData: JSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
      })
      anim.current = item
    } catch {
      host.textContent = label
    }
    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) item?.play()
            else item?.pause()
          }
        }, { threshold: 0.08 })
      : null
    observer?.observe(host)
    return () => {
      observer?.disconnect()
      item?.destroy()
      anim.current = null
      host.replaceChildren()
    }
  }, [doc, label])

  return <div ref={mount} className="preset-preview" role="img" aria-label={`${label} animated preview`} />
}

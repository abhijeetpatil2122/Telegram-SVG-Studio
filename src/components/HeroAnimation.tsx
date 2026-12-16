import { useEffect, useState } from 'react'
import { TgsPreview } from './TgsPreview'

/**
 * Hero TGS animation from `public/assets/hero-animation.tgs`.
 * Fetched once per session and shared across mounts, so switching views
 * never reloads it. No placeholder animation is shown.
 */
let heroPromise: Promise<string> | null = null
let heroObjectUrl = ''

function loadHero(): Promise<string> {
  if (!heroPromise) {
    heroPromise = (async () => {
      try {
        const response = await fetch('/assets/hero-animation.tgs', { cache: 'force-cache' })
        if (!response.ok) return ''
        const buffer = await response.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        // TGS is gzipped; ignore SPA fallback HTML for a missing asset.
        if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return ''
        heroObjectUrl = URL.createObjectURL(new Blob([buffer], { type: 'application/x-tgsticker' }))
        return heroObjectUrl
      } catch {
        return ''
      }
    })()
  }
  return heroPromise
}

export function HeroAnimation() {
  const [src, setSrc] = useState(heroObjectUrl)
  useEffect(() => {
    let active = true
    void loadHero().then(url => { if (active && url) setSrc(url) })
    return () => { active = false }
  }, [])
  return (
    <div className="hero-animation" aria-hidden="true">
      {src && <TgsPreview src={src} />}
    </div>
  )
}

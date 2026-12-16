import { useEffect, useState } from 'react'
import { TgsPreview } from './TgsPreview'

/**
 * Hero TGS animation, loaded only from `public/assets/hero-animation.tgs`
 * (with the older `public/hero-animation.tgs` location as a fallback path
 * until the file is moved). No placeholder animation is shown.
 */
export function HeroAnimation() {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let objectUrl = ''
    let active = true
    const load = async (path: string): Promise<boolean> => {
      try {
        const response = await fetch(path)
        if (!response.ok) return false
        const buffer = await response.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        // TGS is gzipped; ignore SPA fallback HTML for a missing asset.
        if (!active || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return false
        objectUrl = URL.createObjectURL(new Blob([buffer], { type: 'application/x-tgsticker' }))
        setSrc(objectUrl)
        return true
      } catch {
        return false
      }
    }
    void (async () => {
      if (!(await load('/assets/hero-animation.tgs'))) {
        await load('/hero-animation.tgs')
      }
    })()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [])
  return (
    <div className="hero-animation" aria-hidden="true">
      {src && <TgsPreview src={src} />}
    </div>
  )
}

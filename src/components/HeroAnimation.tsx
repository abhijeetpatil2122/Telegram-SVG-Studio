import { TgsPreview } from './TgsPreview'

/**
 * Hero TGS animation from `public/assets/hero-animation.tgs`, passed to the
 * player as a direct URL so the browser caches it and it loads once. The
 * Create view stays mounted across tab switches, so it never reloads.
 */
export function HeroAnimation() {
  return (
    <div className="hero-animation" aria-hidden="true">
      <TgsPreview src="/assets/hero-animation.tgs" />
    </div>
  )
}

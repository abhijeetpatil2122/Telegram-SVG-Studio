/** Lightweight hero mark. The old hero loaded the 396 KB tgs-player
    bundle on the home/gate screen just to animate a 54px decoration —
    a major low-end freeze. A CSS-only sparkle badge costs nothing;
    the real TGS player now loads only for result/inventory previews. */
export function HeroAnimation() {
  return (
    <div className="hero-animation hero-mark" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="100%" height="100%">
        <rect x="6" y="6" width="52" height="52" rx="16" fill="var(--accent, #2f7bff)" />
        <path d="M32 14l3.6 10.4L46 28l-10.4 3.6L32 42l-3.6-10.4L18 28l10.4-3.6z" fill="#fff" />
        <circle cx="46" cy="44" r="3" fill="#fff" opacity=".85" />
        <circle cx="20" cy="46" r="2" fill="#fff" opacity=".6" />
      </svg>
    </div>
  )
}

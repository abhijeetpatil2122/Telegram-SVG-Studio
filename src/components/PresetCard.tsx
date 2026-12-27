import { useEffect, useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import type { Ctx } from '../app/types'
import { fetchQueue } from '../lib/perf'
import type { PresetDef } from '../lib/presets'
import { PresetPreview } from './Preview'
import { TelegramStar } from './ui'

/* Card documents come from the authenticated /api/preset endpoint —
   templates never ship in the client bundle. Fetched lazily near the
   viewport through a small queue, cached per preset, and only after
   settings resolve so the autoplay preference is known before any
   preview loads. One bad preset shows a skeleton tile, never a
   broken home screen. */

const cardDocCache = new Map<string, Promise<Record<string, unknown> | null>>()

/* 18+ blur reveal (v8.6.1, re-blur v8.7.0): presets flagged
   `blurred` start with a blurred preview + 18+ badge on home and
   library cards. First tap lifts the blur and plays once; when the
   animation stops the blur recovers automatically. A preview tap
   while still revealed (or the name any time) opens the editor.
   Reveal is session-only module state shared by every card
   instance, and a fresh app load starts blurred again. Nothing is
   persisted, so there is no stored "unlocked" state to leak. */
const revealedBlurred = new Set<string>()
export function isBlurRevealed(presetId: string): boolean {
  return revealedBlurred.has(presetId)
}
export function revealBlurredPreset(presetId: string): void {
  revealedBlurred.add(presetId)
}
export function concealBlurredPreset(presetId: string): void {
  revealedBlurred.delete(presetId)
}

function fetchCardDoc(ctx: Ctx, preset: PresetDef): Promise<Record<string, unknown> | null> {
  // Key includes paid/lock state (v8.14.1): a live admin paid toggle
  // or the owner free-creation toggle must not serve a stale
  // watermarked/clean card from cache.
  const cacheKey = `${preset.id}:${preset.paid ? 'paid' : 'free'}:${ctx.isAdmin && ctx.ownerFreeCreation ? 'owner-free' : 'locked'}`
  let cached = cardDocCache.get(cacheKey)
  if (!cached) {
    cached = (async () => {
      await fetchQueue.acquire(`card-${preset.id}`)
      try {
        return await fetch('/api/preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...ctx.authHeaders() },
          body: JSON.stringify({ action: 'card', presetId: preset.id }),
        })
      } finally { fetchQueue.release(`card-${preset.id}`) }
    })().then(async r => {
      const data = await r.json().catch(() => ({})) as { doc?: Record<string, unknown> }
      return r.ok && data.doc ? data.doc : null
    }).catch(() => null)
    cardDocCache.set(cacheKey, cached)
  }
  return cached
}

export function PresetCard({ preset, ctx, onClick }: {
  preset: PresetDef
  ctx: Ctx
  onClick: () => void
}) {
  const fav = ctx.favourites.includes(preset.id)
  const [revealed, setRevealed] = useState(() => isBlurRevealed(preset.id))
  const concealed = Boolean(preset.blurred) && !revealed
  const [doc, setDoc] = useState<Record<string, unknown> | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ctx.settingsReady) return
    let alive = true
    const load = () => { fetchCardDoc(ctx, preset).then(next => { if (alive) setDoc(next) }) }
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { load(); return () => { alive = false } }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); load() }
    }, { rootMargin: '60px' })
    observer.observe(el)
    return () => { alive = false; observer.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.id, preset.paid, ctx.isAdmin, ctx.ownerFreeCreation, ctx.settingsReady])
  // Interaction (v8.4.3, no play button): tapping the preview plays
  // the animation once; tapping the name/meta (or card padding)
  // opens the editor; the heart toggles favourite (never reveals a
  // blurred card). The preview stops its own click from reaching
  // the card. Blurred 18+ cards: first preview tap reveals + plays,
  // playback stopping re-blurs (onPlayEnd), a tap while revealed
  // opens the editor; autoplay never runs on blurred presets, so
  // nothing moves behind the blur and reveal always ends.
  return (
    <div ref={wrapRef} className="preset-card-wrap">
      <div className="preset-card" onClick={onClick}>
        <span className={`preset-card-stage${concealed ? ' is-blurred' : ''}`} onClick={e => e.stopPropagation()}>
          {doc
            ? <PresetPreview document={doc} label={preset.name} presetId={preset.id}
                autoplay={ctx.settings.autoplay && !preset.blurred}
                concealed={concealed}
                onReveal={() => { revealBlurredPreset(preset.id); setRevealed(true) }}
                onPlayEnd={() => { if (preset.blurred) { concealBlurredPreset(preset.id); setRevealed(false) } }}
                onTapOpen={preset.blurred && revealed ? onClick : undefined} />
            : <span className="preset-preview preset-skeleton" role="img" aria-label={`${preset.name} preview loading`} />}
          {concealed && <span className="preset-blur-badge" aria-hidden="true">18+</span>}
          {preset.paid && (
            <span className="preset-paid-badge" role="img"
              aria-label={`Paid preset, ${preset.priceStars ?? 50} Telegram Stars`}>
              <TelegramStar size={14} />{preset.priceStars ?? 50}
            </span>
          )}
        </span>
        <button type="button" className="preset-card-meta" onClick={onClick}
          aria-label={`Open ${preset.name} editor`}>
          <span className="preset-card-name">{preset.name}</span>
          <small className="preset-card-sub">{preset.sub}</small>
        </button>
      </div>
      <button type="button" className={`fav-btn glass-btn${fav ? ' is-fav' : ''}`}
        aria-label={fav ? `Remove ${preset.name} from favourites` : `Favourite ${preset.name}`}
        aria-pressed={fav} onClick={e => { e.stopPropagation(); ctx.toggleFavourite(preset.id) }}>
        <Heart size={16} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

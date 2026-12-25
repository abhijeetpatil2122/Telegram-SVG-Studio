import { useEffect, useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import type { Ctx } from '../app/types'
import { fetchQueue } from '../lib/perf'
import type { PresetDef } from '../lib/presets'
import { PresetPreview } from './Preview'

/* Card documents come from the authenticated /api/preset endpoint —
   templates never ship in the client bundle. Fetched lazily near the
   viewport through a small queue, cached per preset, and only after
   settings resolve so the autoplay preference is known before any
   preview loads. One bad preset shows a skeleton tile, never a
   broken home screen. */

const cardDocCache = new Map<string, Promise<Record<string, unknown> | null>>()

function fetchCardDoc(ctx: Ctx, preset: PresetDef): Promise<Record<string, unknown> | null> {
  let cached = cardDocCache.get(preset.id)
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
    cardDocCache.set(preset.id, cached)
  }
  return cached
}

export function PresetCard({ preset, ctx, onClick }: {
  preset: PresetDef
  ctx: Ctx
  onClick: () => void
}) {
  const fav = ctx.favourites.includes(preset.id)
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
    }, { rootMargin: '240px' })
    observer.observe(el)
    return () => { alive = false; observer.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.id, ctx.settingsReady])
  // Interaction (v8.4.3, no play button): tapping the preview plays
  // the animation once; tapping the name/meta (or card padding)
  // opens the editor; the heart toggles favourite. The preview
  // stops its own click from reaching the card.
  return (
    <div ref={wrapRef} className="preset-card-wrap">
      <div className="preset-card" onClick={onClick}>
        <span className="preset-card-stage" onClick={e => e.stopPropagation()}>
          {doc
            ? <PresetPreview document={doc} label={preset.name} presetId={preset.id} autoplay={ctx.settings.autoplay} />
            : <span className="preset-preview preset-skeleton" role="img" aria-label={`${preset.name} preview loading`} />}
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

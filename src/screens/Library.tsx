import { useState } from 'react'
import { Search } from 'lucide-react'
import type { Ctx } from '../app/types'
import { PresetCard } from '../components/PresetCard'
import { PRESETS } from '../lib/presets'
import { CategoryChips, EmptyFavourites, type Filter } from './Home'

/* Preset library: same grid as Create, with search. Lazy-loaded. */

export function PresetsScreen({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const shown = PRESETS.filter(p =>
    (filter === 'all' || (filter === 'favourites' ? ctx.favourites.includes(p.id) : p.category === filter))
    && (!query.trim() || `${p.name} ${p.sub}`.toLowerCase().includes(query.trim().toLowerCase())))
  return (
    <section className="page">
      <div className="page-head">
        <h1>Preset library</h1>
        <p>Pre-made animations with your text or logo inside. Tap one to customise.</p>
      </div>
      <label className="search-field search-pill">
        <Search size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search presets" aria-label="Search presets" />
      </label>
      <CategoryChips filter={filter} setFilter={setFilter} favourites={ctx.favourites.length} />
      {shown.length ? (
        <div className="preset-grid">
          {shown.map(p => <PresetCard key={p.id} preset={p} ctx={ctx} onClick={() => ctx.openPreset(p)} />)}
        </div>
      ) : filter === 'favourites' && !query ? <EmptyFavourites ctx={ctx} /> : (
        <div className="card empty empty-state">
          <Search size={28} />
          <strong>Nothing matches</strong>
          <p>Try a different search.</p>
        </div>
      )}
    </section>
  )
}
